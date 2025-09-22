import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';

export interface ExcelExportData {
  period: string;
  totalSales: number;
  totalTransactions: number;
  averageTransactionValue: number;
  lowStockItems: number;
  outOfStockItems: number;
  topSellingProducts: Array<{ name: string; sales: number; revenue: number }>;
  recentTransactions: Array<{ type: string; amount: number; date: string }>;
}

export class ExcelExportService {
  // Generate Excel-compatible HTML content
  async exportToExcel(data: ExcelExportData): Promise<string> {
    try {
      const fileName = `SmartStock_Report_${data.period}_${new Date().toISOString().split('T')[0]}.html`;
      const filePath = `${FileSystem.cacheDirectory}${fileName}`;
      
      // Create HTML content that Excel can open
      const htmlContent = this.generateExcelHTML(data);
      
      await FileSystem.writeAsStringAsync(filePath, htmlContent, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      
      return filePath;
    } catch (error) {
      console.error('Excel export failed:', error);
      throw new Error('Failed to export Excel file');
    }
  }

  // Generate HTML content optimized for Excel
  private generateExcelHTML(data: ExcelExportData): string {
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>Smart Stock Report - ${data.period}</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; }
            .header { text-align: center; border-bottom: 2px solid #007AFF; padding-bottom: 20px; margin-bottom: 30px; }
            .title { color: #007AFF; font-size: 24px; margin: 0; }
            .subtitle { color: #666; font-size: 16px; margin: 5px 0; }
            .summary-table { width: 100%; border-collapse: collapse; margin-bottom: 30px; }
            .summary-table th, .summary-table td { padding: 12px; text-align: left; border: 1px solid #ddd; }
            .summary-table th { background: #f8f9fa; font-weight: bold; color: #333; }
            .summary-table td { background: #ffffff; }
            .section { margin-bottom: 30px; }
            .section-title { font-size: 20px; font-weight: bold; color: #333; margin-bottom: 15px; border-bottom: 1px solid #ddd; padding-bottom: 5px; }
            .data-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
            .data-table th, .data-table td { padding: 10px; text-align: left; border: 1px solid #ddd; }
            .data-table th { background: #f8f9fa; font-weight: bold; color: #333; }
            .data-table td { background: #ffffff; }
            .footer { text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #ddd; color: #666; font-size: 12px; }
            .highlight { background: #e8f4fd; }
            .success { color: #28a745; }
            .warning { color: #ffc107; }
            .danger { color: #dc3545; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1 class="title">Smart Stock Report</h1>
            <p class="subtitle">${data.period} • Generated on ${new Date().toLocaleDateString()}</p>
          </div>

          <!-- Summary Statistics -->
          <div class="section">
            <h2 class="section-title">Summary Statistics</h2>
            <table class="summary-table">
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>Value</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Period</td>
                  <td>${data.period}</td>
                  <td>-</td>
                </tr>
                <tr>
                  <td>Total Sales</td>
                  <td>₱${data.totalSales.toLocaleString()}</td>
                  <td class="success">✓</td>
                </tr>
                <tr>
                  <td>Total Transactions</td>
                  <td>${data.totalTransactions}</td>
                  <td class="success">✓</td>
                </tr>
                <tr>
                  <td>Average Transaction Value</td>
                  <td>₱${data.averageTransactionValue.toLocaleString()}</td>
                  <td class="success">✓</td>
                </tr>
                <tr>
                  <td>Low Stock Items</td>
                  <td>${data.lowStockItems}</td>
                  <td class="${data.lowStockItems > 0 ? 'warning' : 'success'}">${data.lowStockItems > 0 ? '⚠' : '✓'}</td>
                </tr>
                <tr>
                  <td>Out of Stock Items</td>
                  <td>${data.outOfStockItems}</td>
                  <td class="${data.outOfStockItems > 0 ? 'danger' : 'success'}">${data.outOfStockItems > 0 ? '⚠' : '✓'}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Top Selling Products -->
          <div class="section">
            <h2 class="section-title">Top Selling Products</h2>
            <table class="data-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Product Name</th>
                  <th>Units Sold</th>
                  <th>Revenue</th>
                  <th>Performance</th>
                </tr>
              </thead>
              <tbody>
                ${data.topSellingProducts.map((product, index) => `
                  <tr class="${index < 3 ? 'highlight' : ''}">
                    <td>${index + 1}</td>
                    <td>${product.name}</td>
                    <td>${product.sales}</td>
                    <td>₱${product.revenue.toLocaleString()}</td>
                    <td>${this.getPerformanceIndicator(product.revenue, data.totalSales)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>

          <!-- Recent Transactions -->
          <div class="section">
            <h2 class="section-title">Recent Transactions</h2>
            <table class="data-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Amount</th>
                  <th>Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${data.recentTransactions.map(transaction => `
                  <tr>
                    <td>${transaction.type}</td>
                    <td>₱${transaction.amount.toLocaleString()}</td>
                    <td>${transaction.date}</td>
                    <td class="success">Completed</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>

          <!-- Business Insights -->
          <div class="section">
            <h2 class="section-title">Business Insights</h2>
            <table class="summary-table">
              <tbody>
                <tr>
                  <td><strong>Sales Performance</strong></td>
                  <td>${this.generateSalesInsight(data)}</td>
                </tr>
                <tr>
                  <td><strong>Inventory Health</strong></td>
                  <td>${this.generateInventoryInsight(data)}</td>
                </tr>
                <tr>
                  <td><strong>Recommendations</strong></td>
                  <td>${this.generateRecommendations(data)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="footer">
            <p><strong>Smart Stock Inventory Management System</strong></p>
            <p>Report generated on ${new Date().toLocaleString()}</p>
            <p>This report contains confidential business information</p>
          </div>
        </body>
      </html>
    `;
  }

  // Generate performance indicators
  private getPerformanceIndicator(revenue: number, totalSales: number): string {
    const percentage = (revenue / totalSales) * 100;
    if (percentage >= 20) return '🏆 Top Performer';
    if (percentage >= 10) return '⭐ High Performer';
    if (percentage >= 5) return '📈 Good Performer';
    return '📊 Standard';
  }

  // Generate sales insights
  private generateSalesInsight(data: ExcelExportData): string {
    if (data.totalSales === 0) return 'No sales data available for this period';
    
    const avgTransaction = data.averageTransactionValue;
    if (avgTransaction > 1000) return 'High-value transactions driving revenue';
    if (avgTransaction > 500) return 'Moderate transaction values with good volume';
    return 'High-volume, low-value transactions';
  }

  // Generate inventory insights
  private generateInventoryInsight(data: ExcelExportData): string {
    const totalItems = data.lowStockItems + data.outOfStockItems;
    if (totalItems === 0) return 'Excellent inventory health - all items well-stocked';
    if (data.outOfStockItems > 0) return `⚠️ ${data.outOfStockItems} items need immediate restocking`;
    return `⚠️ ${data.lowStockItems} items approaching low stock levels`;
  }

  // Generate business recommendations
  private generateRecommendations(data: ExcelExportData): string {
    const recommendations = [];
    
    if (data.outOfStockItems > 0) {
      recommendations.push('Restock out-of-stock items immediately');
    }
    if (data.lowStockItems > 0) {
      recommendations.push('Review low stock items for reorder');
    }
    if (data.averageTransactionValue < 500) {
      recommendations.push('Consider upselling strategies to increase transaction value');
    }
    if (data.totalTransactions === 0) {
      recommendations.push('Focus on sales generation and customer acquisition');
    }
    
    return recommendations.length > 0 ? recommendations.join('; ') : 'Business operations are optimal';
  }

  // Share the exported file
  async shareExcelFile(filePath: string): Promise<void> {
    try {
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(filePath, {
          mimeType: 'application/vnd.ms-excel',
          dialogTitle: 'Share Smart Stock Excel Report',
        });
      } else {
        // Fallback: Save to device
        await this.saveToDevice(filePath);
      }
    } catch (error) {
      console.error('Failed to share Excel file:', error);
      throw error;
    }
  }

  // Save to device as fallback
  private async saveToDevice(filePath: string): Promise<void> {
    try {
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status === 'granted') {
        const asset = await MediaLibrary.createAssetAsync(filePath);
        await MediaLibrary.createAlbumAsync('Smart Stock Reports', asset, false);
      }
    } catch (error) {
      console.error('Failed to save to device:', error);
    }
  }
}

export default new ExcelExportService();
