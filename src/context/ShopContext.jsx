import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { products as fallbackProducts } from '../data/products';
import dbFallback from '../data/dbFallback.json';
import { authService } from '../services/authService';
import { productService } from '../services/productService';
import { cartService } from '../services/cartService';
import { wishlistService } from '../services/wishlistService';
import { addressService } from '../services/addressService';
import { orderService } from '../services/orderService';
import { userService } from '../services/userService';
import { bannerService } from '../services/bannerService';
import { categoryService } from '../services/categoryService';
import { couponService } from '../services/couponService';
import {
  enrichProductWithVariants,
  getProductSizeStock,
  getFirstAvailableSize,
  normalizeSizeKey,
} from '../utils/variantStorage';
import { genderCardService } from '../services/genderCardService';
import { apiClient } from '../services/apiClient';
import {
  calculateDeliveryInclusivePricing,
  DEFAULT_FREE_SHIPPING_THRESHOLD,
  DEFAULT_STANDARD_SHIPPING_FEE,
} from '../utils/pricingUtils';
import { registerCustomSizeAges } from '../utils/sizeConstants';

const ShopContext = createContext();

const defaultUserData = {
  name: 'User',
  email: '',
  phone: '',
  gender: '',
  memberTier: 'Member',
  coins: 0,
  walletBalance: 0,
  kids: [],
  notifications: {
    whatsapp: true,
    email: true,
    sms: false
  }
};

const defaultAddressesData = [];
const defaultOrdersData = [];
const defaultCategoriesData = [
  { id: 'cat-new', name: 'New Arrivals', slug: 'new-arrivals', status: 'Active' },
  { id: 'cat-boys', name: 'Boys', slug: 'boys', status: 'Active' },
  { id: 'cat-girls', name: 'Girls', slug: 'girls', status: 'Active' },
  { id: 'cat-siblings', name: 'Siblings', slug: 'siblings', status: 'Active' },
];

const CACHE_KEYS = {
  products: 'tohay_cache_products',
  banners: 'tohay_cache_banners',
  categories: 'tohay_cache_categories',
  genderCards: 'tohay_cache_gender_cards',
  shipping: 'tohay_cache_shipping_settings',
};

function readCachedCatalog(key, fallbackValue) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallbackValue;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallbackValue)) {
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : fallbackValue;
    }
    if (parsed && typeof parsed === 'object') {
      return { ...fallbackValue, ...parsed };
    }
    return fallbackValue;
  } catch {
    return fallbackValue;
  }
}

function writeCachedCatalog(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

function filterImageBanners(list) {
  if (!Array.isArray(list)) return [];
  const withImages = list.filter((b) => !!(b.imageUrl || b.image));
  return withImages.length > 0 ? withImages : list;
}

export const ShopProvider = ({ children }) => {
  const [products, setProducts] = useState(() => {
    const base = readCachedCatalog(
      CACHE_KEYS.products,
      Array.isArray(dbFallback?.products) && dbFallback.products.length > 0
        ? dbFallback.products
        : fallbackProducts,
    );
    return base.map(enrichProductWithVariants);
  });
  const [banners, setBanners] = useState(() => {
    const base = readCachedCatalog(
      CACHE_KEYS.banners,
      Array.isArray(dbFallback?.banners) ? dbFallback.banners : [],
    );
    return filterImageBanners(base);
  });
  const [genderCards, setGenderCards] = useState(() =>
    readCachedCatalog(
      CACHE_KEYS.genderCards,
      Array.isArray(dbFallback?.genderCards) ? dbFallback.genderCards : [],
    ),
  );
  const [categoriesList, setCategoriesList] = useState(() =>
    readCachedCatalog(
      CACHE_KEYS.categories,
      Array.isArray(dbFallback?.categories) && dbFallback.categories.length > 0
        ? dbFallback.categories
        : defaultCategoriesData,
    ),
  );
  const [cart, setCart] = useState(() => {
    const saved = localStorage.getItem('tohay_cart');
    return saved ? JSON.parse(saved) : [];
  });
  const [wishlist, setWishlist] = useState(() => {
    const saved = localStorage.getItem('tohay_wishlist');
    return saved ? JSON.parse(saved) : [];
  });
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('tohay_user');
    return saved ? JSON.parse(saved) : defaultUserData;
  });
  const [addresses, setAddresses] = useState(() => {
    const saved = localStorage.getItem('tohay_addresses');
    return saved ? JSON.parse(saved) : defaultAddressesData;
  });
  const [orders, setOrders] = useState(() => {
    const saved = localStorage.getItem('tohay_orders');
    return saved ? JSON.parse(saved) : defaultOrdersData;
  });

  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    return Boolean(localStorage.getItem('tohay_access_token'));
  });

  const [couponCode, setCouponCode] = useState('');
  const [discountType, setDiscountType] = useState('PERCENTAGE'); // 'PERCENTAGE' | 'FIXED'
  const [discountValue, setDiscountValue] = useState(0);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [shippingSettings, setShippingSettings] = useState(() =>
    readCachedCatalog(CACHE_KEYS.shipping, {
      freeShippingThreshold:
        dbFallback?.settings?.freeShippingThreshold ?? DEFAULT_FREE_SHIPPING_THRESHOLD,
      standardShippingFee:
        dbFallback?.settings?.standardShippingFee ?? DEFAULT_STANDARD_SHIPPING_FEE,
    }),
  );
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMessage, setToastMessage] = useState(null);

  // Sync state to LocalStorage
  useEffect(() => {
    localStorage.setItem('tohay_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('tohay_wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    localStorage.setItem('tohay_user', JSON.stringify(user));
  }, [user]);

  useEffect(() => {
    localStorage.setItem('tohay_addresses', JSON.stringify(addresses));
  }, [addresses]);

  useEffect(() => {
    localStorage.setItem('tohay_orders', JSON.stringify(orders));
  }, [orders]);

  // Load backend data on startup if server available
  useEffect(() => {
    fetchBackendData();

    const handleProductUpdate = async () => {
      try {
        const prodRes = await productService.getProducts({ limit: 100 });
        if (Array.isArray(prodRes?.data)) {
          const enriched = prodRes.data.map(enrichProductWithVariants);
          setProducts(enriched);
          writeCachedCatalog(CACHE_KEYS.products, prodRes.data);
        }
      } catch (err) { }
    };

    const handleCategoryUpdate = async () => {
      try {
        const catRes = await categoryService.getCategories();
        if (Array.isArray(catRes?.data) && catRes.data.length > 0) {
          setCategoriesList(catRes.data);
          writeCachedCatalog(CACHE_KEYS.categories, catRes.data);
        }
      } catch (err) { }
    };

    const handleBannerUpdate = async () => {
      try {
        const banRes = await bannerService.getBanners();
        if (Array.isArray(banRes?.data)) {
          const nextBanners = filterImageBanners(banRes.data);
          setBanners(nextBanners);
          writeCachedCatalog(CACHE_KEYS.banners, banRes.data);
        }
      } catch (err) { }
    };

    const handleGenderCardsUpdate = async () => {
      try {
        const gcRes = await genderCardService.getGenderCards();
        if (Array.isArray(gcRes?.data)) {
          setGenderCards(gcRes.data);
          writeCachedCatalog(CACHE_KEYS.genderCards, gcRes.data);
        }
      } catch (err) { }
    };

    window.addEventListener('products_updated', handleProductUpdate);
    window.addEventListener('variants_updated', handleProductUpdate);
    window.addEventListener('categories_updated', handleCategoryUpdate);
    window.addEventListener('banners_updated', handleBannerUpdate);
    window.addEventListener('gender_cards_updated', handleGenderCardsUpdate);
    return () => {
      window.removeEventListener('products_updated', handleProductUpdate);
      window.removeEventListener('variants_updated', handleProductUpdate);
      window.removeEventListener('categories_updated', handleCategoryUpdate);
      window.removeEventListener('banners_updated', handleBannerUpdate);
      window.removeEventListener('gender_cards_updated', handleGenderCardsUpdate);
    };
  }, []);

  const fetchBackendData = async () => {
    try {
      // 1. Fetch all public storefront catalog collections in parallel
      // so one failing endpoint never blocks the others, and cache live results locally.
      const results = await Promise.allSettled([
        productService.getProducts({ limit: 100 }),
        bannerService.getBanners(),
        categoryService.getCategories(),
        genderCardService.getGenderCards(),
        apiClient.get('/settings'),
      ]);

      const val = (idx) => (results[idx]?.status === 'fulfilled' ? results[idx].value : null);

      const prodRes = val(0);
      if (Array.isArray(prodRes?.data) && prodRes.data.length > 0) {
        setProducts(prodRes.data.map(enrichProductWithVariants));
        writeCachedCatalog(CACHE_KEYS.products, prodRes.data);
      }

      const banRes = val(1);
      if (Array.isArray(banRes?.data) && banRes.data.length > 0) {
        setBanners(filterImageBanners(banRes.data));
        writeCachedCatalog(CACHE_KEYS.banners, banRes.data);
      }

      const catRes = val(2);
      if (Array.isArray(catRes?.data) && catRes.data.length > 0) {
        setCategoriesList(catRes.data);
        writeCachedCatalog(CACHE_KEYS.categories, catRes.data);
      }

      const gcRes = val(3);
      if (Array.isArray(gcRes?.data) && gcRes.data.length > 0) {
        setGenderCards(gcRes.data);
        writeCachedCatalog(CACHE_KEYS.genderCards, gcRes.data);
      }

      const settingsRes = val(4);
      const sData = settingsRes?.data || settingsRes;
      if (sData?.customSizeAges && typeof sData.customSizeAges === 'object') {
        registerCustomSizeAges(sData.customSizeAges);
      }
      if (sData && (sData.freeShippingThreshold !== undefined || sData.standardShippingFee !== undefined)) {
        const nextShipping = {
          freeShippingThreshold:
            sData.freeShippingThreshold !== undefined
              ? Number(sData.freeShippingThreshold)
              : DEFAULT_FREE_SHIPPING_THRESHOLD,
          standardShippingFee:
            sData.standardShippingFee !== undefined
              ? Number(sData.standardShippingFee)
              : DEFAULT_STANDARD_SHIPPING_FEE,
        };
        setShippingSettings(nextShipping);
        writeCachedCatalog(CACHE_KEYS.shipping, nextShipping);
      }

      // 2. Check active user session if token exists
      if (localStorage.getItem('tohay_access_token')) {
        const meRes = await authService.getMe();
        if (meRes?.data) {
          setIsLoggedIn(true);
          setUser(meRes.data);

          // Sync cart from backend
          const cartRes = await cartService.getCart();
          if (cartRes?.data?.items) {
            setCart(cartRes.data.items);
            if (cartRes.data.couponCode) {
              setCouponCode(cartRes.data.couponCode);
              setDiscountType(cartRes.data.discountType || 'PERCENTAGE');
              setDiscountValue(cartRes.data.discountValue ?? cartRes.data.discountPercent ?? 0);
              setDiscountPercent(cartRes.data.discountPercent || 0);
            }
          }

          // Sync wishlist
          const wishRes = await wishlistService.getWishlist();
          if (wishRes?.data?.productIds) {
            setWishlist(wishRes.data.productIds);
          }

          // Sync addresses
          const addrRes = await addressService.getAddresses();
          if (addrRes?.data) {
            setAddresses(addrRes.data);
          }

          // Sync orders
          const orderRes = await orderService.getMyOrders();
          if (orderRes?.data) {
            setOrders(orderRes.data);
          }
        }
      }
    } catch (err) {
      // Fallback gracefully to offline mock data
    }
  };

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  }, []);

  const updateUserProfile = async (updatedFields) => {
    try {
      if (isLoggedIn) {
        const res = await userService.updateMyProfile(updatedFields);
        if (res?.data) {
          setUser(res.data);
          if (updatedFields?.phone !== undefined || updatedFields?.email !== undefined) {
            await refreshOrders();
          }
          showToast('Profile updated successfully!');
          return;
        }
      }
    } catch (err) { }
    setUser((prev) => ({ ...prev, ...updatedFields }));
    showToast('Profile updated successfully!');
  };

  const addAddress = async (newAddr) => {
    try {
      if (isLoggedIn) {
        const res = await addressService.addAddress(newAddr);
        if (res?.data) {
          setAddresses((prev) => [...prev, res.data]);
          showToast('New address saved!');
          return;
        }
      }
    } catch (err) { }
    const addrWithId = { ...newAddr, id: Date.now(), isDefault: addresses.length === 0 };
    setAddresses((prev) => [...prev, addrWithId]);
    showToast('New address saved!');
  };

  const deleteAddress = async (id) => {
    try {
      if (isLoggedIn && typeof id === 'string' && id.length > 15) {
        await addressService.deleteAddress(id);
      }
    } catch (err) { }
    setAddresses((prev) => prev.filter((a) => a.id !== id && a._id !== id));
    showToast('Address removed.');
  };

  const setDefaultAddress = async (id) => {
    try {
      if (isLoggedIn && typeof id === 'string' && id.length > 15) {
        await addressService.setDefaultAddress(id);
      }
    } catch (err) { }
    setAddresses((prev) =>
      prev.map((a) => ({
        ...a,
        isDefault: a.id === id || a._id === id,
      }))
    );
    showToast('Default delivery address updated.');
  };

  const resolveLatestProduct = useCallback(
    (productOrId, fallbackProduct = null) => {
      const targetId =
        typeof productOrId === 'object'
          ? (productOrId?.id || productOrId?._id || productOrId?.productId)
          : productOrId;
      const found = products.find(
        (p) => String(p.id) === String(targetId) || String(p._id) === String(targetId),
      );
      return enrichProductWithVariants(found || (typeof productOrId === 'object' ? productOrId : null) || fallbackProduct);
    },
    [products],
  );

  const addToCart = async (product, size, qty = 1, extraOptions = {}) => {
    const resolvedProduct = resolveLatestProduct(product, product);
    const selectedSize = size || getFirstAvailableSize(resolvedProduct);
    const requestedQty = Math.max(1, Math.floor(Number(qty) || 1));
    const targetProductId = resolvedProduct?.id || product?.id || product?._id;
    const maxStock = getProductSizeStock(resolvedProduct, selectedSize);

    const existingCartItem = cart.find(
      (item) =>
        String(item.product?.id || item.product?._id || item.productId) === String(targetProductId) &&
        normalizeSizeKey(item.size) === normalizeSizeKey(selectedSize),
    );
    const currentInCartQty = existingCartItem ? Number(existingCartItem.qty || 0) : 0;

    if (maxStock <= 0) {
      showToast(`Sorry, "${resolvedProduct?.name || 'this item'}" (Size: ${selectedSize}) is out of stock.`);
      return { success: false };
    }

    if (currentInCartQty + requestedQty > maxStock) {
      const msg =
        currentInCartQty >= maxStock
          ? `Only ${maxStock} unit(s) available in size ${selectedSize}. Maximum quantity is already in your bag.`
          : `Only ${maxStock} unit(s) available in size ${selectedSize}.`;
      showToast(msg);
      return { success: false };
    }

    // Resolve variant price if available
    let itemPrice = Number(extraOptions.price);
    if (!itemPrice || isNaN(itemPrice)) {
      const v = resolvedProduct?.sizeVariants?.find(
        (vr) => normalizeSizeKey(vr.size) === normalizeSizeKey(selectedSize),
      );
      itemPrice = v && v.price ? Number(v.price) : Number(resolvedProduct?.price || product?.price || 0);
    }

    if (isLoggedIn) {
      try {
        const res = await cartService.addToCart(targetProductId, selectedSize, requestedQty, {
          ...extraOptions,
          price: itemPrice,
        });
        if (res?.data?.items) {
          setCart(res.data.items);
          showToast(`Added "${resolvedProduct.name}" to bag!`);
          setIsCartOpen(true);
          return { success: true };
        }
      } catch (err) {
        showToast(err?.message || `Only ${maxStock} unit(s) available in size ${selectedSize}.`);
        return { success: false };
      }
    }

    // Guest / offline state
    setCart((prevCart) => {
      const existingIndex = prevCart.findIndex(
        (item) =>
          String(item.product?.id || item.product?._id || item.productId) === String(targetProductId) &&
          normalizeSizeKey(item.size) === normalizeSizeKey(selectedSize),
      );

      if (existingIndex > -1) {
        const updated = [...prevCart];
        const nextQty = Math.min(maxStock, updated[existingIndex].qty + requestedQty);
        updated[existingIndex] = {
          ...updated[existingIndex],
          qty: nextQty,
          price: itemPrice,
        };
        return updated;
      } else {
        return [
          ...prevCart,
          {
            product: resolvedProduct,
            productId: targetProductId,
            size: selectedSize,
            price: itemPrice,
            child1Size: extraOptions.child1Size || null,
            child2Size: extraOptions.child2Size || null,
            qty: Math.min(maxStock, requestedQty),
          },
        ];
      }
    });
    showToast(`Added "${resolvedProduct.name}" to bag!`);
    setIsCartOpen(true);
    return { success: true };
  };

  const removeFromCart = async (productId, size) => {
    if (isLoggedIn) {
      try {
        const res = await cartService.removeFromCart(productId, size);
        if (res?.data?.items) {
          setCart(res.data.items);
          showToast('Item removed from cart.');
          return;
        }
      } catch (err) {
        showToast(err?.message || 'Unable to remove item from cart.');
        return;
      }
    }

    setCart((prev) =>
      prev.filter(
        (item) =>
          !(
            String(item.product?.id || item.product?._id || item.productId) === String(productId) &&
            normalizeSizeKey(item.size) === normalizeSizeKey(size)
          ),
      ),
    );
    showToast('Item removed from cart.');
  };

  const updateCartQuantity = async (productId, size, delta) => {
    const existingItem = cart.find(
      (item) =>
        String(item.product?.id || item.product?._id || item.productId) === String(productId) &&
        normalizeSizeKey(item.size) === normalizeSizeKey(size),
    );

    if (delta > 0 && existingItem) {
      const resolvedProduct = resolveLatestProduct(productId, existingItem.product);
      const maxStock = getProductSizeStock(resolvedProduct, size);
      if (maxStock <= 0) {
        showToast(`Sorry, "${resolvedProduct?.name || 'this item'}" (Size: ${size}) is out of stock.`);
        return;
      }
      if (existingItem.qty + delta > maxStock) {
        showToast(`Only ${maxStock} unit(s) available in size ${size}.`);
        return;
      }
    }

    if (isLoggedIn) {
      try {
        const res = await cartService.updateQuantity(productId, size, delta);
        if (res?.data?.items) {
          setCart(res.data.items);
          return;
        }
      } catch (err) {
        showToast(err?.message || 'Unable to update quantity.');
        return;
      }
    }

    setCart((prev) =>
      prev
        .map((item) => {
          if (
            String(item.product?.id || item.product?._id || item.productId) === String(productId) &&
            normalizeSizeKey(item.size) === normalizeSizeKey(size)
          ) {
            const newQty = item.qty + delta;
            return newQty > 0 ? { ...item, qty: newQty } : null;
          }
          return item;
        })
        .filter(Boolean),
    );
  };

  const updateCartItemSize = async (productId, oldSize, newSize) => {
    const cleanNewSize = String(newSize || '').trim();
    if (!cleanNewSize || normalizeSizeKey(oldSize) === normalizeSizeKey(cleanNewSize)) {
      return { success: true };
    }

    const existingItem = cart.find(
      (item) =>
        String(item.product?.id || item.product?._id || item.productId) === String(productId) &&
        normalizeSizeKey(item.size) === normalizeSizeKey(oldSize),
    );
    if (!existingItem) return { success: false };

    const resolvedProduct = resolveLatestProduct(productId, existingItem.product);
    const maxStock = getProductSizeStock(resolvedProduct, cleanNewSize);
    if (maxStock <= 0) {
      showToast(`Sorry, "${resolvedProduct?.name || 'this item'}" (Size: ${cleanNewSize}) is out of stock.`);
      return { success: false };
    }

    const existingTarget = cart.find(
      (item) =>
        String(item.product?.id || item.product?._id || item.productId) === String(productId) &&
        normalizeSizeKey(item.size) === normalizeSizeKey(cleanNewSize),
    );
    const combinedQty = Number(existingItem.qty || 1) + Number(existingTarget?.qty || 0);
    if (combinedQty > maxStock) {
      showToast(
        existingTarget
          ? `Only ${maxStock} unit(s) available in size ${cleanNewSize} (already in your bag).`
          : `Only ${maxStock} unit(s) available in size ${cleanNewSize}.`,
      );
      return { success: false };
    }

    if (isLoggedIn) {
      try {
        const res = await cartService.updateItemSize(productId, oldSize, cleanNewSize);
        if (res?.data?.items) {
          setCart(res.data.items);
          showToast(`Size updated to ${cleanNewSize}.`);
          return { success: true };
        }
      } catch (err) {
        showToast(err?.message || `Unable to change size to ${cleanNewSize}.`);
        return { success: false };
      }
    }

    const matchedVariant = resolvedProduct?.sizeVariants?.find(
      (vr) => normalizeSizeKey(vr.size) === normalizeSizeKey(cleanNewSize),
    );
    const updatedUnitPrice =
      matchedVariant && matchedVariant.price
        ? Number(matchedVariant.price)
        : Number(resolvedProduct?.price || existingItem.price || 0);

    setCart((prev) => {
      const targetExists = prev.some(
        (item) =>
          String(item.product?.id || item.product?._id || item.productId) === String(productId) &&
          normalizeSizeKey(item.size) === normalizeSizeKey(cleanNewSize),
      );

      if (targetExists) {
        return prev
          .map((item) => {
            const sameProd =
              String(item.product?.id || item.product?._id || item.productId) === String(productId);
            if (sameProd && normalizeSizeKey(item.size) === normalizeSizeKey(cleanNewSize)) {
              return { ...item, qty: combinedQty, price: updatedUnitPrice };
            }
            if (sameProd && normalizeSizeKey(item.size) === normalizeSizeKey(oldSize)) {
              return null;
            }
            return item;
          })
          .filter(Boolean);
      }

      return prev.map((item) => {
        if (
          String(item.product?.id || item.product?._id || item.productId) === String(productId) &&
          normalizeSizeKey(item.size) === normalizeSizeKey(oldSize)
        ) {
          return { ...item, size: cleanNewSize, price: updatedUnitPrice };
        }
        return item;
      });
    });

    showToast(`Size updated to ${cleanNewSize}.`);
    return { success: true };
  };

  const toggleWishlist = async (productId) => {
    try {
      if (isLoggedIn) {
        const res = await wishlistService.toggleWishlist(productId);
        if (res?.data?.productIds) {
          setWishlist(res.data.productIds);
          const action = res.data.action || 'updated in';
          showToast(`Item ${action} wishlist!`);
          return;
        }
      }
    } catch (err) { }

    let action = '';
    setWishlist((prev) => {
      if (prev.includes(productId)) {
        action = 'removed from';
        return prev.filter((id) => id !== productId);
      } else {
        action = 'added to';
        return [...prev, productId];
      }
    });
    showToast(`Item ${action} wishlist!`);
  };

  const isInWishlist = (productId) => wishlist.includes(productId);

  const applyCoupon = async (code) => {
    if (!code || !code.trim()) {
      showToast('Please enter a coupon code.');
      return { success: false, message: 'Please enter a coupon code.' };
    }

    const cleanCode = code.trim().toUpperCase();

    try {
      // Validate against database via backend API
      const valRes = await couponService.validateCoupon(cleanCode, cartSubtotal, {
        email: isLoggedIn ? user?.email : '',
        phone: isLoggedIn ? user?.phone : '',
      });
      if (valRes?.data) {
        const couponData = valRes.data;
        const dType = couponData.type || 'PERCENTAGE';
        const dVal = couponData.value ?? 0;

        if (isLoggedIn) {
          try {
            await cartService.applyCoupon(cleanCode);
          } catch (e) {
            // Logged-in cart sync
          }
        }

        setCouponCode(couponData.code || cleanCode);
        setDiscountType(dType);
        setDiscountValue(dVal);
        setDiscountPercent(dType === 'PERCENTAGE' ? dVal : 0);

        const msg = dType === 'FIXED' || dType === 'Fixed Amount' ? `₹${dVal} OFF` : `${dVal}% OFF`;
        showToast(`Coupon "${cleanCode}" applied! ${msg}`);
        return { success: true, message: `Coupon "${cleanCode}" applied! ${msg}` };
      }
    } catch (err) {
      const errMsg = err?.response?.data?.message || err?.message || 'Invalid or expired coupon code';
      showToast(errMsg);
      return { success: false, message: errMsg };
    }

    showToast('Invalid or expired coupon code');
    return { success: false, message: 'Invalid or expired coupon code' };
  };

  const removeCoupon = async () => {
    try {
      if (isLoggedIn) {
        await cartService.removeCoupon();
      }
    } catch (err) { }
    setCouponCode('');
    setDiscountType('PERCENTAGE');
    setDiscountValue(0);
    setDiscountPercent(0);
    showToast('Coupon code removed.');
  };

  const clearCart = async () => {
    try {
      if (isLoggedIn) {
        await cartService.clearCart();
      }
    } catch (err) { }
    setCart([]);
    setCouponCode('');
    setDiscountType('PERCENTAGE');
    setDiscountValue(0);
    setDiscountPercent(0);
  };

  const loginUser = async (email, password) => {
    try {
      const res = await authService.login({ email, password });
      if (res?.data?.user) {
        setIsLoggedIn(true);
        setUser(res.data.user);
        showToast(`Welcome back, ${res.data.user.name}!`);
        await fetchBackendData();
        return { success: true, user: res.data.user };
      }
    } catch (err) {
      showToast(err.message || 'Login failed.');
      return { success: false, message: err.message || 'Login failed.' };
    }

    // Offline fallback
    setIsLoggedIn(true);
    const userName = email.includes('@') ? email.split('@')[0] : 'Parent';
    const formattedName = userName.charAt(0).toUpperCase() + userName.slice(1);
    const fallbackUser = {
      ...user,
      name: formattedName,
      email: email,
    };
    setUser(fallbackUser);
    showToast(`Welcome back, ${formattedName}!`);
    return { success: true, user: fallbackUser };
  };

  const completeAuthSession = async (authPayload) => {
    const token = authPayload?.accessToken;
    const authUser = authPayload?.user;
    if (!token || !authUser) return false;
    if (String(authUser.role || '').toUpperCase() === 'ADMIN') return false;

    localStorage.setItem('tohay_access_token', token);
    setIsLoggedIn(true);
    setUser(authUser);
    await fetchBackendData();
    return true;
  };

  const signupUser = async ({ name, email, phone, password }) => {
    try {
      const res = await authService.signup({ name, email, phone, password });
      if (res?.data?.user) {
        // Do not auto-login user on signup
        localStorage.removeItem('tohay_access_token');
        return { success: true, message: res.message || 'Account created successfully! Please log in.' };
      }
    } catch (err) {
      showToast(err.message || 'Signup failed.');
      return { success: false, message: err.message || 'Signup failed.' };
    }

    return { success: true, message: 'Account created successfully! Please log in.' };
  };

  const logoutUser = async () => {
    try {
      await authService.logout();
    } catch (err) { }
    setIsLoggedIn(false);
    setUser(defaultUserData);
    setCart([]);
    setWishlist([]);
    setAddresses([]);
    setOrders([]);
    localStorage.removeItem('tohay_access_token');
    localStorage.removeItem('tohay_user');
    localStorage.removeItem('tohay_cart');
    localStorage.removeItem('tohay_wishlist');
    localStorage.removeItem('tohay_addresses');
    localStorage.removeItem('tohay_orders');
    showToast('Logged out successfully');
  };

  const refreshOrders = async () => {
    if (!localStorage.getItem('tohay_access_token')) return [];
    try {
      const res = await orderService.getMyOrders();
      if (res?.data && Array.isArray(res.data)) {
        setOrders(res.data);
        return res.data;
      }
    } catch (err) {
      console.warn('Refresh orders warning:', err);
    }
    return orders;
  };

  const createOrder = async (orderPayload, options = {}) => {
    const { deferCartClear = false, requireBackend = false } = options;
    try {
      const payloadWithCartItems = {
        items: pricedCart.map((item) => ({
          productId: item.product?.id || item.productId || 'P1001',
          name: item.product?.name || item.name || 'Festive Outfit',
          baseUnitPrice: item.baseUnitPrice,
          price: item.effectiveUnitPrice,
          qty: item.qty,
          size: item.size || 'Standard',
          image: item.product?.images?.[0] || item.image || '',
        })),
        subtotal: cartSubtotal,
        discount: discountAmount,
        shipping: shippingFee,
        tax: Math.round((cartSubtotal - discountAmount) * 0.05),
        totalAmount: cartTotal,
        ...orderPayload,
      };

      const res = await orderService.createOrder(payloadWithCartItems);
      const createdOrder = res?.data || res?.order;
      if (createdOrder) {
        setOrders((prev) => [createdOrder, ...prev.filter((o) => (o.id || o._id) !== (createdOrder.id || createdOrder._id))]);
        if (!deferCartClear) {
          clearCart();
        }
        return { success: true, order: createdOrder };
      }

      if (requireBackend) {
        throw new Error(res?.message || 'Unable to create order on server.');
      }
    } catch (err) {
      if (requireBackend) {
        throw err;
      }
      console.warn('Backend order creation warning:', err);
    }

    const randomId = `TK${Math.floor(10000 + Math.random() * 90000)}`;
    const fallbackOrder = {
      id: randomId,
      customerName: orderPayload.shippingAddress?.name || user?.name || 'Valued Parent',
      customerEmail: orderPayload.shippingAddress?.email || user?.email || 'tohaykids@gmail.com',
      customerPhone: orderPayload.shippingAddress?.phone || user?.phone || '+91 92618 74142',
      items: pricedCart.map((item) => ({
        product: item.product,
        productId: item.product?.id || item.productId,
        size: item.size,
        baseUnitPrice: item.baseUnitPrice,
        price: item.effectiveUnitPrice,
        qty: item.qty,
      })),
      itemsCount: totalCartItems,
      subtotal: cartSubtotal,
      discount: discountAmount,
      shipping: shippingFee,
      tax: Math.round((cartSubtotal - discountAmount) * 0.05),
      totalAmount: cartTotal,
      paymentMethod: orderPayload.paymentMethod || 'Online (Prepaid)',
      paymentStatus: 'Paid',
      orderStatus: 'Placed',
      shippingAddress: orderPayload.shippingAddress,
      timeline: [
        { status: 'Order Placed', time: new Date().toLocaleString(), completed: true, active: true },
        { status: 'Processing', time: 'Expected tomorrow', completed: false, active: false },
        { status: 'Shipped', time: 'Expected in 2 days', completed: false, active: false },
        { status: 'Out for Delivery', time: 'Expected in 3 days', completed: false, active: false },
        { status: 'Delivered', time: 'Expected in 4 days', completed: false, active: false },
      ],
      createdAt: new Date().toISOString(),
    };

    setOrders((prev) => [fallbackOrder, ...prev]);
    if (!deferCartClear) {
      clearCart();
    }
    return { success: true, order: fallbackOrder };
  };

  const pricing = calculateDeliveryInclusivePricing(cart, shippingSettings);
  const pricedCart = pricing.items;
  const cartSubtotal = pricing.subtotal;
  const includedDeliveryCharge = pricing.includedDeliveryCharge;
  const discountAmount = Math.round(
    discountType === 'FIXED' || discountType === 'Fixed Amount'
      ? Math.min(cartSubtotal, discountValue)
      : (cartSubtotal * (discountValue || discountPercent || 0)) / 100
  );
  const freeShippingThreshold = pricing.freeShippingThreshold;
  const standardShippingFee = pricing.standardShippingFee;
  const shippingFee = pricing.shippingFee;
  const cartTotal = Math.max(0, cartSubtotal - discountAmount) + shippingFee;
  const totalCartItems = pricedCart.reduce((sum, item) => sum + item.qty, 0);

  return (
    <ShopContext.Provider
      value={{
        products,
        banners,
        genderCards,
        categoriesList,
        setCategoriesList,
        cart: pricedCart,
        wishlist,
        user,
        isLoggedIn,
        loginUser,
        completeAuthSession,
        signupUser,
        logoutUser,
        updateUserProfile,
        addresses,
        addAddress,
        deleteAddress,
        setDefaultAddress,
        orders,
        refreshOrders,
        createOrder,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        updateCartItemSize,
        toggleWishlist,
        isInWishlist,
        couponCode,
        discountType,
        discountValue,
        discountPercent,
        discountAmount,
        applyCoupon,
        removeCoupon,
        isCartOpen,
        setIsCartOpen,
        searchQuery,
        setSearchQuery,
        toastMessage,
        showToast,
        cartSubtotal,
        includedDeliveryCharge,
        shippingFee,
        standardShippingFee,
        shippingSettings,
        cartTotal,
        totalCartItems,
        clearCart,
        freeShippingThreshold,
      }}
    >
      {children}
    </ShopContext.Provider>
  );
};

export const useShop = () => useContext(ShopContext);
