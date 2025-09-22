import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
    Alert,
    Modal,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    useColorScheme,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { addExpense, deleteExpense, getExpenses, getTransactions } from '../utils/database';
import SyncButton from '../components/SyncButton';

interface Transaction {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  description: string;
  category: string;
  date: string;
}

interface SalesTransaction {
  id: number;
  type: 'pos' | 'internal';
  total_amount: number;
  created_at: string;
}

interface ExpenseTransaction {
  id: number;
  amount: number;
  description: string;
  category: string;
  date: string;
  created_at: string;
}

export default function InEx() {
  const colorScheme = useColorScheme();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'income' | 'expense'>('expense');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [selectedPeriod, setSelectedPeriod] = useState('Today');
  const [customStartDate, setCustomStartDate] = useState(new Date());
  const [customEndDate, setCustomEndDate] = useState(new Date());
  const [showCustomDateModal, setShowCustomDateModal] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [datePickerMode, setDatePickerMode] = useState<'start' | 'end'>('start');
  const [displayedTransactions, setDisplayedTransactions] = useState<Transaction[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMoreTransactions, setHasMoreTransactions] = useState(true);

  const incomeCategories = [
    'Sales Revenue',
    'Investment',
    'Commission',
    'Other Income',
  ];

  const periods = ['Today', 'Week', 'Month', 'Year', 'Custom'];
  const ITEMS_PER_PAGE = 10;

  const expenseCategories = [
    'Utilities',
    'Rent',
    'Supplies',
    'Marketing',
    'Salaries',
    'Other Expenses',
  ];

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
    backButton: {
      padding: 8,
      borderRadius: 8,
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderWidth: 1,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    tabContainer: {
      flexDirection: 'row',
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderRadius: 12,
      padding: 4,
      marginBottom: 24,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    tab: {
      flex: 1,
      paddingVertical: 12,
      paddingHorizontal: 16,
      borderRadius: 8,
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'center',
    },
    tabActive: {
      backgroundColor: activeTab === 'income' ? '#34C759' : '#FF3B30',
    },
    tabText: {
      fontSize: 16,
      fontWeight: '600',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginLeft: 8,
    },
    tabTextActive: {
      color: '#FFFFFF',
    },
    formContainer: {
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderRadius: 12,
      padding: 20,
      marginBottom: 24,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    formTitle: {
      fontSize: 20,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 16,
    },
    inputContainer: {
      marginBottom: 16,
    },
    inputLabel: {
      fontSize: 16,
      fontWeight: '600',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 8,
    },
    input: {
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
      borderRadius: 8,
      padding: 12,
      fontSize: 16,
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      borderWidth: 1,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    categoryContainer: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 8,
    },
    categoryButton: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 16,
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
      borderWidth: 1,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    categoryButtonActive: {
      backgroundColor: activeTab === 'income' ? '#34C759' : '#FF3B30',
      borderColor: activeTab === 'income' ? '#34C759' : '#FF3B30',
    },
    categoryButtonText: {
      fontSize: 14,
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
    },
    categoryButtonTextActive: {
      color: '#FFFFFF',
    },
    addButton: {
      backgroundColor: activeTab === 'income' ? '#34C759' : '#FF3B30',
      paddingVertical: 16,
      borderRadius: 12,
      alignItems: 'center',
      marginTop: 16,
    },
    addButtonText: {
      color: '#FFFFFF',
      fontSize: 18,
      fontWeight: 'bold',
    },
    transactionsContainer: {
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderRadius: 12,
      padding: 20,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    transactionsTitle: {
      fontSize: 20,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 16,
    },
    transactionItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    transactionInfo: {
      flex: 1,
    },
    transactionDescription: {
      fontSize: 16,
      fontWeight: '500',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 4,
    },
    transactionCategory: {
      fontSize: 14,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
    },
    transactionAmount: {
      fontSize: 18,
      fontWeight: 'bold',
      color: activeTab === 'income' ? '#34C759' : '#FF3B30',
    },
    transactionActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    deleteButton: {
      padding: 8,
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    noTransactions: {
      textAlign: 'center',
      fontSize: 16,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
      padding: 20,
    },
    profitContainer: {
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderRadius: 12,
      padding: 20,
      marginBottom: 24,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    profitTitle: {
      fontSize: 20,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 16,
      textAlign: 'center',
    },
    profitGrid: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 16,
    },
    profitCard: {
      flex: 1,
      alignItems: 'center',
      padding: 16,
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
      borderRadius: 8,
      marginHorizontal: 4,
    },
    profitLabel: {
      fontSize: 14,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
      marginBottom: 8,
      textAlign: 'center',
    },
    profitAmountIncome: {
      fontSize: 20,
      fontWeight: 'bold',
      color: '#34C759',
      textAlign: 'center',
    },
    profitAmountExpense: {
      fontSize: 20,
      fontWeight: 'bold',
      color: '#FF3B30',
      textAlign: 'center',
    },
    netProfitContainer: {
      alignItems: 'center',
      padding: 16,
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
      borderRadius: 8,
      borderWidth: 2,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    netProfitLabel: {
      fontSize: 16,
      fontWeight: '600',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 8,
      textAlign: 'center',
    },
    netProfitAmount: {
      fontSize: 24,
      fontWeight: 'bold',
      textAlign: 'center',
    },
    periodSelector: {
      flexDirection: 'row',
      marginBottom: 24,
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
     loadMoreButton: {
       backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
       paddingVertical: 12,
       paddingHorizontal: 20,
       borderRadius: 8,
       alignItems: 'center',
       marginTop: 16,
       borderWidth: 1,
       borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
     },
     loadMoreButtonText: {
       color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
       fontSize: 16,
       fontWeight: '600',
     },
     loadingText: {
       textAlign: 'center',
       fontSize: 14,
       color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
       padding: 16,
     },
  });

  // Load sales data and convert to income transactions
  const loadSalesData = async () => {
    try {
      const salesTransactions = await getTransactions(1000) as SalesTransaction[];
      const { start, end } = getDateRangeForPeriod(selectedPeriod);
      
      // Filter sales by date range
      const filteredSales = salesTransactions.filter(sale => {
        const saleDate = new Date(sale.created_at);
        return saleDate >= start && saleDate <= end;
      });

      // Convert sales to income transactions
      const salesIncomeTransactions: Transaction[] = filteredSales.map(sale => ({
        id: `sales_${sale.id}`,
        type: 'income',
        amount: sale.total_amount,
        description: `${sale.type === 'pos' ? 'POS Sale' : 'Internal Checkout'} #${sale.id}`,
        category: 'Sales Revenue',
        date: new Date(sale.created_at).toLocaleDateString(),
      }));

      // Get expenses from database
      const expenseTransactions = await getExpenses(
        start.toISOString().split('T')[0],
        end.toISOString().split('T')[0]
      ) as ExpenseTransaction[];

      console.log('Loaded expenses:', expenseTransactions);

      // Convert expenses to transaction format
      const expenseTransactionsFormatted: Transaction[] = expenseTransactions.map(expense => ({
        id: `expense_${expense.id}`,
        type: 'expense',
        amount: expense.amount,
        description: expense.description,
        category: expense.category,
        date: expense.date,
      }));

      // Combine sales income with expense transactions
      const allTransactions = [...salesIncomeTransactions, ...expenseTransactionsFormatted];
      setTransactions(allTransactions);
      
      // Reset pagination when data changes
      setCurrentPage(1);
      setDisplayedTransactions(allTransactions.slice(0, ITEMS_PER_PAGE));
      setHasMoreTransactions(allTransactions.length > ITEMS_PER_PAGE);
    } catch (error) {
      console.error('Error loading sales data:', error);
    }
  };

  // Get date range for selected period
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

  // Handle date change for custom date picker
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

  // Load sales data when component mounts or period changes
  useEffect(() => {
    loadSalesData();
  }, [selectedPeriod, customStartDate, customEndDate]);

  // Load more transactions
  const loadMoreTransactions = () => {
    if (isLoadingMore || !hasMoreTransactions) return;
    
    setIsLoadingMore(true);
    
    setTimeout(() => {
      const filteredTransactions = transactions.filter(t => t.type === activeTab);
      const nextPage = currentPage + 1;
      const startIndex = (nextPage - 1) * ITEMS_PER_PAGE;
      const endIndex = startIndex + ITEMS_PER_PAGE;
      const newTransactions = filteredTransactions.slice(startIndex, endIndex);
      
      setDisplayedTransactions(prev => [...prev, ...newTransactions]);
      setCurrentPage(nextPage);
      setHasMoreTransactions(endIndex < filteredTransactions.length);
      setIsLoadingMore(false);
    }, 500); // Simulate loading delay
  };

  const handleAddTransaction = async () => {
    if (!amount || !description || !category) {
      Alert.alert('Error', 'Please fill in all fields.');
      return;
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      Alert.alert('Error', 'Please enter a valid amount.');
      return;
    }

    try {
      console.log('Adding expense:', { amount: numAmount, description, category });
      
      // Save expense to database
      const expenseId = await addExpense({
        amount: numAmount,
        description,
        category,
        date: new Date().toISOString().split('T')[0],
      });

      console.log('Expense saved with ID:', expenseId);

      const newTransaction: Transaction = {
        id: `expense_${expenseId}`,
        type: 'expense',
        amount: numAmount,
        description,
        category,
        date: new Date().toISOString().split('T')[0],
      };

      setTransactions(prev => [newTransaction, ...prev]);
      
      // Update displayed transactions if we're on the expense tab
      if (activeTab === 'expense') {
        setDisplayedTransactions(prev => [newTransaction, ...prev.slice(0, ITEMS_PER_PAGE - 1)]);
      }
      
      setAmount('');
      setDescription('');
      setCategory('');
      
      Alert.alert('Success', 'Expense added successfully!');
    } catch (error) {
      console.error('Error adding expense:', error);
      Alert.alert('Error', `Failed to save expense: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const filteredTransactions = transactions.filter(t => t.type === activeTab);
  const totalAmount = filteredTransactions.reduce((sum, t) => sum + t.amount, 0);
  
  // Update displayed transactions when tab changes
  useEffect(() => {
    const filtered = transactions.filter(t => t.type === activeTab);
    setDisplayedTransactions(filtered.slice(0, ITEMS_PER_PAGE));
    setCurrentPage(1);
    setHasMoreTransactions(filtered.length > ITEMS_PER_PAGE);
  }, [activeTab, transactions]);
  
  // Calculate profit (income - expenses)
  const totalIncome = transactions.filter(t => t.type === 'income').reduce((sum, t) => sum + t.amount, 0);
  const totalExpenses = transactions.filter(t => t.type === 'expense').reduce((sum, t) => sum + t.amount, 0);
  const netProfit = totalIncome - totalExpenses;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView style={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Income & Expenses</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <SyncButton
              size={20}
              onSyncComplete={loadSalesData}
            />
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.back()}
            >
              <Ionicons
                name="arrow-back"
                size={24}
                color={colorScheme === 'dark' ? '#FFFFFF' : '#000000'}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Profit Summary */}
        <View style={styles.profitContainer}>
          <Text style={styles.profitTitle}>Financial Summary</Text>
          <View style={styles.profitGrid}>
            <View style={styles.profitCard}>
              <Text style={styles.profitLabel}>Total Income</Text>
              <Text style={styles.profitAmountIncome}>₱{totalIncome.toFixed(2)}</Text>
            </View>
            <View style={styles.profitCard}>
              <Text style={styles.profitLabel}>Total Expenses</Text>
              <Text style={styles.profitAmountExpense}>₱{totalExpenses.toFixed(2)}</Text>
            </View>
          </View>
          <View style={styles.netProfitContainer}>
            <Text style={styles.netProfitLabel}>Net Profit</Text>
            <Text style={[
              styles.netProfitAmount,
              { color: netProfit >= 0 ? '#34C759' : '#FF3B30' }
            ]}>
              ₱{netProfit.toFixed(2)}
            </Text>
          </View>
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
                }
              }}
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

        {/* Tab Selector */}
        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'income' && styles.tabActive]}
            onPress={() => setActiveTab('income')}
          >
            <Ionicons
              name="trending-up"
              size={20}
              color={activeTab === 'income' ? '#FFFFFF' : '#34C759'}
            />
            <Text style={[styles.tabText, activeTab === 'income' && styles.tabTextActive]}>
              Income (Auto)
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'expense' && styles.tabActive]}
            onPress={() => setActiveTab('expense')}
          >
            <Ionicons
              name="trending-down"
              size={20}
              color={activeTab === 'expense' ? '#FFFFFF' : '#FF3B30'}
            />
            <Text style={[styles.tabText, activeTab === 'expense' && styles.tabTextActive]}>
              Expense
            </Text>
          </TouchableOpacity>
        </View>

        {/* Add Transaction Form - Only for Expenses */}
        {activeTab === 'expense' && (
          <View style={styles.formContainer}>
            <Text style={styles.formTitle}>
              Add Expense
            </Text>
            
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Amount (₱)</Text>
              <TextInput
                style={styles.input}
                value={amount}
                onChangeText={setAmount}
                placeholder="0.00"
                placeholderTextColor={colorScheme === 'dark' ? '#8E8E93' : '#6C6C70'}
                keyboardType="decimal-pad"
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Description</Text>
              <TextInput
                style={styles.input}
                value={description}
                onChangeText={setDescription}
                placeholder="Enter description"
                placeholderTextColor={colorScheme === 'dark' ? '#8E8E93' : '#6C6C70'}
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Category</Text>
              <View style={styles.categoryContainer}>
                {expenseCategories.map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    style={[
                      styles.categoryButton,
                      category === cat && styles.categoryButtonActive
                    ]}
                    onPress={() => setCategory(cat)}
                  >
                    <Text style={[
                      styles.categoryButtonText,
                      category === cat && styles.categoryButtonTextActive
                    ]}>
                      {cat}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <TouchableOpacity
              style={styles.addButton}
              onPress={handleAddTransaction}
            >
              <Text style={styles.addButtonText}>
                Add Expense
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Transactions List */}
        <View style={styles.transactionsContainer}>
          <Text style={styles.transactionsTitle}>
            {activeTab === 'income' ? 'Income (Auto-Generated)' : 'Expense'} History
            {totalAmount > 0 && ` - Total: ₱${totalAmount.toFixed(2)}`}
          </Text>
          
          {displayedTransactions.length === 0 ? (
            <Text style={styles.noTransactions}>
              {activeTab === 'income' 
                ? 'No sales transactions found for this period' 
                : 'No expense transactions yet'
              }
            </Text>
          ) : (
            <>
              {displayedTransactions.map((transaction) => (
                <View key={transaction.id} style={styles.transactionItem}>
                  <View style={styles.transactionInfo}>
                    <Text style={styles.transactionDescription}>
                      {transaction.description}
                    </Text>
                    <Text style={styles.transactionCategory}>
                      {transaction.category} • {transaction.date}
                    </Text>
                  </View>
                  <View style={styles.transactionActions}>
                    <Text style={styles.transactionAmount}>
                      ₱{transaction.amount.toFixed(2)}
                    </Text>
                    {activeTab === 'expense' && (
                      <TouchableOpacity
                        onPress={() => {
                          Alert.alert(
                            'Delete Expense',
                            'Are you sure you want to delete this expense?',
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Delete',
                                style: 'destructive',
                                onPress: async () => {
                                  try {
                                    const expenseId = parseInt(transaction.id.split('_')[1]);
                                    await deleteExpense(expenseId);
                                    
                                    // Remove from local state
                                    setTransactions(prev => prev.filter(t => t.id !== transaction.id));
                                    setDisplayedTransactions(prev => prev.filter(t => t.id !== transaction.id));
                                    
                                    Alert.alert('Success', 'Expense deleted successfully!');
                                  } catch (error) {
                                    console.error('Error deleting expense:', error);
                                    Alert.alert('Error', 'Failed to delete expense. Please try again.');
                                  }
                                }
                              }
                            ]
                          );
                        }}
                        style={styles.deleteButton}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={20}
                          color="#FF3B30"
                        />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              ))}
              
              {/* Load More Button */}
              {hasMoreTransactions && (
                <TouchableOpacity
                  style={styles.loadMoreButton}
                  onPress={loadMoreTransactions}
                  disabled={isLoadingMore}
                >
                  <Text style={styles.loadMoreButtonText}>
                    {isLoadingMore ? 'Loading...' : `Load More (${displayedTransactions.length}/${filteredTransactions.length})`}
                  </Text>
                </TouchableOpacity>
              )}
              
              {/* Loading Indicator */}
              {isLoadingMore && (
                <Text style={styles.loadingText}>Loading more transactions...</Text>
              )}
            </>
          )}
        </View>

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
