import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BASE_URL } from './api';
import { getToken } from './tokenStore';
import { getSyncQueue, removeFromSyncQueue, getChangeTrackerStatus, forceAddToSyncQueue, getDatabase } from './database';

// Get or generate a unique device ID
async function getDeviceId(): Promise<string> {
  try {
    const storedId = await AsyncStorage.getItem('@device_id');
    if (storedId) return storedId;

    // Generate a new device ID
    const newId = 'device_' + Math.random().toString(36).substring(2) + '_' + Date.now().toString(36);
    await AsyncStorage.setItem('@device_id', newId);
    return newId;
  } catch (error) {
    console.warn('Error getting device ID:', error);
    return 'unknown_' + Math.random().toString(36).substring(2);
  }
}

// Sync types
interface SyncItem {
  table: string;
  id: string;
  data: any;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  timestamp: string;
}

interface SyncResponse {
  success: boolean;
  message?: string;
  changes?: SyncItem[];
}

// Main sync function
export async function syncData(): Promise<SyncResponse> {
  try {
    console.log('\n=== Starting Sync Process ===');
    
    const token = await getToken();
    if (!token) {
      console.error('No authentication token found');
      throw new Error('No authentication token available');
    }
    console.log('Authentication token found');

    // Get local changes to push
    console.log('Fetching local changes...');
    
    // Force add existing data if no changes found
    const initialChanges = await getSyncQueue();
    if (initialChanges.length === 0) {
      console.log('No changes found in sync queue, checking for existing data...');
      await forceAddToSyncQueue();
    }
    
    const localChanges = await getSyncQueue();
    console.log(`Found ${localChanges.length} local changes to sync`);
    
    console.log('Getting change tracker status...');
    const changeTracker = await getChangeTrackerStatus();
    console.log('Last sync timestamps:', changeTracker);

    // Prepare sync request
    const syncRequest = {
      changes: localChanges,
      lastSync: changeTracker,
    };

    // Add device information to sync request
    const deviceInfo = {
      deviceId: await getDeviceId(),
      deviceInfo: {
        platform: Platform.OS,
        version: Platform.Version.toString(),
        manufacturer: 'unknown' // Can be enhanced with expo-device if needed
      }
    };

    const fullSyncRequest = {
      ...syncRequest,
      ...deviceInfo
    };

    // Make sync request
    console.log('\n=== Making Sync Request ===');
    console.log('URL:', `${BASE_URL}/sync`);
    console.log('Request payload:', JSON.stringify(fullSyncRequest, null, 2));
    
    const response = await fetch(`${BASE_URL}/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify(syncRequest),
    });

    console.log('\n=== Processing Response ===');
    console.log('Response status:', response.status);
    
    if (!response.ok) {
      const errorData = await response.json();
      console.error('Sync failed:', errorData);
      throw new Error(errorData.message || 'Sync failed');
    }

    const syncResponse = await response.json();
    console.log('\n=== Sync Response ===');
    console.log(JSON.stringify(syncResponse, null, 2));

    // Process server changes
    if (syncResponse.changes) {
      for (const change of syncResponse.changes) {
        // Apply changes to local database
        await applyServerChange(change);
      }
    }

    // Clear synced items from queue
    for (const item of localChanges) {
      await removeFromSyncQueue(item.id);
    }

    return {
      success: true,
      message: 'Sync completed successfully',
    };

  } catch (error) {
    console.error('Sync error:', error);
    return {
      success: false,
      message: error.message || 'Sync failed',
    };
  }
}

// Apply server changes to local database
async function applyServerChange(change: SyncItem): Promise<void> {
  try {
    switch (change.table) {
      case 'products':
        await applyProductChange(change);
        break;
      case 'inventory':
        await applyInventoryChange(change);
        break;
      case 'transactions':
        await applyTransactionChange(change);
        break;
      case 'expenses':
        await applyExpenseChange(change);
        break;
      default:
        console.warn('Unknown table in sync:', change.table);
    }
  } catch (error) {
    console.error('Error applying server change:', error);
    throw error;
  }
}

// Table-specific change handlers
async function applyProductChange(change: SyncItem): Promise<void> {
  // Implementation will depend on your database.ts functions
  console.log('Applying product change:', change);
  // TODO: Implement product changes
}

async function applyInventoryChange(change: SyncItem): Promise<void> {
  // Implementation will depend on your database.ts functions
  console.log('Applying inventory change:', change);
  // TODO: Implement inventory changes
}

async function applyTransactionChange(change: SyncItem): Promise<void> {
  // Implementation will depend on your database.ts functions
  console.log('Applying transaction change:', change);
  // TODO: Implement transaction changes
}

async function applyExpenseChange(change: SyncItem): Promise<void> {
  // Implementation will depend on your database.ts functions
  console.log('Applying expense change:', change);
  
  try {
    const { action, data } = change;
    const database = await getDatabase();

    switch (action) {
      case 'INSERT':
      case 'UPDATE':
        // Add or update expense in local SQLite
        await database.runAsync(
          'INSERT OR REPLACE INTO expenses (id, amount, description, category, date, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [
            parseInt(data.id),
            parseFloat(data.amount),
            data.description,
            data.category,
            data.date,
            data.created_at || new Date().toISOString()
          ]
        );
        // Update change tracker
        await database.runAsync(
          'UPDATE change_tracker SET last_modified = datetime("now") WHERE table_name = ?',
          ['expenses']
        );
        break;
      case 'DELETE':
        // Delete expense from local SQLite
        await database.runAsync('DELETE FROM expenses WHERE id = ?', [parseInt(data.id)]);
        // Update change tracker
        await database.runAsync(
          'UPDATE change_tracker SET last_modified = datetime("now") WHERE table_name = ?',
          ['expenses']
        );
        break;
    }
  } catch (error) {
    console.error('Error applying expense change:', error);
    throw error;
  }
}

// Export sync functions
export default {
  syncData,
};