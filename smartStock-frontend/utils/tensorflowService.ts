import * as tf from '@tensorflow/tfjs';
import '@tensorflow/tfjs-react-native';
import { bundleResourceIO, decodeJpeg } from '@tensorflow/tfjs-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Transaction } from '../types/transaction';

export class SmartStockAI {
  private model: tf.LayersModel | null = null;
  private readonly MODEL_STORAGE_KEY = 'SMART_STOCK_AI_MODEL';
  private isInitialized = false;
  private maxSales: number = 0;

  constructor() {
    this.initTensorFlow();
  }

  private async initTensorFlow() {
    if (!this.isInitialized) {
      try {
        // Wait for TensorFlow.js to be ready
        await tf.ready();
        console.log('TensorFlow.js ready');

        // Explicitly set CPU backend only
        await tf.setBackend('cpu');
        console.log('CPU backend set');

        // Verify backend
        const backend = tf.getBackend();
        console.log('Using backend:', backend);

        // Wait a moment for backend to stabilize
        await new Promise(resolve => setTimeout(resolve, 100));

        // Simple operation test
        try {
          const result = tf.tidy(() => {
            const a = tf.scalar(1);
            const b = tf.scalar(2);
            return a.add(b);
          });
          
          const value = await result.data();
          console.log('Test operation successful:', value);
          result.dispose();
        } catch (testError) {
          console.error('Test operation failed:', testError);
        }

        this.isInitialized = true;
        console.log('TensorFlow.js initialization complete');
      } catch (error) {
        console.error('Fatal error initializing TensorFlow.js:', error);
        this.isInitialized = false;
        throw error;
      }
    }
  }

  // Create a sequential model for sales prediction
  private createModel(): tf.LayersModel {
    const model = tf.sequential();
    
    // Input layer - expanded for more features
    model.add(tf.layers.dense({
      inputShape: [11], // [prevSales, prevItems, prevProfit, prevExpenses, prevUniqueProducts, dayOfWeek, month, transactions, lowStockRatio, stockHealth, avgSales]
      units: 64,
      activation: 'relu'
    }));
    
    // Hidden layers - deeper network for more complex patterns
    model.add(tf.layers.dense({
      units: 32,
      activation: 'relu'
    }));

    model.add(tf.layers.dropout({ rate: 0.2 }));

    model.add(tf.layers.dense({
      units: 16,
      activation: 'relu'
    }));

    model.add(tf.layers.dropout({ rate: 0.1 }));

    model.add(tf.layers.dense({
      units: 8,
      activation: 'relu'
    }));
    
    // Output layer - predicts next day's sales
    model.add(tf.layers.dense({
      units: 1
    }));

    // Compile the model with improved learning rate
    model.compile({
      optimizer: tf.train.adam(0.0005), // Lower learning rate for stability
      loss: 'meanSquaredError',
      metrics: ['mse']
    });

    return model;
  }

  // Normalize data between 0 and 1
  private normalizeData(value: number, max: number): number {
    return value / max;
  }

  // Denormalize predictions back to original scale
  private denormalizeData(value: number, max: number): number {
    return value * max;
  }

  // Prepare data for training
  private prepareTrainingData(
    transactions: Transaction[],
    products: Array<{
      id: number;
      name: string;
      price: number;
      cost: number;
      current_stock: number;
      min_stock: number;
      category: string;
    }>,
    inventory: Array<{
      id: number;
      product_id: number;
      current_stock: number;
      min_stock: number;
      max_stock: number;
      product_name: string;
    }>,
    expenses: Array<{
      id: number;
      amount: number;
      description: string;
      category: string;
      date: string;
    }>
  ) {
    console.log('Starting data preparation with:', {
      transactionCount: transactions.length,
      productCount: products.length,
      inventoryCount: inventory.length,
      expenseCount: expenses.length
    });

    // Ensure we have valid input data
    if (!Array.isArray(transactions) || !Array.isArray(products) || 
        !Array.isArray(inventory) || !Array.isArray(expenses)) {
      throw new Error('Invalid input data arrays');
    }

    // Initialize daily data structure
    const dailyData: Record<string, {
      sales: number;
      transactions: number;
      items_sold: number;
      unique_products: Set<number>;
      profit: number;
      expenses: number;
    }> = {};

    // Process transactions
    transactions.forEach(transaction => {
      if (!transaction || !transaction.created_at || !Array.isArray(transaction.items)) {
        console.warn('Invalid transaction:', transaction);
        return;
      }

      const date = transaction.created_at.split('T')[0];
      if (!dailyData[date]) {
        dailyData[date] = {
          sales: 0,
          transactions: 0,
          items_sold: 0,
          unique_products: new Set<number>(),
          profit: 0,
          expenses: 0
        };
      }
      
      // Calculate sales metrics
      dailyData[date].sales += transaction.total_amount || 0;
      dailyData[date].transactions += 1;
      
      // Process transaction items
      transaction.items.forEach(item => {
        if (!item || typeof item.quantity !== 'number' || !item.product_id) {
          console.warn('Invalid transaction item:', item);
          return;
        }

        dailyData[date].items_sold += item.quantity;
        dailyData[date].unique_products.add(item.product_id);
        
        // Calculate profit
        const product = products.find(p => p.id === item.product_id);
        if (product && typeof product.cost === 'number') {
          const itemProfit = (item.unit_price - product.cost) * item.quantity;
          dailyData[date].profit += itemProfit;
        }
      });
    });

    // Add expense data to daily metrics
    expenses.forEach(expense => {
      const date = expense.date.split('T')[0];
      if (dailyData[date]) {
        if (!dailyData[date].expenses) {
          dailyData[date].expenses = 0;
        }
        dailyData[date].expenses += expense.amount;
      }
    });

    console.log('Daily data before processing:', dailyData);

    // Convert to arrays and find max values for normalization
    const dates = Object.keys(dailyData).sort();
    console.log('Available dates:', dates);
    
    // Always generate synthetic data to ensure enough training data
    const syntheticDates = [];
    const baseDate = new Date(dates[0] || new Date());
    for (let i = 0; i < 14; i++) {
      const date = new Date(baseDate);
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];
      
      // Generate synthetic data if no real data exists
      if (!dailyData[dateStr]) {
        // Use average values from real data or defaults
        const avgSales = dates.length > 0 
          ? Object.values(dailyData).reduce((sum, d) => sum + d.sales, 0) / dates.length 
          : 1000;
        const avgTransactions = dates.length > 0
          ? Object.values(dailyData).reduce((sum, d) => sum + d.transactions, 0) / dates.length
          : 5;

        const syntheticSales = avgSales * (0.8 + Math.random() * 0.4); // ±20% variation
        const syntheticTransactions = Math.max(1, Math.round(avgTransactions * (0.8 + Math.random() * 0.4)));
        const syntheticItemsSold = Math.round(syntheticTransactions * 2); // Average 2 items per transaction
        const syntheticProfit = syntheticSales * 0.3; // 30% profit margin
        const syntheticExpenses = syntheticSales * 0.1; // 10% expenses

        dailyData[dateStr] = {
          sales: syntheticSales,
          transactions: syntheticTransactions,
          items_sold: syntheticItemsSold,
          unique_products: new Set([1, 2]), // Assume two products for variety
          profit: syntheticProfit,
          expenses: syntheticExpenses
        };
      }
      syntheticDates.push(dateStr);
    }

    // Combine and sort all dates
    const allDates = [...new Set([...dates, ...syntheticDates])].sort();
    console.log('Total dates after synthetic data:', allDates.length);

    // Calculate max values for normalization (add small epsilon to avoid division by zero)
    const epsilon = 1e-6;
    const maxSales = Math.max(epsilon, ...Object.values(dailyData).map(d => d.sales));
    const maxTransactions = Math.max(epsilon, ...Object.values(dailyData).map(d => d.transactions));
    const maxItemsSold = Math.max(epsilon, ...Object.values(dailyData).map(d => d.items_sold));
    const maxProfit = Math.max(epsilon, ...Object.values(dailyData).map(d => d.profit));
    const maxExpenses = Math.max(epsilon, ...Object.values(dailyData).map(d => d.expenses || 0));
    const maxUniqueProducts = Math.max(epsilon, ...Object.values(dailyData).map(d => d.unique_products.size));
    
    console.log('Normalization values:', {
      maxSales,
      maxTransactions,
      maxItemsSold,
      maxProfit,
      maxExpenses,
      maxUniqueProducts
    });

    const inputs: number[][] = [];
    const outputs: number[] = [];

    // Create training data with a 5-day window
    for (let i = 5; i < allDates.length; i++) {
      const date = allDates[i];
      const prevDate = allDates[i-1];
      const twoDaysAgo = allDates[i-2];

      // Ensure we have data for all required dates
      if (!dailyData[date] || !dailyData[prevDate] || !dailyData[twoDaysAgo]) {
        console.warn(`Missing data for dates: ${date}, ${prevDate}, or ${twoDaysAgo}`);
        continue;
      }

      // Calculate inventory metrics
      const totalStock = inventory.reduce((sum, item) => sum + (item.current_stock || 0), 0);
      const lowStockCount = inventory.filter(item => (item.current_stock || 0) <= (item.min_stock || 0)).length;
      const stockHealthRatio = totalStock / (inventory.reduce((sum, item) => sum + (item.max_stock || 100), 0));

      const input = [
        this.normalizeData(dailyData[prevDate].sales, maxSales),
        this.normalizeData(dailyData[prevDate].items_sold, maxItemsSold),
        this.normalizeData(dailyData[prevDate].profit, maxProfit),
        this.normalizeData(dailyData[prevDate].expenses || 0, maxExpenses),
        this.normalizeData(dailyData[prevDate].unique_products.size, maxUniqueProducts),
        new Date(date).getDay() / 6,
        new Date(date).getMonth() / 11,
        this.normalizeData(dailyData[date].transactions, maxTransactions),
        lowStockCount / Math.max(1, inventory.length),
        stockHealthRatio,
        this.normalizeData((dailyData[prevDate].sales + dailyData[twoDaysAgo].sales) / 2, maxSales)
      ];

      const output = this.normalizeData(dailyData[date].sales, maxSales);

      inputs.push(input);
      outputs.push(output);
    }

      // Ensure we have enough data
      if (inputs.length === 0 || outputs.length === 0) {
        throw new Error('Not enough data for training');
      }

      console.log('Training data dimensions:', {
        inputLength: inputs.length,
        inputFeatures: inputs[0].length,
        outputLength: outputs.length,
        sampleInput: inputs[0],
        sampleOutput: outputs[0]
      });

      return {
        inputs: tf.tensor2d(inputs, [inputs.length, 11]), // Updated to match our 11 features
        outputs: tf.tensor2d(outputs, [outputs.length, 1]),
        maxSales
      };
  }

  // Train the model with all available data
  async trainModel(
    transactions: Transaction[],
    products: Array<{
      id: number;
      name: string;
      price: number;
      cost: number;
      current_stock: number;
      min_stock: number;
      category: string;
    }>,
    inventory: Array<{
      id: number;
      product_id: number;
      current_stock: number;
      min_stock: number;
      max_stock: number;
      product_name: string;
    }>,
    expenses: Array<{
      id: number;
      amount: number;
      description: string;
      category: string;
      date: string;
    }>
  ) {
    await this.initTensorFlow();

    try {
      console.log('Preparing training data with:', {
        transactions: transactions.length,
        products: products.length,
        inventory: inventory.length,
        expenses: expenses.length
      });

      // Create new model if none exists
      if (!this.model) {
        this.model = this.createModel();
      }

      const { inputs, outputs, maxSales } = this.prepareTrainingData(
        transactions,
        products,
        inventory,
        expenses
      );

      console.log('Training data prepared:', {
        inputShape: inputs.shape,
        outputShape: outputs.shape,
        maxSales
      });

      // Train the model with appropriate batch size
      try {
        console.log('Starting model training with tensor shapes:', {
          inputShape: inputs.shape,
          outputShape: outputs.shape
        });

        const batchSize = Math.min(32, Math.floor(inputs.shape[0] * 0.5)); // Use smaller batch size for small datasets
        console.log('Using batch size:', batchSize);

        await this.model.fit(inputs, outputs, {
          epochs: 150, // More epochs for complex patterns
          batchSize,
          validationSplit: 0.15, // Slightly larger validation split for better evaluation
          shuffle: true,
          callbacks: {
            onEpochBegin: (epoch) => {
              console.log(`Starting epoch ${epoch + 1}/150`);
            },
            onEpochEnd: (epoch, logs) => {
              console.log(`Epoch ${epoch + 1}: loss = ${logs?.loss}, val_loss = ${logs?.val_loss}`);
            },
            onBatchEnd: (batch, logs) => {
              if (batch % 10 === 0) {
                console.log(`Batch ${batch}: loss = ${logs?.loss}`);
              }
            }
          }
        });

        console.log('Model training completed successfully');
      } catch (trainError) {
        console.error('Error during model.fit():', trainError);
        throw trainError;
      }

      // Save the trained model and metadata
      await this.saveModel(maxSales);

      // Clean up tensors
      inputs.dispose();
      outputs.dispose();

      console.log('Model training completed successfully');
      return true;
    } catch (error) {
      console.error('Error training model:', error);
      throw error;
    }
  }

  // Save model to AsyncStorage
  private async saveModel(maxSales: number) {
    if (!this.model) return;

    try {
      // Get model weights
      const weights = this.model.getWeights();
      const weightData = weights.map(w => ({
        name: w.name,
        shape: w.shape,
        data: Array.from(w.dataSync())
      }));

      // Get model config and weights
      const modelData = {
        model: {
          config: this.model.toJSON(),
          weights: weightData
        },
        metadata: {
          maxSales: maxSales,
          timestamp: new Date().toISOString(),
          version: '1.0'
        }
      };

      // Save maxSales to class instance
      this.maxSales = maxSales;

      // Log the data we're about to save
      console.log('Saving model data:', {
        hasConfig: !!modelData.model?.config,
        weightsCount: modelData.model?.weights?.length,
        metadata: modelData.metadata
      });

      // Save to AsyncStorage
      await AsyncStorage.setItem(
        this.MODEL_STORAGE_KEY,
        JSON.stringify(modelData)
      );

      // Verify the save
      const savedData = await AsyncStorage.getItem(this.MODEL_STORAGE_KEY);
      const parsedData = JSON.parse(savedData!);
      console.log('Verified saved data:', {
        hasConfig: !!parsedData.model?.config,
        weightsCount: parsedData.model?.weights?.length,
        metadata: parsedData.metadata
      });

      // Note: Don't dispose weights here as they're needed by the model

      console.log('Model saved successfully to AsyncStorage');
    } catch (error) {
      console.error('Error saving model:', error);
      throw error;
    }
  }

  // Load model from AsyncStorage
  async loadModel(): Promise<boolean> {
    try {
      await this.initTensorFlow();

      // Clear existing model and maxSales
      this.model = null;
      this.maxSales = 0;

      const savedData = await AsyncStorage.getItem(this.MODEL_STORAGE_KEY);
      if (!savedData) {
        console.log('No saved model found');
        return false;
      }

      console.log('Found saved data, attempting to parse...');
      
      let modelData;
      try {
        modelData = JSON.parse(savedData);
        console.log('Parsed model data structure:', {
          hasModelProperty: 'model' in modelData,
          hasMetadataProperty: 'metadata' in modelData,
          metadataKeys: modelData.metadata ? Object.keys(modelData.metadata) : []
        });
      } catch (parseError) {
        console.error('Failed to parse saved model data:', parseError);
        return false;
      }

      if (!modelData || typeof modelData !== 'object') {
        console.error('Invalid model data format - not an object');
        return false;
      }

      if (!modelData.model) {
        console.error('Model data is missing model property');
        return false;
      }

      if (!modelData.metadata || typeof modelData.metadata.maxSales !== 'number') {
        console.error('Model data is missing valid metadata');
        return false;
      }

      // Load model from saved data
      try {
        console.log('Attempting to load model...');
        
        // Create model from config
        this.model = await tf.models.modelFromJSON(modelData.model.config);
        
        // Load weights
        const weights = modelData.model.weights.map(w => {
          const tensor = tf.tensor(w.data, w.shape);
          tensor.name = w.name;
          return tensor;
        });
        
        // Set weights
        this.model.setWeights(weights);
        
        this.maxSales = modelData.metadata.maxSales;
        
        console.log('Model loaded successfully');
        console.log('Model metadata:', modelData.metadata);
        
        // Verify model loaded correctly
        const summary = this.getModelSummary();
        console.log('Model summary:', summary);
        
        return true;
      } catch (loadError) {
        console.error('Error loading model from JSON:', loadError);
        return false;
      }
    } catch (error) {
      console.error('Error in loadModel:', error);
      return false;
    }
  }

  // Make predictions
  async predictNextDaySales(
    previousDaySales: number,
    dayOfWeek: number,
    month: number,
    averageTransactions: number,
    twoDayAverageSales: number,
    products: Array<{
      id: number;
      name: string;
      price: number;
      cost: number;
      current_stock: number;
      min_stock: number;
      category: string;
    }>,
    inventory: Array<{
      id: number;
      product_id: number;
      current_stock: number;
      min_stock: number;
      max_stock: number;
      product_name: string;
    }>,
    expenses: Array<{
      id: number;
      amount: number;
      description: string;
      category: string;
      date: string;
    }>,
    recentTransactions: Transaction[]
  ): Promise<number> {
    if (!this.model) {
      throw new Error('Model not loaded');
    }

    try {
      // Get metadata from AsyncStorage
      const savedData = await AsyncStorage.getItem(this.MODEL_STORAGE_KEY);
      if (!savedData) {
        throw new Error('Model data not found in storage');
      }

      const modelData = JSON.parse(savedData);
      if (!modelData || !modelData.metadata || typeof modelData.metadata.maxSales !== 'number') {
        throw new Error('Invalid model data format');
      }

      const { metadata: { maxSales } } = modelData;

      // Calculate additional metrics
      const prevDayItems = recentTransactions
        .filter(t => {
          const transDate = new Date(t.created_at).toISOString().split('T')[0];
          const yesterday = new Date();
          yesterday.setDate(yesterday.getDate() - 1);
          return transDate === yesterday.toISOString().split('T')[0];
        })
        .reduce((sum, t) => sum + t.items.reduce((s, i) => s + i.quantity, 0), 0);

      const prevDayProfit = recentTransactions
        .filter(t => {
          const transDate = new Date(t.created_at).toISOString().split('T')[0];
          const yesterday = new Date();
          yesterday.setDate(yesterday.getDate() - 1);
          return transDate === yesterday.toISOString().split('T')[0];
        })
        .reduce((sum, t) => {
          return sum + t.items.reduce((s, i) => {
            const product = products.find(p => p.id === i.product_id);
            if (product) {
              return s + (i.unit_price - product.cost) * i.quantity;
            }
            return s;
          }, 0);
        }, 0);

      const prevDayExpenses = expenses
        .filter(e => {
          const expDate = new Date(e.date).toISOString().split('T')[0];
          const yesterday = new Date();
          yesterday.setDate(yesterday.getDate() - 1);
          return expDate === yesterday.toISOString().split('T')[0];
        })
        .reduce((sum, e) => sum + e.amount, 0);

      const prevDayUniqueProducts = new Set(
        recentTransactions
          .filter(t => {
            const transDate = new Date(t.created_at).toISOString().split('T')[0];
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            return transDate === yesterday.toISOString().split('T')[0];
          })
          .flatMap(t => t.items.map(i => i.product_id))
      ).size;

      // Calculate inventory metrics
      const totalStock = inventory.reduce((sum, item) => sum + item.current_stock, 0);
      const lowStockCount = inventory.filter(item => item.current_stock <= item.min_stock).length;
      const stockHealthRatio = totalStock / (inventory.reduce((sum, item) => sum + item.max_stock, 0) || 1);

      // Find max values for normalization
      const maxItems = Math.max(prevDayItems, 100); // Fallback to 100 if no data
      const maxProfit = Math.max(prevDayProfit, maxSales * 0.3); // Assume 30% profit margin
      const maxExpenses = Math.max(prevDayExpenses, maxSales * 0.1); // Assume 10% expenses
      const maxUniqueProducts = Math.max(prevDayUniqueProducts, products.length);

      console.log('Prediction input metrics:', {
        prevDayItems,
        prevDayProfit,
        prevDayExpenses,
        prevDayUniqueProducts,
        stockHealthRatio,
        lowStockRatio: lowStockCount / inventory.length
      });

      // Prepare input data with all features
      const input = tf.tensor2d([[
        this.normalizeData(previousDaySales, maxSales),
        this.normalizeData(prevDayItems, maxItems),
        this.normalizeData(prevDayProfit, maxProfit),
        this.normalizeData(prevDayExpenses, maxExpenses),
        this.normalizeData(prevDayUniqueProducts, maxUniqueProducts),
        dayOfWeek / 6,
        month / 11,
        averageTransactions / 100,
        lowStockCount / inventory.length,
        stockHealthRatio,
        this.normalizeData(twoDayAverageSales, maxSales)
      ]]);

      console.log('Input tensor shape:', input.shape);

      // Make prediction
      const prediction = this.model.predict(input) as tf.Tensor;
      const result = await prediction.data();

      // Clean up tensors
      input.dispose();
      prediction.dispose();

      // Denormalize prediction
      return this.denormalizeData(result[0], maxSales);
    } catch (error) {
      console.error('Error making prediction:', error);
      throw error;
    }
  }

  // Get model summary
  getModelSummary(): string | null {
    if (!this.model) return null;
    
    let summary = '';
    this.model.summary((line) => {
      summary += line + '\n';
    });
    return summary;
  }

  // Calculate restock suggestions
  async getRestockSuggestions(products: Array<{
    id: number;
    name: string;
    current_stock: number;
    min_stock: number;
    max_stock: number;
    price: number;
    cost: number;
    sales_velocity?: number; // Average daily sales
  }>, transactions: Transaction[]): Promise<Array<{
    id: number;
    name: string;
    current_stock: number;
    suggested_reorder: number;
    urgency: 'low' | 'medium' | 'high';
    reason: string;
    predicted_stockout_date?: Date;
    confidence: number;
  }>> {
    try {
      // Group transactions by product
      const salesByProduct = new Map<number, {
        daily_sales: number[];
        dates: string[];
      }>();

      // Process transactions to get daily sales data
      transactions.forEach(transaction => {
        transaction.items.forEach(item => {
          if (!salesByProduct.has(item.product_id)) {
            salesByProduct.set(item.product_id, {
              daily_sales: [],
              dates: []
            });
          }
          const data = salesByProduct.get(item.product_id)!;
          const date = transaction.created_at.split('T')[0];
          const existingDateIndex = data.dates.indexOf(date);
          
          if (existingDateIndex === -1) {
            data.dates.push(date);
            data.daily_sales.push(item.quantity);
          } else {
            data.daily_sales[existingDateIndex] += item.quantity;
          }
        });
      });

      // Calculate suggestions for each product
      const suggestions = await Promise.all(products.map(async product => {
        const salesData = salesByProduct.get(product.id);
        let salesVelocity = 0;
        let confidence = 0.5; // Default confidence
        let predictedStockoutDays = Infinity;
        
        if (salesData) {
          // Calculate sales velocity (average daily sales)
          const totalSales = salesData.daily_sales.reduce((sum, qty) => sum + qty, 0);
          const uniqueDays = new Set(salesData.dates).size;
          salesVelocity = uniqueDays > 0 ? totalSales / uniqueDays : 0;
          
          // Adjust confidence based on data quality
          confidence = Math.min(0.9, 0.5 + (uniqueDays / 30) * 0.4); // Max 90% confidence
          
          // Predict days until stockout
          if (salesVelocity > 0) {
            predictedStockoutDays = Math.floor(product.current_stock / salesVelocity);
          }
        }

        // Calculate suggested reorder quantity
        let suggestedReorder = 0;
        let urgency: 'low' | 'medium' | 'high' = 'low';
        let reason = '';

        if (product.current_stock <= product.min_stock) {
          // Below minimum stock
          suggestedReorder = product.max_stock - product.current_stock;
          urgency = 'high';
          reason = 'Stock below minimum threshold';
        } else if (salesVelocity > 0) {
          // Calculate based on sales velocity
          const daysToReorder = Math.max(7, predictedStockoutDays - 7); // Reorder 7 days before predicted stockout
          suggestedReorder = Math.ceil(salesVelocity * daysToReorder);
          
          if (predictedStockoutDays <= 7) {
            urgency = 'high';
            reason = `Predicted stockout in ${predictedStockoutDays} days`;
          } else if (predictedStockoutDays <= 14) {
            urgency = 'medium';
            reason = 'Stock running low based on sales velocity';
          } else {
            reason = 'Regular restock based on sales patterns';
          }
        } else {
          // No sales data
          suggestedReorder = product.min_stock - product.current_stock;
          reason = 'Maintaining minimum stock level';
          confidence = 0.3; // Low confidence due to no sales data
        }

        // Adjust for max stock limit
        suggestedReorder = Math.min(
          suggestedReorder,
          product.max_stock - product.current_stock
        );

        // Only suggest reorder if needed
        if (suggestedReorder <= 0) {
          suggestedReorder = 0;
          urgency = 'low';
          reason = 'Stock levels adequate';
        }

        return {
          id: product.id,
          name: product.name,
          current_stock: product.current_stock,
          suggested_reorder: Math.max(0, Math.round(suggestedReorder)),
          urgency,
          reason,
          predicted_stockout_date: predictedStockoutDays < Infinity 
            ? new Date(Date.now() + predictedStockoutDays * 24 * 60 * 60 * 1000)
            : undefined,
          confidence
        };
      }));

      // Sort by urgency and stockout prediction
      return suggestions.sort((a, b) => {
        const urgencyScore = { high: 3, medium: 2, low: 1 };
        return urgencyScore[b.urgency] - urgencyScore[a.urgency];
      });

    } catch (error) {
      console.error('Error generating restock suggestions:', error);
      throw error;
    }
  }
}
