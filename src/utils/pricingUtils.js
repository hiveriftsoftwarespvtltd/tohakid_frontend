export const DEFAULT_FREE_SHIPPING_THRESHOLD = 1499;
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
 * Automatically includes the applicable per-order delivery charge
 * (using the store's configured threshold and fee) into cart product prices
 * so customers never see a separate delivery/shipping line item.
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

  // Reuse existing per-order shipping threshold rule
  const includedDeliveryCharge =
    baseSubtotal > 0 && baseSubtotal < freeShippingThreshold ? standardShippingFee : 0;

  let remainingDelivery = includedDeliveryCharge;
  const pricedItems = normalized.map((item, idx) => {
    let deliveryShare = 0;
    if (includedDeliveryCharge > 0 && baseSubtotal > 0) {
      if (idx === normalized.length - 1) {
        deliveryShare = remainingDelivery;
      } else {
        deliveryShare = Math.round((includedDeliveryCharge * item.baseLineTotal) / baseSubtotal);
        deliveryShare = Math.min(deliveryShare, remainingDelivery);
        remainingDelivery -= deliveryShare;
      }
    }
    const effectiveLineTotal = item.baseLineTotal + deliveryShare;
    const effectiveUnitPrice = Number((effectiveLineTotal / item.qty).toFixed(2));
    return {
      ...item.raw,
      baseUnitPrice: item.baseUnitPrice,
      baseLineTotal: item.baseLineTotal,
      deliveryShare,
      effectiveUnitPrice,
      effectiveLineTotal,
    };
  });

  const subtotal = baseSubtotal + includedDeliveryCharge;

  return {
    items: pricedItems,
    baseSubtotal,
    includedDeliveryCharge,
    subtotal,
    shippingFee: 0,
    freeShippingThreshold,
    standardShippingFee,
  };
}
