import React, { useState } from 'react';
import { TouchableOpacity, ActivityIndicator, StyleSheet, useColorScheme } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { syncData } from '../utils/sync';

interface SyncButtonProps {
  onSyncComplete?: () => void;
  size?: number;
  style?: any;
}

export default function SyncButton({ onSyncComplete, size = 24, style }: SyncButtonProps) {
  const colorScheme = useColorScheme();
  const [isSyncing, setIsSyncing] = useState(false);

  const handleSync = async () => {
    if (isSyncing) return;

    try {
      setIsSyncing(true);
      const result = await syncData();
      
      if (result.success) {
        console.log('Sync successful:', result.message);
        if (onSyncComplete) {
          onSyncComplete();
        }
      } else {
        console.error('Sync failed:', result.message);
      }
    } catch (error) {
      console.error('Sync error:', error);
    } finally {
      setIsSyncing(false);
    }
  };

  const styles = StyleSheet.create({
    syncButton: {
      padding: 8,
      borderRadius: 8,
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderWidth: 1,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    syncButtonActive: {
      backgroundColor: '#007AFF',
      borderColor: '#007AFF',
    },
  });

  return (
    <TouchableOpacity
      style={[styles.syncButton, isSyncing && styles.syncButtonActive, style]}
      onPress={handleSync}
      disabled={isSyncing}
    >
      {isSyncing ? (
        <ActivityIndicator size="small" color="#FFFFFF" />
      ) : (
        <Ionicons
          name="sync"
          size={size}
          color={colorScheme === 'dark' ? '#FFFFFF' : '#000000'}
        />
      )}
    </TouchableOpacity>
  );
}
