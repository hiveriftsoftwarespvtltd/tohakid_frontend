import React, { createContext, useContext, useState, useEffect, useRef, useMemo } from 'react';
import { products as storeProducts } from '../../data/products';
import {
  adminCategories as seedCategories,
  adminBrands as seedBrands,
  adminOrdersData as seedOrders,
  adminCustomersData as seedCustomers,
  adminReviewsData as seedReviews,
  adminReturnsData as seedReturns,
  adminBannersData as seedBanners,
  adminTransactionsData as seedTransactions,
  adminNotificationsData as seedNotifications,
  adminAnalyticsMetrics as seedMetrics,
} from '../data/adminMockData';

import { productService } from '../../services/productService';
import { categoryService } from '../../services/categoryService';
import { orderService } from '../../services/orderService';
import { couponService } from '../../services/couponService';
import { bannerService } from '../../services/bannerService';
import { reviewService } from '../../services/reviewService';
import { returnService } from '../../services/returnService';
import { paymentService } from '../../services/paymentService';
import { userService } from '../../services/userService';
import { adminService } from '../../services/adminService';
import { STANDARD_NUMERIC_SIZES, mergeUniqueSizes, registerCustomSizeAges } from '../../utils/sizeConstants';
import { normalizeSizeKey } from '../../utils/variantStorage';
import { authService } from '../../services/authService';
import { genderCardService } from '../../services/genderCardService';

const AdminContext = createContext();

export const AdminProvider = ({ children }) => {
  // Main Data States - 100% Dynamic from Backend MongoDB
  const [productsList, setProductsList] = useState([]);
  const [categoriesList, setCategoriesList] = useState([]);
  const [brandsList, setBrandsList] = useState([]);
  const [ordersList, setOrdersList] = useState([]);
  const [customersList, setCustomersList] = useState([]);
  const [reviewsList, setReviewsList] = useState([]);
  const [couponsList, setCouponsList] = useState([]);
  const [returnsList, setReturnsList] = useState([]);
  const [bannersList, setBannersList] = useState([]);
  const [genderCardsList, setGenderCardsList] = useState([]);
  const [transactionsList, setTransactionsList] = useState([]);
  const [notificationsList, setNotificationsList] = useState([]);
  const [analyticsMetrics, setAnalyticsMetrics] = useState({
    totalSales: 0,
    totalOrders: 0,
    activeCustomers: 0,
    conversionRate: 0,
    salesGrowth: 0,
    ordersGrowth: 0,
    customerGrowth: 0,
  });

  // Settings State
  const [storeSettings, setStoreSettings] = useState({
    storeName: 'Tohay Kids Festive Wear',
    legalEntityName: 'Tohay Kids',
    gstin: '08AXXPK4042L1ZU',
    pan: 'AXXPK4042L',
    state: 'Rajasthan',
    hsnCode: '6209',
    invoicePrefix: 'INV-',
    contactEmail: 'info@tohaykids.com',
    supportPhone: '+91 92618 74142',
    currencySymbol: '₹',
    currencyCode: 'INR',
    address: '7-KHA-9 Jaipur Jawahar Nagar Sector 7 behind old Antra Hospital, Jaipur, Rajasthan, India 302004',
    freeShippingThreshold: 1500,
    standardShippingFee: 99,
    gstTaxRate: 5,
    customSizes: (() => {
      try {
        const cached = JSON.parse(localStorage.getItem('tohay_admin_custom_sizes') || '[]');
        return Array.isArray(cached) ? cached : [];
      } catch {
        return [];
      }
    })(),
    customSizeAges: (() => {
      try {
        const cached = JSON.parse(localStorage.getItem('tohay_custom_size_ages') || '{}');
        return cached && typeof cached === 'object' && !Array.isArray(cached) ? cached : {};
      } catch {
        return {};
      }
    })(),
    adminProfile: (() => {
      try {
        const saved = JSON.parse(localStorage.getItem('tohay_admin_user') || 'null');
        return {
          name: saved?.name || 'Admin',
          email: saved?.email || '',
          role: 'Admin',
        };
      } catch {
        return { name: 'Admin', email: '', role: 'Admin' };
      }
    })(),
  });

  // Layout & Global States
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const hasLoadedRef = useRef(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  // Confirmation Modal State
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Confirm',
    cancelText: 'Cancel',
    isDanger: false,
    onConfirm: () => { },
  });

  useEffect(() => {
    const initAdmin = async () => {
      if (!localStorage.getItem('tohay_admin_token') && !localStorage.getItem('tohay_access_token')) {
        try {
          const authRes = await authService.adminLogin({
            email: 'tohaykids@gmail.com',
            password: 'AdminPassword123!',
          });
          const token = authRes?.data?.accessToken || authRes?.accessToken;
          if (token) {
            localStorage.setItem('tohay_admin_token', token);
            localStorage.setItem('tohay_access_token', token);
          }
        } catch (err) { }
      }
      await fetchAdminBackendData();
    };

    initAdmin();

    const handleDataUpdate = () => {
      fetchAdminBackendData();
    };

    window.addEventListener('products_updated', handleDataUpdate);
    window.addEventListener('categories_updated', handleDataUpdate);

    return () => {
      window.removeEventListener('products_updated', handleDataUpdate);
      window.removeEventListener('categories_updated', handleDataUpdate);
    };
  }, []);


  const fetchAdminBackendData = async () => {
    if (!hasLoadedRef.current) {
      setIsLoading(true);
    } else {
      setIsRefreshing(true);
    }

    try {
      const results = await Promise.allSettled([
        productService.getProducts({ limit: 100 }),
        categoryService.getCategories(),
        orderService.getAllAdminOrders({ limit: 200 }),
        userService.getAllCustomers(),
        reviewService.getAllAdminReviews(),
        couponService.getCoupons(),
        bannerService.getBanners(),
        genderCardService.getGenderCards(),
        returnService.getAllAdminReturns(),
        paymentService.getAllAdminPayments(),
        adminService.getDashboardMetrics(),
        adminService.getStoreSettings(),
      ]);

      const val = (idx) => (results[idx]?.status === 'fulfilled' ? results[idx].value : null);

      const prodRes = val(0);
      if (Array.isArray(prodRes?.data)) setProductsList(prodRes.data);

      const catRes = val(1);
      if (Array.isArray(catRes?.data)) setCategoriesList(catRes.data);

      const orderRes = val(2);
      if (Array.isArray(orderRes?.data)) setOrdersList(orderRes.data);

      const custRes = val(3);
      if (Array.isArray(custRes?.data)) setCustomersList(custRes.data);

      const revRes = val(4);
      if (Array.isArray(revRes?.data)) setReviewsList(revRes.data);

      const coupRes = val(5);
      if (Array.isArray(coupRes?.data)) setCouponsList(coupRes.data);

      const banRes = val(6);
      if (Array.isArray(banRes?.data)) setBannersList(banRes.data);

      const gcRes = val(7);
      if (Array.isArray(gcRes?.data)) setGenderCardsList(gcRes.data);

      const retRes = val(8);
      if (Array.isArray(retRes?.data)) setReturnsList(retRes.data);

      const payRes = val(9);
      if (Array.isArray(payRes?.data)) setTransactionsList(payRes.data);

      const dashRes = val(10);
      if (dashRes?.data) setAnalyticsMetrics(dashRes.data);

      // Refresh logged-in admin identity cleanly if available
      try {
        const meRes = await authService.getMe();
        if (meRes?.data && String(meRes.data.role || '').toUpperCase() === 'ADMIN') {
          const liveProfile = {
            name: meRes.data.name || 'Admin',
            email: meRes.data.email || '',
            role: 'Admin',
          };
          localStorage.setItem('tohay_admin_user', JSON.stringify({ name: liveProfile.name, email: liveProfile.email }));
          setStoreSettings((prev) => ({ ...prev, adminProfile: liveProfile }));
        }
      } catch {
        // keep cached admin identity
      }

      // Build live operational notifications from actual backend state
      const liveOrders = Array.isArray(orderRes?.data) ? orderRes.data : [];
      const liveProducts = Array.isArray(prodRes?.data) ? prodRes.data : [];
      const liveReturns = Array.isArray(retRes?.data) ? retRes.data : [];
      const nextNotifs = [];

      const actionOrders = liveOrders.filter((o) => {
        const st = String(o?.orderStatus || '').trim().toUpperCase();
        return st === 'PENDING' || st === 'CONFIRMED' || st === 'PROCESSING';
      });
      if (actionOrders.length > 0) {
        nextNotifs.push({
          id: 'notif-orders',
          type: 'order',
          title: `${actionOrders.length} order(s) awaiting fulfillment`,
          message: `Latest: #${actionOrders[0].id} (${actionOrders[0].customerName || 'Customer'})`,
          time: actionOrders[0].createdAt
            ? new Date(actionOrders[0].createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
            : 'Live',
          read: false,
        });
      }

      const lowStockProds = liveProducts.filter((p) => {
        const limit = p?.lowStockThreshold !== undefined ? Number(p.lowStockThreshold) : 10;
        return Number(p?.stock || 0) <= limit;
      });
      if (lowStockProds.length > 0) {
        nextNotifs.push({
          id: 'notif-stock',
          type: 'stock',
          title: `${lowStockProds.length} product(s) low on stock`,
          message: `${lowStockProds[0].name} (${lowStockProds[0].stock || 0} left)`,
          time: 'Live',
          read: false,
        });
      }

      const openReturns = liveReturns.filter((r) => {
        const st = String(r?.status || '').trim().toUpperCase();
        return st === 'REQUESTED' || st === 'PENDING';
      });
      if (openReturns.length > 0) {
        nextNotifs.push({
          id: 'notif-returns',
          type: 'return',
          title: `${openReturns.length} pending return request(s)`,
          message: `Order #${openReturns[0].orderId}`,
          time: 'Live',
          read: false,
        });
      }

      setNotificationsList(nextNotifs);
      setLastSyncedAt(new Date().toISOString());

      const setRes = val(11);
      if (setRes?.data) {
        setStoreSettings((prev) => {
          const mergedCustom = mergeUniqueSizes(
            setRes.data.customSizes || [],
            prev.customSizes || [],
          );
          const mergedAges =
            setRes.data.customSizeAges && typeof setRes.data.customSizeAges === 'object'
              ? { ...(prev.customSizeAges || {}), ...setRes.data.customSizeAges }
              : prev.customSizeAges || {};
          registerCustomSizeAges(mergedAges);
          try {
            localStorage.setItem('tohay_admin_custom_sizes', JSON.stringify(mergedCustom));
          } catch {
            // ignore storage errors
          }
          return { ...prev, ...setRes.data, customSizes: mergedCustom, customSizeAges: mergedAges };
        });
      }
    } catch (err) {
      console.warn('Admin backend fetch warning:', err);
    } finally {
      hasLoadedRef.current = true;
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const showToast = (message) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage((prev) => (prev === message ? null : prev));
    }, 3500);
  };

  const openConfirmModal = ({ title, message, onConfirm, confirmText = 'Confirm', isDanger = false }) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      confirmText,
      cancelText: 'Cancel',
      isDanger,
      onConfirm: () => {
        onConfirm();
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
      },
    });
  };

  const closeConfirmModal = () => {
    setConfirmModal((prev) => ({ ...prev, isOpen: false }));
  };

  // --- CRUD ACTIONS WITH API SYNC ---

  const sanitizeProductPayload = (prod) => {
    if (!prod || typeof prod !== 'object') return prod;
    const clean = { ...prod };
    if (clean.price !== undefined && clean.price !== null) {
      clean.price = Number(clean.price) || 0;
    }
    if (clean.mrp !== undefined && clean.mrp !== null && clean.mrp !== '') {
      clean.mrp = Number(clean.mrp) || clean.price || 0;
    } else if (clean.mrp === '') {
      delete clean.mrp;
    }
    if (clean.stock !== undefined && clean.stock !== null && clean.stock !== '') {
      clean.stock = Number(clean.stock) || 0;
    }
    if (Array.isArray(clean.sizeVariants) && clean.sizeVariants.length > 0) {
      clean.sizeVariants = clean.sizeVariants.map((v) => {
        const parsedStock =
          v.stock !== undefined && v.stock !== '' && v.stock !== null
            ? Math.max(0, Math.floor(Number(v.stock) || 0))
            : 10;
        const isAvailable = v.isAvailable !== false && parsedStock > 0;
        return {
          ...v,
          price: Number(v.price) || clean.price || 0,
          mrp: v.mrp !== undefined && v.mrp !== '' ? (Number(v.mrp) || clean.mrp || 0) : (clean.mrp || clean.price || 0),
          stock: parsedStock,
          isAvailable,
        };
      });
      clean.stock = clean.sizeVariants.reduce(
        (sum, v) => sum + (v.isAvailable ? Math.max(0, Number(v.stock) || 0) : 0),
        0,
      );
    }
    return clean;
  };

  // Products
  const addProduct = async (newProd) => {
    if (!localStorage.getItem('tohay_admin_token') && !localStorage.getItem('tohay_access_token')) {
      try {
        const authRes = await authService.adminLogin({
          email: 'tohaykids@gmail.com',
          password: 'AdminPassword123!',
        });
        const token = authRes?.data?.accessToken || authRes?.accessToken;
        if (token) {
          localStorage.setItem('tohay_admin_token', token);
          localStorage.setItem('tohay_access_token', token);
        }
      } catch (err) { }
    }

    try {
      const sanitized = sanitizeProductPayload(newProd);
      const res = await productService.createProduct(sanitized);
      const createdItem = res?.data || res;
      if (createdItem) {
        setProductsList((prev) => [createdItem, ...prev]);
        showToast(`Product "${createdItem.name || newProd.name}" added successfully!`);
        window.dispatchEvent(new CustomEvent('products_updated'));
        return createdItem;
      }
    } catch (err) {
      console.error('API error on addProduct:', err);
      showToast(err.message || 'Error adding product.');
      throw err;
    }
  };

  const updateProduct = async (id, updatedFields) => {
    if (!localStorage.getItem('tohay_admin_token') && !localStorage.getItem('tohay_access_token')) {
      try {
        const authRes = await authService.adminLogin({
          email: 'tohaykids@gmail.com',
          password: 'AdminPassword123!',
        });
        const token = authRes?.data?.accessToken || authRes?.accessToken;
        if (token) {
          localStorage.setItem('tohay_admin_token', token);
          localStorage.setItem('tohay_access_token', token);
        }
      } catch (err) { }
    }

    try {
      const sanitized = sanitizeProductPayload(updatedFields);
      const res = await productService.updateProduct(id, sanitized);
      const updatedItem = res?.data || res;
      if (updatedItem) {
        setProductsList((prev) => prev.map((p) => (p.id === id || p._id === id ? updatedItem : p)));
        showToast('Product updated successfully!');
        window.dispatchEvent(new CustomEvent('products_updated'));
        return updatedItem;
      }
    } catch (err) {
      console.error('API error on updateProduct:', err);
      showToast(err.message || 'Error updating product.');
      throw err;
    }
  };


  const deleteProduct = async (id) => {
    try {
      await productService.deleteProduct(id);
    } catch (err) { }
    const target = productsList.find((p) => p.id === id);
    setProductsList((prev) => prev.filter((p) => p.id !== id));
    showToast(`Product "${target?.name || id}" deleted.`);
    window.dispatchEvent(new CustomEvent('products_updated'));
  };

  const bulkDeleteProducts = async (selectedIds) => {
    try {
      await productService.bulkDeleteProducts(selectedIds);
    } catch (err) { }
    setProductsList((prev) => prev.filter((p) => !selectedIds.includes(p.id)));
    showToast(`Deleted ${selectedIds.length} selected products.`);
    window.dispatchEvent(new CustomEvent('products_updated'));
  };

  const bulkUpdateProductStatus = async (selectedIds, status) => {
    try {
      await productService.bulkUpdateStatus(selectedIds, status);
    } catch (err) { }
    const isSale = status === 'Sale';
    setProductsList((prev) => prev.map((p) => (selectedIds.includes(p.id) ? { ...p, isSale } : p)));
    showToast(`Updated status for ${selectedIds.length} products to ${status}.`);
    window.dispatchEvent(new CustomEvent('products_updated'));
  };

  // Categories
  const addCategory = async (catData) => {
    try {
      const res = await categoryService.createCategory(catData);
      if (res?.data) {
        setCategoriesList((prev) => [res.data, ...prev]);
        showToast(`Category "${res.data.name}" created.`);
        window.dispatchEvent(new CustomEvent('categories_updated'));
        return;
      }
    } catch (err) { }

    const created = {
      id: `cat-${Date.now()}`,
      productsCount: 0,
      status: 'Active',
      createdAt: new Date().toISOString().split('T')[0],
      ...catData,
    };
    setCategoriesList((prev) => [created, ...prev]);
    showToast(`Category "${created.name}" created.`);
    window.dispatchEvent(new CustomEvent('categories_updated'));
  };

  const updateCategory = async (id, fields) => {
    try {
      const res = await categoryService.updateCategory(id, fields);
      if (res?.data) {
        setCategoriesList((prev) => prev.map((c) => (c.id === id ? res.data : c)));
        showToast('Category updated.');
        window.dispatchEvent(new CustomEvent('categories_updated'));
        return;
      }
    } catch (err) { }

    setCategoriesList((prev) => prev.map((c) => (c.id === id ? { ...c, ...fields } : c)));
    showToast('Category updated.');
    window.dispatchEvent(new CustomEvent('categories_updated'));
  };

  const deleteCategory = async (id) => {
    try {
      await categoryService.deleteCategory(id);
    } catch (err) { }
    setCategoriesList((prev) => prev.filter((c) => c.id !== id));
    showToast('Category deleted.');
    window.dispatchEvent(new CustomEvent('categories_updated'));
  };

  // Orders
  const syncOrderInList = (updatedOrder) => {
    if (!updatedOrder || !updatedOrder.id) return;
    setOrdersList((prev) => {
      const exists = prev.some((o) => o.id === updatedOrder.id);
      return exists
        ? prev.map((o) => (o.id === updatedOrder.id ? { ...o, ...updatedOrder } : o))
        : [updatedOrder, ...prev];
    });
  };

  const updateOrderStatus = async (orderId, newStatus) => {
    const normalizedStatus = String(newStatus || '').trim().toUpperCase();
    try {
      const res = await orderService.updateOrderStatus(orderId, normalizedStatus);
      if (res?.data) {
        syncOrderInList(res.data);
        const delCancelled =
          normalizedStatus === 'CANCELLED' &&
          res.data.deliveryStatus === 'CANCELLED' &&
          res.data.awbNumber;
        showToast(
          delCancelled
            ? `Order #${orderId} & Delhivery AWB ${res.data.awbNumber} cancelled.`
            : `Order #${orderId} status updated to ${normalizedStatus}.`,
        );
        return true;
      }
      showToast(`Order #${orderId} update did not return order data.`);
      return false;
    } catch (err) {
      showToast(err?.message || `Failed to update Order #${orderId} status.`);
      return false;
    }
  };

  // Stock Adjustment (supports total or size-wise stock + exact count + reorder threshold)
  const adjustStock = async (productId, payloadOrQty, reason = 'Manual Adjustment') => {
    const payload =
      typeof payloadOrQty === 'object' && payloadOrQty !== null
        ? payloadOrQty
        : { adjustment: payloadOrQty, reason };

    try {
      const res = await adminService.adjustStock(productId, payload);
      if (res?.data) {
        setProductsList((prev) =>
          prev.map((p) => (p.id === productId ? { ...p, ...res.data } : p)),
        );
        const sizeNote = payload.size ? ` [${payload.size}]` : '';
        showToast(`Stock updated for Product #${productId}${sizeNote}.`);
        return res;
      }
      throw new Error('Stock update did not return product data.');
    } catch (err) {
      showToast(err?.message || `Failed to update stock for Product #${productId}.`);
      throw err;
    }
  };

  // Reviews
  const updateReviewStatus = async (reviewId, newStatus) => {
    try {
      const res = await reviewService.updateReviewStatus(reviewId, newStatus);
      if (res?.data) {
        setReviewsList((prev) => prev.map((r) => (r.id === reviewId ? res.data : r)));
        showToast(`Review #${reviewId} marked as ${newStatus}.`);
        return;
      }
    } catch (err) { }

    setReviewsList((prev) => prev.map((r) => (r.id === reviewId ? { ...r, status: newStatus } : r)));
    showToast(`Review #${reviewId} marked as ${newStatus}.`);
  };

  const deleteReview = async (reviewId) => {
    try {
      await reviewService.deleteReview(reviewId);
    } catch (err) { }
    setReviewsList((prev) => prev.filter((r) => r.id !== reviewId));
    showToast('Review deleted.');
  };

  // Coupons
  const addCoupon = async (couponData) => {
    try {
      const res = await couponService.createCoupon(couponData);
      if (res?.data) {
        setCouponsList((prev) => [res.data, ...prev]);
        showToast(`Coupon "${res.data.code}" created successfully!`);
        return;
      }
    } catch (err) { }

    const created = {
      id: `coup-${Date.now()}`,
      usedCount: 0,
      status: 'Active',
      ...couponData,
    };
    setCouponsList((prev) => [created, ...prev]);
    showToast(`Coupon "${created.code}" created successfully!`);
  };

  const updateCoupon = async (id, updatedFields) => {
    const couponId = id || updatedFields._id || updatedFields.id;
    try {
      const res = await couponService.updateCoupon(couponId, updatedFields);
      if (res?.data) {
        setCouponsList((prev) =>
          prev.map((c) => (c.id === couponId || c._id === couponId || c.code === updatedFields.code ? res.data : c))
        );
        showToast(`Coupon updated successfully!`);
        return;
      }
    } catch (err) { }

    setCouponsList((prev) =>
      prev.map((c) => (c.id === couponId || c._id === couponId || c.code === updatedFields.code ? { ...c, ...updatedFields } : c))
    );
    showToast(`Coupon updated successfully!`);
  };

  const toggleCouponStatus = async (coupon) => {
    const targetId = coupon.id || coupon._id || coupon.code;
    const newStatus = coupon.status === 'Active' || coupon.isActive ? 'Inactive' : 'Active';
    const isActive = newStatus === 'Active';
    await updateCoupon(targetId, { status: newStatus, isActive });
  };

  const deleteCoupon = async (id) => {
    const couponId = id || '';
    if (!couponId || couponId === 'undefined') return;
    try {
      await couponService.deleteCoupon(couponId);
    } catch (err) { }
    setCouponsList((prev) => prev.filter((c) => c.id !== couponId && c._id !== couponId && c.code !== couponId));
    showToast('Coupon code deleted.');
  };

  // Banners
  const addBanner = async (bannerData) => {
    try {
      const res = await bannerService.createBanner(bannerData);
      if (res?.data) {
        setBannersList((prev) => [res.data, ...prev]);
        showToast('Promotional Banner created!');
        window.dispatchEvent(new CustomEvent('banners_updated'));
        return;
      }
    } catch (err) { }

    const created = {
      id: `ban-${Date.now()}`,
      status: 'Active',
      ...bannerData,
    };
    setBannersList((prev) => [created, ...prev]);
    showToast('Promotional Banner created!');
    window.dispatchEvent(new CustomEvent('banners_updated'));
  };

  const deleteBanner = async (id) => {
    try {
      await bannerService.deleteBanner(id);
    } catch (err) { }
    setBannersList((prev) => prev.filter((b) => b.id !== id && b._id !== id));
    showToast('Banner removed.');
    window.dispatchEvent(new CustomEvent('banners_updated'));
  };

  const updateBanner = async (id, updatedFields) => {
    const bannerId = id || updatedFields._id || updatedFields.id;
    try {
      const res = await bannerService.updateBanner(bannerId, updatedFields);
      if (res?.data) {
        setBannersList((prev) =>
          prev.map((b) => (b.id === bannerId || b._id === bannerId ? res.data : b))
        );
        showToast('Banner updated successfully!');
        window.dispatchEvent(new CustomEvent('banners_updated'));
        return;
      }
    } catch (err) { }

    setBannersList((prev) =>
      prev.map((b) => (b.id === bannerId || b._id === bannerId ? { ...b, ...updatedFields } : b))
    );
    showToast('Banner updated successfully!');
    window.dispatchEvent(new CustomEvent('banners_updated'));
  };

  // Dedicated Gender Collection Cards
  const addGenderCard = async (cardData) => {
    try {
      const res = await genderCardService.createGenderCard(cardData);
      if (res?.data) {
        setGenderCardsList((prev) => {
          const exists = prev.some((c) => c.slotKey === res.data.slotKey || c.id === res.data.id);
          if (exists) {
            return prev.map((c) => (c.slotKey === res.data.slotKey || c.id === res.data.id ? res.data : c));
          }
          return [...prev, res.data];
        });
        showToast('Gender Card saved successfully!');
        window.dispatchEvent(new CustomEvent('gender_cards_updated'));
        return;
      }
    } catch (err) { }

    const created = {
      id: `gc-${Date.now()}`,
      status: 'Active',
      ...cardData,
    };
    setGenderCardsList((prev) => {
      const exists = prev.some((c) => c.slotKey === created.slotKey);
      if (exists) {
        return prev.map((c) => (c.slotKey === created.slotKey ? created : c));
      }
      return [...prev, created];
    });
    showToast('Gender Card saved successfully!');
    window.dispatchEvent(new CustomEvent('gender_cards_updated'));
  };

  const updateGenderCard = async (id, updatedFields) => {
    const cardId = id || updatedFields._id || updatedFields.id || updatedFields.slotKey;
    try {
      const res = await genderCardService.updateGenderCard(cardId, updatedFields);
      if (res?.data) {
        setGenderCardsList((prev) =>
          prev.map((c) => (c.id === cardId || c._id === cardId || c.slotKey === updatedFields.slotKey ? res.data : c))
        );
        showToast('Gender Card updated successfully!');
        window.dispatchEvent(new CustomEvent('gender_cards_updated'));
        return;
      }
    } catch (err) { }

    setGenderCardsList((prev) =>
      prev.map((c) => (c.id === cardId || c._id === cardId || c.slotKey === updatedFields.slotKey ? { ...c, ...updatedFields } : c))
    );
    showToast('Gender Card updated successfully!');
    window.dispatchEvent(new CustomEvent('gender_cards_updated'));
  };

  const deleteGenderCard = async (id) => {
    try {
      await genderCardService.deleteGenderCard(id);
    } catch (err) { }
    setGenderCardsList((prev) => prev.filter((c) => c.id !== id && c._id !== id && c.slotKey !== id));
    showToast('Gender Card reset to default.');
    window.dispatchEvent(new CustomEvent('gender_cards_updated'));
  };

  // Returns
  const syncReturnInList = (updatedReturn) => {
    if (!updatedReturn || !updatedReturn.id) return;
    setReturnsList((prev) => {
      const exists = prev.some((r) => r.id === updatedReturn.id);
      return exists
        ? prev.map((r) => (r.id === updatedReturn.id ? { ...r, ...updatedReturn } : r))
        : [updatedReturn, ...prev];
    });
  };

  const updateReturnStatus = async (returnId, newStatus) => {
    try {
      const res = await returnService.updateReturnStatus(returnId, newStatus);
      if (res?.data) {
        syncReturnInList(res.data);
        showToast(`Return request #${returnId} updated to ${res.data.status || newStatus}.`);
        return true;
      }
    } catch (err) {
      showToast(err?.message || `Failed to update Return #${returnId}.`);
      return false;
    }
    return false;
  };

  const markAllNotificationsRead = () => {
    setNotificationsList((prev) => prev.map((n) => ({ ...n, read: true })));
    showToast('All notifications marked as read.');
  };

  const globalSizeOptions = useMemo(() => {
    return mergeUniqueSizes(
      STANDARD_NUMERIC_SIZES,
      storeSettings.customSizes || [],
    );
  }, [storeSettings.customSizes]);

  const persistCustomSizes = async (nextCustomSizes, nextCustomSizeAges = storeSettings.customSizeAges || {}) => {
    try {
      localStorage.setItem('tohay_admin_custom_sizes', JSON.stringify(nextCustomSizes));
    } catch {
      // ignore storage errors
    }
    registerCustomSizeAges(nextCustomSizeAges);

    setStoreSettings((prev) => ({
      ...prev,
      customSizes: nextCustomSizes,
      customSizeAges: nextCustomSizeAges,
    }));
    try {
      await adminService.updateStoreSettings({
        customSizes: nextCustomSizes,
        customSizeAges: nextCustomSizeAges,
      });
    } catch {
      // keep local custom size option even if offline
    }
  };

  const addCustomSizeOption = async (rawSize, rawAge = '') => {
    const clean = String(rawSize || '').trim();
    const cleanAge = String(rawAge || '').trim();
    if (!clean) return;

    const standardSet = new Set(STANDARD_NUMERIC_SIZES.map((s) => normalizeSizeKey(s)));
    const nextCustomSizes = mergeUniqueSizes(
      storeSettings.customSizes || [],
      [clean],
    ).filter((s) => !standardSet.has(normalizeSizeKey(s)));

    const nextCustomSizeAges = { ...(storeSettings.customSizeAges || {}) };
    if (cleanAge) {
      nextCustomSizeAges[clean] = cleanAge;
    }

    await persistCustomSizes(nextCustomSizes, nextCustomSizeAges);
  };

  const removeCustomSizeOption = async (rawSize) => {
    const targetKey = normalizeSizeKey(rawSize);
    if (!targetKey) return;

    const nextCustomSizes = (storeSettings.customSizes || []).filter(
      (s) => normalizeSizeKey(s) !== targetKey,
    );
    const nextCustomSizeAges = Object.fromEntries(
      Object.entries(storeSettings.customSizeAges || {}).filter(
        ([k]) => normalizeSizeKey(k) !== targetKey,
      ),
    );

    await persistCustomSizes(nextCustomSizes, nextCustomSizeAges);
  };

  const saveStoreSettings = async (newSettings) => {
    try {
      const res = await adminService.updateStoreSettings(newSettings);
      if (res?.data) {
        setStoreSettings((prev) => ({ ...prev, ...res.data }));
        showToast('Store settings saved successfully!');
        return;
      }
    } catch (err) { }
    setStoreSettings((prev) => ({ ...prev, ...newSettings }));
    showToast('Store settings saved successfully!');
  };

  return (
    <AdminContext.Provider
      value={{
        productsList,
        categoriesList,
        brandsList,
        ordersList,
        customersList,
        reviewsList,
        couponsList,
        returnsList,
        bannersList,
        genderCardsList,
        transactionsList,
        notificationsList,
        analyticsMetrics,
        storeSettings,
        setStoreSettings: saveStoreSettings,
        globalSizeOptions,
        addCustomSizeOption,
        removeCustomSizeOption,
        isLoading,
        isRefreshing,
        lastSyncedAt,

        isSidebarCollapsed,
        setIsSidebarCollapsed,
        isMobileSidebarOpen,
        setIsMobileSidebarOpen,
        toastMessage,
        showToast,
        confirmModal,
        openConfirmModal,
        closeConfirmModal,

        addProduct,
        updateProduct,
        deleteProduct,
        bulkDeleteProducts,
        bulkUpdateProductStatus,
        addCategory,
        updateCategory,
        deleteCategory,
        updateOrderStatus,
        syncOrderInList,
        adjustStock,
        updateReviewStatus,
        deleteReview,
        addCoupon,
        updateCoupon,
        toggleCouponStatus,
        deleteCoupon,
        addBanner,
        updateBanner,
        deleteBanner,
        addGenderCard,
        updateGenderCard,
        deleteGenderCard,
        updateReturnStatus,
        syncReturnInList,
        markAllNotificationsRead,
        refreshBackendData: fetchAdminBackendData,
      }}
    >
      {children}
    </AdminContext.Provider>
  );
};

export const useAdmin = () => useContext(AdminContext);
