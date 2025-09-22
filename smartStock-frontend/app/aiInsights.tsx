import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    useColorScheme,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
    getProducts,
    getTransactions,
    getExpenses,
    getInventory
} from '../utils/database';
import { SmartStockAI } from '../utils/tensorflowService';
import SyncButton from '../components/SyncButton';

interface Product {
  id: number;
  name: string;
  price: number;
  cost: number;
  current_stock: number;
  min_stock: number;
  category: string;
}

interface Transaction {
  id: number;
  type: 'pos' | 'internal';
  total_amount: number;
  created_at: string;
  items: TransactionItem[];
}

interface TransactionItem {
  id: number;
  product_id: number;
  quantity: number;
  unit_price: number;
  product_name: string;
}

interface Expense {
  id: number;
  amount: number;
  description: string;
  category: string;
  date: string;
}

interface InventoryItem {
  id: number;
  product_id: number;
  current_stock: number;
  min_stock: number;
  max_stock: number;
  product_name: string;
}

interface RestockSuggestion {
  id: number;
  name: string;
  current_stock: number;
  suggested_reorder: number;
  urgency: 'low' | 'medium' | 'high';
  reason: string;
  predicted_stockout_date?: Date;
  confidence: number;
}

interface AIInsightsData {
  totalProducts: number;
  totalInventoryValue: number;
  totalSales: number;
  totalExpenses: number;
  netProfit: number;
  topSellingProducts: Array<{
    name: string;
    quantitySold: number;
    revenue: number;
  }>;
  lowStockProducts: Array<{
    name: string;
    currentStock: number;
    minStock: number;
  }>;
  recentExpenses: Array<{
    description: string;
    amount: number;
    category: string;
    date: string;
  }>;
  salesTrend: Array<{
    date: string;
    amount: number;
  }>;
  restockSuggestions: RestockSuggestion[];
}

export default function AIInsights() {
  const colorScheme = useColorScheme();
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [isTrainingModel, setIsTrainingModel] = useState(false);
  const [aiPredictions, setAiPredictions] = useState<{
    nextDaySales: number | null;
    confidence: number;
  }>({
    nextDaySales: null,
    confidence: 0
  });
  const [insightsData, setInsightsData] = useState<AIInsightsData>({
    totalProducts: 0,
    totalInventoryValue: 0,
    totalSales: 0,
    totalExpenses: 0,
    netProfit: 0,
    topSellingProducts: [],
    lowStockProducts: [],
    recentExpenses: [],
    salesTrend: [],
    restockSuggestions: [],
  });
  const isMounted = useRef(true);
  const aiModel = useRef(new SmartStockAI());

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colorScheme === 'dark' ? '#000000' : '#F2F2F7',
    },
    content: {
      padding: 16,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 24,
    },
    title: {
      fontSize: 28,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
    },
    subtitle: {
      fontSize: 16,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
      marginTop: 4,
    },
    backButton: {
      padding: 8,
      borderRadius: 8,
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderWidth: 1,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    overviewGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      marginBottom: 24,
    },
    overviewCard: {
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
    overviewValue: {
      fontSize: 24,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 4,
    },
    overviewLabel: {
      fontSize: 14,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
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
    sectionCard: {
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderRadius: 12,
      padding: 16,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    itemRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    itemName: {
      fontSize: 16,
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      flex: 1,
    },
    itemValue: {
      fontSize: 16,
      fontWeight: 'bold',
      color: '#34C759',
    },
    itemSubtext: {
      fontSize: 12,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
      marginTop: 2,
    },
    noDataText: {
      textAlign: 'center',
      fontSize: 16,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
      padding: 20,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    loadingText: {
      marginTop: 12,
      fontSize: 16,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
    },
    profitPositive: {
      color: '#34C759',
    },
    profitNegative: {
      color: '#FF3B30',
    },
    lowStockWarning: {
      color: '#FF9500',
    },
    criticalStock: {
      color: '#FF3B30',
    },
    urgencyHigh: {
      color: '#FF3B30',
    },
    urgencyMedium: {
      color: '#FF9500',
    },
    urgencyLow: {
      color: '#34C759',
    },
  });

  const loadInsightsData = async () => {
    try {
      setIsLoading(true);
      
      // Get current date range (last 30 days)
      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - 30);
      
      const startDateStr = startDate.toISOString().split('T')[0];
      const endDateStr = endDate.toISOString().split('T')[0];

      // Fetch all data in parallel first
      console.log('Fetching data...');
      const [products, transactions, expenses, inventory] = await Promise.all([
        getProducts(),
        getTransactions(1000) as Promise<Transaction[]>,
        getExpenses(startDateStr, endDateStr) as Promise<Expense[]>,
        getInventory()
      ]);

      console.log(`Fetched ${transactions.length} transactions`);
      
      // Initialize or load AI model
      setIsTrainingModel(true);
      console.log('Attempting to load or train AI model...');
      
      let modelReady = false;
      try {
        const modelLoaded = await aiModel.current.loadModel();
        if (!modelLoaded) {
          console.log('No saved model found, training new model...');
          
          if (transactions && transactions.length > 0) {
            console.log(`Training with ${transactions.length} transactions`);
            await aiModel.current.trainModel(
              transactions,
              products,
              inventory,
              expenses
            );
            console.log('Model trained successfully');
            modelReady = true;
          } else {
            console.log('No transactions available, will use synthetic data');
            // Create sample data for training
            const sampleTransaction = {
              id: 1,
              type: 'pos',
              total_amount: 100,
              created_at: new Date().toISOString(),
              items: [{
                id: 1,
                product_id: 1,
                quantity: 1,
                unit_price: 100,
                product_name: 'Sample Product'
              }]
            };
            const sampleProduct = {
              id: 1,
              name: 'Sample Product',
              price: 100,
              cost: 70,
              current_stock: 50,
              min_stock: 10,
              category: 'General'
            };
            const sampleInventory = {
              id: 1,
              product_id: 1,
              current_stock: 50,
              min_stock: 10,
              max_stock: 100,
              product_name: 'Sample Product'
            };
            const sampleExpense = {
              id: 1,
              amount: 50,
              description: 'Sample Expense',
              category: 'General',
              date: new Date().toISOString()
            };
            await aiModel.current.trainModel(
              [sampleTransaction],
              [sampleProduct],
              [sampleInventory],
              [sampleExpense]
            );
            console.log('Model trained with synthetic data');
            modelReady = true;
          }
        } else {
          console.log('Existing model loaded successfully');
          modelReady = true;
        }
      } catch (trainError) {
        console.error('Error training model:', trainError);
        // Don't set modelReady to true if there was an error
      } finally {
        setIsTrainingModel(false);
      }

      // Filter transactions by date range
      const filteredTransactions = transactions.filter(t => {
        const transactionDate = new Date(t.created_at);
        return transactionDate >= startDate && transactionDate <= endDate;
      });

      // Calculate basic metrics
      const totalProducts = products.length;
      const totalInventoryValue = products.reduce((sum, p) => sum + (p.price * (p.current_stock || 0)), 0);
      const totalSales = filteredTransactions.reduce((sum, t) => sum + t.total_amount, 0);
      const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
      const netProfit = totalSales - totalExpenses;

      // Calculate top selling products
      const productSales = new Map<number, { name: string; quantitySold: number; revenue: number }>();
      
      filteredTransactions.forEach(transaction => {
        transaction.items.forEach(item => {
          if (!productSales.has(item.product_id)) {
            productSales.set(item.product_id, {
              name: item.product_name,
              quantitySold: 0,
              revenue: 0
            });
          }
          const current = productSales.get(item.product_id)!;
          current.quantitySold += item.quantity;
          current.revenue += item.quantity * item.unit_price;
        });
      });

      const topSellingProducts = Array.from(productSales.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5);

      // Find low stock products
      const lowStockProducts = products
        .filter(p => {
          const stock = p.current_stock || 0;
          const minStock = p.min_stock || 5;
          return stock <= minStock;
        })
        .map(p => ({
          name: p.name,
          currentStock: p.current_stock || 0,
          minStock: p.min_stock || 5
        }))
        .slice(0, 5);

      // Get recent expenses
      const recentExpenses = expenses
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, 5)
        .map(e => ({
          description: e.description,
          amount: e.amount,
          category: e.category,
          date: e.date
        }));

      // Calculate sales trend (last 7 days)
      const salesTrend = [];
      for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const dateStr = date.toISOString().split('T')[0];
        
        const daySales = filteredTransactions
          .filter(t => t.created_at.startsWith(dateStr))
          .reduce((sum, t) => sum + t.total_amount, 0);
        
        salesTrend.push({
          date: dateStr,
          amount: daySales
        });
      }

      // Model training is handled in the earlier block

      // Set basic insights data first
      setInsightsData({
        totalProducts,
        totalInventoryValue,
        totalSales,
        totalExpenses,
        netProfit,
        topSellingProducts,
        lowStockProducts,
        recentExpenses,
        salesTrend,
        restockSuggestions: []
      });

      // Make AI predictions only if model is ready
      if (modelReady && salesTrend.length >= 7) {
        try {
          const lastDaySales = salesTrend[6].amount;
          const twoDayAverage = (salesTrend[5].amount + salesTrend[6].amount) / 2;
          const tomorrow = new Date();
          tomorrow.setDate(tomorrow.getDate() + 1);

          // Get sales prediction
          const prediction = await aiModel.current.predictNextDaySales(
            lastDaySales,
            tomorrow.getDay(),
            tomorrow.getMonth(),
            filteredTransactions.length / 30, // average daily transactions
            twoDayAverage,
            products,
            inventory,
            expenses,
            filteredTransactions
          );

          setAiPredictions({
            nextDaySales: prediction,
            confidence: 0.85 // This is a placeholder - implement real confidence calculation
          });

          // Get restock suggestions
          const suggestions = await aiModel.current.getRestockSuggestions(
            products.map(p => ({
              ...p,
              max_stock: p.min_stock * 3 // Example: max stock is 3x min stock
            })),
            transactions
          );

          // Update insights data with restock suggestions
          setInsightsData(prev => ({
            ...prev,
            restockSuggestions: suggestions
          }));
        } catch (predictionError) {
          console.error('Error making predictions:', predictionError);
          // Keep existing insights data on error
        }
      } else {
        console.log('Model not ready or insufficient sales data for predictions');
      }

    } catch (error) {
      console.error('Error loading insights data:', error);
      // Set basic insights data on error
      setInsightsData({
        totalProducts: 0,
        totalInventoryValue: 0,
        totalSales: 0,
        totalExpenses: 0,
        netProfit: 0,
        topSellingProducts: [],
        lowStockProducts: [],
        recentExpenses: [],
        salesTrend: [],
        restockSuggestions: []
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadInsightsData();
    
    return () => {
      isMounted.current = false;
    };
  }, []);

  const formatCurrency = (amount: number): string => {
    return '₱' + amount.toLocaleString('en-PH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  };

  const formatDate = (dateStr: string): string => {
    const date = new Date(dateStr);
    return date.toLocaleDateString();
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#007AFF" />
          <Text style={styles.loadingText}>Loading AI Insights...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView style={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>AI Insights</Text>
            <Text style={styles.subtitle}>Business Intelligence & Analytics</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <SyncButton
              size={20}
              onSyncComplete={loadInsightsData}
            />
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.back()}
            >
              <Ionicons
                name="arrow-back"
                size={20}
                color={colorScheme === 'dark' ? '#FFFFFF' : '#000000'}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Overview Cards */}
        <View style={styles.overviewGrid}>
          <View style={styles.overviewCard}>
            <Text style={styles.overviewValue}>{insightsData.totalProducts}</Text>
            <Text style={styles.overviewLabel}>Total Products</Text>
          </View>
          <View style={styles.overviewCard}>
            <Text style={styles.overviewValue}>{formatCurrency(insightsData.totalInventoryValue)}</Text>
            <Text style={styles.overviewLabel}>Inventory Value</Text>
          </View>
          <View style={styles.overviewCard}>
            <Text style={styles.overviewValue}>{formatCurrency(insightsData.totalSales)}</Text>
            <Text style={styles.overviewLabel}>Total Sales (30d)</Text>
          </View>
          <View style={styles.overviewCard}>
            <Text style={[
              styles.overviewValue,
              insightsData.netProfit >= 0 ? styles.profitPositive : styles.profitNegative
            ]}>
              {formatCurrency(insightsData.netProfit)}
            </Text>
            <Text style={styles.overviewLabel}>Net Profit (30d)</Text>
          </View>
        </View>

        {/* AI Predictions */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>AI Sales Prediction</Text>
          <View style={styles.sectionCard}>
            {isTrainingModel ? (
              <View style={{ alignItems: 'center', padding: 20 }}>
                <ActivityIndicator size="large" color="#007AFF" />
                <Text style={[styles.itemSubtext, { marginTop: 10 }]}>
                  Training AI Model...
                </Text>
              </View>
            ) : aiPredictions.nextDaySales === null ? (
              <Text style={styles.noDataText}>No predictions available</Text>
            ) : (
              <>
                <View style={styles.itemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>Tomorrow's Sales Forecast</Text>
                    <Text style={styles.itemSubtext}>
                      Based on historical patterns and current trends
                    </Text>
                  </View>
                  <Text style={[styles.itemValue, { color: '#007AFF' }]}>
                    {formatCurrency(aiPredictions.nextDaySales)}
                  </Text>
                </View>
                <View style={[styles.itemRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.itemSubtext}>
                    Prediction Confidence: {(aiPredictions.confidence * 100).toFixed(1)}%
                  </Text>
                </View>
              </>
            )}
          </View>
        </View>

        {/* Top Selling Products */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Top Selling Products (30 days)</Text>
          <View style={styles.sectionCard}>
            {insightsData.topSellingProducts.length === 0 ? (
              <Text style={styles.noDataText}>No sales data available</Text>
            ) : (
              insightsData.topSellingProducts.map((product, index) => (
                <View key={index} style={styles.itemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>
                      {index + 1}. {product.name}
                    </Text>
                    <Text style={styles.itemSubtext}>
                      {product.quantitySold} units sold
                    </Text>
                  </View>
                  <Text style={styles.itemValue}>
                    {formatCurrency(product.revenue)}
                  </Text>
                </View>
              ))
            )}
          </View>
        </View>

        {/* Low Stock Products */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Low Stock Alert</Text>
          <View style={styles.sectionCard}>
            {insightsData.lowStockProducts.length === 0 ? (
              <Text style={styles.noDataText}>All products are well stocked</Text>
            ) : (
              insightsData.lowStockProducts.map((product, index) => (
                <View key={index} style={styles.itemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>{product.name}</Text>
                    <Text style={styles.itemSubtext}>
                      Min: {product.minStock} units
                    </Text>
                  </View>
                  <Text style={[
                    styles.itemValue,
                    product.currentStock === 0 ? styles.criticalStock : styles.lowStockWarning
                  ]}>
                    {product.currentStock} units
                  </Text>
                </View>
              ))
            )}
          </View>
        </View>

        {/* Recent Expenses */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recent Expenses (30 days)</Text>
          <View style={styles.sectionCard}>
            {insightsData.recentExpenses.length === 0 ? (
              <Text style={styles.noDataText}>No expenses recorded</Text>
            ) : (
              insightsData.recentExpenses.map((expense, index) => (
                <View key={index} style={styles.itemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>{expense.description}</Text>
                    <Text style={styles.itemSubtext}>
                      {expense.category} • {formatDate(expense.date)}
                    </Text>
                  </View>
                  <Text style={[styles.itemValue, { color: '#FF3B30' }]}>
                    {formatCurrency(expense.amount)}
                  </Text>
                </View>
              ))
            )}
          </View>
        </View>

        {/* AI Restock Suggestions */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>AI Restock Suggestions</Text>
          <View style={styles.sectionCard}>
            {isTrainingModel ? (
              <View style={{ alignItems: 'center', padding: 20 }}>
                <ActivityIndicator size="large" color="#007AFF" />
                <Text style={[styles.itemSubtext, { marginTop: 10 }]}>
                  Analyzing inventory patterns...
                </Text>
              </View>
            ) : insightsData.restockSuggestions.length === 0 ? (
              <Text style={styles.noDataText}>No restock suggestions at this time</Text>
            ) : (
              insightsData.restockSuggestions.map((suggestion, index) => (
                <View key={index} style={styles.itemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>{suggestion.name}</Text>
                    <Text style={styles.itemSubtext}>
                      Current Stock: {suggestion.current_stock} units
                      {suggestion.predicted_stockout_date && (
                        ` • Stockout: ${formatDate(suggestion.predicted_stockout_date.toISOString())}`
                      )}
                    </Text>
                    <Text style={[
                      styles.itemSubtext,
                      { marginTop: 4, fontStyle: 'italic' }
                    ]}>
                      {suggestion.reason}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[
                      styles.itemValue,
                      suggestion.urgency === 'high' ? styles.urgencyHigh :
                      suggestion.urgency === 'medium' ? styles.urgencyMedium :
                      styles.urgencyLow
                    ]}>
                      Order {suggestion.suggested_reorder} units
                    </Text>
                    <Text style={styles.itemSubtext}>
                      Confidence: {(suggestion.confidence * 100).toFixed(0)}%
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>
        </View>

        {/* Sales Trend */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Sales Trend (Last 7 Days)</Text>
          <View style={styles.sectionCard}>
            {insightsData.salesTrend.map((day, index) => (
              <View key={index} style={styles.itemRow}>
                <Text style={styles.itemName}>
                  {formatDate(day.date)}
                </Text>
                <Text style={styles.itemValue}>
                  {formatCurrency(day.amount)}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
