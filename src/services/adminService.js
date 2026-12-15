import apiClient from './apiClient';

export const adminService = {
  async getDashboardMetrics() {
    return await apiClient.get('/admin/dashboard');
  },

  async getAnalyticsData(period = '30d') {
    return await apiClient.get(`/admin/analytics?period=${period}`);
  },

  async getSalesReport() {
    return await apiClient.get('/admin/reports/sales');
  },

  async getGstReport() {
    return await apiClient.get('/admin/reports/gst');
  },

  async getStoreSettings() {
    return await apiClient.get('/settings');
  },

  async updateStoreSettings(settings) {
    return await apiClient.patch('/settings', settings);
  },

  async getInventoryList() {
    return await apiClient.get('/inventory');
  },

  async getLowStockProducts(threshold = 10) {
    return await apiClient.get(`/inventory/low-stock?threshold=${threshold}`);
  },

  async getInventoryLogs(limit = 50) {
    return await apiClient.get(`/inventory/logs?limit=${limit}`);
  },

  async getProductInventoryLogs(productId) {
    return await apiClient.get(`/inventory/${encodeURIComponent(productId)}/logs`);
  },

  async adjustStock(productId, payloadOrQty, reason) {
    const body =
      typeof payloadOrQty === 'object' && payloadOrQty !== null
        ? payloadOrQty
        : { adjustment: payloadOrQty, reason };
    return await apiClient.patch(`/inventory/${encodeURIComponent(productId)}/adjust`, body);
  },

  async updateProductThreshold(productId, lowStockThreshold) {
    return await apiClient.patch(`/inventory/${encodeURIComponent(productId)}/threshold`, {
      lowStockThreshold,
    });
  },
};
