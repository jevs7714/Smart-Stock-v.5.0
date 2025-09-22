import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Animated,
    Dimensions,
    Modal,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    TouchableWithoutFeedback,
    useColorScheme,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Product } from '../utils/database';
import { addTransaction, getProducts, updateProductStock } from '../utils/database';

type CartItem = Product & { quantity: number; originalStock: number };

export default function Checkout() {
  const colorScheme = useColorScheme();

  const [showPOS, setShowPOS] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showBrowseModal, setShowBrowseModal] = useState(false);
  const [modalAnimation] = useState(new Animated.Value(0));
  const [isSearchModalVisible, setIsSearchModalVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchAnimation] = useState(new Animated.Value(0));
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [receivedCash, setReceivedCash] = useState('');
  const [paymentAnimation] = useState(new Animated.Value(0));

  const posFeatures = [
    'Customer payment processing',
    'Receipt generation',
    'Sales tracking',
    'Inventory deduction',
  ];

  useEffect(() => {
    if (showPOS) {
      setIsLoading(true);
      getProducts().then((data) => {
        setProducts(data);
        setIsLoading(false);
      });
    }
  }, [showPOS]);

  const handleStartCheckout = () => {
    setShowPOS(true);
  };

  const handleBackToDashboard = () => {
    router.push('/');
  };

  // Add function to update product stock in the UI
  const updateProductStockInUI = (productId: number, newStock: number) => {
    setProducts(prevProducts =>
      prevProducts.map(product =>
        product.id === productId
          ? { ...product, current_stock: newStock }
          : product
      )
    );
  };

  // Add function to restore stock when removing from cart
  const restoreStock = async (productId: number, quantity: number) => {
    try {
      const cartItem = cart.find(item => item.id === productId);
      if (cartItem) {
        const newStock = cartItem.originalStock;
        await updateProductStock(productId, quantity);
        updateProductStockInUI(productId, newStock);
      }
    } catch (error) {
      console.error('Error restoring stock:', error);
      Alert.alert('Error', 'Failed to restore stock. Please try again.');
    }
  };

  // Modified addToCart function
  const addToCart = async (product: Product) => {
    try {
      setIsLoading(true);
      const currentStock = product.current_stock ?? 0;
      
      if (currentStock <= 0) {
        Alert.alert('Out of Stock', 'This product is currently out of stock.');
        return;
      }

      const existing = cart.find((item) => item.id === product.id);
      if (existing) {
        if (currentStock <= 0) {
          Alert.alert('Out of Stock', 'Cannot add more of this product.');
          return;
        }
        
        // First update database
        await updateProductStock(product.id, -1);
        
        // Then update UI and cart only if database update was successful
        updateProductStockInUI(product.id, currentStock - 1);
        setCart(prev =>
          prev.map(item =>
            item.id === product.id
              ? { ...item, quantity: item.quantity + 1 }
              : item
          )
        );
      } else {
        // First update database
        await updateProductStock(product.id, -1);
        
        // Then update UI and cart only if database update was successful
        updateProductStockInUI(product.id, currentStock - 1);
        setCart(prev => [...prev, { 
          ...product, 
          quantity: 1,
          originalStock: currentStock 
        }]);
      }
    } catch (error) {
      console.error('Error adding to cart:', error);
      Alert.alert('Error', 'Failed to add product to cart. Please try again.');
      // Refresh products to ensure UI is in sync with database
      getProducts().then((data) => {
        setProducts(data);
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Modified removeFromCart function
  const removeFromCart = async (productId: number) => {
    try {
      setIsLoading(true);
      const itemToRemove = cart.find(item => item.id === productId);
      if (itemToRemove) {
        // Restore stock
        await restoreStock(productId, itemToRemove.quantity);
        // Remove from cart
        setCart(prev => prev.filter(item => item.id !== productId));
      }
    } catch (error) {
      console.error('Error removing from cart:', error);
      Alert.alert('Error', 'Failed to remove product from cart. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  // Modified updateQuantity function
  const updateQuantity = async (productId: number, newQuantity: number) => {
    try {
      setIsLoading(true);
      const cartItem = cart.find(item => item.id === productId);
      const product = products.find(p => p.id === productId);
      
      if (!cartItem || !product) return;

      const quantityDiff = newQuantity - cartItem.quantity;
      const currentStock = product.current_stock ?? 0;

      if (quantityDiff > 0 && currentStock <= 0) {
        Alert.alert('Out of Stock', 'Cannot add more of this product.');
        return;
      }

      // Update cart
      setCart(prev =>
        prev.map(item =>
          item.id === productId
            ? { ...item, quantity: Math.max(1, newQuantity) }
            : item
        )
      );

      // Update stock in database and UI
      await updateProductStock(productId, -quantityDiff);
      updateProductStockInUI(productId, currentStock - quantityDiff);
    } catch (error) {
      console.error('Error updating quantity:', error);
      Alert.alert('Error', 'Failed to update quantity. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const getTotal = () => {
    return cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  };

  // Modified handleCheckout function
  const handleCheckout = async () => {
    if (cart.length === 0) {
      Alert.alert('Cart is empty', 'Please add products to the cart.');
      return;
    }
    
    // Show payment modal instead of completing sale immediately
    setShowPaymentModal(true);
    Animated.spring(paymentAnimation, {
      toValue: 1,
      useNativeDriver: true,
    }).start();
  };

  const handlePaymentComplete = async () => {
    const cashAmount = parseFloat(receivedCash);
    const totalAmount = getTotal();
    
    if (isNaN(cashAmount) || cashAmount < totalAmount) {
      Alert.alert('Invalid Amount', 'Received cash must be equal to or greater than the total amount.');
      return;
    }

    setIsLoading(true);
    try {
      // Log transaction without updating stock (stock was already updated when adding to cart)
      await addTransaction({
        type: 'pos',
        total_amount: totalAmount,
        items: cart.map((item) => ({
          product_id: item.id,
          quantity: item.quantity,
          unit_price: item.price,
        })),
      });

      // Clear the cart and close modals
      setCart([]);
      setShowPaymentModal(false);
      setReceivedCash('');
      setShowPOS(false);
      
      // Show success message with change calculation
      const change = cashAmount - totalAmount;
      Alert.alert(
        'Sale Completed!', 
        `Total: ₱${totalAmount.toFixed(2)}\nReceived: ₱${cashAmount.toFixed(2)}\nChange: ₱${change.toFixed(2)}`
      );
      
      // Refresh products list to ensure UI is in sync
      const updatedProducts = await getProducts();
      setProducts(updatedProducts);
    } catch (error) {
      console.error('Error completing sale:', error);
      Alert.alert('Error', 'Failed to complete sale.');
    } finally {
      setIsLoading(false);
    }
  };

  const closePaymentModal = () => {
    Animated.spring(paymentAnimation, {
      toValue: 0,
      useNativeDriver: true,
    }).start(() => {
      setShowPaymentModal(false);
      setReceivedCash('');
    });
  };

  const handleRefresh = async () => {
    try {
      setIsLoading(true);
      const updatedProducts = await getProducts();
      setProducts(updatedProducts);
      Alert.alert('Success', 'Product list refreshed successfully!');
    } catch (error) {
      console.error('Error refreshing products:', error);
      Alert.alert('Error', 'Failed to refresh products. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const showModal = () => {
    setShowBrowseModal(true);
    Animated.spring(modalAnimation, {
      toValue: 1,
      useNativeDriver: true,
    }).start();
  };

  const hideModal = () => {
    Animated.spring(modalAnimation, {
      toValue: 0,
      useNativeDriver: true,
    }).start(() => setShowBrowseModal(false));
  };

  const openSearchModal = () => {
    setSearchQuery('');
    setIsSearchModalVisible(true);
    Animated.spring(searchAnimation, {
      toValue: 1,
      useNativeDriver: true,
    }).start();
  };

  const closeSearchModal = () => {
    Animated.spring(searchAnimation, {
      toValue: 0,
      useNativeDriver: true,
    }).start(() => {
      setIsSearchModalVisible(false);
      setSearchQuery('');
    });
  };

  const filteredProducts = products.filter(product => 
    product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    product.id.toString().includes(searchQuery)
  );

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colorScheme === 'dark' ? '#000000' : '#F2F2F7',
    },
    safeArea: {
      flex: 1,
      backgroundColor: colorScheme === 'dark' ? '#000000' : '#F2F2F7',
      paddingBottom: 0,
    },
    content: {
      flex: 1,
      padding: 16,
      paddingBottom: 0,
    },
    subtitle: {
      fontSize: 14,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
      marginBottom: 8,
    },
    // Product List Styles
    productListContainer: {
      height: Dimensions.get('window').height * 0.35, // 35% of screen height
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderRadius: 12,
      marginBottom: 12,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    productList: {
      flex: 1,
    },
    productItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: 16,
      borderBottomWidth: 1,
      borderBottomColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    productItemDisabled: {
      opacity: 0.5,
    },
    productInfo: {
      flex: 1,
    },
    productName: {
      fontSize: 16,
      fontWeight: '500',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 4,
    },
    productPrice: {
      fontSize: 14,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
    },
    productStock: {
      fontSize: 14,
      color: '#34C759',
      marginLeft: 12,
    },
    productStockLow: {
      color: '#FF9500',
    },
    productStockOut: {
      color: '#FF3B30',
    },
    // Cart Styles
    cartContainer: {
      flex: 1,
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderRadius: 12,
      padding: 12,
      marginBottom: 12,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    cartContent: {
      flex: 1,
    },
    cartTitle: {
      fontSize: 18,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 8,
    },
    cartScrollView: {
      flex: 1,
    },
    cartItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 6,
      borderBottomWidth: 1,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    cartItemInfo: {
      flex: 1,
    },
    cartItemName: {
      fontSize: 16,
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 4,
    },
    cartItemPrice: {
      fontSize: 14,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
    },
    cartActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    quantityContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 4,
      marginRight: 8,
    },
    quantityLabel: {
      fontSize: 12,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
      marginRight: 6,
    },
    quantityInput: {
      fontSize: 16,
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      textAlign: 'center',
      minWidth: 40,
      paddingVertical: 4,
      paddingHorizontal: 8,
      borderRadius: 4,
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderWidth: 1,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    quantityButton: {
      padding: 8,
    },
    totalContainer: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 16,
      paddingTop: 16,
      borderTopWidth: 1,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    totalText: {
      fontSize: 18,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
    },
    totalAmount: {
      fontSize: 24,
      fontWeight: 'bold',
      color: '#34C759',
    },
    // Button Styles
    buttonsContainer: {
      marginTop: 8,
    },
    startButton: {
      backgroundColor: '#34C759',
      paddingVertical: 16,
      paddingHorizontal: 32,
      borderRadius: 12,
      alignItems: 'center',
      alignSelf: 'stretch',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.2,
      shadowRadius: 4,
      elevation: 4,
    },
    startButtonText: {
      color: '#FFFFFF',
      fontSize: 18,
      fontWeight: 'bold',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: colorScheme === 'dark' ? '#000000' : '#F2F2F7',
    },
    headerBackButton: {
      padding: 8,
      borderRadius: 8,
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderWidth: 1,
      borderColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    headerTitle: {
      fontSize: 18,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
    },
    headerSpacer: {
      width: 40, // Same width as back button to center the title
    },
    iconContainer: {
      alignItems: 'center',
      marginBottom: 24,
    },
    mainIcon: {
      marginBottom: 8,
    },
    contentSubtitle: {
      fontSize: 16,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
      textAlign: 'center',
      marginBottom: 32,
      paddingHorizontal: 20,
    },

    contentArea: {
      flex: 1,
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderRadius: 12,
      padding: 24,
      margin: 16,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
      justifyContent: 'center',
      alignItems: 'center',
    },
    contentTitle: {
      fontSize: 28,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 12,
      textAlign: 'center',
    },
    featureList: {
      marginBottom: 32,
      alignSelf: 'stretch',
    },
    featureItem: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 12,
    },
    featureIcon: {
      marginRight: 12,
    },
    featureText: {
      fontSize: 16,
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
    },
    actionButtonsContainer: {
      flexDirection: 'row',
      gap: 4,
      marginBottom: 12,
    },
    actionButton: {
      flex: 1,
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderRadius: 12,
      padding: 12,
      alignItems: 'center',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    actionButtonIcon: {
      marginBottom: 8,
    },
    actionButtonText: {
      fontSize: 12,
      fontWeight: '500',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      textAlign: 'center',
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      justifyContent: 'flex-end',
    },
    modalContent: {
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      minHeight: Dimensions.get('window').height * 0.7,
      padding: 20,
    },
    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 20,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    modalTitle: {
      fontSize: 20,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
    },
    closeButton: {
      padding: 8,
    },
    searchContainer: {
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      minHeight: Dimensions.get('window').height * 0.7,
      padding: 20,
    },
    searchHeader: {
      marginBottom: 16,
    },
    searchInputContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
      borderRadius: 10,
      padding: 8,
      marginBottom: 16,
    },
    searchInput: {
      flex: 1,
      fontSize: 16,
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    searchIcon: {
      padding: 4,
    },
    clearButton: {
      padding: 4,
    },
    noResults: {
      textAlign: 'center',
      fontSize: 16,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
      marginTop: 20,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    loadingText: {
      marginTop: 12,
      fontSize: 16,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
    },
    loadingOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colorScheme === 'dark' ? 'rgba(0,0,0,0.7)' : 'rgba(255,255,255,0.7)',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 2,
    },
    paymentModalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      justifyContent: 'flex-end',
    },
    paymentModalContent: {
      backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF',
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 24,
      paddingBottom: 40,
    },
    paymentModalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 24,
      paddingBottom: 16,
      borderBottomWidth: 1,
      borderBottomColor: colorScheme === 'dark' ? '#38383A' : '#E5E5EA',
    },
    paymentModalTitle: {
      fontSize: 24,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
    },
    paymentCloseButton: {
      padding: 8,
      borderRadius: 8,
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
    },
    paymentSection: {
      marginBottom: 24,
    },
    paymentLabel: {
      fontSize: 16,
      fontWeight: '600',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      marginBottom: 8,
    },
    paymentAmount: {
      fontSize: 32,
      fontWeight: 'bold',
      color: '#34C759',
      textAlign: 'center',
      marginBottom: 24,
    },
    cashInputContainer: {
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
      borderRadius: 12,
      padding: 16,
      marginBottom: 24,
    },
    cashInputLabel: {
      fontSize: 14,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
      marginBottom: 8,
    },
    cashInput: {
      fontSize: 24,
      fontWeight: 'bold',
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      textAlign: 'center',
      paddingVertical: 8,
    },
    changeSection: {
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
      borderRadius: 12,
      padding: 16,
      marginBottom: 24,
    },
    changeLabel: {
      fontSize: 14,
      color: colorScheme === 'dark' ? '#8E8E93' : '#6C6C70',
      marginBottom: 4,
    },
    changeAmount: {
      fontSize: 20,
      fontWeight: 'bold',
      color: '#007AFF',
      textAlign: 'center',
    },
    paymentButtonsContainer: {
      flexDirection: 'row',
      gap: 12,
    },
    paymentCancelButton: {
      flex: 1,
      backgroundColor: colorScheme === 'dark' ? '#2C2C2E' : '#F2F2F7',
      padding: 16,
      borderRadius: 12,
      alignItems: 'center',
    },
    paymentCancelButtonText: {
      color: colorScheme === 'dark' ? '#FFFFFF' : '#000000',
      fontSize: 16,
      fontWeight: '600',
    },
    paymentCompleteButton: {
      flex: 1,
      backgroundColor: '#34C759',
      padding: 16,
      borderRadius: 12,
      alignItems: 'center',
    },
    paymentCompleteButtonText: {
      color: '#FFFFFF',
      fontSize: 16,
      fontWeight: '600',
    },
  });

  if (showPOS) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => setShowPOS(false)}
        >
          <Ionicons
            name="arrow-back"
            size={20}
            color={colorScheme === 'dark' ? '#FFFFFF' : '#000000'}
          />
        </TouchableOpacity>

        <View style={styles.content}>
          {isLoading && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color="#007AFF" />
              <Text style={styles.loadingText}>
                {cart.length > 0 ? 'Processing sale...' : 'Loading products...'}
              </Text>
            </View>
          )}

          {/* Action Buttons */}
          <View style={styles.actionButtonsContainer}>
            <TouchableOpacity
              style={styles.actionButton}
              onPress={showModal}
              disabled={isLoading}
            >
              <Ionicons
                name="grid"
                size={24}
                color="#007AFF"
                style={styles.actionButtonIcon}
              />
              <Text style={styles.actionButtonText}>Browse Products</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionButton}
              onPress={openSearchModal}
              disabled={isLoading}
            >
              <Ionicons
                name="search"
                size={24}
                color="#FF9500"
                style={styles.actionButtonIcon}
              />
              <Text style={styles.actionButtonText}>Search</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionButton}
              onPress={() => {
                // TODO: Implement barcode scanner
              }}
              disabled={isLoading}
            >
              <Ionicons
                name="barcode"
                size={24}
                color="#34C759"
                style={styles.actionButtonIcon}
              />
              <Text style={styles.actionButtonText}>Scan Barcode</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionButton}
              onPress={handleRefresh}
              disabled={isLoading}
            >
              <Ionicons
                name="refresh"
                size={24}
                color="#5856D6"
                style={styles.actionButtonIcon}
              />
              <Text style={styles.actionButtonText}>Refresh</Text>
            </TouchableOpacity>
          </View>

          {/* Cart Section */}
          <View style={styles.cartContainer}>
            <Text style={styles.cartTitle}>Cart</Text>
            <View style={styles.cartContent}>
              <ScrollView style={styles.cartScrollView}>
                {cart.length === 0 ? (
                  <Text style={styles.subtitle}>No items in cart.</Text>
                ) : (
                  cart.map((item) => (
                    <View key={item.id} style={styles.cartItem}>
                      <View style={styles.cartItemInfo}>
                        <Text style={styles.cartItemName}>{item.name}</Text>
                        <Text style={styles.cartItemPrice}>
                          ₱{(item.price * item.quantity).toFixed(2)} (₱{item.price} × {item.quantity})
                        </Text>
                      </View>
                      <View style={styles.cartActions}>
                        <View style={styles.quantityContainer}>
                          <Text style={styles.quantityLabel}>Qty:</Text>
                          <TextInput
                            style={styles.quantityInput}
                            value={item.quantity.toString()}
                            onChangeText={(text) => {
                              const newQuantity = parseInt(text) || 1;
                              const maxStock = products.find(p => p.id === item.id)?.current_stock ?? 0;
                              const validQuantity = Math.max(1, Math.min(newQuantity, maxStock + item.quantity));
                              updateQuantity(item.id, validQuantity);
                            }}
                            keyboardType="numeric"
                            maxLength={3}
                            selectTextOnFocus={true}
                            editable={!isLoading}
                          />
                        </View>
                        <TouchableOpacity
                          style={styles.quantityButton}
                          onPress={() => removeFromCart(item.id)}
                          disabled={isLoading}
                        >
                          <Ionicons name="trash" size={24} color="#FF3B30" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </ScrollView>
              {cart.length > 0 && (
                <View style={styles.totalContainer}>
                  <Text style={styles.totalText}>Total:</Text>
                  <Text style={styles.totalAmount}>₱{getTotal().toFixed(2)}</Text>
                </View>
              )}
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.buttonsContainer}>
            <TouchableOpacity 
              style={[
                styles.startButton,
                isLoading && { opacity: 0.7 }
              ]} 
              onPress={handleCheckout}
              disabled={isLoading || cart.length === 0}
            >
              <Text style={styles.startButtonText}>Complete Sale</Text>
            </TouchableOpacity>
          </View>

          {/* Browse Products Modal */}
          <Modal
            visible={showBrowseModal}
            transparent
            animationType="none"
            onRequestClose={hideModal}
          >
            <TouchableWithoutFeedback onPress={hideModal}>
              <View style={styles.modalOverlay}>
                <TouchableWithoutFeedback>
                  <Animated.View
                    style={[
                      styles.modalContent,
                      {
                        transform: [{
                          translateY: modalAnimation.interpolate({
                            inputRange: [0, 1],
                            outputRange: [600, 0],
                          }),
                        }],
                      },
                    ]}
                  >
                    <View style={styles.modalHeader}>
                      <Text style={styles.modalTitle}>Browse Products</Text>
                      <TouchableOpacity
                        style={styles.closeButton}
                        onPress={hideModal}
                      >
                        <Ionicons
                          name="close"
                          size={24}
                          color={colorScheme === 'dark' ? '#FFFFFF' : '#000000'}
                        />
                      </TouchableOpacity>
                    </View>

                    <ScrollView style={styles.productList}>
                      {products.map((product) => (
                        <TouchableOpacity
                          key={product.id}
                          style={[
                            styles.productItem,
                            product.current_stock === 0 && styles.productItemDisabled,
                          ]}
                          onPress={() => {
                            addToCart(product);
                            hideModal();
                          }}
                          disabled={product.current_stock === 0}
                        >
                          <View style={styles.productInfo}>
                            <Text style={styles.productName}>{product.name}</Text>
                            <Text style={styles.productPrice}>₱{product.price.toFixed(2)}</Text>
                          </View>
                          <Text
                            style={[
                              styles.productStock,
                              (product.current_stock ?? 0) <= 5 && styles.productStockLow,
                              (product.current_stock ?? 0) === 0 && styles.productStockOut,
                            ]}
                          >
                            Stock: {product.current_stock ?? 0}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </Animated.View>
                </TouchableWithoutFeedback>
              </View>
            </TouchableWithoutFeedback>
          </Modal>

          {/* Search Modal */}
          <Modal
            visible={isSearchModalVisible}
            transparent
            animationType="none"
            onRequestClose={closeSearchModal}
          >
            <TouchableWithoutFeedback onPress={closeSearchModal}>
              <View style={styles.modalOverlay}>
                <TouchableWithoutFeedback>
                  <Animated.View
                    style={[
                      styles.searchContainer,
                      {
                        transform: [{
                          translateY: searchAnimation.interpolate({
                            inputRange: [0, 1],
                            outputRange: [600, 0],
                          }),
                        }],
                      },
                    ]}
                  >
                    <View style={styles.modalHeader}>
                      <Text style={styles.modalTitle}>Search Products</Text>
                      <TouchableOpacity
                        style={styles.closeButton}
                        onPress={closeSearchModal}
                      >
                        <Ionicons
                          name="close"
                          size={24}
                          color={colorScheme === 'dark' ? '#FFFFFF' : '#000000'}
                        />
                      </TouchableOpacity>
                    </View>

                    <View style={styles.searchInputContainer}>
                      <Ionicons
                        name="search"
                        size={20}
                        color={colorScheme === 'dark' ? '#8E8E93' : '#6C6C70'}
                        style={styles.searchIcon}
                      />
                      <TextInput
                        style={styles.searchInput}
                        placeholder="Search by name or ID"
                        placeholderTextColor={colorScheme === 'dark' ? '#8E8E93' : '#6C6C70'}
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        autoFocus
                      />
                      {searchQuery !== '' && (
                        <TouchableOpacity
                          style={styles.clearButton}
                          onPress={() => setSearchQuery('')}
                        >
                          <Ionicons
                            name="close-circle"
                            size={20}
                            color={colorScheme === 'dark' ? '#8E8E93' : '#6C6C70'}
                          />
                        </TouchableOpacity>
                      )}
                    </View>

                    <ScrollView style={styles.productList}>
                      {filteredProducts.length === 0 ? (
                        <Text style={styles.noResults}>
                          No products found
                        </Text>
                      ) : (
                        filteredProducts.map((product) => (
                          <TouchableOpacity
                            key={product.id}
                            style={[
                              styles.productItem,
                              product.current_stock === 0 && styles.productItemDisabled,
                            ]}
                            onPress={() => {
                              addToCart(product);
                              closeSearchModal();
                            }}
                            disabled={product.current_stock === 0}
                          >
                            <View style={styles.productInfo}>
                              <Text style={styles.productName}>{product.name}</Text>
                              <Text style={styles.productPrice}>₱{product.price.toFixed(2)}</Text>
                            </View>
                            <Text
                              style={[
                                styles.productStock,
                                (product.current_stock ?? 0) <= 5 && styles.productStockLow,
                                (product.current_stock ?? 0) === 0 && styles.productStockOut,
                              ]}
                            >
                              Stock: {product.current_stock ?? 0}
                            </Text>
                          </TouchableOpacity>
                        ))
                      )}
                    </ScrollView>
                  </Animated.View>
                </TouchableWithoutFeedback>
              </View>
            </TouchableWithoutFeedback>
          </Modal>

          {/* Payment Modal */}
          <Modal
            visible={showPaymentModal}
            transparent
            animationType="none"
            onRequestClose={closePaymentModal}
          >
            <TouchableWithoutFeedback onPress={closePaymentModal}>
              <View style={styles.paymentModalOverlay}>
                <TouchableWithoutFeedback>
                  <Animated.View
                    style={[
                      styles.paymentModalContent,
                      {
                        transform: [{
                          translateY: paymentAnimation.interpolate({
                            inputRange: [0, 1],
                            outputRange: [400, 0],
                          }),
                        }],
                      },
                    ]}
                  >
                    <View style={styles.paymentModalHeader}>
                      <Text style={styles.paymentModalTitle}>Payment</Text>
                      <TouchableOpacity
                        style={styles.paymentCloseButton}
                        onPress={closePaymentModal}
                      >
                        <Ionicons
                          name="close"
                          size={24}
                          color={colorScheme === 'dark' ? '#FFFFFF' : '#000000'}
                        />
                      </TouchableOpacity>
                    </View>

                    <View style={styles.paymentSection}>
                      <Text style={styles.paymentLabel}>Total Amount:</Text>
                      <Text style={styles.paymentAmount}>₱{getTotal().toFixed(2)}</Text>
                    </View>

                    <View style={styles.cashInputContainer}>
                      <Text style={styles.cashInputLabel}>Received Cash:</Text>
                      <TextInput
                        style={styles.cashInput}
                        placeholder="0.00"
                        placeholderTextColor={colorScheme === 'dark' ? '#8E8E93' : '#6C6C70'}
                        value={receivedCash}
                        onChangeText={setReceivedCash}
                        keyboardType="decimal-pad"
                        autoFocus
                        selectTextOnFocus
                      />
                    </View>

                    {receivedCash && parseFloat(receivedCash) >= getTotal() && (
                      <View style={styles.changeSection}>
                        <Text style={styles.changeLabel}>Change:</Text>
                        <Text style={styles.changeAmount}>
                          ₱{(parseFloat(receivedCash) - getTotal()).toFixed(2)}
                        </Text>
                      </View>
                    )}

                    <View style={styles.paymentButtonsContainer}>
                      <TouchableOpacity
                        style={styles.paymentCancelButton}
                        onPress={closePaymentModal}
                      >
                        <Text style={styles.paymentCancelButtonText}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.paymentCompleteButton,
                          (!receivedCash || parseFloat(receivedCash) < getTotal()) && { opacity: 0.5 }
                        ]}
                        onPress={handlePaymentComplete}
                        disabled={!receivedCash || parseFloat(receivedCash) < getTotal()}
                      >
                        <Text style={styles.paymentCompleteButtonText}>Complete Sale</Text>
                      </TouchableOpacity>
                    </View>
                  </Animated.View>
                </TouchableWithoutFeedback>
              </View>
            </TouchableWithoutFeedback>
          </Modal>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Header with Back Button */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerBackButton}
          onPress={handleBackToDashboard}
        >
          <Ionicons
            name="arrow-back"
            size={24}
            color={colorScheme === 'dark' ? '#FFFFFF' : '#000000'}
          />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Checkout</Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={styles.content}>
        {/* Main Content Area */}
        <View style={styles.contentArea}>
          {/* POS Card Icon */}
          <View style={styles.iconContainer}>
            <Ionicons
              name="card"
              size={64}
              color="#34C759"
              style={styles.mainIcon}
            />
          </View>

          <Text style={styles.contentTitle}>
            POS Checkout
          </Text>

          <Text style={styles.contentSubtitle}>
            Process customer sales with our point-of-sale system
          </Text>

          <View style={styles.featureList}>
            {posFeatures.map((feature, index) => (
              <View key={index} style={styles.featureItem}>
                <Ionicons
                  name="checkmark-circle"
                  size={20}
                  color="#34C759"
                  style={styles.featureIcon}
                />
                <Text style={styles.featureText}>{feature}</Text>
              </View>
            ))}
          </View>

          <TouchableOpacity
            style={styles.startButton}
            onPress={handleStartCheckout}
          >
            <Text style={styles.startButtonText}>
              Start POS Checkout
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
} 