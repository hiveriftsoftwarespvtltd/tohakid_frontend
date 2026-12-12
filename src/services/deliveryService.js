import apiClient from './apiClient';

export const deliveryService = {
  async getConfigStatus() {
    return await apiClient.get('/delivery/config-status');
  },

  async checkServiceability(pincode) {
    const cleanPin = encodeURIComponent(String(pincode || '').trim());
    return await apiClient.get(`/delivery/serviceability/${cleanPin}`);
  },

  async calculateShippingCost(payload) {
    return await apiClient.post('/delivery/calculate-shipping', payload);
  },

  async getOrderDeliveryInfo(orderId) {
    return await apiClient.get(`/delivery/orders/${encodeURIComponent(orderId)}`);
  },

  async createShipment(payload) {
    return await apiClient.post('/delivery/shipments', payload);
  },

  async generateOrSyncAwb(orderId) {
    return await apiClient.post(`/delivery/shipments/${encodeURIComponent(orderId)}/awb`, {});
  },

  async generateShippingLabel(orderId) {
    return await apiClient.get(`/delivery/shipments/${encodeURIComponent(orderId)}/label`);
  },

  async downloadShippingLabelPdf(orderId, pdfSize = '4R') {
    const query = pdfSize ? `?pdfSize=${encodeURIComponent(pdfSize)}` : '';
    try {
      const blob = await apiClient.get(
        `/delivery/shipments/${encodeURIComponent(orderId)}/label/pdf${query}`,
        { responseType: 'blob' },
      );
      return blob;
    } catch (err) {
      if (err?.message && err.message !== 'API Request Failed') {
        throw err;
      }
      throw new Error('Failed to download Delhivery PDF shipping label.');
    }
  },

  async raisePickupRequest(payload) {
    return await apiClient.post('/delivery/pickup-request', payload);
  },

  async trackShipment(orderId, refresh = false) {
    const query = refresh ? '?refresh=true' : '';
    return await apiClient.get(`/delivery/track/${encodeURIComponent(orderId)}${query}`);
  },

  async refreshTracking(orderId) {
    return await apiClient.post(`/delivery/track/${encodeURIComponent(orderId)}/refresh`, {});
  },
};

export default deliveryService;
