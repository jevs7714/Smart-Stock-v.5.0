import * as SQLite from 'expo-sqlite';

// Type definitions
export interface Product {
  id: number;
  name: string;
  sku?: string;
  barcode?: string;
  category: string;
  price: number;
  cost?: number;
  image_url?: string;
  created_at: string;
  updated_at: string;
  current_stock?: number;
  min_stock?: number;
  max_stock?: number;
  location?: string;
}

export interface InventoryItem {
  id: number;
  product_id: number;
  product_name: string;
  sku: string;
  price: number;
  current_stock: number;
  min_stock: number;
  max_stock: number;
  location: string;
  last_updated: string;
}

export interface StockMovement {
  id: number;
  product_id: number;
  type: 'in' | 'out';
  quantity: number;
  reason: string;
  user: string;
  created_at: string;
}

export interface DashboardStats {
  totalProducts: number;
  lowStockItems: number;
  outOfStock: number;
  recentTransactions: number;
}

interface Transaction {
  id: number;
  type: 'pos' | 'internal';
  total_amount: number;
  employee_id?: number;
  customer_name?: string;
  payment_method?: string;
  created_at: string;
}

interface TransactionItem {
  id: number;
  transaction_id: number;
  product_id: number;
  quantity: number;
  unit_price: number;
  reason?: string;
  product_name: string;
}

interface TransactionWithItems extends Transaction {
  items: TransactionItem[];
}

export interface ChangeTracker {
  products_last_modified: string;
  inventory_last_modified: string;
  transactions_last_modified: string;
  expenses_last_modified: string;
}

export interface ExpenseTransaction {
  id: number;
  amount: number;
  description: string;
  category: string;
  date: string;
  created_at: string;
}

// Database name
const DATABASE_NAME = 'smartstock.db';
const DEFAULT_MIN_STOCK = 5; // Configurable default minimum stock level

// Database instance
let db: SQLite.SQLiteDatabase | null = null;
let isInitializing = false;
let initPromise: Promise<void> | null = null;
let retryCount = 0;
const MAX_RETRIES = 3;
const RETRY_DELAY = 1000; // 1 second

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const closeDatabase = async () => {
  if (db) {
    try {
      await db.closeAsync();
    } catch (e) {
      console.warn('Error closing database:', e);
    }
    db = null;
  }
};

// Get database instance with retry
export const getDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (!db) {
    if (isInitializing && initPromise) {
      // Wait for initialization to complete
      await initPromise;
    } else {
      // Try to initialize if not already doing so
      await initDatabase();
    }
    
    if (!db) {
      throw new Error('Database failed to initialize');
    }
  }
  return db;
};

// Add migration function
const migrateDatabase = async (database: SQLite.SQLiteDatabase): Promise<void> => {
  try {
    // Check if sku column exists
    const columns = await database.getAllAsync("PRAGMA table_info(products)") as Array<{name: string}>;
    const hasSkuColumn = columns.some(col => col.name === 'sku');
    
    if (!hasSkuColumn) {
      console.log('Adding missing sku column to products table...');
      
      // Start transaction
      await database.execAsync('BEGIN TRANSACTION');
      
      try {
        // 1. Add the column without UNIQUE constraint
        await database.execAsync('ALTER TABLE products ADD COLUMN sku TEXT');
        
        // 2. Generate and update SKUs for existing products
        const products = await database.getAllAsync('SELECT id, name FROM products') as Array<{id: number; name: string}>;
        for (const product of products) {
          const sku = `SKU-${product.id.toString().padStart(4, '0')}`;
          await database.runAsync(
            'UPDATE products SET sku = ? WHERE id = ?',
            [sku, product.id]
          );
        }

        // 3. Create a new table with the UNIQUE constraint
        await database.execAsync(`
          CREATE TABLE products_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            sku TEXT UNIQUE,
            barcode TEXT,
            category TEXT,
            price REAL NOT NULL,
            cost REAL,
            image_url TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
          )`);
        
        // 4. Copy data to new table
        await database.execAsync(`
          INSERT INTO products_new (id, name, sku, barcode, category, price, cost, image_url, created_at, updated_at)
          SELECT id, name, sku, barcode, category, price, cost, image_url, created_at, updated_at
          FROM products`);
        
        // 5. Drop old table and rename new one
        await database.execAsync('DROP TABLE products');
        await database.execAsync('ALTER TABLE products_new RENAME TO products');
        
        // Commit transaction
        await database.execAsync('COMMIT');
        console.log('Successfully added sku column and generated SKUs for existing products');
      } catch (error) {
        // Rollback on error
        await database.execAsync('ROLLBACK');
        throw error;
      }
    }
  } catch (error) {
    console.error('Error during database migration:', error);
    throw error;
  }
};

// Initialize database
export const initDatabase = async (): Promise<void> => {
  if (isInitializing && initPromise) {
    return initPromise;
  }

  if (db) {
    try {
      // Test if connection is still good
      await db.getFirstAsync('SELECT 1');
      return; // Connection is good
    } catch (e) {
      console.warn('Database connection test failed, reinitializing...');
      await closeDatabase();
    }
  }

  isInitializing = true;
  retryCount = 0;
  initPromise = (async () => {
    try {
      while (retryCount < MAX_RETRIES) {
        try {
          console.log(`Initializing database (attempt ${retryCount + 1}/${MAX_RETRIES})...`);
          
          // Close any existing connection first
          await closeDatabase();
          
          // Open database with WAL and busy timeout
          db = await SQLite.openDatabaseAsync(DATABASE_NAME);
          await db.execAsync('PRAGMA journal_mode=WAL;');
          await db.execAsync('PRAGMA busy_timeout=5000;');
          
          // Test the connection
          await db.getFirstAsync('SELECT 1');
          console.log('Database opened successfully');
          break; // Success, exit retry loop
          
        } catch (e) {
          console.warn(`Database initialization attempt ${retryCount + 1} failed:`, e);
          retryCount++;
          if (retryCount < MAX_RETRIES) {
            await wait(RETRY_DELAY);
          } else {
            throw e; // Max retries reached
          }
        }
      }

      // Verify database structure
      const tables = await db.getAllAsync(
        "SELECT name FROM sqlite_master WHERE type='table'"
      ) as Array<{name: string}>;
      console.log('Existing tables:', tables.map(t => t.name).join(', '));
      
      await createTables();
      console.log('Database tables created successfully');

      // Run migrations
      await migrateDatabase(db);
      
      // Create missing inventory records
      await createMissingInventoryRecords();
      console.log('Missing inventory records created');

      // Verify products table structure
      const columns = await db.getAllAsync(
        "PRAGMA table_info(products)"
      ) as Array<{name: string}>;
      console.log('Products table columns:', columns.map(c => c.name).join(', '));
      
      // Create test product if none exist
      const products = await db.getAllAsync('SELECT COUNT(*) as count FROM products') as Array<{count: number}>;
      if (products[0].count === 0) {
        console.log('Creating test product...');
        await addProduct({
          name: 'Test Product',
          sku: 'TEST-001',
          category: 'Test',
          price: 99.99,
          barcode: '123456789'
        });
      }

      console.log('Database initialized successfully');
    } catch (error) {
      console.error('Error initializing database:', error);
      // If there was an error, try to delete the database and recreate it
      try {
        if (db) {
          await db.closeAsync();
        }
        // Since deleteAsync isn't available in expo-sqlite, we'll need to handle this differently
        db = null; // Just close and null the database instead
        console.log('Closed existing database due to initialization error');
        
        // Try to create a fresh database
        db = await SQLite.openDatabaseAsync(DATABASE_NAME);
        await createTables();
        console.log('Created fresh database successfully');
      } catch (recreateError) {
        console.error('Failed to recreate database:', recreateError);
        db = null;
        throw recreateError;
      }
    } finally {
      isInitializing = false;
    }
  })();

  return initPromise;
};

// Create tables
const createTables = async (): Promise<void> => {
  const database = await getDatabase();

  const tables = [
    // Products table
    `CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sku TEXT UNIQUE,
      barcode TEXT,
      category TEXT,
      price REAL NOT NULL,
      cost REAL,
      image_url TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,

    // Inventory table
    `CREATE TABLE IF NOT EXISTS inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER,
      current_stock INTEGER DEFAULT 0,
      min_stock INTEGER DEFAULT 0,
      max_stock INTEGER DEFAULT 100,
      location TEXT DEFAULT 'main',
      last_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (product_id) REFERENCES products (id)
    )`,

    // Transactions table
    `CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      total_amount REAL,
      employee_id INTEGER,
      customer_name TEXT,
      payment_method TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      sync_status TEXT DEFAULT 'pending'
    )`,

    // Transaction items table
    `CREATE TABLE IF NOT EXISTS transaction_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id INTEGER,
      product_id INTEGER,
      quantity INTEGER,
      unit_price REAL,
      reason TEXT,
      FOREIGN KEY (transaction_id) REFERENCES transactions (id),
      FOREIGN KEY (product_id) REFERENCES products (id)
    )`,

    // Stock movements table
    `CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER,
      type TEXT NOT NULL,
      quantity INTEGER,
      reason TEXT,
      user TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (product_id) REFERENCES products (id)
    )`,

    // Sync queue table
    `CREATE TABLE IF NOT EXISTS sync_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      table_name TEXT NOT NULL,
      record_id INTEGER,
      action TEXT NOT NULL,
      data TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,

    // Change tracker table
    `CREATE TABLE IF NOT EXISTS change_tracker (
      table_name TEXT PRIMARY KEY,
      last_modified TEXT NOT NULL
    )`,

    // Expenses table
    `CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      amount REAL NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      date TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`
  ];

  for (const table of tables) {
    await database.execAsync(table);
  }

  // Insert initial change tracker records
  await database.runAsync(`
    INSERT OR IGNORE INTO change_tracker (table_name, last_modified) VALUES
      ('products', datetime('now')),
      ('inventory', datetime('now')),
      ('transactions', datetime('now')),
      ('expenses', datetime('now'));
  `);

    // First, drop and recreate sync_queue table to ensure correct structure
    await database.execAsync(`DROP TABLE IF EXISTS sync_queue`);
    await database.execAsync(`
      CREATE TABLE sync_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        table_name TEXT NOT NULL,
        record_id INTEGER NOT NULL,
        action TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        synced INTEGER DEFAULT 0
      )
    `);

    // Create triggers for sync tracking
  const triggers = [
    // Drop existing triggers if they exist
    `DROP TRIGGER IF EXISTS products_after_insert;`,
    `DROP TRIGGER IF EXISTS products_after_update;`,
    `DROP TRIGGER IF EXISTS products_after_delete;`,
    `DROP TRIGGER IF EXISTS inventory_after_insert;`,
    `DROP TRIGGER IF EXISTS inventory_after_update;`,
    `DROP TRIGGER IF EXISTS transactions_after_insert;`,
    `DROP TRIGGER IF EXISTS transaction_items_after_insert;`,
    `DROP TRIGGER IF EXISTS expenses_after_insert;`,
    `DROP TRIGGER IF EXISTS expenses_after_update;`,
    `DROP TRIGGER IF EXISTS expenses_after_delete;`,

    // Debug log table (permanent)
    `DROP TABLE IF EXISTS debug_log;`,
    
    `CREATE TABLE IF NOT EXISTS debug_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      message TEXT
    );`,

    // Products triggers
    `CREATE TRIGGER IF NOT EXISTS products_after_insert AFTER INSERT ON products
     BEGIN
       -- Log trigger execution
       INSERT INTO debug_log (message) 
       VALUES ('Trigger products_after_insert executed for ID: ' || NEW.id);

       INSERT INTO sync_queue (table_name, record_id, action, data)
       SELECT 
         'products' as table_name,
         NEW.id as record_id,
         'INSERT' as action,
         json_object(
           'table', 'products',
           'id', NEW.id,
           'name', NEW.name,
           'sku', NEW.sku,
           'barcode', NEW.barcode,
           'category', NEW.category,
           'price', NEW.price,
           'cost', NEW.cost,
           'image_url', NEW.image_url
         ) as data;
       UPDATE change_tracker SET last_modified = datetime('now') WHERE table_name = 'products';
     END;`,

    `CREATE TRIGGER IF NOT EXISTS products_after_update AFTER UPDATE ON products
     BEGIN
       INSERT INTO sync_queue (table_name, record_id, action, data)
       SELECT 
         'products' as table_name,
         NEW.id as record_id,
         'UPDATE' as action,
         json_object(
           'table', 'products',
           'id', NEW.id,
           'name', NEW.name,
           'sku', NEW.sku,
           'barcode', NEW.barcode,
           'category', NEW.category,
           'price', NEW.price,
           'cost', NEW.cost,
           'image_url', NEW.image_url
         ) as data;
       UPDATE change_tracker SET last_modified = datetime('now') WHERE table_name = 'products';
     END;`,

    `CREATE TRIGGER IF NOT EXISTS products_after_delete AFTER DELETE ON products
     BEGIN
       INSERT INTO sync_queue (table_name, record_id, action, data)
       SELECT 
         'products' as table_name,
         OLD.id as record_id,
         'DELETE' as action,
         json_object(
           'table', 'products',
           'id', OLD.id
         ) as data;
       UPDATE change_tracker SET last_modified = datetime('now') WHERE table_name = 'products';
     END;`,

    // Inventory triggers
    `CREATE TRIGGER IF NOT EXISTS inventory_after_insert AFTER INSERT ON inventory
     BEGIN
       INSERT INTO sync_queue (table_name, record_id, action, data)
       SELECT 
         'inventory' as table_name,
         NEW.id as record_id,
         'INSERT' as action,
         json_object(
           'table', 'inventory',
           'id', NEW.id,
           'product_id', NEW.product_id,
           'current_stock', NEW.current_stock,
           'min_stock', NEW.min_stock,
           'max_stock', NEW.max_stock,
           'location', NEW.location
         ) as data;
       UPDATE change_tracker SET last_modified = datetime('now') WHERE table_name = 'inventory';
     END;`,

    `CREATE TRIGGER IF NOT EXISTS inventory_after_update AFTER UPDATE ON inventory
     BEGIN
       INSERT INTO sync_queue (table_name, record_id, action, data)
       SELECT 
         'inventory' as table_name,
         NEW.id as record_id,
         'UPDATE' as action,
         json_object(
           'table', 'inventory',
           'id', NEW.id,
           'product_id', NEW.product_id,
           'current_stock', NEW.current_stock,
           'min_stock', NEW.min_stock,
           'max_stock', NEW.max_stock,
           'location', NEW.location
         ) as data;
       UPDATE change_tracker SET last_modified = datetime('now') WHERE table_name = 'inventory';
     END;`,

    // Transactions triggers
    `CREATE TRIGGER IF NOT EXISTS transactions_after_insert AFTER INSERT ON transactions
     BEGIN
       -- Insert the transaction into sync queue
       INSERT INTO sync_queue (table_name, record_id, action, data)
       SELECT 
         'transactions' as table_name,
         NEW.id as record_id,
         'INSERT' as action,
         json_object(
           'table', 'transactions',
           'id', NEW.id,
           'type', NEW.type,
           'total_amount', NEW.total_amount,
           'employee_id', NEW.employee_id,
           'customer_name', NEW.customer_name,
           'payment_method', NEW.payment_method,
           'created_at', NEW.created_at,
           'items', COALESCE(
             (
               SELECT json_group_array(
                 json_object(
                   'id', ti.id,
                   'transaction_id', ti.transaction_id,
                   'product_id', ti.product_id,
                   'quantity', ti.quantity,
                   'unit_price', ti.unit_price,
                   'reason', ti.reason,
                   'product_name', (SELECT name FROM products WHERE id = ti.product_id),
                   'total', (ti.quantity * ti.unit_price)
                 )
               )
               FROM transaction_items ti
               WHERE ti.transaction_id = NEW.id
             ),
             '[]'
           )
         ) as data;
       UPDATE change_tracker SET last_modified = datetime('now') WHERE table_name = 'transactions';
     END;`,

    `CREATE TRIGGER IF NOT EXISTS transaction_items_after_insert AFTER INSERT ON transaction_items
     BEGIN
       -- Log trigger execution
       INSERT INTO debug_log (message) 
       VALUES ('Trigger transaction_items_after_insert executed for ID: ' || NEW.id);

       -- Update the parent transaction in sync queue with complete data
       INSERT INTO sync_queue (table_name, record_id, action, data)
       SELECT 
         'transactions' as table_name,
         t.id as record_id,
         'UPDATE' as action,
         json_object(
           'table', 'transactions',
           'id', t.id,
           'type', t.type,
           'total_amount', t.total_amount,
           'employee_id', t.employee_id,
           'customer_name', t.customer_name,
           'payment_method', t.payment_method,
           'created_at', t.created_at,
           'items', (
             SELECT json_group_array(
               json_object(
                 'id', ti.id,
                 'transaction_id', ti.transaction_id,
                 'product_id', ti.product_id,
                 'quantity', ti.quantity,
                 'unit_price', ti.unit_price,
                 'reason', ti.reason,
                 'product_name', (SELECT name FROM products WHERE id = ti.product_id),
                 'total', (ti.quantity * ti.unit_price)
               )
             )
             FROM transaction_items ti
             WHERE ti.transaction_id = t.id
           )
         ) as data
       FROM transactions t
       WHERE t.id = NEW.transaction_id;

       -- Also add the individual transaction item to sync queue
       INSERT INTO sync_queue (table_name, record_id, action, data)
       SELECT 
         'transaction_items' as table_name,
         NEW.id as record_id,
         'INSERT' as action,
         json_object(
           'table', 'transaction_items',
           'id', NEW.id,
           'transaction_id', NEW.transaction_id,
           'product_id', NEW.product_id,
           'quantity', NEW.quantity,
           'unit_price', NEW.unit_price,
           'reason', NEW.reason,
           'product_name', (SELECT name FROM products WHERE id = NEW.product_id)
         ) as data;
       
       UPDATE change_tracker SET last_modified = datetime('now') WHERE table_name = 'transactions';
     END;`,

    `CREATE TRIGGER IF NOT EXISTS transaction_items_after_delete AFTER DELETE ON transaction_items
     BEGIN
       INSERT INTO sync_queue (table_name, record_id, action, data)
       SELECT 
         'transaction_items' as table_name,
         OLD.id as record_id,
         'DELETE' as action,
         json_object(
           'table', 'transaction_items',
           'id', OLD.id,
           'transaction_id', OLD.transaction_id
         ) as data;
       UPDATE change_tracker SET last_modified = datetime('now') WHERE table_name = 'transactions';
     END;`,

    // Expenses triggers
    `CREATE TRIGGER IF NOT EXISTS expenses_after_insert AFTER INSERT ON expenses
     BEGIN
       -- Log trigger execution
       INSERT INTO debug_log (message) 
       VALUES ('Trigger expenses_after_insert executed for ID: ' || NEW.id);

       INSERT INTO sync_queue (table_name, record_id, action, data)
       SELECT 
         'expenses' as table_name,
         NEW.id as record_id,
         'INSERT' as action,
         json_object(
           'table', 'expenses',
           'id', NEW.id,
           'amount', NEW.amount,
           'description', NEW.description,
           'category', NEW.category,
           'date', NEW.date,
           'created_at', NEW.created_at
         ) as data;
       UPDATE change_tracker SET last_modified = datetime('now') WHERE table_name = 'expenses';
     END;`,

    `CREATE TRIGGER IF NOT EXISTS expenses_after_update AFTER UPDATE ON expenses
     BEGIN
       INSERT INTO sync_queue (table_name, record_id, action, data)
       SELECT 
         'expenses' as table_name,
         NEW.id as record_id,
         'UPDATE' as action,
         json_object(
           'table', 'expenses',
           'id', NEW.id,
           'amount', NEW.amount,
           'description', NEW.description,
           'category', NEW.category,
           'date', NEW.date,
           'created_at', NEW.created_at
         ) as data;
       UPDATE change_tracker SET last_modified = datetime('now') WHERE table_name = 'expenses';
     END;`,

    `CREATE TRIGGER IF NOT EXISTS expenses_after_delete AFTER DELETE ON expenses
     BEGIN
       INSERT INTO sync_queue (table_name, record_id, action, data)
       SELECT 
         'expenses' as table_name,
         OLD.id as record_id,
         'DELETE' as action,
         json_object(
           'table', 'expenses',
           'id', OLD.id
         ) as data;
       UPDATE change_tracker SET last_modified = datetime('now') WHERE table_name = 'expenses';
     END;`
  ];

  // Create all triggers
  for (const trigger of triggers) {
    await database.execAsync(trigger);
  }

  console.log('Database triggers created successfully');
};

// Update last modified timestamp for a table
const updateLastModified = async (tableName: string): Promise<void> => {
  const database = await getDatabase();
  await database.runAsync(
    'UPDATE change_tracker SET last_modified = datetime("now") WHERE table_name = ?',
    [tableName]
  );
};

// Get last modified timestamps
export interface ChangeTracker {
  products_last_modified: string;
  inventory_last_modified: string;
  transactions_last_modified: string;
  expenses_last_modified: string;
}

export const getChangeTrackerStatus = async (): Promise<ChangeTracker> => {
  const database = await getDatabase();
  const result = await database.getAllAsync(`
    SELECT 
      MAX(CASE WHEN table_name = 'products' THEN last_modified END) as products_last_modified,
      MAX(CASE WHEN table_name = 'inventory' THEN last_modified END) as inventory_last_modified,
      MAX(CASE WHEN table_name = 'transactions' THEN last_modified END) as transactions_last_modified,
      MAX(CASE WHEN table_name = 'expenses' THEN last_modified END) as expenses_last_modified
    FROM change_tracker
  `) as Array<{
    products_last_modified: string;
    inventory_last_modified: string;
    transactions_last_modified: string;
    expenses_last_modified: string;
  }>;
  
  const now = new Date().toISOString();
  return {
    products_last_modified: result[0]?.products_last_modified || now,
    inventory_last_modified: result[0]?.inventory_last_modified || now,
    transactions_last_modified: result[0]?.transactions_last_modified || now,
    expenses_last_modified: result[0]?.expenses_last_modified || now
  };
};

// Generate a unique SKU
const generateSKU = async (database: SQLite.SQLiteDatabase, category: string): Promise<string> => {
  // Get category prefix (first 3 letters uppercase)
  const prefix = category.substring(0, 3).toUpperCase();
  
  // Get the highest number used for this category
  const result = await database.getAllAsync(
    'SELECT sku FROM products WHERE category = ? AND sku LIKE ?',
    [category, `${prefix}%`]
  ) as Array<{sku: string}>;
  
  let maxNum = 0;
  result.forEach(row => {
    const match = row.sku.match(/\d+/);
    if (match) {
      const num = parseInt(match[0], 10);
      if (num > maxNum) maxNum = num;
    }
  });
  
  // Generate new SKU with incremented number
  const newNum = maxNum + 1;
  const sku = `${prefix}-${newNum.toString().padStart(4, '0')}`;
  
  // Check if SKU already exists (just in case)
  const exists = await database.getAllAsync(
    'SELECT 1 FROM products WHERE sku = ?',
    [sku]
  ) as Array<{1: number}>;
  
  if (exists.length > 0) {
    // Add random suffix if SKU already exists
    const randomSuffix = Math.random().toString(36).substring(2, 5).toUpperCase();
    return `${sku}-${randomSuffix}`;
  }
  
  return sku;
};

// Product operations
export const addProduct = async (product: Omit<Product, 'id' | 'created_at' | 'updated_at'>): Promise<number> => {
  const database = await getDatabase();
  
  // Generate SKU if not provided
  const sku = product.sku || await generateSKU(database, product.category);
  
  const result = await database.runAsync(
    'INSERT INTO products (name, sku, barcode, category, price, cost, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      product.name, 
      sku, 
      product.barcode || null, 
      product.category, 
      product.price, 
      product.cost || null, 
      product.image_url || null
    ]
  );
  
  const productId = result.lastInsertRowId;
  
  // Create initial inventory record
  await database.runAsync(
    'INSERT INTO inventory (product_id, current_stock, min_stock, max_stock, location) VALUES (?, 0, 0, 100, ?)',
    [productId, 'main']
  );
  
  await updateLastModified('products');
  return productId;
};

export const getProducts = async (): Promise<Product[]> => {
  const database = await getDatabase();
  const result = await database.getAllAsync(`
    SELECT 
      p.*,
      COALESCE(i.current_stock, 0) as current_stock,
      COALESCE(i.min_stock, 0) as min_stock,
      COALESCE(i.max_stock, 100) as max_stock,
      COALESCE(i.location, 'main') as location
    FROM products p
    LEFT JOIN inventory i ON p.id = i.product_id
    ORDER BY p.name
  `);
  return result as Product[];
};

export const updateProduct = async (id: number, product: Partial<Product>): Promise<void> => {
  const database = await getDatabase();
  const fields = Object.keys(product).filter(key => key !== 'id' && key !== 'created_at' && key !== 'updated_at');
  const values = fields.map(field => product[field as keyof Product]).filter(val => val !== undefined);
  
  if (fields.length === 0) return;
  
  const query = `UPDATE products SET ${fields.map(f => `${f} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
  await database.runAsync(query, [...values, id]);
};

export const deleteProduct = async (id: number): Promise<void> => {
  const database = await getDatabase();
  await database.runAsync('DELETE FROM products WHERE id = ?', [id]);
};

export const getProductById = async (id: number): Promise<Product | null> => {
  const database = await getDatabase();
  const result = await database.getFirstAsync('SELECT * FROM products WHERE id = ?', [id]);
  return result as Product | null;
};

export const updateProductStock = async (productId: number, quantity: number): Promise<void> => {
  const database = await getDatabase();
  
  // Check if inventory record exists
  const existingRecord = await database.getFirstAsync(
    'SELECT id FROM inventory WHERE product_id = ?',
    [productId]
  );
  
  if (existingRecord) {
    // Update existing record
    await database.runAsync(
      'UPDATE inventory SET current_stock = current_stock + ?, last_updated = CURRENT_TIMESTAMP WHERE product_id = ?',
      [quantity, productId]
    );
  } else {
    // Insert new record
    await database.runAsync(
      'INSERT INTO inventory (product_id, current_stock, min_stock, max_stock, location) VALUES (?, ?, 0, 100, ?)',
      [productId, Math.max(0, quantity), 'main']
    );
  }
  await updateLastModified('inventory');
};

export const setProductStock = async (productId: number, quantity: number): Promise<void> => {
  const database = await getDatabase();
  
  // Check if inventory record exists
  const existingRecord = await database.getFirstAsync(
    'SELECT id FROM inventory WHERE product_id = ?',
    [productId]
  );
  
  if (existingRecord) {
    // Update existing record
    await database.runAsync(
      'UPDATE inventory SET current_stock = ?, last_updated = CURRENT_TIMESTAMP WHERE product_id = ?',
      [quantity, productId]
    );
  } else {
    // Insert new record
    await database.runAsync(
      'INSERT INTO inventory (product_id, current_stock, min_stock, max_stock, location) VALUES (?, ?, 0, 100, ?)',
      [productId, quantity, 'main']
    );
  }
};

// Inventory operations
export const getInventory = async (): Promise<InventoryItem[]> => {
  const database = await getDatabase();
  const result = await database.getAllAsync(`
    SELECT 
      i.id,
      p.id as product_id,
      p.name as product_name,
      p.sku,
      p.price,
      COALESCE(i.current_stock, 0) as current_stock,
      COALESCE(i.min_stock, 0) as min_stock,
      COALESCE(i.max_stock, 100) as max_stock,
      COALESCE(i.location, 'main') as location,
      COALESCE(i.last_updated, p.created_at) as last_updated
    FROM products p 
    LEFT JOIN inventory i ON p.id = i.product_id 
    ORDER BY p.name
  `);
  return result as InventoryItem[];
};

export const addStockMovement = async (movement: Omit<StockMovement, 'id' | 'created_at'>): Promise<void> => {
  const database = await getDatabase();
  await database.runAsync(
    'INSERT INTO stock_movements (product_id, type, quantity, reason, user) VALUES (?, ?, ?, ?, ?)',
    [movement.product_id, movement.type, movement.quantity, movement.reason, movement.user]
  );
};

// Create inventory records for products that don't have them
export const createMissingInventoryRecords = async (): Promise<void> => {
  const database = await getDatabase();
  
  // Find products without inventory records
  const productsWithoutInventory = await database.getAllAsync(`
    SELECT p.id 
    FROM products p 
    LEFT JOIN inventory i ON p.id = i.product_id 
    WHERE i.id IS NULL
  `);

  // Create inventory records for products that don't have them
  for (const product of productsWithoutInventory) {
    await database.runAsync(
      'INSERT INTO inventory (product_id, current_stock, min_stock, max_stock, location) VALUES (?, 0, ?, 100, ?)',
      [(product as any).id, DEFAULT_MIN_STOCK, 'main']
    );
  }
};

// Dashboard stats
export const getDashboardStats = async (): Promise<DashboardStats> => {
  const database = await getDatabase();
  
  try {
    // Get total products
    const totalProducts = await database.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM products'
    ).then(result => result?.count ?? 0);
    
    // Get out of stock items (including products without inventory records)
    const outOfStock = await database.getFirstAsync<{ count: number }>(`
      SELECT COUNT(*) as count 
      FROM products p 
      LEFT JOIN inventory i ON p.id = i.product_id 
      WHERE i.current_stock IS NULL OR i.current_stock = 0
    `).then(result => result?.count ?? 0);
    
    // Get low stock items with configurable minimum
    const lowStockItems = await database.getFirstAsync<{ count: number }>(`
      SELECT COUNT(*) as count 
      FROM products p 
      JOIN inventory i ON p.id = i.product_id 
      WHERE i.current_stock > 0 
      AND i.current_stock <= CASE 
        WHEN i.min_stock > 0 THEN i.min_stock 
        ELSE ? 
      END
    `, [DEFAULT_MIN_STOCK]).then(result => result?.count ?? 0);
    
    // Get today's transactions
    const today = new Date().toISOString().split('T')[0];
    const recentTransactions = await database.getFirstAsync<{ count: number }>(`
      SELECT COUNT(*) as count 
      FROM transactions 
      WHERE date(created_at) = date('${today}')
    `).then(result => result?.count ?? 0);

    return {
      totalProducts,
      outOfStock,
      lowStockItems,
      recentTransactions
    };
  } catch (error) {
    console.error('Error getting dashboard stats:', error);
    // Return default values on error
    return {
      totalProducts: 0,
      outOfStock: 0,
      lowStockItems: 0,
      recentTransactions: 0
    };
  }
};

// Transaction operations
export const addTransaction = async (transaction: {
  type: 'pos' | 'internal';
  total_amount: number;
  employee_id?: number;
  customer_name?: string;
  payment_method?: string;
  items: Array<{
    product_id: number;
    quantity: number;
    unit_price: number;
    reason?: string;
  }>;
}): Promise<number> => {
  const database = await getDatabase();

  // Start transaction
  await database.execAsync('BEGIN TRANSACTION');

  try {
    // Insert transaction
    const result = await database.runAsync(
      `INSERT INTO transactions (type, total_amount, employee_id, customer_name, payment_method)
       VALUES (?, ?, ?, ?, ?)`,
      [
        transaction.type, 
        transaction.total_amount, 
        transaction.employee_id || null, 
        transaction.customer_name || null, 
        transaction.payment_method || null
      ]
    );

    const transactionId = result.lastInsertRowId;

    // Insert transaction items
    for (const item of transaction.items) {
      await database.runAsync(
        `INSERT INTO transaction_items (transaction_id, product_id, quantity, unit_price, reason)
         VALUES (?, ?, ?, ?, ?)`,
        [transactionId, item.product_id, item.quantity, item.unit_price, item.reason || null]
      );

      // Add stock movement record only (no stock update since it's already done)
      await database.runAsync(
        `INSERT INTO stock_movements (product_id, type, quantity, reason, user)
         VALUES (?, ?, ?, ?, ?)`,
        [item.product_id, 'out', item.quantity, item.reason || 'Sale', 'Current User']
      );
    }

    // Commit transaction
    await database.execAsync('COMMIT');
    await updateLastModified('transactions');

    // Add to sync queue
    await addToSyncQueue('transactions', transactionId, 'INSERT', JSON.stringify(transaction));

    return transactionId;
  } catch (error) {
    // Rollback on error
    await database.execAsync('ROLLBACK');
    throw error;
  }
};

export const getTransactions = async (limit: number = 50): Promise<TransactionWithItems[]> => {
  const database = await getDatabase();

  // First get transactions
  const transactions = await database.getAllAsync(
    `SELECT t.* 
     FROM transactions t
     ORDER BY t.created_at DESC
     LIMIT ?`,
    [limit]
  ) as Transaction[];

  // Add transactions to sync queue
  for (const transaction of transactions) {
    try {
      await addToSyncQueue('transactions', transaction.id, 'INSERT', JSON.stringify({
        ...transaction,
        table: 'transactions'
      }));
    } catch (error) {
      console.log('Transaction already in sync queue:', transaction.id);
    }
  }

  // Then get items for each transaction
  const results = await Promise.all(
    transactions.map(async (transaction) => {
      const items = await database.getAllAsync(
        `SELECT ti.*, p.name as product_name
         FROM transaction_items ti
         JOIN products p ON ti.product_id = p.id
         WHERE ti.transaction_id = ?`,
        [transaction.id]
      ) as TransactionItem[];

      return {
        ...transaction,
        items: items || [],
      };
    })
  );

  return results;
};

export const deleteAllTransactions = async (): Promise<void> => {
  const database = await getDatabase();
  
  try {
    await database.execAsync('BEGIN TRANSACTION');
    
    // Get all transaction IDs before deletion
    const transactions = await database.getAllAsync('SELECT id FROM transactions');
    
    // Delete all transaction items first (due to foreign key constraints)
    await database.execAsync('DELETE FROM transaction_items');
    
    // Delete all transactions
    await database.execAsync('DELETE FROM transactions');
    
    await database.execAsync('COMMIT');
    await updateLastModified('transactions');

    // Add delete operations to sync queue
    for (const transaction of transactions) {
      await addToSyncQueue('transactions', transaction.id, 'DELETE', JSON.stringify({
        id: transaction.id,
        table: 'transactions'
      }));
    }
  } catch (error) {
    await database.execAsync('ROLLBACK');
    console.error('Error deleting transactions:', error);
    throw error;
  }
};

// Sync operations
export const addToSyncQueue = async (tableName: string, recordId: number, action: string, data: string): Promise<void> => {
  const database = await getDatabase();
  console.log(`Adding to sync queue: ${tableName} - ${recordId} - ${action}`);
  
  try {
    // Log the operation
    await database.runAsync(
      'INSERT INTO debug_log (message) VALUES (?)',
      [`Adding to sync queue: ${tableName} - ${recordId} - ${action}`]
    );

    // Add to sync queue
    await database.runAsync(
      'INSERT INTO sync_queue (table_name, record_id, action, data) VALUES (?, ?, ?, ?)',
      [tableName, recordId, action, data]
    );
    console.log('Successfully added to sync queue');
    
    // Log current sync queue state
    const queueCount = await database.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM sync_queue WHERE synced = 0'
    );
    console.log(`Current pending sync items: ${queueCount?.count || 0}`);
  } catch (error) {
    console.error('Error adding to sync queue:', error);
    throw error;
  }
};

// Add sync status checker
export const checkDebugLogs = async (): Promise<void> => {
  const database = await getDatabase();
  console.log('\n=== Debug Logs ===');
  const logs = await database.getAllAsync('SELECT * FROM debug_log ORDER BY timestamp DESC LIMIT 20');
  logs.forEach(log => {
    console.log(`${log.timestamp}: ${log.message}`);
  });
  console.log('=== End Debug Logs ===\n');
};

export const forceAddToSyncQueue = async (): Promise<void> => {
  const database = await getDatabase();
  console.log('\n=== Force Adding Existing Data to Sync Queue ===');

  try {
    // Add existing products
    const products = await database.getAllAsync('SELECT * FROM products');
    for (const product of products) {
      await addToSyncQueue(
        'products',
        product.id,
        'INSERT',
        JSON.stringify({
          table: 'products',
          ...product
        })
      );
    }
    console.log(`Added ${products.length} products to sync queue`);

    // Add existing inventory
    const inventory = await database.getAllAsync('SELECT * FROM inventory');
    for (const item of inventory) {
      await addToSyncQueue(
        'inventory',
        item.id,
        'INSERT',
        JSON.stringify({
          table: 'inventory',
          ...item
        })
      );
    }
    console.log(`Added ${inventory.length} inventory items to sync queue`);

    // Add existing transactions with their items
    const transactions = await database.getAllAsync(`
      SELECT 
        t.id,
        t.type,
        t.total_amount,
        t.employee_id,
        t.customer_name,
        t.payment_method,
        t.created_at
      FROM transactions t
    `);

    // Get all transaction items
    const transactionItems = await database.getAllAsync(`
      SELECT 
        ti.*,
        p.name as product_name
      FROM transaction_items ti
      JOIN products p ON ti.product_id = p.id
    `);

    // Group items by transaction
    const itemsByTransaction = new Map();
    transactionItems.forEach(item => {
      if (!itemsByTransaction.has(item.transaction_id)) {
        itemsByTransaction.set(item.transaction_id, []);
      }
      itemsByTransaction.get(item.transaction_id).push({
        id: item.id,
        transaction_id: item.transaction_id,
        product_id: item.product_id,
        quantity: item.quantity,
        unit_price: item.unit_price,
        reason: item.reason,
        product_name: item.product_name,
        total: item.quantity * item.unit_price
      });
    });

    // Add transactions to sync queue
    for (const transaction of transactions) {
      const items = itemsByTransaction.get(transaction.id) || [];
      const processedTransaction = {
        id: transaction.id,
        type: transaction.type,
        total_amount: transaction.total_amount,
        employee_id: transaction.employee_id,
        customer_name: transaction.customer_name,
        payment_method: transaction.payment_method,
        created_at: transaction.created_at,
        items: items,
        table: 'transactions'
      };

      await addToSyncQueue(
        'transactions',
        transaction.id,
        'INSERT',
        JSON.stringify(processedTransaction)
      );

      // Add each transaction item to sync queue separately
      for (const item of items) {
        await addToSyncQueue(
          'transaction_items',
          item.id,
          'INSERT',
          JSON.stringify({
            ...item,
            table: 'transaction_items'
          })
        );
      }
    }

    // Add existing expenses
    const expenses = await database.getAllAsync('SELECT * FROM expenses');
    for (const expense of expenses) {
      await addToSyncQueue(
        'expenses',
        expense.id,
        'INSERT',
        JSON.stringify({
          table: 'expenses',
          ...expense
        })
      );
    }
    console.log(`Added ${expenses.length} expenses to sync queue`);
    console.log(`Added ${transactions.length} transactions to sync queue`);

  } catch (error) {
    console.error('Error force adding to sync queue:', error);
    throw error;
  }
};

export const checkSyncStatus = async (): Promise<void> => {
  const database = await getDatabase();
  console.log('\n=== Checking Sync Status ===');
  
  // Check debug logs first
  await checkDebugLogs();

  // Check sync_queue table
  const queueCount = await database.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM sync_queue WHERE synced = 0'
  );
  console.log(`Pending sync items: ${queueCount?.count || 0}`);

  // Check products table
  const products = await database.getAllAsync('SELECT * FROM products');
  console.log(`Total products in SQLite: ${products.length}`);
  console.log('Products:', products);

  // Check inventory
  const inventory = await database.getAllAsync('SELECT * FROM inventory');
  console.log(`Total inventory items in SQLite: ${inventory.length}`);
  console.log('Inventory:', inventory);

  // Check sync_queue contents
  const queue = await database.getAllAsync('SELECT * FROM sync_queue WHERE synced = 0');
  console.log('\nPending Sync Queue Items:');
  queue.forEach(item => {
    console.log(`- Table: ${item.table_name}, ID: ${item.record_id}, Action: ${item.action}`);
    console.log('  Data:', item.data);
  });

  console.log('\n=== End Sync Status ===\n');
};

export const getSyncQueue = async (): Promise<any[]> => {
  const database = await getDatabase();
  console.log('Fetching sync queue...');
  
  // Check sync status before fetching
  await checkSyncStatus();
  
  try {
    // Get unsynced changes
    const result = await database.getAllAsync(`
      SELECT 
        sq.*,
        CASE 
          WHEN sq.table_name = 'products' THEN (SELECT json_object(
            'name', p.name,
            'sku', p.sku,
            'barcode', p.barcode,
            'category', p.category,
            'price', p.price,
            'cost', p.cost,
            'image_url', p.image_url
          ) FROM products p WHERE p.id = sq.record_id)
          WHEN sq.table_name = 'inventory' THEN (SELECT json_object(
            'product_id', i.product_id,
            'current_stock', i.current_stock,
            'min_stock', i.min_stock,
            'max_stock', i.max_stock,
            'location', i.location
          ) FROM inventory i WHERE i.id = sq.record_id)
          WHEN sq.table_name = 'transactions' THEN (SELECT json_object(
            'type', t.type,
            'total_amount', t.total_amount,
            'employee_id', t.employee_id,
            'customer_name', t.customer_name,
            'payment_method', t.payment_method
          ) FROM transactions t WHERE t.id = sq.record_id)
          ELSE sq.data
        END as full_data
      FROM sync_queue sq
      WHERE sq.synced = 0
      ORDER BY sq.created_at
    `);

    console.log('Found changes in sync queue:', result.length);
    
    // Format the changes for sync
    const changes = result.map(item => ({
      id: item.record_id.toString(),
      table: item.table_name,
      action: item.action,
      data: {
        ...JSON.parse(item.full_data || '{}'),
        id: item.record_id,
        table: item.table_name
      }
    }));

    console.log('Formatted changes:', changes);
    return changes;
  } catch (error) {
    console.error('Error getting sync queue:', error);
    throw error;
  }
};

export const removeFromSyncQueue = async (id: number): Promise<void> => {
  const database = await getDatabase();
  // Mark as synced instead of deleting
  await database.runAsync(
    'UPDATE sync_queue SET synced = 1 WHERE record_id = ?',
    [id]
  );
  console.log(`Marked sync queue item ${id} as synced`);
};

// Utility functions
export const getDatabaseStats = async (): Promise<any> => {
  const database = await getDatabase();

  const stats = {
    totalProducts: 0,
    outOfStock: 0,
    lowStockItems: 0,
    recentTransactions: 0,
  };

  // Get product count
  const productCount = await database.getFirstAsync('SELECT COUNT(*) as count FROM products');
  stats.totalProducts = (productCount as any)?.count || 0;

  // Get out of stock items
  const outOfStock = await database.getFirstAsync(
    'SELECT COUNT(*) as count FROM inventory WHERE current_stock = 0'
  );
  stats.outOfStock = (outOfStock as any)?.count || 0;

  // Get low stock items
  const lowStock = await database.getFirstAsync(
    `SELECT COUNT(*) as count
     FROM inventory i
     WHERE i.current_stock <= i.min_stock AND i.current_stock > 0`
  );
  stats.lowStockItems = (lowStock as any)?.count || 0;

  // Get recent transactions
  const recentTransactions = await database.getFirstAsync(
    `SELECT COUNT(*) as count
     FROM transactions
     WHERE created_at >= datetime('now', '-1 day')`
  );
  stats.recentTransactions = (recentTransactions as any)?.count || 0;

  return stats;
};

export const getStockMovements = async (productId?: number, limit: number = 50): Promise<any[]> => {
  const database = await getDatabase();

  let query = `
    SELECT sm.*, p.name as product_name
    FROM stock_movements sm
    JOIN products p ON sm.product_id = p.id
  `;
  
  const params: any[] = [];
  
  if (productId) {
    query += ' WHERE sm.product_id = ?';
    params.push(productId);
  }
  
  query += ' ORDER BY sm.created_at DESC LIMIT ?';
  params.push(limit);

  const result = await database.getAllAsync(query, params);
  return result;
};

// Expense operations
export const addExpense = async (expense: {
  amount: number;
  description: string;
  category: string;
  date: string;
}): Promise<number> => {
  const database = await getDatabase();
  
  const result = await database.runAsync(
    'INSERT INTO expenses (amount, description, category, date) VALUES (?, ?, ?, ?)',
    [expense.amount, expense.description, expense.category, expense.date]
  );
  
  await updateLastModified('expenses');
  return result.lastInsertRowId;
};

export const getExpenses = async (startDate?: string, endDate?: string): Promise<ExpenseTransaction[]> => {
  const database = await getDatabase();
  
  let query = 'SELECT * FROM expenses';
  const params: any[] = [];
  
  if (startDate && endDate) {
    query += ' WHERE date BETWEEN ? AND ?';
    params.push(startDate, endDate);
  }
  
  query += ' ORDER BY created_at DESC';
  
  const result = await database.getAllAsync(query, params);
  return result as ExpenseTransaction[];
};

export const deleteExpense = async (id: number): Promise<void> => {
  const database = await getDatabase();
  await database.runAsync('DELETE FROM expenses WHERE id = ?', [id]);
  await updateLastModified('expenses');
};

// Export database functions
export default {
  initDatabase,
  addProduct,
  getProducts,
  updateProduct,
  deleteProduct,
  setProductStock,
  getInventory,
  addTransaction,
  getTransactions,
  addStockMovement,
  getStockMovements,
  addToSyncQueue,
  getSyncQueue,
  removeFromSyncQueue,
  getDatabaseStats,
  deleteAllTransactions,
  getChangeTrackerStatus,
  addExpense,
  getExpenses,
  deleteExpense,
}; 