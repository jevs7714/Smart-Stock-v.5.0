import * as SQLite from 'expo-sqlite';

// Get database instance
const getDatabase = (): SQLite.SQLiteDatabase => {
    return SQLite.openDatabase('smartstock.db');
};

export interface ReportMetrics {
    totalSales: number;
    totalTransactions: number;
    averageTransactionValue: number;
    outOfStockCount: number;
    lowStockCount: number;
}

export const getReportMetrics = async (startDate: string, endDate: string): Promise<ReportMetrics> => {
    const database = getDatabase();
    
    try {
        // Get transaction metrics in a single query
        const transactionMetrics = await database.execAsync(`
            SELECT 
                COALESCE(SUM(total_amount), 0) as totalSales,
                COUNT(*) as totalTransactions,
                COALESCE(AVG(total_amount), 0) as averageTransactionValue
            FROM transactions
            WHERE created_at BETWEEN ? AND ?
        `, [startDate, endDate]);

        // Get stock metrics in a single query
        const stockMetrics = await database.execAsync(`
            SELECT 
                SUM(CASE WHEN current_stock = 0 THEN 1 ELSE 0 END) as outOfStock,
                SUM(CASE WHEN current_stock > 0 AND current_stock <= COALESCE(min_stock, 5) THEN 1 ELSE 0 END) as lowStock
            FROM inventory
        `);

        return {
            totalSales: transactionMetrics[0]?.totalSales || 0,
            totalTransactions: transactionMetrics[0]?.totalTransactions || 0,
            averageTransactionValue: transactionMetrics[0]?.averageTransactionValue || 0,
            outOfStockCount: stockMetrics[0]?.outOfStock || 0,
            lowStockCount: stockMetrics[0]?.lowStock || 0
        };
    } catch (error) {
        console.error('Error getting report metrics:', error);
        throw error;
    }
};

export const getTopSellingProducts = async (startDate: string, endDate: string, limit: number = 5) => {
    const database = getDatabase();
    
    try {
        const topProducts = await database.execAsync(`
            SELECT 
                p.name as name,
                SUM(ti.quantity) as sales,
                SUM(ti.quantity * ti.unit_price) as revenue
            FROM transaction_items ti
            JOIN products p ON ti.product_id = p.id
            JOIN transactions t ON ti.transaction_id = t.id
            WHERE t.created_at BETWEEN ? AND ?
            GROUP BY p.id, p.name
            ORDER BY revenue DESC
            LIMIT ?
        `, [startDate, endDate, limit]);

        return topProducts;
    } catch (error) {
        console.error('Error getting top selling products:', error);
        throw error;
    }
};

export const getRecentTransactions = async (startDate: string, endDate: string, limit: number = 10) => {
    const database = getDatabase();
    
    try {
        const transactions = await database.execAsync(`
            SELECT 
                t.id,
                t.type,
                t.total_amount as amount,
                t.created_at as date,
                json_group_array(
                    json_object(
                        'id', ti.id,
                        'product_id', ti.product_id,
                        'quantity', ti.quantity,
                        'unit_price', ti.unit_price,
                        'product_name', (SELECT name FROM products WHERE id = ti.product_id)
                    )
                ) as items
            FROM transactions t
            LEFT JOIN transaction_items ti ON t.id = ti.transaction_id
            WHERE t.created_at BETWEEN ? AND ?
            GROUP BY t.id
            ORDER BY t.created_at DESC
            LIMIT ?
        `, [startDate, endDate, limit]);

        return transactions.map(t => ({
            ...t,
            items: JSON.parse(t.items || '[]')
        }));
    } catch (error) {
        console.error('Error getting recent transactions:', error);
        throw error;
    }
};