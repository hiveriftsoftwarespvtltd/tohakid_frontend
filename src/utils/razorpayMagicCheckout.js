import { paymentService } from '../services/paymentService';
import Swal from 'sweetalert2';

export const loadRazorpaySdk = () => {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.Razorpay) {
      resolve(true);
      return;
    }

    const loadMagicSdk = () => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/magic-checkout.js';
      script.async = true;
      script.onload = () => resolve(Boolean(window.Razorpay));
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    };

    const existing = document.getElementById('razorpay-checkout-sdk');
    if (existing) {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };
      existing.addEventListener('load', () => done(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener(
        'error',
        () => {
          settled = true;
          loadMagicSdk();
        },
        { once: true },
      );
      setTimeout(() => {
        if (!settled) {
          if (window.Razorpay) {
            done(true);
          } else {
            settled = true;
            loadMagicSdk();
          }
        }
      }, 3500);
      return;
    }

    const script = document.createElement('script');
    script.id = 'razorpay-checkout-sdk';
    script.src = 'https://checkout.razorpay.com/v1/magic-checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

const normalizeRazorpayContact = (rawPhone) => {
  if (!rawPhone) return '';
  const digits = String(rawPhone).replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length > 10) return `+91${digits.slice(-10)}`;
  return '';
};

const resolveAbsoluteLogoUrl = () => {
  if (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)) {
    return `${window.location.origin}/logo.png`;
  }
  return 'https://tohay.in/logo.png';
};

export const launchRazorpayMagicCheckout = async ({
  amount, // Total payable in Rupees
  subtotal,
  discount = 0,
  shipping = 0,
  tax = 0,
  items,
  customer,
  shippingAddress,
  userId = '',
  notes = {},
  onSuccess,
  onDismiss,
  onError,
}) => {
  try {
    const isSdkLoaded = await loadRazorpaySdk();
    if (!isSdkLoaded || !window.Razorpay) {
      throw new Error('Razorpay Checkout SDK could not load. Please check your internet connection.');
    }

    const formattedLineItems = (items || []).map((item) => {
      const priceInPaise = Math.round((Number(item.price) || 0) * 100);
      return {
        sku: String(item.productId || item.sku || 'TH-1001'),
        variant_id: String(item.size || 'Standard'),
        name: String(item.name || 'Kids Festive Outfit'),
        description: item.size ? `Size: ${item.size}` : 'Festive Kids Wear',
        price: priceInPaise,
        offer_price: priceInPaise,
        quantity: Number(item.qty) || 1,
        image_url: item.image || '',
      };
    });

    const cleanContact = normalizeRazorpayContact(
      customer?.phone || shippingAddress?.phone || '',
    );
    const cleanEmail = String(customer?.email || shippingAddress?.email || '').trim();
    const cleanName = String(customer?.name || shippingAddress?.name || '').trim();

    const computedSubtotal =
      Number.isFinite(Number(subtotal)) && Number(subtotal) > 0
        ? Number(subtotal)
        : Math.max(0, Number(amount) - (Number(shipping) || 0));

    // Create the Razorpay order using merchandise payable (without shipping),
    // because Razorpay Magic Checkout appends shipping_fee dynamically via /magic-checkout/shipping.
    const gatewayOrderRupees = Math.max(1, Number(amount) - (Number(shipping) || 0));

    const receipt = `rcpt_magic_${Date.now()}`;
    const orderRes = await paymentService.createMagicOrder(
      gatewayOrderRupees,
      receipt,
      {
        ...notes,
        source: 'MagicCheckout',
        customer_email: cleanEmail,
        customer_phone: cleanContact,
        cart_subtotal_paise: String(Math.round(computedSubtotal * 100)),
        expected_shipping_paise: String(Math.round((Number(shipping) || 0) * 100)),
      },
      formattedLineItems,
    );

    // Unpack data properly whether nested or top-level
    const rawData = orderRes?.data || orderRes;
    const orderData = rawData?.data || rawData;

    if (!orderData || (!orderData.id && !orderData.order_id)) {
      throw new Error('Unable to generate Magic Checkout order session.');
    }

    const orderId = orderData.id || orderData.order_id;
    const keyId = orderData.key;
    if (!keyId) {
      throw new Error('Razorpay key is missing from server order response.');
    }

    const prefill = {};
    if (cleanName) prefill.name = cleanName;
    if (cleanEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) prefill.email = cleanEmail;
    if (cleanContact) prefill.contact = cleanContact;

    const cleanNotes = {};
    Object.entries({
      ...notes,
      customer_city: shippingAddress?.city || '',
      pincode: shippingAddress?.pincode || '',
    }).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        cleanNotes[k] = String(v).slice(0, 250);
      }
    });

    const computedTax =
      Number.isFinite(Number(tax)) && Number(tax) > 0
        ? Number(tax)
        : Math.round(Math.max(0, computedSubtotal - Number(discount || 0)) * 0.05);

    const hasStorefrontCoupon =
      Boolean(String(notes?.couponCode || '').trim()) || Number(discount) > 0;

    const options = {
      key: keyId,
      amount: orderData.amount || Math.round(gatewayOrderRupees * 100),
      currency: orderData.currency || 'INR',
      name: 'Tohay Kids Festive',
      description: `Order of ${items?.length || 1} item(s) • ₹${Number(amount).toLocaleString('en-IN')}`,
      image: resolveAbsoluteLogoUrl(),
      order_id: orderId,
      one_click_checkout: true,
      show_coupons: !hasStorefrontCoupon,
      ...(Object.keys(prefill).length > 0 ? { prefill } : {}),
      ...(Object.keys(cleanNotes).length > 0 ? { notes: cleanNotes } : {}),
      theme: {
        color: '#D81B60',
      },
      handler: async function (response) {
        try {
          const verifyPayload = {
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
            userId: userId || '',
            orderPayload: {
              items,
              subtotal: computedSubtotal,
              discount: Number(discount) || 0,
              shipping: Number(shipping) || 0,
              tax: computedTax,
              totalAmount: amount,
              couponCode: notes?.couponCode || '',
              shippingAddress: shippingAddress || {
                name: cleanName || 'Valued Customer',
                email: cleanEmail || 'parent@tohaykids.com',
                phone: cleanContact || '',
              },
            },
          };

          const verifyRes = await paymentService.verifyMagicPayment(verifyPayload);
          const rawVerify = verifyRes?.data || verifyRes;
          const result = rawVerify?.data || rawVerify;

          if (!result?.success || result?.orderCreated === false || !result?.order) {
            const errText =
              result?.orderError ||
              'Payment was received, but order confirmation could not be finalized automatically.';
            await Swal.fire({
              icon: 'warning',
              title: 'Order Confirmation Delayed',
              html: `${errText}<br/><br/><strong>Payment ID:</strong> <code>${response.razorpay_payment_id}</code><br/>Please contact support with this Payment ID.`,
              confirmButtonColor: '#D81B60',
            });
            if (typeof onError === 'function') {
              onError(new Error(errText));
            }
            return;
          }

          if (typeof onSuccess === 'function') {
            onSuccess(result, response.razorpay_order_id);
          }
        } catch (vErr) {
          console.error('Magic Checkout verification error:', vErr);
          await Swal.fire({
            icon: 'error',
            title: 'Payment Verification Issue',
            html: `${vErr?.message || 'Unable to verify payment.'}<br/><br/><strong>Payment ID:</strong> <code>${response?.razorpay_payment_id || 'N/A'}</code>`,
            confirmButtonColor: '#D81B60',
          });
          if (typeof onError === 'function') {
            onError(vErr);
          }
        }
      },
      modal: {
        backdropclose: false,
        escape: true,
        ondismiss: async function () {
          // On mobile UPI app-switch, verify whether payment actually succeeded before dismissing
          try {
            const statusRes = await paymentService.getOrderPaymentStatus(orderId);
            const statusData = statusRes?.data || statusRes;
            if (statusData?.order && statusData?.paid) {
              if (typeof onSuccess === 'function') {
                onSuccess({ success: true, order: statusData.order }, orderId);
              }
              return;
            }
          } catch {
            // Ignore status check errors on normal cancel
          }

          if (typeof onDismiss === 'function') {
            onDismiss();
          }
        },
      },
    };

    const rzp = new window.Razorpay(options);
    rzp.on('payment.failed', function (resp) {
      const errorMsg = resp.error?.description || 'Payment failed. Please retry.';
      Swal.fire({
        icon: 'error',
        title: 'Payment Unsuccessful',
        text: errorMsg,
        confirmButtonColor: '#D81B60',
      });
      if (typeof onError === 'function') {
        onError(resp.error);
      }
    });

    rzp.open();
    return true;
  } catch (err) {
    console.error('Magic Checkout Launch Error:', err);
    if (typeof onError === 'function') {
      onError(err);
    } else {
      Swal.fire({
        icon: 'error',
        title: 'Magic Checkout Error',
        text: err?.message || 'Unable to start Magic Checkout.',
        confirmButtonColor: '#D81B60',
      });
    }
    return false;
  }
};
