import apiClient from './apiClient';

export const paymentService = {
  async getAllAdminPayments() {
    return await apiClient.get('/payments/admin/all');
  },

  async getOrderPaymentStatus(razorpayOrderId) {
    try {
      return await apiClient.get(`/magic-checkout/status/${encodeURIComponent(razorpayOrderId)}`);
    } catch {
      return await apiClient.get(`/payments/order-status/${encodeURIComponent(razorpayOrderId)}`);
    }
  },

  // Razorpay Magic 1-Click Checkout endpoints
  async createMagicOrder(amount, receipt, notes = {}, lineItems = []) {
    try {
      return await apiClient.post('/magic-checkout/create-order', {
        amount,
        receipt,
        notes,
        line_items: lineItems,
      });
    } catch (err) {
      const msg = String(err?.message || '').toLowerCase();
      const isRouteMissing = msg.includes('cannot post') || msg.includes('404');
      if (!isRouteMissing) {
        throw err;
      }
      return await apiClient.post('/payments/create-order', {
        amount,
        receipt,
        notes,
        line_items: lineItems,
      });
    }
  },

  async verifyMagicPayment(payload) {
    return await apiClient.post('/magic-checkout/verify', payload);
  },
};

export default paymentService;
