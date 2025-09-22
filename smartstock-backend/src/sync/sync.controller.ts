import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { FirebaseService } from '../firebase/firebase.service';
import { getFirestore } from 'firebase-admin/firestore';

interface SyncItem {
  table: string;
  id: string;
  data: any;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  timestamp: string;
}

interface SyncRequest {
  changes: SyncItem[];
  lastSync: {
    products_last_modified: string;
    inventory_last_modified: string;
    transactions_last_modified: string;
    expenses_last_modified: string;
  };
  deviceId?: string;  // Optional device identifier
  deviceInfo?: {      // Optional device information
    platform: string;
    version: string;
    manufacturer: string;
  };
}

interface SyncResult {
  id: string;
  success: boolean;
  error?: string;
}

interface SyncResponse {
  success: boolean;
  results: SyncResult[];
  changes?: SyncItem[];
  error?: string;
}

@Controller('sync')
export class SyncController {
  constructor(private readonly firebase: FirebaseService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async sync(
    @Headers('authorization') authHeader: string,
    @Body() body: SyncRequest
  ): Promise<SyncResponse> {
    try {
      // Verify token
      const token = (authHeader || '').startsWith('Bearer ') ? authHeader.slice(7) : '';
      const decoded = await this.firebase.auth().verifyIdToken(token);
      const uid = decoded.uid;

      console.log('Processing sync request for user:', uid);
      const db = getFirestore();
      
      // Initialize user document and collections if they don't exist
      const userDoc = db.collection('users').doc(uid);
      const userSnapshot = await userDoc.get();
      
      if (!userSnapshot.exists) {
        console.log('Creating new user document for:', uid);
        await userDoc.set({
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          email: decoded.email,
        });
        
        // Initialize collections
        const collections = ['products', 'inventory', 'transactions', 'expenses', 'reports'];
        for (const collection of collections) {
          await userDoc.collection(collection).doc('_init').set({
            initialized: true,
            timestamp: new Date().toISOString()
          });
        }
      }

      // Process local changes
      const results: SyncResult[] = [];
      console.log('Processing changes:', body.changes.length);

      for (const change of body.changes) {
        // Declare data variable outside try block so it's available in catch
        let parsedData: any;
        
        try {
          // Parse the data if it's a string
          parsedData = typeof change.data === 'string' ? JSON.parse(change.data) : change.data;
          const tableName = parsedData.table || change.table;

          if (!tableName) {
            throw new Error('Table name is missing in sync data');
          }

          console.log(`Processing ${change.action} for ${tableName}:${change.id}`, parsedData);
          const collection = userDoc.collection(tableName);
          
          switch (change.action) {
            case 'INSERT':
            case 'UPDATE':
              // Remove the 'table' field from data before saving
              const { table, ...syncData } = parsedData;
              
              const docData = {
                ...syncData,
                updatedAt: new Date().toISOString(),
                uid,
                syncedAt: new Date().toISOString()
              };

              // For financial reports, include additional metadata
              if (change.table === 'expenses' || change.table === 'transactions') {
                docData.metadata = {
                  synced: true,
                  deviceId: body.deviceId || 'unknown',
                  syncTimestamp: new Date().toISOString()
                };
              }

              // For products and inventory, ensure required fields
              if (change.table === 'products') {
                docData.sku = docData.sku || `SKU-${change.id}`;
                docData.category = docData.category || 'Uncategorized';
              }
              if (change.table === 'inventory') {
                docData.location = docData.location || 'main';
                docData.lastChecked = new Date().toISOString();
              }

              await collection.doc(change.id.toString()).set(docData, { merge: true });
              console.log(`Successfully ${change.action.toLowerCase()}ed document:`, docData);

              // For transactions, also sync related items
              if (change.table === 'transactions' && change.data.items) {
                const itemsCollection = collection.doc(change.id.toString()).collection('items');
                for (const item of change.data.items) {
                  await itemsCollection.doc(item.id.toString()).set({
                    ...item,
                    syncedAt: new Date().toISOString()
                  });
                }
                console.log(`Synced ${change.data.items.length} transaction items`);
              }
              break;
            
            case 'DELETE':
              await collection.doc(change.id.toString()).delete();
              console.log('Successfully deleted document');
              break;
          }
          
          results.push({ id: change.id, success: true });
        } catch (error) {
          console.error('Error processing change:', {
            error: error.message,
            code: error.code,
            originalTable: change.table,
            parsedTable: parsedData?.table,
            id: change.id,
            action: change.action,
            originalData: change.data,
            parsedData: parsedData
          });

          let errorMessage = error.message;
          if (error.message.includes('collectionPath')) {
            errorMessage = `Invalid table name: ${change.table || 'undefined'}. Data: ${JSON.stringify(parsedData)}`;
          }

          results.push({ 
            id: change.id, 
            success: false, 
            error: errorMessage
          });
        }
      }

      // Get server changes since last sync
      const serverChanges: SyncItem[] = [];
      console.log('Fetching server changes since:', body.lastSync);

      // Collections to sync
      const collections = [
        { name: 'products', lastSync: body.lastSync.products_last_modified },
        { name: 'inventory', lastSync: body.lastSync.inventory_last_modified },
        { name: 'transactions', lastSync: body.lastSync.transactions_last_modified },
        { name: 'expenses', lastSync: body.lastSync.expenses_last_modified }
      ];

      for (const collection of collections) {
        console.log(`Fetching ${collection.name} changes since ${collection.lastSync}`);
        
        const snapshot = await userDoc.collection(collection.name)
          .where('updatedAt', '>', collection.lastSync)
          .get();

        console.log(`Found ${snapshot.size} changes in ${collection.name}`);

        for (const doc of snapshot.docs) {
          const data = doc.data();
          
          // Skip initialization documents
          if (doc.id === '_init') continue;

          // For transactions, also get related items
          if (collection.name === 'transactions') {
            const itemsSnapshot = await doc.ref.collection('items').get();
            const items = itemsSnapshot.docs.map(itemDoc => ({
              id: itemDoc.id,
              ...itemDoc.data()
            }));
            data.items = items;
          }

          serverChanges.push({
            table: collection.name,
            id: doc.id,
            data: data,
            action: 'UPDATE',
            timestamp: data.updatedAt
          });
        }
      }

      const response: SyncResponse = {
        success: true,
        results,
        changes: serverChanges
      };
      console.log('Sync completed successfully:', response);
      return response;

    } catch (error) {
      console.error('Sync error:', {
        message: error.message,
        code: error.code,
        type: error.name,
        stack: error.stack
      });
      
      const errorResponse: SyncResponse = {
        success: false,
        results: [],
        error: error.message || 'Sync failed'
      };
      console.log('Returning error response:', errorResponse);
      return errorResponse;
    }
  }

  @Post('auth')
  @HttpCode(HttpStatus.OK)
  async authSync(@Headers('authorization') authHeader: string) {
    console.log('Received auth sync request');
    
    try {
      // Log auth header presence (without exposing the actual token)
      console.log('Auth header present:', !!authHeader);
      
      if (!authHeader) {
        console.warn('No authorization header provided');
        return { 
          success: false, 
          error: 'No authorization header provided' 
        };
      }

      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;
      
      if (!token) {
        console.warn('No token found in authorization header');
        return { 
          success: false, 
          error: 'No token provided' 
        };
      }

      console.log('Verifying Firebase token...');
      const decoded = await this.firebase.auth().verifyIdToken(token);
      console.log('Token verified successfully for user:', decoded.uid);

      // Get Firestore instance to verify database connection
      try {
        const db = getFirestore();
        const userDoc = await db.collection('users').doc(decoded.uid).get();
        console.log('Firestore connection test:', userDoc.exists ? 'successful' : 'user doc not found');
      } catch (dbError) {
        console.error('Firestore connection test failed:', {
          error: dbError.message,
          code: dbError.code,
          stack: dbError.stack
        });
      }
      
      return { 
        success: true, 
        uid: decoded.uid,
        timestamp: new Date().toISOString()
      };

    } catch (error) {
      // Log detailed error information
      console.error('Auth sync error:', {
        message: error.message,
        code: error.code,
        type: error.name,
        stack: error.stack
      });

      // Check for specific Firebase Auth errors
      if (error.code?.startsWith('auth/')) {
        console.warn('Firebase Auth error:', error.code);
        return { 
          success: false, 
          error: 'Invalid or expired token',
          code: error.code
        };
      }

      return { 
        success: false, 
        error: 'Authentication failed',
        details: error.message
      };
    }
  }
}





