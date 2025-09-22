import { Platform } from 'react-native';
import { getToken } from './tokenStore';
import { syncData } from './sync';
import { api, BASE_URL } from './api';

export async function syncAfterSignIn() {
  try {
    console.log('Starting post-signin sync process...');
    
    const token = await getToken();
    if (!token) {
      console.warn('No token available for sync - check if sign in was successful');
      return;
    }
    console.log('Token available for sync');

    // Log the API URL being used
    const authUrl = `${BASE_URL}/sync/auth`;
    console.log('Attempting to connect to:', authUrl);

    try {
      // First, notify the server about the sign-in
      console.log('Sending auth sync request...');
      const signInRes = await fetch(authUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });

      console.log('Auth sync response status:', signInRes.status);
      const authData = await signInRes.json();
      console.log('Auth sync response data:', authData);

      if (!signInRes.ok) {
        throw new Error(`Auth sync failed: ${authData.error || signInRes.statusText}`);
      }
    } catch (authError) {
      console.error('Auth sync network error:', {
        error: authError.message,
        type: authError.name,
        stack: authError.stack
      });
      throw new Error(`Auth sync failed: ${authError.message}`);
    }

    // Then perform full data sync
    console.log('Starting full data sync...');
    try {
      const syncResult = await syncData();
      console.log('Sync result:', syncResult);
      
      if (!syncResult.success) {
        throw new Error(syncResult.message || 'Sync failed after sign-in');
      }

      console.log('Post-signin sync completed successfully');
      return syncResult;
    } catch (syncError) {
      console.error('Data sync error:', {
        error: syncError.message,
        type: syncError.name,
        stack: syncError.stack
      });
      throw syncError;
    }

  } catch (error) {
    // Log detailed error information
    console.error('Post-signin sync failed:', {
      message: error.message,
      type: error.name,
      stack: error.stack,
      apiUrl: api.BASE_URL
    });
    
    // Check if it's a network error
    if (error.message.includes('Network request failed')) {
      console.error('Network error details:', {
        apiUrl: api.BASE_URL,
        platform: Platform.OS,
        isConnected: await checkNetworkConnection()
      });
    }
    
    throw error;
  }
}

// Helper function to check network connection
async function checkNetworkConnection() {
  try {
    const response = await fetch('https://www.google.com');
    return response.ok;
  } catch (e) {
    return false;
  }
}