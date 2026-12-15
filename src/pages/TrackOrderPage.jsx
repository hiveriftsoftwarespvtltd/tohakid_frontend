import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Search,
  Package,
  Truck,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Calendar,
  Loader2,
  FileText,
  MapPin,
  XCircle,
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  Clock,
  RotateCcw,
  Phone,
} from 'lucide-react';
import { orderService } from '../services/orderService';
import { formatImageUrl } from '../utils/imageUtils';
import InvoiceModal from '../components/InvoiceModal';
import { DEFAULT_SELLER_INFO, maskPanNumber } from '../utils/sellerUtils';

const TRACK_SELLER_FALLBACK = {
  name: DEFAULT_SELLER_INFO.storeName,
  address: DEFAULT_SELLER_INFO.address,
  pan: maskPanNumber(DEFAULT_SELLER_INFO.pan),
  email: DEFAULT_SELLER_INFO.contactEmail,
};

const normalizeTrackingRef = (raw) =>
  String(raw || '').trim().replace(/^#+/, '').trim().toUpperCase();

const formatScanTimestamp = (value) => {
  if (!value) return '';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return String(value);
  return dt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
};

const sortScansNewestFirst = (events = []) => {
  if (!Array.isArray(events) || events.length === 0) return [];
  return [...events].sort((a, b) => {
    const tA = Date.parse(a?.timestamp || a?.date || '') || 0;
    const tB = Date.parse(b?.timestamp || b?.date || '') || 0;
    if (tA !== tB) return tB - tA;
    return 0;
  });
};

const getStatusBadgeClasses = (statusLower, isCancelled) => {
  if (isCancelled) return 'bg-rose-50 text-rose-700 border-rose-200';
  if (statusLower.includes('delivered')) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (statusLower.includes('return') || statusLower.includes('rto')) {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  return 'bg-pink-50 text-[#D81B60] border-pink-200';
};

export default function TrackOrderPage() {
  const [searchParams] = useSearchParams();
  const queryId = searchParams.get('id') || '';

  const [searchMode, setSearchMode] = useState('id'); // 'id' | 'phone'
  const [orderIdInput, setOrderIdInput] = useState(() => normalizeTrackingRef(queryId));
  const [phoneInput, setPhoneInput] = useState('');
  const [pincodeInput, setPincodeInput] = useState('');
  const [matchedOrders, setMatchedOrders] = useState([]);
  const [trackedOrder, setTrackedOrder] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [searched, setSearched] = useState(false);
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);
  const [invoiceOrder, setInvoiceOrder] = useState(null);
  const [copiedAwb, setCopiedAwb] = useState(false);

  const normalizeDigits = (val) => String(val || '').replace(/\D/g, '');

  const fetchOrderTracking = async (idToTrack, { preserveMatchedList = false } = {}) => {
    const cleanId = normalizeTrackingRef(idToTrack);
    if (!cleanId) {
      setErrorMessage('Please enter an Order ID (e.g. TK10482) or Delhivery AWB number.');
      return;
    }

    setOrderIdInput(cleanId);
    setIsLoading(true);
    setErrorMessage('');
    setTrackedOrder(null);
    if (!preserveMatchedList) {
      setMatchedOrders([]);
    }
    setSearched(true);

    try {
      const response = await orderService.trackOrder(cleanId);
      const data = response?.data || response;

      if (data && (data.orderNumber || data.id || data.status)) {
        formatAndSetOrder(data, cleanId);
        return;
      }
      throw new Error('Order not found');
    } catch {
      try {
        const localOrders = JSON.parse(localStorage.getItem('tohay_orders') || '[]');
        const localMatch = localOrders.find((o) => {
          const idMatch = normalizeTrackingRef(o.id) === cleanId;
          const numMatch = normalizeTrackingRef(o.orderNumber) === cleanId;
          const awbMatch = normalizeTrackingRef(o.awbNumber) === cleanId;
          return idMatch || numMatch || awbMatch;
        });
        if (localMatch) {
          formatAndSetOrder(localMatch, cleanId);
          return;
        }
      } catch {
        // ignore storage errors
      }

      setErrorMessage(
        `No order found with reference "${cleanId}". Please check the Order ID or AWB number from your confirmation message or profile.`,
      );
    } finally {
      setIsLoading(false);
    }
  };

  const fetchOrdersByPhoneAndPincode = async () => {
    const phoneDigits = normalizeDigits(phoneInput);
    const cleanPhone10 = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : '';
    const cleanPincode = normalizeDigits(pincodeInput);

    if (cleanPhone10.length !== 10 || cleanPhone10 === '9876543210' || /^0+$/.test(cleanPhone10)) {
      setErrorMessage('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!/^\d{6}$/.test(cleanPincode)) {
      setErrorMessage('Please enter a valid 6-digit delivery pincode.');
      return;
    }

    setIsLoading(true);
    setErrorMessage('');
    setTrackedOrder(null);
    setMatchedOrders([]);
    setSearched(true);

    try {
      const response = await orderService.trackOrdersByPhone({
        phone: cleanPhone10,
        pincode: cleanPincode,
      });
      const list = Array.isArray(response?.data)
        ? response.data
        : Array.isArray(response)
          ? response
          : [];

      if (list.length > 0) {
        setMatchedOrders(list);
        formatAndSetOrder(list[0], list[0].id || list[0].orderNumber);
        return;
      }

      setErrorMessage(
        `No orders found for mobile ${cleanPhone10} and pincode ${cleanPincode}. Please check both details and try again.`,
      );
    } catch (err) {
      try {
        const localOrders = JSON.parse(localStorage.getItem('tohay_orders') || '[]');
        const localMatches = localOrders.filter((o) => {
          const orderPhone = normalizeDigits(o.customerPhone || o.shippingAddress?.phone);
          const orderPin = normalizeDigits(o.shippingAddress?.pincode);
          return orderPhone.endsWith(cleanPhone10) && orderPin === cleanPincode;
        });
        if (localMatches.length > 0) {
          setMatchedOrders(localMatches);
          formatAndSetOrder(localMatches[0], localMatches[0].id || localMatches[0].orderNumber);
          return;
        }
      } catch {
        // ignore storage errors
      }

      setErrorMessage(
        err?.message ||
          `Unable to find orders for mobile ${cleanPhone10} and pincode ${cleanPincode}.`,
      );
    } finally {
      setIsLoading(false);
    }
  };

  const formatAndSetOrder = (data, cleanId) => {
    const currentStatus = data.status || data.orderStatus || 'Processing';
    const statusLower = String(currentStatus).toLowerCase();
    const deliveryStatus = String(data.deliveryStatus || '');
    const deliveryLower = deliveryStatus.toLowerCase();

    const isCancelled =
      statusLower.includes('cancel') || deliveryLower.includes('cancel');
    const isReturnOrRto =
      !isCancelled &&
      (statusLower.includes('return') ||
        statusLower.includes('rto') ||
        deliveryLower.includes('return') ||
        deliveryLower.includes('rto'));

    const isDelivered = !isCancelled && statusLower.includes('delivered');
    const isOutForDelivery =
      !isCancelled &&
      (isDelivered ||
        statusLower.includes('out for delivery') ||
        deliveryLower === 'out_for_delivery');
    const isShipped =
      !isCancelled &&
      (isOutForDelivery ||
        statusLower.includes('shipped') ||
        statusLower.includes('dispatched') ||
        deliveryLower === 'manifested' ||
        deliveryLower === 'picked_up' ||
        deliveryLower === 'in_transit');
    const isPacked =
      !isCancelled &&
      (isShipped ||
        statusLower.includes('processing') ||
        statusLower.includes('packed') ||
        statusLower.includes('confirmed'));

    const awbNumber = String(
      data.awbNumber || data.courier?.trackingNumber || '',
    ).trim();
    const courierName =
      data.deliveryProvider === 'DELHIVERY' || awbNumber
        ? 'Delhivery B2C'
        : data.courier?.name || data.courier || 'Delhivery B2C';
    const trackingUrl =
      data.trackingUrl ||
      (awbNumber
        ? `https://www.delhivery.com/track/package/${encodeURIComponent(awbNumber)}`
        : '');

    const steps = [
      {
        label: 'Order Placed & Verified',
        time: data.createdAt ? formatScanTimestamp(data.createdAt) : 'Confirmed',
        completed: true,
      },
      {
        label: 'Quality Checked & Packed',
        time: isPacked ? 'Completed at warehouse' : 'In process',
        completed: isPacked,
      },
      {
        label: `Dispatched via ${courierName}`,
        time: isShipped ? (awbNumber ? `AWB: ${awbNumber}` : 'In Transit') : 'Pending dispatch',
        completed: isShipped,
      },
      {
        label: 'Out for Delivery',
        time: isOutForDelivery ? 'Out with delivery partner' : 'Expected soon',
        completed: isOutForDelivery,
      },
      {
        label: 'Delivered',
        time: data.deliveredAt
          ? formatScanTimestamp(data.deliveredAt)
          : isDelivered
            ? 'Successfully delivered'
            : 'Final destination',
        completed: isDelivered,
      },
    ];

    const trackingEvents = sortScansNewestFirst(data.trackingEvents || []);
    const fallbackTimeline = Array.isArray(data.timeline)
      ? [...data.timeline].reverse()
      : [];

    setTrackedOrder({
      id: data.orderNumber || data.id || cleanId,
      customerName: data.customerName || 'Valued Customer',
      status: currentStatus,
      statusLower,
      deliveryStatus,
      isCancelled,
      isReturnOrRto,
      paymentStatus: data.paymentStatus || '',
      total: data.total || data.totalAmount || 0,
      courier: courierName,
      awbNumber,
      trackingUrl,
      trackingEvents,
      fallbackTimeline,
      lastTrackingUpdate: data.lastTrackingUpdate || null,
      estimatedDelivery: isCancelled
        ? 'Cancelled'
        : data.estimatedDelivery || (isDelivered ? 'Delivered' : '3-5 Business Days'),
      address: data.address || '',
      seller: {
        name: data.seller?.name || TRACK_SELLER_FALLBACK.name,
        address: data.seller?.address || TRACK_SELLER_FALLBACK.address,
        pan: data.seller?.pan ? maskPanNumber(data.seller.pan) : TRACK_SELLER_FALLBACK.pan,
        email: data.seller?.email || TRACK_SELLER_FALLBACK.email,
      },
      items: data.items || [],
      rawOrder: { ...data, id: data.id || data.orderNumber || cleanId },
      steps,
    });
  };

  useEffect(() => {
    if (queryId) {
      const normalized = normalizeTrackingRef(queryId);
      setOrderIdInput(normalized);
      fetchOrderTracking(normalized);
    }
  }, [queryId]);

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchMode === 'phone') {
      fetchOrdersByPhoneAndPincode();
    } else {
      fetchOrderTracking(orderIdInput);
    }
  };

  const openInvoiceForOrder = (rawOrderObj) => {
    if (!rawOrderObj) return;
    setInvoiceOrder(rawOrderObj);
    setIsInvoiceOpen(true);
  };

  const handleCopyAwb = async (awb) => {
    if (!awb) return;
    try {
      await navigator.clipboard.writeText(awb);
      setCopiedAwb(true);
      setTimeout(() => setCopiedAwb(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 py-8 sm:py-12 space-y-8">
      {/* Header */}
      <div className="text-center space-y-2.5 max-w-xl mx-auto">
        <span className="bg-pink-100/80 text-[#D81B60] text-[10px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wider">
          Real-time Order Tracker
        </span>
        <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-gray-900 tracking-tight">
          Track Your Tohay Kids Order
        </h1>
        <p className="text-xs text-gray-500">
          Track via Order ID / AWB, or find all orders using your Mobile Number + Delivery Pincode on any device.
        </p>
      </div>

      {/* Mode Switcher + Lookup Form */}
      <div className="max-w-xl mx-auto space-y-3">
        <div className="flex items-center justify-center gap-2 p-1 bg-pink-50/80 border border-pink-100 rounded-2xl w-fit mx-auto text-xs font-extrabold">
          <button
            type="button"
            onClick={() => {
              setSearchMode('id');
              setErrorMessage('');
            }}
            className={`px-4 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
              searchMode === 'id'
                ? 'bg-[#D81B60] text-white shadow-xs'
                : 'text-gray-600 hover:text-[#D81B60]'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Order ID / AWB</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchMode('phone');
              setErrorMessage('');
            }}
            className={`px-4 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
              searchMode === 'phone'
                ? 'bg-[#D81B60] text-white shadow-xs'
                : 'text-gray-600 hover:text-[#D81B60]'
            }`}
          >
            <Phone className="w-3.5 h-3.5" />
            <span>Find with Mobile + Pincode</span>
          </button>
        </div>

        <form
          onSubmit={handleSearch}
          className="flex flex-col sm:flex-row gap-2.5 bg-white p-2.5 rounded-2xl border border-pink-100 shadow-sm"
        >
          {searchMode === 'id' ? (
            <div className="relative flex-1">
              <input
                type="text"
                placeholder="Order ID (TK10482) or AWB Number..."
                value={orderIdInput}
                onChange={(e) => setOrderIdInput(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 text-xs bg-gray-50 rounded-xl focus:outline-hidden focus:bg-white focus:ring-2 focus:ring-pink-300 font-mono font-bold uppercase transition-all"
              />
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="relative">
                <input
                  type="tel"
                  inputMode="numeric"
                  placeholder="10-digit Mobile (e.g. 7550553995)"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 text-xs bg-gray-50 rounded-xl focus:outline-hidden focus:bg-white focus:ring-2 focus:ring-pink-300 font-mono font-bold transition-all"
                />
                <Phone className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
              </div>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="6-digit Pincode (e.g. 302004)"
                  value={pincodeInput}
                  onChange={(e) => setPincodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full pl-9 pr-3 py-2.5 text-xs bg-gray-50 rounded-xl focus:outline-hidden focus:bg-white focus:ring-2 focus:ring-pink-300 font-mono font-bold transition-all"
                />
                <MapPin className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="bg-[#D81B60] hover:bg-[#C2185B] disabled:bg-gray-400 text-white font-extrabold text-xs px-7 py-3 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-xs shrink-0"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Checking...</span>
              </>
            ) : (
              <span>{searchMode === 'phone' ? 'Find Orders' : 'Track Status'}</span>
            )}
          </button>
        </form>
      </div>

      {/* Loading Indicator */}
      {isLoading && (
        <div className="text-center py-12 space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-[#D81B60] mx-auto" />
          <p className="text-xs font-bold text-gray-600">Retrieving real-time tracking updates...</p>
        </div>
      )}

      {/* Error / Not Found Alert */}
      {errorMessage && !isLoading && (
        <div className="max-w-lg mx-auto p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-3 text-rose-800 text-xs shadow-xs animate-in fade-in">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Order Not Found</p>
            <p className="text-[11px] text-rose-700">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Initial Empty State */}
      {!searched && !trackedOrder && !isLoading && (
        <div className="max-w-md mx-auto text-center py-12 px-6 bg-white rounded-3xl border border-pink-100/70 shadow-2xs space-y-4">
          <div className="w-16 h-16 rounded-full bg-pink-50 text-[#D81B60] flex items-center justify-center mx-auto">
            <Package className="w-8 h-8 stroke-[1.5]" />
          </div>
          <div className="space-y-1">
            <h3 className="font-heading font-extrabold text-sm text-gray-900">
              No Order Searched Yet
            </h3>
            <p className="text-xs text-gray-500">
              {searchMode === 'phone'
                ? 'Forgot your Order ID? Enter the Mobile Number & Delivery Pincode used during checkout to list all your orders.'
                : 'Enter your Order ID or Delhivery AWB number above to inspect shipment scans and estimated delivery.'}
            </p>
          </div>
          <div className="pt-2 text-[11px] text-gray-400 font-medium">
            {searchMode === 'phone'
              ? 'Privacy protected: Pincode verification keeps your order details safe.'
              : <>Tip: Order IDs look like <span className="font-mono font-bold text-gray-600">TK23841</span> (you can type with or without #)</>}
          </div>
        </div>
      )}

      {/* Matching Orders List (when searching by Mobile + Pincode) */}
      {matchedOrders.length > 0 && !isLoading && (
        <div className="max-w-3xl mx-auto bg-white rounded-3xl p-5 border border-pink-100 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-gray-700">
              Matching Orders ({matchedOrders.length})
            </h2>
            <span className="text-[11px] text-gray-400 font-medium">
              Select any order to view live courier tracking or download Tax Invoice
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5">
            {matchedOrders.map((ord) => {
              const ordId = ord.orderNumber || ord.id;
              const isActive = trackedOrder?.id === ordId;
              const ordStatus = ord.status || ord.orderStatus || 'Processing';
              const ordCancelled =
                String(ordStatus).toLowerCase().includes('cancel') ||
                String(ord.deliveryStatus || '').toLowerCase().includes('cancel');
              return (
                <div
                  key={ordId}
                  className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs transition-all ${
                    isActive
                      ? 'bg-pink-50/70 border-[#D81B60]/50 shadow-2xs'
                      : 'bg-gray-50/60 border-gray-200/80 hover:bg-gray-50'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-black text-sm text-[#D81B60]">#{ordId}</span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border uppercase tracking-wider ${getStatusBadgeClasses(
                          String(ordStatus).toLowerCase(),
                          ordCancelled,
                        )}`}
                      >
                        {ordStatus}
                      </span>
                      {ord.awbNumber && (
                        <span className="font-mono text-[11px] text-gray-500">
                          AWB: {ord.awbNumber}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500">
                      {ord.createdAt ? formatScanTimestamp(ord.createdAt) : 'Recent order'} •{' '}
                      <strong className="text-gray-800">
                        ₹{Number(ord.total || ord.totalAmount || 0).toLocaleString('en-IN')}
                      </strong>
                      {ord.itemsCount ? ` • ${ord.itemsCount} item(s)` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => formatAndSetOrder(ord, ordId)}
                      className={`px-3 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#D81B60] text-white'
                          : 'bg-white hover:bg-pink-50 text-[#D81B60] border border-pink-200'
                      }`}
                    >
                      {isActive ? 'Viewing Tracking' : 'View Tracking'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openInvoiceForOrder({ ...ord, id: ordId })}
                      className="inline-flex items-center gap-1 px-3 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Invoice</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Track Results Card */}
      {trackedOrder && !isLoading && (
        <div className="bg-white rounded-3xl p-6 md:p-8 border border-pink-100 shadow-sm space-y-6 max-w-3xl mx-auto animate-in fade-in">
          {/* Top Summary Bar */}
          <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 pb-5 border-b border-gray-100 text-xs">
            <div>
              <span className="text-gray-400 block font-medium">Order Reference ID:</span>
              <span className="font-mono font-black text-lg text-[#D81B60]">#{trackedOrder.id}</span>
            </div>
            <div>
              <span className="text-gray-400 block font-medium">Estimated Delivery:</span>
              <span className="font-bold text-gray-900 flex items-center gap-1.5 mt-0.5">
                <Calendar className="w-3.5 h-3.5 text-[#D81B60]" />
                <span>{trackedOrder.estimatedDelivery}</span>
              </span>
            </div>
            <div>
              <span className="text-gray-400 block font-medium">Current Status:</span>
              <span
                className={`inline-block mt-0.5 border font-extrabold px-3 py-0.5 rounded-full text-xs uppercase tracking-wider ${getStatusBadgeClasses(
                  trackedOrder.statusLower,
                  trackedOrder.isCancelled,
                )}`}
              >
                {trackedOrder.status}
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => fetchOrderTracking(trackedOrder.id, { preserveMatchedList: true })}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-pink-50 hover:bg-pink-100 text-[#D81B60] border border-pink-200 rounded-xl text-xs font-extrabold transition-colors cursor-pointer"
                title="Refresh latest shipment status"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => openInvoiceForOrder(trackedOrder?.rawOrder)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-extrabold transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Tax Invoice PDF</span>
              </button>
            </div>
          </div>

          {/* Delhivery Courier & AWB Action Strip */}
          {(trackedOrder.awbNumber || trackedOrder.deliveryStatus) && (
            <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 font-extrabold text-gray-900">
                    <Truck className="w-3.5 h-3.5 text-[#D81B60]" />
                    <span>{trackedOrder.courier}</span>
                  </span>
                  {trackedOrder.deliveryStatus && (
                    <span className="px-2 py-0.5 rounded-full bg-white border border-gray-200 text-[10px] font-bold uppercase tracking-wider text-gray-600">
                      Courier Status: {trackedOrder.deliveryStatus.replace(/_/g, ' ')}
                    </span>
                  )}
                </div>
                {trackedOrder.awbNumber && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-gray-500">AWB No:</span>
                    <span className="font-mono font-extrabold text-gray-900 bg-white px-2 py-0.5 rounded-lg border border-gray-200">
                      {trackedOrder.awbNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyAwb(trackedOrder.awbNumber)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white hover:bg-gray-100 border border-gray-200 text-[11px] font-bold text-gray-700 cursor-pointer transition-colors"
                    >
                      {copiedAwb ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span className="text-emerald-700">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
                {trackedOrder.lastTrackingUpdate && (
                  <p className="text-[11px] text-gray-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>Last synced: {formatScanTimestamp(trackedOrder.lastTrackingUpdate)}</span>
                  </p>
                )}
              </div>

              {trackedOrder.trackingUrl && (
                <a
                  href={trackedOrder.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#D81B60] hover:bg-[#C2185B] text-white rounded-xl text-xs font-extrabold transition-colors shadow-2xs shrink-0"
                >
                  <span>Track on Delhivery</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {/* Cancelled Order Banner OR Return/RTO Banner OR Active Progress Stepper */}
          {trackedOrder.isCancelled ? (
            <div className="p-5 rounded-2xl bg-rose-50 border border-rose-200 space-y-2 text-xs">
              <div className="flex items-center gap-2 text-rose-800 font-extrabold text-sm">
                <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                <span>This Order Has Been Cancelled</span>
              </div>
              <p className="text-rose-700 leading-relaxed">
                Order <strong>#{trackedOrder.id}</strong> and its courier shipment
                {trackedOrder.awbNumber ? ` (AWB: ${trackedOrder.awbNumber})` : ''} have been cancelled and will not be dispatched.
              </p>
              {String(trackedOrder.paymentStatus).toLowerCase() === 'paid' && (
                <p className="text-[11px] font-semibold text-rose-800 bg-white/70 border border-rose-200/80 px-3 py-2 rounded-xl">
                  For prepaid payments, refund is processed to your original payment method within 5–7 business days. Need help? Contact support below.
                </p>
              )}
            </div>
          ) : (
            <>
              {trackedOrder.isReturnOrRto && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-900">
                  <RotateCcw className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold">Return / RTO Shipment Update</p>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Current status: <strong>{trackedOrder.status}</strong>. Check live courier scan updates below for full movement history.
                    </p>
                  </div>
                </div>
              )}

              {/* 5-Stage Progress Stepper */}
              <div className="space-y-6 relative before:absolute before:left-3.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-pink-100 pl-2 py-2">
                {trackedOrder.steps.map((step, idx) => (
                  <div key={idx} className="relative flex items-start gap-4">
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 z-10 transition-all ${
                        step.completed
                          ? 'bg-[#D81B60] text-white shadow-xs'
                          : 'bg-gray-100 text-gray-400 border border-gray-200'
                      }`}
                    >
                      {step.completed ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                    </div>
                    <div>
                      <h4 className={`text-xs font-bold ${step.completed ? 'text-gray-900' : 'text-gray-400'}`}>
                        {step.label}
                      </h4>
                      <p className="text-[11px] text-gray-500 font-mono mt-0.5">{step.time}</p>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Live Delhivery Courier Scan Timeline */}
          <div className="pt-4 border-t border-gray-100 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase text-gray-500 tracking-wider">
                Live Courier Scan History
              </span>
              {trackedOrder.trackingEvents.length > 0 && (
                <span className="text-[11px] font-bold text-[#D81B60] bg-pink-50 px-2.5 py-0.5 rounded-full">
                  {trackedOrder.trackingEvents.length} Scan{trackedOrder.trackingEvents.length > 1 ? 's' : ''}
                </span>
              )}
            </div>

            {trackedOrder.trackingEvents.length > 0 ? (
              <div className="space-y-3 bg-gray-50/70 p-4 rounded-2xl border border-gray-200/70">
                {trackedOrder.trackingEvents.map((ev, idx) => (
                  <div key={idx} className="flex items-start gap-3 text-xs">
                    <div
                      className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${
                        idx === 0
                          ? trackedOrder.isCancelled
                            ? 'bg-rose-600 ring-4 ring-rose-100'
                            : 'bg-[#D81B60] ring-4 ring-pink-100'
                          : 'bg-gray-300'
                      }`}
                    />
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                        <p className="font-extrabold text-gray-900">{ev.status}</p>
                        {ev.timestamp && (
                          <span className="text-[11px] font-mono text-gray-500">
                            {formatScanTimestamp(ev.timestamp)}
                          </span>
                        )}
                      </div>
                      {ev.location && (
                        <p className="text-[11px] font-semibold text-gray-600 flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-gray-400 shrink-0" />
                          <span>{ev.location}</span>
                        </p>
                      )}
                      {ev.instructions && ev.instructions !== ev.status && (
                        <p className="text-[11px] text-gray-500">{ev.instructions}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : trackedOrder.fallbackTimeline.length > 0 ? (
              <div className="space-y-2.5 bg-gray-50/70 p-4 rounded-2xl border border-gray-200/70">
                {trackedOrder.fallbackTimeline.map((entry, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-bold text-gray-800">{entry.status}</span>
                    <span className="text-[11px] font-mono text-gray-500">{entry.time || ''}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-gray-500 bg-gray-50 p-3.5 rounded-xl border border-gray-100">
                {trackedOrder.isCancelled
                  ? 'Order was cancelled before courier scan updates.'
                  : 'Shipment manifest awaited — live Delhivery hub scans will appear here once dispatched.'}
              </p>
            )}
          </div>

          {/* Ordered Items Preview */}
          {trackedOrder.items && trackedOrder.items.length > 0 && (
            <div className="pt-4 border-t border-gray-100 space-y-3">
              <span className="text-xs font-extrabold uppercase text-gray-500 tracking-wider block">
                Items in this Package
              </span>
              <div className="space-y-2">
                {trackedOrder.items.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between p-2.5 bg-gray-50/70 rounded-xl text-xs">
                    <div className="flex items-center gap-3">
                      <img
                        src={formatImageUrl(item.image || item.product?.images?.[0] || item.product?.image)}
                        alt={item.name || item.product?.name}
                        className="w-10 h-12 object-cover rounded-lg border border-gray-200"
                      />
                      <div>
                        <p className="font-bold text-gray-900 line-clamp-1">{item.name || item.product?.name}</p>
                        <p className="text-[11px] text-gray-500">Size: {item.size || 'Standard'} • Qty: {item.qty || 1}</p>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-gray-900">
                      ₹{((item.price || item.product?.price || 0) * (item.qty || 1)).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Seller & Dispatch Details */}
          <div className="p-4 bg-gray-50/80 rounded-2xl border border-gray-200/80 text-xs space-y-1.5">
            <div className="flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-[11px] text-gray-700">
              <MapPin className="w-3.5 h-3.5 text-[#D81B60]" />
              <span>Seller Details</span>
            </div>
            <p className="font-bold text-gray-900">
              Seller: {trackedOrder.seller?.name || TRACK_SELLER_FALLBACK.name}
            </p>
            <p className="text-gray-600 leading-relaxed">
              Address: {trackedOrder.seller?.address || TRACK_SELLER_FALLBACK.address}
            </p>
            <p className="text-gray-600 font-mono">
              PAN: <strong className="text-gray-900">{trackedOrder.seller?.pan || TRACK_SELLER_FALLBACK.pan}</strong>
              {' · '}
              Email: <strong className="text-gray-900 font-sans">{trackedOrder.seller?.email || TRACK_SELLER_FALLBACK.email}</strong>
            </p>
          </div>

          <div className="p-4 bg-pink-50/70 rounded-2xl border border-pink-100 text-xs text-[#D81B60] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
            <span>Need assistance with your package delivery?</span>
            <Link to="/contact-us" className="font-extrabold text-[#D81B60] hover:text-[#C2185B] flex items-center gap-1 group">
              <span>Contact Customer Support</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </Link>
          </div>
        </div>
      )}

      <InvoiceModal
        isOpen={isInvoiceOpen}
        onClose={() => setIsInvoiceOpen(false)}
        order={invoiceOrder || trackedOrder?.rawOrder}
      />
    </div>
  );
}
