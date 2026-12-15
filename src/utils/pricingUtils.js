export const DEFAULT_FREE_SHIPPING_THRESHOLD = 1500;
export const DEFAULT_STANDARD_SHIPPING_FEE = 99;

export function getCartItemBaseUnitPrice(item) {
  if (!item) return 0;
  if (item.baseUnitPrice !== undefined && item.baseUnitPrice !== null && Number.isFinite(Number(item.baseUnitPrice))) {
    return Math.max(0, Number(item.baseUnitPrice));
  }
  const variantPrice = item.product?.sizeVariants?.find((v) => v.size === item.size)?.price;
  const resolved = item.price || variantPrice || item.product?.price || 0;
  return Math.max(0, Number(resolved) || 0);
}

/**
 * Calculates order subtotal and transparent delivery charge
 * using the store's free-shipping threshold (₹1,500+ FREE, else ₹99)
 * without altering product unit prices.
 */
export function calculateDeliveryInclusivePricing(items = [], config = {}) {
  const freeShippingThreshold =
    config?.freeShippingThreshold !== undefined &&
    config?.freeShippingThreshold !== null &&
    Number.isFinite(Number(config.freeShippingThreshold))
      ? Math.max(0, Number(config.freeShippingThreshold))
      : DEFAULT_FREE_SHIPPING_THRESHOLD;

  const standardShippingFee =
    config?.standardShippingFee !== undefined &&
    config?.standardShippingFee !== null &&
    Number.isFinite(Number(config.standardShippingFee))
      ? Math.max(0, Number(config.standardShippingFee))
      : DEFAULT_STANDARD_SHIPPING_FEE;

  const normalized = (items || []).map((item) => {
    const qty = Math.max(1, Number(item.qty) || 1);
    const baseUnitPrice = getCartItemBaseUnitPrice(item);
    const baseLineTotal = baseUnitPrice * qty;
    return { raw: item, qty, baseUnitPrice, baseLineTotal };
  });

  const baseSubtotal = normalized.reduce((sum, item) => sum + item.baseLineTotal, 0);

  const shippingFee =
    baseSubtotal > 0 && baseSubtotal < freeShippingThreshold ? standardShippingFee : 0;

  const pricedItems = normalized.map((item) => ({
    ...item.raw,
    baseUnitPrice: item.baseUnitPrice,
    baseLineTotal: item.baseLineTotal,
    deliveryShare: 0,
    effectiveUnitPrice: item.baseUnitPrice,
    effectiveLineTotal: item.baseLineTotal,
  }));

  return {
    items: pricedItems,
    baseSubtotal,
    includedDeliveryCharge: 0,
    subtotal: baseSubtotal,
    shippingFee,
    freeShippingThreshold,
    standardShippingFee,
  };
}
