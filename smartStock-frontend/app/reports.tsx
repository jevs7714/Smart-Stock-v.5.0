import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    AppState,
    AppStateStatus,
    Modal,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    useColorScheme,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
    deleteAllTransactions,
    initDatabase,
    getTransactions,
    getProducts,
    getExpenses
} from '../utils/database';
import excelExportService from '../utils/excel-export.service';

interface TransactionItem {
  id: number;
  transaction_id: number;
  product_id: number;
  quantity: number;
  unit_price: number;
  reason?: string;
  product_name: string;
}

interface Transaction {
  id: number;
  type: 'pos' | 'internal';
  total_amount: number;
  employee_id?: number;
  customer_name?: string;
  payment_method?: string;
  created_at: string;
  items: TransactionItem[];
}

interface ReportData {
  totalSales: number;
  totalProducts: number;
  netProfit: number;
  outOfStockItems: number;
  averageTransactionValue: number;
  totalTransactions: number;
  topSellingProducts: Array<{ name: string; sales: number; revenue: number }>;
  recentTransactions: Array<{ 
    type: string; 
    amount: number; 
    date: string;
    items?: TransactionItem[];
  }>;
}

export default function Reports() {
  const colorScheme = useColorScheme();
  
  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colorScheme === 'dark' ? '#000000' : '#F2F2F7',
    },
    content: {
      padding: 16,
    },
    header: {
      marginBottom: 24,
    },
    title: {
      fontSize: 28,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 8,
    },
    subtitle: {
      fontSize: 16,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
    },
    periodSelector: {
      flexDirection: 'row',
      marginBottom: 20,
      gap: 2,
    },
    periodButton: {
      flex: 1,
      paddingVertical: 8,
      paddingHorizontal: 4,
      borderRadius: 8,
      alignItems: 'center',
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderWidth: 1,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
      minWidth: 0,
    },
    periodButtonActive: {
      backgroundColor: '#007AFF',
      borderColor: '#007AFF',
    },
    periodButtonText: {
      fontSize: 12,
      fontWeight: '600',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      textAlign: 'center',
    },
    periodButtonTextActive: {
      color: '#FFFFFF',
    },
    statsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      marginBottom: 24,
    },
    statCard: {
      width: '48%',
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      padding: 16,
      borderRadius: 12,
      marginBottom: 12,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    statValue: {
      fontSize: 24,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 4,
    },
    statLabel: {
      fontSize: 14,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
    },
    revenueText: {
      color: '#34C759',
      fontSize: 14,
      marginTop: 4,
    },
    section: {
      marginBottom: 24,
    },
    sectionTitle: {
      fontSize: 20,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 16,
    },
    reportCard: {
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderRadius: 12,
      padding: 16,
      marginBottom: 16,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    topProductItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    topProductName: {
      fontSize: 16,
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      flex: 1,
    },
    topProductSales: {
      fontSize: 16,
      fontWeight: 'bold',
      color: '#34C759',
    },
    transactionItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    transactionInfo: {
      flex: 1,
    },
    transactionType: {
      fontSize: 16,
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 2,
    },
    transactionDate: {
      fontSize: 12,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
    },
    transactionAmount: {
      fontSize: 16,
      fontWeight: 'bold',
      color: '#34C759',
    },
    buttonContainer: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 16,
      gap: 12,
    },
    exportButton: {
      flex: 1,
      backgroundColor: '#007AFF',
      padding: 16,
      borderRadius: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    clearButton: {
      flex: 1,
      backgroundColor: '#FF3B30',
      padding: 16,
      borderRadius: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonText: {
      color: '#FFFFFF',
      fontSize: 16,
      fontWeight: '600',
      marginLeft: 8,
    },
    backButton: {
      padding: 8,
      borderRadius: 8,
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderWidth: 1,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    loadingContainer: {
      minHeight: 400,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    loadingText: {
      marginTop: 12,
      fontSize: 16,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
    },
    noDataText: {
      textAlign: 'center',
      fontSize: 16,
      color: '#8E8E93',
      padding: 16,
    },
    syncContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      paddingVertical: 8,
      paddingHorizontal: 16,
    },
    syncText: {
      fontSize: 12,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
      marginRight: 8,
    },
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
    errorContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    errorText: {
      fontSize: 16,
      color: colorScheme === 'dark' ? '#FF453A' : '#FF3B30',
      textAlign: 'center',
      marginTop: 12,
      marginBottom: 20,
    },
    retryButton: {
      backgroundColor: '#007AFF',
      paddingHorizontal: 24,
      paddingVertical: 12,
      borderRadius: 8,
    },
    retryButtonText: {
      color: '#FFFFFF',
      fontSize: 16,
      fontWeight: '600',
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    modalContent: {
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderRadius: 16,
      padding: 24,
      width: '85%',
      maxWidth: 400,
    },
    modalTitle: {
      fontSize: 20,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      textAlign: 'center',
      marginBottom: 20,
    },
    datePickerContainer: {
      marginBottom: 24,
    },
    datePickerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 16,
    },
    datePickerLabel: {
      fontSize: 16,
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      fontWeight: '600',
    },
    datePickerButton: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 8,
      minWidth: 120,
    },
    datePickerButtonText: {
      fontSize: 16,
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginRight: 8,
    },
    modalButtonContainer: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 12,
    },
    modalCancelButton: {
      flex: 1,
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
      padding: 16,
      borderRadius: 12,
      alignItems: 'center',
    },
    modalCancelButtonText: {
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      fontSize: 16,
      fontWeight: '600',
    },
    modalConfirmButton: {
      flex: 1,
      backgroundColor: '#007AFF',
      padding: 16,
      borderRadius: 12,
      alignItems: 'center',
    },
    modalConfirmButtonText: {
      color: '#FFFFFF',
      fontSize: 16,
      fontWeight: '600',
    },
    inExContainer: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      marginBottom: 24,
      paddingHorizontal: 16,
    },
    inExButton: {
      flexDirection: 'column',
      alignItems: 'center',
      paddingVertical: 12,
      paddingHorizontal: 20,
      borderRadius: 12,
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
      borderWidth: 1,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    inExButtonText: {
      fontSize: 12,
      fontWeight: '600',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginTop: 8,
    },
    inExIcon: {
      marginBottom: 8,
    },
  });
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [dataCleared, setDataCleared] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshTime, setLastRefreshTime] = useState<Date | null>(null);
  const [reportData, setReportData] = useState<ReportData>({
    totalSales: 0,
    totalProducts: 0,
    netProfit: 0,
    outOfStockItems: 0,
    averageTransactionValue: 0,
    totalTransactions: 0,
    topSellingProducts: [],
    recentTransactions: [],
  });
  const [selectedPeriod, setSelectedPeriod] = useState('Today');
  const [customStartDate, setCustomStartDate] = useState(new Date());
  const [customEndDate, setCustomEndDate] = useState(new Date());
  const [showCustomDateModal, setShowCustomDateModal] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [datePickerMode, setDatePickerMode] = useState<'start' | 'end'>('start');
  const appState = useRef(AppState.currentState);
  const isMounted = useRef(true);

  const periods = ['Today', 'Week', 'Month', 'Year', 'Custom'];

  // Initialize database and load initial data
  useEffect(() => {
    const initializeDb = async () => {
      try {
        await initDatabase();
        if (isMounted.current) {
          await loadReportData();
        }
      } catch (error) {
        console.error('Database initialization error:', error);
        setError('Failed to initialize database. Please restart the app.');
      }
    };
    initializeDb();

    return () => {
      isMounted.current = false;
    };
  }, []);

  const refreshData = async () => {
    if (isLoading || !isMounted.current) return;

    try {
      setIsLoading(true);
      setError(null);
      
      // Clear cache to force fresh data load
      dataCache.current = {
        transactions: [],
        products: [],
        expenses: [],
        lastUpdate: 0
      };
      
      // Load fresh data from local database
      await loadReportData();
      setLastRefreshTime(new Date());
    } catch (error) {
      console.error('Refresh error:', error);
      setError('Failed to refresh data. Please try again.');
    } finally {
      if (isMounted.current) {
        setIsLoading(false);
      }
    }
  };

  // Handle app state changes
  useEffect(() => {
    const handleAppStateChange = async (nextAppState: AppStateStatus) => {
      if (
        appState.current.match(/inactive|background/) && 
        nextAppState === 'active' &&
        isMounted.current
      ) {
        // Refresh data when app comes to foreground
        refreshData();
      }
      appState.current = nextAppState;
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      subscription.remove();
    };
  }, []);

  const formatRefreshTime = () => {
    if (!lastRefreshTime) return 'Never';
    return formatDate(lastRefreshTime);
  };

  const getDateRangeForPeriod = (period: string): { start: Date; end: Date } => {
    const end = new Date();
    const start = new Date();
    
    switch (period) {
      case 'Today':
        start.setHours(0, 0, 0, 0);
        break;
      case 'Week':
        start.setDate(start.getDate() - 7);
        break;
      case 'Month':
        start.setMonth(start.getMonth() - 1);
        break;
      case 'Year':
        start.setFullYear(start.getFullYear() - 1);
        break;
      case 'Custom':
        return { start: customStartDate, end: customEndDate };
      default:
        start.setHours(0, 0, 0, 0);
    }
    
    return { start, end };
  };

  // Cache for report data
  const dataCache = useRef<{
    transactions: Transaction[];
    products: any[];
    expenses: any[];
    lastUpdate: number;
  }>({
    transactions: [],
    products: [],
    expenses: [],
    lastUpdate: 0
  });

  // Cache timeout in milliseconds (5 minutes)
  const CACHE_TIMEOUT = 5 * 60 * 1000;

  const loadReportData = async () => {
    if (dataCleared) {
      return;
    }

    try {
      setIsLoading(true);
      const { start, end } = getDateRangeForPeriod(selectedPeriod);
      const now = Date.now();

      // Check if cache is valid
      const isCacheValid = (now - dataCache.current.lastUpdate) < CACHE_TIMEOUT;
      let transactions: Transaction[];
      let products: any[];
      let expenses: any[];

      if (isCacheValid) {
        // Use cached data
        transactions = dataCache.current.transactions;
        products = dataCache.current.products;
        expenses = dataCache.current.expenses || [];
      } else {
        // Fetch fresh data
        const [newTransactions, newProducts, newExpenses] = await Promise.all([
          getTransactions(100) as Promise<Transaction[]>,
          getProducts(),
          getExpenses(start.toISOString().split('T')[0], end.toISOString().split('T')[0])
        ]);
        
        // Update cache
        transactions = newTransactions;
        products = newProducts;
        expenses = newExpenses;
        dataCache.current = {
          transactions,
          products,
          expenses,
          lastUpdate: now
        };
      }

      // Filter transactions by date range - do this after cache check
      const filteredTransactions = transactions.filter(t => {
        const transactionDate = new Date(t.created_at);
        return transactionDate >= start && transactionDate <= end;
      });

      // Process data in chunks to avoid blocking UI
      await new Promise(resolve => setTimeout(resolve, 0));

      // Calculate financial metrics
      const totalSales = filteredTransactions.reduce((sum, t) => sum + t.total_amount, 0);
      const totalTransactions = filteredTransactions.length;
      const averageTransactionValue = totalTransactions > 0 ? totalSales / totalTransactions : 0;

      await new Promise(resolve => setTimeout(resolve, 0));

      // Calculate net profit (total sales - total expenses)
      const totalExpenses = expenses.reduce((sum, expense) => sum + (expense.amount || 0), 0);
      const netProfit = totalSales - totalExpenses;

      // Calculate stock status
      const outOfStock = products.filter(p => (p.current_stock ?? 0) === 0).length;

      await new Promise(resolve => setTimeout(resolve, 0));

      // Calculate top selling products with revenue using a more efficient method
      const productSales = filteredTransactions.reduce((sales, transaction) => {
        transaction.items.forEach(item => {
          if (!sales.has(item.product_id)) {
            sales.set(item.product_id, {
              name: item.product_name,
              sales: 0,
              revenue: 0
            });
          }
          const current = sales.get(item.product_id)!;
          current.sales += item.quantity;
          current.revenue += item.quantity * item.unit_price;
        });
        return sales;
      }, new Map<number, { name: string; sales: number; revenue: number; }>());

      await new Promise(resolve => setTimeout(resolve, 0));

      // Convert to array and sort by revenue
      const topProducts = Array.from(productSales.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5);

      // Format transactions for display
      const formattedTransactions = filteredTransactions
        .slice(0, 10)
        .map(t => ({
          type: t.type === 'pos' ? 'POS Sale' : 'Internal Checkout',
          amount: t.total_amount,
          date: formatDate(new Date(t.created_at)),
          items: t.items
        }));

      setReportData({
        totalSales,
        totalProducts: products.length,
        netProfit,
        outOfStockItems: outOfStock,
        averageTransactionValue,
        totalTransactions,
        topSellingProducts: topProducts,
        recentTransactions: formattedTransactions,
      });
    } catch (error) {
      console.error('Error loading report data:', error);
      throw new Error('Failed to load report data');
    } finally {
      setIsLoading(false);
    }
  };

  const formatDate = (date: Date): string => {
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (minutes < 60) {
      return minutes <= 1 ? '1 min ago' : `${minutes} min ago`;
    } else if (hours < 24) {
      return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
    } else {
      return days === 1 ? '1 day ago' : `${days} days ago`;
    }
  };

  const formatCurrency = (amount: number): string => {
    return '₱' + amount.toLocaleString('en-PH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  };

  const handleDateChange = (event: any, selectedDate?: Date) => {
    setShowDatePicker(false);
    if (selectedDate) {
      if (datePickerMode === 'start') {
        setCustomStartDate(selectedDate);
      } else {
        setCustomEndDate(selectedDate);
      }
    }
  };

  const handleExcelExport = async () => {
    try {
      setIsLoading(true);
      
      // Prepare data for Excel export
      const excelData = {
        period: selectedPeriod,
        totalSales: reportData.totalSales,
        totalTransactions: reportData.totalTransactions,
        averageTransactionValue: reportData.averageTransactionValue,
        netProfit: reportData.netProfit,
        outOfStockItems: reportData.outOfStockItems,
        topSellingProducts: reportData.topSellingProducts,
        recentTransactions: reportData.recentTransactions,
      };
      
      // Export data to Excel
      const filePath = await excelExportService.exportToExcel(excelData);
      
      // Share the Excel file
      await excelExportService.shareExcelFile(filePath);
      
      Alert.alert(
        'Export Successful',
        'Report exported as Excel file. You can open it in Excel, Google Sheets, or any spreadsheet application.',
        [{ text: 'OK' }]
      );
    } catch (error) {
      console.error('Excel export failed:', error);
      Alert.alert(
        'Export Failed',
        'Failed to export Excel report. Please try again.',
        [{ text: 'OK' }]
      );
    } finally {
      setIsLoading(false);
    }
  };

  const clearReportData = () => {
    Alert.alert(
      "Delete All Financial Reports",
      "Are you sure you want to permanently delete all financial reports? This action cannot be undone.",
      [
        {
          text: "Cancel",
          style: "cancel"
        },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              setIsLoading(true);
              await deleteAllTransactions();
              setDataCleared(true);
              setReportData({
                totalSales: 0,
                totalProducts: 0,
                netProfit: 0,
                outOfStockItems: 0,
                averageTransactionValue: 0,
                totalTransactions: 0,
                topSellingProducts: [],
                recentTransactions: [],
              });
              Alert.alert("Success", "All financial reports have been permanently deleted.");
            } catch (error) {
              console.error('Error deleting reports:', error);
              Alert.alert("Error", "Failed to delete financial reports. Please try again.");
            } finally {
              setIsLoading(false);
            }
          }
        }
      ]
    );
  };

  if (error) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.errorContainer}>
          <Ionicons name="alert-circle" size={48} color="#FF3B30" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => {
              setError(null);
              refreshData();
            }}
          >
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView style={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View>
              <Text style={styles.title}>Reports & Analytics</Text>
              <Text style={styles.subtitle}>Business insights and performance metrics</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                style={styles.backButton}
                onPress={refreshData}
              >
                <Ionicons 
                  name="refresh-outline" 
                  size={20} 
                  color={colorScheme === 'dark' ? '#FFFFFF' : '#000000'} 
                />
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.backButton}
                onPress={() => router.push('/')}
              >
                <Ionicons name="arrow-back" size={20} color={colorScheme === 'dark' ? '#FFFFFF' : '#000000'} />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Refresh Status */}
        <View style={styles.syncContainer}>
          <Text style={styles.syncText}>Last refreshed: {formatRefreshTime()}</Text>
          <TouchableOpacity 
            style={[styles.syncButton, isLoading && styles.syncButtonActive]}
            onPress={refreshData}
            disabled={isLoading}
          >
            <Ionicons 
              name={isLoading ? "refresh" : "refresh-outline"} 
              size={20} 
              color={isLoading ? '#FFFFFF' : (colorScheme === 'dark' ? '#FFFFFF' : '#000000')}
              style={isLoading ? { transform: [{ rotate: '360deg' }] } : undefined}
            />
          </TouchableOpacity>
        </View>

        {/* Period Selector */}
        <View style={styles.periodSelector}>
          {periods.map((period) => (
            <TouchableOpacity
              key={period}
              style={[
                styles.periodButton,
                selectedPeriod === period && styles.periodButtonActive
              ]}
              onPress={() => {
                if (period === 'Custom') {
                  setShowCustomDateModal(true);
                } else {
                  setSelectedPeriod(period);
                  if (dataCleared) {
                    setDataCleared(false);
                  }
                }
              }}
              disabled={isLoading || !!error}
            >
              <Text style={[
                styles.periodButtonText,
                selectedPeriod === period && styles.periodButtonTextActive
              ]}>
                {period}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#007AFF" />
            <Text style={styles.loadingText}>Loading reports...</Text>
          </View>
        ) : (
          <>
            {/* Statistics Grid */}
            <View style={styles.statsGrid}>
              <View style={styles.statCard}>
                <Text style={styles.statValue}>{formatCurrency(reportData.totalSales)}</Text>
                <Text style={styles.statLabel}>Total Sales ({selectedPeriod})</Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statValue}>{reportData.totalTransactions}</Text>
                <Text style={styles.statLabel}>Total Transactions</Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statValue}>{formatCurrency(reportData.averageTransactionValue)}</Text>
                <Text style={styles.statLabel}>Average Transaction</Text>
              </View>
              <View style={styles.statCard}>
                <Text style={[styles.statValue, { color: reportData.netProfit >= 0 ? '#34C759' : '#FF3B30' }]}>
                  {formatCurrency(reportData.netProfit)}
                </Text>
                <Text style={styles.statLabel}>Net Profit</Text>
              </View>
            </View>

            {/* Income & Expense Button */}
            <View style={styles.inExContainer}>
              <TouchableOpacity
                style={styles.inExButton}
                onPress={() => router.push('/inEx')}
              >
                <Ionicons 
                  name="swap-vertical" 
                  size={24} 
                  color={colorScheme === 'dark' ? '#FFFFFF' : '#000000'} 
                  style={styles.inExIcon} 
                />
                <Text style={styles.inExButtonText}>Income & Expense</Text>
              </TouchableOpacity>
            </View>

            {/* Top Selling Products */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Top Selling Products</Text>
              <View style={styles.reportCard}>
                {reportData.topSellingProducts.length === 0 ? (
                  <Text style={styles.noDataText}>No sales data available for {selectedPeriod}</Text>
                ) : (
                  reportData.topSellingProducts.map((product, index) => (
                    <View key={index} style={styles.topProductItem}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.topProductName}>
                          {index + 1}. {product.name}
                        </Text>
                        <Text style={styles.revenueText}>
                          Revenue: {formatCurrency(product.revenue)}
                        </Text>
                      </View>
                      <Text style={styles.topProductSales}>
                        {product.sales} sold
                      </Text>
                    </View>
                  ))
                )}
              </View>
            </View>

            {/* Recent Transactions */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Recent Transactions</Text>
              <View style={styles.reportCard}>
                {reportData.recentTransactions.length === 0 ? (
                  <Text style={styles.noDataText}>No transactions for {selectedPeriod}</Text>
                ) : (
                  reportData.recentTransactions.map((transaction, index) => (
                    <View key={index} style={styles.transactionItem}>
                      <View style={styles.transactionInfo}>
                        <Text style={styles.transactionType}>{transaction.type}</Text>
                        <Text style={styles.transactionDate}>{transaction.date}</Text>
                      </View>
                      <Text style={styles.transactionAmount}>
                        {formatCurrency(transaction.amount)}
                      </Text>
                    </View>
                  ))
                )}
              </View>
            </View>

            {/* Export Button */}
            <View style={styles.buttonContainer}>
              <TouchableOpacity
                style={styles.exportButton}
                onPress={handleExcelExport}
                disabled={isLoading}
              >
                {isLoading ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <ActivityIndicator size="small" color="#FFFFFF" style={{ marginRight: 8 }} />
                    <Text style={styles.buttonText}>Exporting...</Text>
                  </View>
                ) : (
                  <>
                    <Ionicons name="document-text" size={20} color="#FFFFFF" />
                    <Text style={styles.buttonText}>Export to Excel</Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.clearButton}
                onPress={clearReportData}
              >
                <Ionicons name="trash" size={20} color="#FFFFFF" />
                <Text style={styles.buttonText}>Clear Data</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        {/* Custom Date Picker Modal */}
        <Modal
          visible={showCustomDateModal}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setShowCustomDateModal(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Select Custom Date Range</Text>
              
              <View style={styles.datePickerContainer}>
                <View style={styles.datePickerRow}>
                  <Text style={styles.datePickerLabel}>Start Date:</Text>
                  <TouchableOpacity
                    style={styles.datePickerButton}
                    onPress={() => {
                      setDatePickerMode('start');
                      setShowDatePicker(true);
                    }}
                  >
                    <Text style={styles.datePickerButtonText}>
                      {customStartDate.toLocaleDateString()}
                    </Text>
                    <Ionicons name="calendar" size={20} color="#007AFF" />
                  </TouchableOpacity>
                </View>
                
                <View style={styles.datePickerRow}>
                  <Text style={styles.datePickerLabel}>End Date:</Text>
                  <TouchableOpacity
                    style={styles.datePickerButton}
                    onPress={() => {
                      setDatePickerMode('end');
                      setShowDatePicker(true);
                    }}
                  >
                    <Text style={styles.datePickerButtonText}>
                      {customEndDate.toLocaleDateString()}
                    </Text>
                    <Ionicons name="calendar" size={20} color="#007AFF" />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.modalButtonContainer}>
                <TouchableOpacity
                  style={styles.modalCancelButton}
                  onPress={() => setShowCustomDateModal(false)}
                >
                  <Text style={styles.modalCancelButtonText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.modalConfirmButton}
                  onPress={() => {
                    setSelectedPeriod('Custom');
                    setShowCustomDateModal(false);
                    if (dataCleared) {
                      setDataCleared(false);
                    }
                  }}
                >
                  <Text style={styles.modalConfirmButtonText}>Apply</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* Date Picker */}
        {showDatePicker && (
          <DateTimePicker
            value={datePickerMode === 'start' ? customStartDate : customEndDate}
            mode="date"
            display="default"
            onChange={handleDateChange}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}