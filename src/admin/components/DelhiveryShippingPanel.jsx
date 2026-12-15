import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Box,
  Calculator,
  Calendar,
  CheckCircle2,
  Download,
  Loader2,
  MapPin,
  Package,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import Swal from 'sweetalert2';
import deliveryService from '../../services/deliveryService';
import StatusBadge from './StatusBadge';

export default function DelhiveryShippingPanel({ order, onOrderUpdated, showToast }) {
  const [deliveryInfo, setDeliveryInfo] = useState(null);
  const [loadingInfo, setLoadingInfo] = useState(false);

  // Package & Charge Inputs (default apparel polybag: 28x22x3 cm => 370g volumetric, stays in 500g slab)
  const [weightGrams, setWeightGrams] = useState(500);
  const [lengthCm, setLengthCm] = useState(28);
  const [breadthCm, setBreadthCm] = useState(22);
  const [heightCm, setHeightCm] = useState(3);
  const [shippingMode, setShippingMode] = useState('Express');

  // Pickup Request Inputs
  const tomorrowDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  }, []);
  const [pickupDate, setPickupDate] = useState(tomorrowDate);
  const [pickupTime, setPickupTime] = useState('14:00:00');
  const [expectedPackageCount, setExpectedPackageCount] = useState(1);

  // Action Results & States
  const [serviceabilityResult, setServiceabilityResult] = useState(null);
  const [chargeResult, setChargeResult] = useState(null);
  const [trackingResult, setTrackingResult] = useState(null);
  const [labelModalOpen, setLabelModalOpen] = useState(false);
  const [labelData, setLabelData] = useState(order?.shippingLabel || null);

  const [busyAction, setBusyAction] = useState('');
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  // Reverse Pickup (RVP) Inputs
  const [rvpType, setRvpType] = useState('RETURN');
  const [rvpReason, setRvpReason] = useState('');

  // Stable idempotency key per order/session attempt until order shipment succeeds
  const [idempotencyKey] = useState(
    () => `ship-${order?.id || 'ord'}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  const [rvpIdempotencyKey] = useState(
    () => `rvp-${order?.id || 'ord'}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );

  useEffect(() => {
    if (!order?.id) return;
    if (order.packageWeight) setWeightGrams(order.packageWeight);
    if (order.packageLength) setLengthCm(order.packageLength);
    if (order.packageBreadth) setBreadthCm(order.packageBreadth);
    if (order.packageHeight) setHeightCm(order.packageHeight);
    if (order.shippingLabel) setLabelData(order.shippingLabel);

    let cancelled = false;
    const loadInfo = async () => {
      setLoadingInfo(true);
      try {
        const res = await deliveryService.getOrderDeliveryInfo(order.id);
        if (!cancelled && res?.data) {
          setDeliveryInfo(res.data);
          if (res.data.order) {
            onOrderUpdated?.(res.data.order);
            if (res.data.order.shippingLabel) {
              setLabelData(res.data.order.shippingLabel);
            }
          }
        }
      } catch {
        // Non-blocking: admin may be offline or not logged in yet
      } finally {
        if (!cancelled) setLoadingInfo(false);
      }
    };

    loadInfo();
    return () => {
      cancelled = true;
    };
  }, [order?.id]);

  if (!order) return null;

  const currentOrder = deliveryInfo?.order || order;
  const shipment = deliveryInfo?.shipment || null;
  const configStatus = deliveryInfo?.configStatus || null;
  const eligibility = deliveryInfo?.eligibility || null;
  const paymentInfo = deliveryInfo?.paymentInfo || null;

  const destinationPincode = currentOrder.shippingAddress?.pincode || '';
  const deliveryStatus = currentOrder.deliveryStatus || 'NOT_SHIPPED';
  const isCancelledOrder = String(currentOrder.orderStatus || '').toUpperCase() === 'CANCELLED';
  const hasActiveDelhiveryShipment =
    currentOrder.deliveryProvider === 'DELHIVERY' &&
    Boolean(currentOrder.awbNumber) &&
    deliveryStatus !== 'NOT_SHIPPED' &&
    deliveryStatus !== 'CANCELLED';
  const canCancelDelhiveryShipment =
    hasActiveDelhiveryShipment &&
    !isCancelledOrder &&
    deliveryStatus !== 'DELIVERED' &&
    deliveryStatus !== 'RTO';

  const reverseDeliveryStatus = currentOrder.reverseDeliveryStatus || 'NOT_SHIPPED';
  const hasActiveReverseShipment =
    currentOrder.reverseDeliveryProvider === 'DELHIVERY' &&
    Boolean(currentOrder.reverseAwbNumber) &&
    reverseDeliveryStatus !== 'NOT_SHIPPED' &&
    reverseDeliveryStatus !== 'CANCELLED';
  const reverseEligibility = deliveryInfo?.reverseEligibility || {
    eligible:
      ['DELIVERED', 'RETURN_REQUESTED', 'RETURNED'].includes(
        String(currentOrder.orderStatus || '').toUpperCase(),
      ) || deliveryStatus === 'DELIVERED',
    reasons: [],
  };
  const canCreateReversePickup =
    !hasActiveReverseShipment &&
    Boolean(reverseEligibility?.eligible) &&
    !isCancelledOrder &&
    String(currentOrder.orderStatus || '').toUpperCase() !== 'REFUNDED';
  const canCancelReversePickup =
    hasActiveReverseShipment &&
    reverseDeliveryStatus !== 'DELIVERED' &&
    reverseDeliveryStatus !== 'RTO';

  const pickupAlreadyRequested =
    ['SCHEDULED', 'REQUESTED', 'PICKED_UP'].includes(
      String(currentOrder.pickupRequestStatus || '').toUpperCase(),
    ) || Boolean(shipment?.pickupRequestId);

  const isCodOrder =
    paymentInfo?.isCod ??
    (/\b(cod|cash\s*on\s*delivery)\b/i.test(currentOrder.paymentMethod || '') &&
      currentOrder.paymentStatus !== 'PAID');
  const codAmount = isCodOrder ? Number(currentOrder.totalAmount || 0) : 0;

  const fallbackEligibility = (() => {
    const status = String(currentOrder.orderStatus || '').toUpperCase();
    const payStatus = String(currentOrder.paymentStatus || '').toUpperCase();
    if (String(deliveryStatus).toUpperCase() === 'CANCELLED') {
      return {
        eligible: false,
        reasons: [
          `Delhivery shipment${currentOrder.awbNumber ? ` (AWB ${currentOrder.awbNumber})` : ''} is cancelled.`,
        ],
      };
    }
    if (!['CONFIRMED', 'PROCESSING'].includes(status)) {
      return {
        eligible: false,
        reasons: [`Order status is ${status}. Only Confirmed / Processing orders can be shipped.`],
      };
    }
    if (['FAILED', 'REFUNDED'].includes(payStatus)) {
      return {
        eligible: false,
        reasons: [`Payment status is ${payStatus}. Shipment blocked.`],
      };
    }
    if (!isCodOrder && payStatus === 'PENDING') {
      return {
        eligible: false,
        reasons: ['Online payment is still PENDING confirmation.'],
      };
    }
    return { eligible: true, reasons: [] };
  })();

  const effectiveEligibility = eligibility || fallbackEligibility;

  const setSuccess = (msg) => {
    setFeedback({ type: 'success', message: msg });
    showToast?.(msg);
  };

  const setError = (err) => {
    const msg = err?.message || 'Delhivery operation failed.';
    setFeedback({ type: 'error', message: msg });
  };

  const refreshDeliveryInfoSilently = async () => {
    try {
      const res = await deliveryService.getOrderDeliveryInfo(currentOrder.id);
      if (res?.data) {
        setDeliveryInfo(res.data);
        if (res.data.order) onOrderUpdated?.(res.data.order);
      }
    } catch {
      // Ignore refresh failures
    }
  };

  // 1. Check Serviceability
  const handleCheckServiceability = async () => {
    if (!destinationPincode) {
      setFeedback({ type: 'error', message: 'Customer shipping pincode is missing.' });
      return;
    }
    setBusyAction('serviceability');
    setFeedback({ type: '', message: '' });
    try {
      const res = await deliveryService.checkServiceability(destinationPincode);
      const data = res?.data;
      setServiceabilityResult(data);
      if (data?.serviceable) {
        setSuccess(
          `Pincode ${data.pincode} is serviceable (COD: ${data.codAvailable ? 'Yes' : 'No'}, Prepaid: ${data.prepaidAvailable ? 'Yes' : 'No'}).`,
        );
      } else {
        setFeedback({
          type: 'error',
          message: `Pincode ${destinationPincode} is not serviceable by Delhivery (${data?.remarks || 'NSZ'}).`,
        });
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusyAction('');
    }
  };

  // 2. Calculate Shipping Cost
  const handleCalculateShipping = async () => {
    if (!destinationPincode) {
      setFeedback({ type: 'error', message: 'Destination pincode is required.' });
      return;
    }
    setBusyAction('calculate');
    setFeedback({ type: '', message: '' });
    try {
      const res = await deliveryService.calculateShippingCost({
        destinationPincode,
        weightGrams: Number(weightGrams),
        lengthCm: Number(lengthCm),
        breadthCm: Number(breadthCm),
        heightCm: Number(heightCm),
        paymentMode: isCodOrder ? 'COD' : 'Pre-paid',
        codAmount,
        shippingMode,
        orderId: currentOrder.id,
      });
      const data = res?.data;
      setChargeResult(data?.charge || null);
      if (data?.serviceability) setServiceabilityResult(data.serviceability);
      await refreshDeliveryInfoSilently();
      setSuccess(
        `Estimated Delhivery charge: ₹${data?.charge?.estimatedShippingCharge ?? 0} (Chargeable weight: ${data?.charge?.chargeableWeightGrams ?? weightGrams}g).`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusyAction('');
    }
  };

  // 3. Create Delhivery Shipment
  const handleCreateShipment = async () => {
    if (busyAction || hasActiveDelhiveryShipment || !effectiveEligibility.eligible) return;
    setBusyAction('create');
    setFeedback({ type: '', message: '' });
    try {
      const res = await deliveryService.createShipment({
        orderId: currentOrder.id,
        packageWeight: Number(weightGrams),
        packageLength: Number(lengthCm),
        packageBreadth: Number(breadthCm),
        packageHeight: Number(heightCm),
        shippingMode,
        idempotencyKey,
      });
      const data = res?.data;
      if (data?.order) onOrderUpdated?.(data.order);
      await refreshDeliveryInfoSilently();
      setSuccess(
        `Delhivery shipment created! AWB: ${data?.awbNumber || data?.order?.awbNumber}`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusyAction('');
    }
  };

  // 4A. Generate / View Label
  const handleGenerateLabel = async () => {
    setBusyAction('label');
    setFeedback({ type: '', message: '' });
    try {
      const res = await deliveryService.generateShippingLabel(currentOrder.id);
      const shippingLabel = res?.data?.shippingLabel || null;
      setLabelData(shippingLabel);
      if (res?.data?.order) onOrderUpdated?.(res.data.order);
      await refreshDeliveryInfoSilently();
      setLabelModalOpen(true);
      setSuccess(`Shipping label generated for AWB ${res?.data?.awbNumber || currentOrder.awbNumber}.`);
    } catch (err) {
      setError(err);
    } finally {
      setBusyAction('');
    }
  };

  // 4B. Download PDF Label
  const handleDownloadPdfLabel = async () => {
    setBusyAction('labelPdf');
    setFeedback({ type: '', message: '' });
    try {
      const blob = await deliveryService.downloadShippingLabelPdf(currentOrder.id, '4R');
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute(
        'download',
        `Delhivery-Label-${currentOrder.id}-${currentOrder.awbNumber}.pdf`,
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setSuccess(`Downloaded PDF label for AWB ${currentOrder.awbNumber}.`);
    } catch (err) {
      setError(err);
    } finally {
      setBusyAction('');
    }
  };

  // 5. Raise Pickup Request
  const handleRaisePickup = async () => {
    if (pickupAlreadyRequested) return;
    setBusyAction('pickup');
    setFeedback({ type: '', message: '' });
    try {
      const res = await deliveryService.raisePickupRequest({
        orderId: currentOrder.id,
        pickupDate,
        pickupTime,
        expectedPackageCount: Number(expectedPackageCount) || 1,
      });
      if (res?.data?.order) onOrderUpdated?.(res.data.order);
      await refreshDeliveryInfoSilently();
      setSuccess(
        `Pickup scheduled (${res?.data?.pickupRequest?.pickupDate} ${res?.data?.pickupRequest?.pickupTime}).`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusyAction('');
    }
  };

  // 5B. Cancel Delhivery Shipment
  const handleCancelShipment = async () => {
    if (!canCancelDelhiveryShipment || busyAction) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: 'Cancel Delhivery Shipment?',
      html: `<div style="font-size:13px;line-height:1.5">AWB: <b>${currentOrder.awbNumber}</b><br/>Order: <b>#${currentOrder.id}</b><br/><br/>This will cancel the shipment directly on Delhivery and mark the order as <b>Cancelled</b>.</div>`,
      showCancelButton: true,
      confirmButtonText: 'Yes, Cancel Shipment',
      cancelButtonText: 'Keep Shipment',
      confirmButtonColor: '#dc2626',
    });
    if (!confirm.isConfirmed) return;

    setBusyAction('cancel');
    setFeedback({ type: '', message: '' });
    try {
      const res = await deliveryService.cancelShipment(
        currentOrder.id,
        'Cancelled from Admin Dashboard',
      );
      if (res?.data?.order) onOrderUpdated?.(res.data.order);
      await refreshDeliveryInfoSilently();
      setSuccess(
        res?.message ||
          `Delhivery shipment (AWB ${currentOrder.awbNumber}) cancelled for Order #${currentOrder.id}.`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusyAction('');
    }
  };

  // 6 & 7. Track / Refresh Shipment Status
  const handleTrackShipment = async (forceRefresh = false) => {
    setBusyAction(forceRefresh ? 'refreshTrack' : 'track');
    setFeedback({ type: '', message: '' });
    try {
      const res = forceRefresh
        ? await deliveryService.refreshTracking(currentOrder.id)
        : await deliveryService.trackShipment(currentOrder.id, false);
      const data = res?.data;
      setTrackingResult(data);
      await refreshDeliveryInfoSilently();
      setSuccess(
        data?.cooldownActive
          ? data.message
          : `Tracking status: ${data?.deliveryStatus || deliveryStatus}`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusyAction('');
    }
  };

  // 8. Reverse Pickup (RVP) Handlers
  const handleCreateReversePickup = async () => {
    if (!canCreateReversePickup || busyAction) return;
    setBusyAction('createRvp');
    setFeedback({ type: '', message: '' });
    try {
      const res = await deliveryService.createReversePickup({
        orderId: currentOrder.id,
        type: rvpType,
        reason: rvpReason.trim() || undefined,
        packageWeight: Number(weightGrams) || 500,
        packageLength: Number(lengthCm) || 28,
        packageBreadth: Number(breadthCm) || 22,
        packageHeight: Number(heightCm) || 3,
        shippingMode,
        idempotencyKey: rvpIdempotencyKey,
      });
      if (res?.data?.order) onOrderUpdated?.(res.data.order);
      await refreshDeliveryInfoSilently();
      setSuccess(
        res?.message ||
          `Reverse Pickup created! RVP AWB: ${res?.data?.awbNumber || res?.data?.order?.reverseAwbNumber}`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusyAction('');
    }
  };

  const handleSyncReverseTracking = async () => {
    if (!hasActiveReverseShipment || busyAction) return;
    setBusyAction('syncRvp');
    setFeedback({ type: '', message: '' });
    try {
      const res = await deliveryService.syncReverseTracking(currentOrder.id);
      if (res?.data?.order) onOrderUpdated?.(res.data.order);
      await refreshDeliveryInfoSilently();
      setSuccess(
        `Reverse pickup status: ${res?.data?.reverseDeliveryStatus || reverseDeliveryStatus}`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusyAction('');
    }
  };

  const handleCancelReversePickup = async () => {
    if (!canCancelReversePickup || busyAction) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: 'Cancel Reverse Pickup?',
      html: `<div style="font-size:13px;line-height:1.5">RVP AWB: <b>${currentOrder.reverseAwbNumber}</b><br/>Order: <b>#${currentOrder.id}</b><br/><br/>This will cancel the scheduled customer return/exchange pickup on Delhivery.</div>`,
      showCancelButton: true,
      confirmButtonText: 'Yes, Cancel Reverse Pickup',
      cancelButtonText: 'Keep RVP',
      confirmButtonColor: '#dc2626',
    });
    if (!confirm.isConfirmed) return;

    setBusyAction('cancelRvp');
    setFeedback({ type: '', message: '' });
    try {
      const res = await deliveryService.cancelReversePickup(
        currentOrder.id,
        'Cancelled from Order Details',
      );
      if (res?.data?.order) onOrderUpdated?.(res.data.order);
      await refreshDeliveryInfoSilently();
      setSuccess(
        res?.message ||
          `Reverse pickup (AWB ${currentOrder.reverseAwbNumber}) cancelled.`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusyAction('');
    }
  };

  const trackingEvents =
    trackingResult?.trackingEvents ||
    currentOrder.trackingEvents ||
    shipment?.trackingEvents ||
    [];

  const displayEstimatedCharge =
    chargeResult?.estimatedShippingCharge ??
    currentOrder.estimatedShippingCharges ??
    shipment?.estimatedShippingCharges ??
    0;
  const displayFinalCharge =
    currentOrder.shippingCharges ?? shipment?.shippingCharges ?? 0;

  return (
    <div className="bg-white rounded-3xl p-6 border border-pink-100/80 shadow-2xs space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-pink-50 border border-pink-100 flex items-center justify-center text-[#D81B60]">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-heading font-extrabold text-base text-gray-900">
                Delhivery B2C Forward Shipping
              </h3>
              <StatusBadge status={deliveryStatus} />
              {configStatus && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${configStatus.environment === 'production'
                      ? 'bg-purple-50 text-purple-700 border-purple-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                >
                  {configStatus.environment}
                </span>
              )}
            </div>
            <p className="text-[11px] text-gray-500 font-semibold mt-0.5">
              Courier: {currentOrder.deliveryProvider === 'DELHIVERY' ? 'Delhivery One B2C' : (currentOrder.courier?.name || 'Not Dispatched')}
              {currentOrder.awbNumber && currentOrder.deliveryProvider === 'DELHIVERY' && (
                <span className="ml-2 font-mono font-extrabold text-gray-900">
                  AWB: {currentOrder.awbNumber}
                </span>
              )}
            </p>
          </div>
        </div>

        {loadingInfo && (
          <span className="inline-flex items-center gap-1.5 text-xs text-gray-500 font-semibold">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D81B60]" />
            Syncing...
          </span>
        )}
      </div>

      {/* Config Warning Banner (no secrets exposed) */}
      {configStatus && !configStatus.configured && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-xs text-amber-800 font-semibold">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <p className="font-extrabold">Delhivery credentials not fully configured on backend</p>
            <p className="text-[11px] mt-0.5">
              Missing: {(configStatus.missingFields || []).join(', ')}. Configure backend `.env` before making live Delhivery API calls.
            </p>
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback.message && (
        <div
          className={`rounded-2xl p-3.5 flex items-start gap-2.5 text-xs font-semibold border ${feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
            }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="flex-1">{feedback.message}</span>
        </div>
      )}

      {/* Summary Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-2xl bg-gray-50/90 border border-gray-100 p-3.5 space-y-1">
          <p className="text-[10px] font-extrabold uppercase text-gray-400">Order & Payment</p>
          <p className="font-extrabold text-gray-900">
            #{currentOrder.id} · ₹{Number(currentOrder.totalAmount || 0).toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] font-semibold text-gray-600">
            Mode: <span className="font-extrabold text-gray-900">{isCodOrder ? 'COD' : 'Pre-paid'}</span>
            {isCodOrder && ` (Collect ₹${codAmount})`}
          </p>
        </div>

        <div className="rounded-2xl bg-gray-50/90 border border-gray-100 p-3.5 space-y-1">
          <p className="text-[10px] font-extrabold uppercase text-gray-400">Pickup Warehouse</p>
          <p className="font-extrabold text-gray-900">
            {currentOrder.pickupLocation || configStatus?.pickupLocation || 'Not Configured'}
          </p>
          <p className="text-[11px] font-semibold text-gray-600">
            {[configStatus?.pickupCity, configStatus?.pickupState]
              .filter(Boolean)
              .join(', ')}
            {configStatus?.pickupPincode ? ` - ${configStatus.pickupPincode}` : ''}
          </p>
        </div>

        <div className="rounded-2xl bg-gray-50/90 border border-gray-100 p-3.5 space-y-1">
          <p className="text-[10px] font-extrabold uppercase text-gray-400">Delivery Destination</p>
          <p className="font-extrabold text-gray-900 truncate">{currentOrder.customerName}</p>
          <p className="text-[11px] font-semibold text-gray-600 truncate">
            {currentOrder.shippingAddress?.city}, {currentOrder.shippingAddress?.state} -{' '}
            <span className="font-mono font-bold text-gray-900">{destinationPincode}</span>
          </p>
        </div>

        <div className="rounded-2xl bg-gray-50/90 border border-gray-100 p-3.5 space-y-1">
          <p className="text-[10px] font-extrabold uppercase text-gray-400">Shipping Charges</p>
          <p className="font-extrabold text-gray-900">
            Estimated: ₹{Number(displayEstimatedCharge || 0).toFixed(2)}
          </p>
          <p className="text-[11px] font-semibold text-gray-600">
            Final Courier: {displayFinalCharge > 0 ? `₹${Number(displayFinalCharge).toFixed(2)}` : 'Pending invoice'}
          </p>
        </div>
      </div>

      {/* Package Specifications (Used for Rate Calc & Manifestation) */}
      <div className="rounded-2xl border border-gray-100 bg-gray-50/60 p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <p className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
            <Box className="w-4 h-4 text-[#D81B60]" />
            Parcel Weight & Dimensions
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] text-gray-500 font-semibold">
              Volumetric: {Math.ceil(((Number(lengthCm) * Number(breadthCm) * Number(heightCm)) / 5000) * 1000) || 0}g ·{' '}
              <strong className="text-gray-800">
                Chargeable:{' '}
                {Math.max(
                  Number(weightGrams) || 0,
                  Math.ceil(((Number(lengthCm) * Number(breadthCm) * Number(heightCm)) / 5000) * 1000) || 0,
                )}g
              </strong>
            </span>
            {!hasActiveDelhiveryShipment && (
              <button
                type="button"
                onClick={() => {
                  setWeightGrams(500);
                  setLengthCm(28);
                  setBreadthCm(22);
                  setHeightCm(3);
                }}
                className="px-2 py-0.5 rounded-lg bg-pink-50 hover:bg-pink-100 text-[#D81B60] border border-pink-200 text-[10px] font-extrabold cursor-pointer transition-colors"
              >
                500g Polybag Preset
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div>
            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
              Weight (grams)
            </label>
            <input
              type="number"
              min="1"
              disabled={hasActiveDelhiveryShipment}
              value={weightGrams}
              onChange={(e) => setWeightGrams(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-900 disabled:bg-gray-100"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
              Length (cm)
            </label>
            <input
              type="number"
              min="1"
              disabled={hasActiveDelhiveryShipment}
              value={lengthCm}
              onChange={(e) => setLengthCm(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-900 disabled:bg-gray-100"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
              Breadth (cm)
            </label>
            <input
              type="number"
              min="1"
              disabled={hasActiveDelhiveryShipment}
              value={breadthCm}
              onChange={(e) => setBreadthCm(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-900 disabled:bg-gray-100"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
              Height (cm)
            </label>
            <input
              type="number"
              min="1"
              disabled={hasActiveDelhiveryShipment}
              value={heightCm}
              onChange={(e) => setHeightCm(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-900 disabled:bg-gray-100"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
              Service Mode
            </label>
            <select
              disabled={hasActiveDelhiveryShipment}
              value={shippingMode}
              onChange={(e) => setShippingMode(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-900 disabled:bg-gray-100"
            >
              <option value="Express">Express</option>
              <option value="Surface">Surface</option>
            </select>
          </div>
        </div>
      </div>

      {/* Eligibility Warning when Order Not Eligible */}
      {!hasActiveDelhiveryShipment && !effectiveEligibility.eligible && (
        <div className="rounded-2xl bg-gray-50 border border-gray-200 p-3.5 text-xs text-gray-700 font-semibold flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-gray-500 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold text-gray-900">Shipment Creation Locked</p>
            <p className="text-[11px] text-gray-600 mt-0.5">
              {effectiveEligibility.reasons.join(' ')}
            </p>
          </div>
        </div>
      )}

      {/* Primary Action Toolbar (7 Delhivery Actions) */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleCheckServiceability}
          disabled={Boolean(busyAction)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs font-extrabold text-gray-800 hover:bg-pink-50 hover:border-pink-200 transition-all cursor-pointer disabled:opacity-60"
        >
          {busyAction === 'serviceability' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D81B60]" />
          ) : (
            <MapPin className="w-3.5 h-3.5 text-[#D81B60]" />
          )}
          <span>Check Serviceability</span>
        </button>

        <button
          type="button"
          onClick={handleCalculateShipping}
          disabled={Boolean(busyAction)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs font-extrabold text-gray-800 hover:bg-pink-50 hover:border-pink-200 transition-all cursor-pointer disabled:opacity-60"
        >
          {busyAction === 'calculate' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D81B60]" />
          ) : (
            <Calculator className="w-3.5 h-3.5 text-[#D81B60]" />
          )}
          <span>Calculate Shipping Cost</span>
        </button>

        {!hasActiveDelhiveryShipment && effectiveEligibility.eligible && (
          <button
            type="button"
            onClick={handleCreateShipment}
            disabled={Boolean(busyAction)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#D81B60] text-white text-xs font-extrabold hover:bg-[#ad1457] transition-all cursor-pointer shadow-2xs disabled:opacity-60"
          >
            {busyAction === 'create' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Package className="w-3.5 h-3.5" />
            )}
            <span>Create Delhivery Shipment</span>
          </button>
        )}

        {hasActiveDelhiveryShipment && (
          <>
            <button
              type="button"
              onClick={handleGenerateLabel}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-pink-200 bg-pink-50 text-xs font-extrabold text-[#D81B60] hover:bg-pink-100 transition-all cursor-pointer disabled:opacity-60"
            >
              {busyAction === 'label' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span>Generate / Print Label</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdfLabel}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs font-extrabold text-gray-800 hover:bg-gray-50 transition-all cursor-pointer disabled:opacity-60"
            >
              {busyAction === 'labelPdf' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D81B60]" />
              ) : (
                <Download className="w-3.5 h-3.5 text-[#D81B60]" />
              )}
              <span>Download PDF Label</span>
            </button>

            <button
              type="button"
              onClick={() => handleTrackShipment(false)}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs font-extrabold text-gray-800 hover:bg-gray-50 transition-all cursor-pointer disabled:opacity-60"
            >
              {busyAction === 'track' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D81B60]" />
              ) : (
                <Truck className="w-3.5 h-3.5 text-[#D81B60]" />
              )}
              <span>Track Shipment</span>
            </button>

            <button
              type="button"
              onClick={() => handleTrackShipment(true)}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-gray-900 text-white text-xs font-extrabold hover:bg-gray-800 transition-all cursor-pointer disabled:opacity-60"
            >
              {busyAction === 'refreshTrack' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Refresh Shipment Status</span>
            </button>

            {canCancelDelhiveryShipment && (
              <button
                type="button"
                onClick={handleCancelShipment}
                disabled={Boolean(busyAction)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-extrabold hover:bg-red-100 transition-all cursor-pointer disabled:opacity-60"
              >
                {busyAction === 'cancel' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <XCircle className="w-3.5 h-3.5" />
                )}
                <span>Cancel Delhivery Shipment</span>
              </button>
            )}
          </>
        )}
      </div>

      {/* Serviceability Result Pill */}
      {serviceabilityResult && (
        <div className="rounded-2xl border border-gray-100 bg-gray-50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-extrabold text-gray-900">
              Pincode {serviceabilityResult.pincode} ({serviceabilityResult.city || serviceabilityResult.district || 'India'})
            </p>
            <p className="text-[11px] text-gray-500 font-semibold">
              Pre-paid: {serviceabilityResult.prepaidAvailable ? 'Available' : 'No'} · COD:{' '}
              {serviceabilityResult.codAvailable ? 'Available' : 'No'} · Pickup:{' '}
              {serviceabilityResult.pickupAvailable ? 'Available' : 'No'}
              {serviceabilityResult.isOda ? ' · ODA Zone' : ''}
            </p>
          </div>
          <StatusBadge status={serviceabilityResult.serviceable ? 'ACTIVE' : 'FAILED'} />
        </div>
      )}

      {/* Shipping Cost Breakdown */}
      {chargeResult && (
        <div className="rounded-2xl border border-pink-100 bg-pink-50/40 p-3.5 text-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-gray-900">
              Delhivery Estimated Cost ({chargeResult.shippingMode} · {chargeResult.paymentMode})
            </span>
            <span className="font-black text-sm text-[#D81B60]">
              ₹{Number(chargeResult.estimatedShippingCharge || 0).toFixed(2)}
            </span>
          </div>
          <p className="text-[11px] text-gray-600 font-semibold">
            Origin {chargeResult.originPincode} → Dest {chargeResult.destinationPincode} · Actual:{' '}
            {chargeResult.actualWeightGrams}g · Volumetric: {chargeResult.volumetricWeightGrams}g ·
            Chargeable: {chargeResult.chargeableWeightGrams}g (Estimate only; final courier charges settled on Delhivery invoice)
          </p>
        </div>
      )}

      {/* Pickup Request Section */}
      {hasActiveDelhiveryShipment && !isCancelledOrder && (
        <div className="rounded-2xl border border-gray-100 bg-gray-50/80 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <p className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#D81B60]" />
              Delhivery Warehouse Pickup Request
            </p>
            {pickupAlreadyRequested && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Scheduled: {currentOrder.pickupScheduledDate || shipment?.pickupScheduledDate || 'Confirmed'}
                {currentOrder.pickupRequestId ? ` (${currentOrder.pickupRequestId})` : ''}
              </span>
            )}
          </div>

          {!pickupAlreadyRequested && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                  Pickup Date
                </label>
                <input
                  type="date"
                  value={pickupDate}
                  onChange={(e) => setPickupDate(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                  Pickup Time Slot
                </label>
                <select
                  value={pickupTime}
                  onChange={(e) => setPickupTime(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-900"
                >
                  <option value="11:00:00">11:00 AM (Morning)</option>
                  <option value="14:00:00">02:00 PM (Afternoon)</option>
                  <option value="17:00:00">05:00 PM (Evening)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                  Package Count
                </label>
                <input
                  type="number"
                  min="1"
                  value={expectedPackageCount}
                  onChange={(e) => setExpectedPackageCount(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-900"
                />
              </div>
              <button
                type="button"
                onClick={handleRaisePickup}
                disabled={Boolean(busyAction)}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                {busyAction === 'pickup' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Calendar className="w-3.5 h-3.5" />
                )}
                <span>Raise Pickup Request</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tracking Scans List */}
      {hasActiveDelhiveryShipment && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-extrabold text-gray-900 uppercase tracking-wider">
              Live Delhivery Tracking Scans
            </h4>
            {currentOrder.lastTrackingUpdate && (
              <span className="text-[11px] text-gray-400 font-semibold">
                Last Synced: {new Date(currentOrder.lastTrackingUpdate).toLocaleString()}
              </span>
            )}
          </div>

          {trackingEvents.length === 0 ? (
            <p className="text-xs text-gray-500 font-medium bg-gray-50 rounded-2xl p-3.5 border border-gray-100">
              Shipment manifested. Click &ldquo;Refresh Shipment Status&rdquo; once Delhivery scans the parcel.
            </p>
          ) : (
            <div className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-gray-50/50">
              {trackingEvents.map((ev, idx) => (
                <div key={idx} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-extrabold text-gray-900">
                      {ev.status}
                      {ev.statusCode && (
                        <span className="ml-2 text-[10px] font-mono text-gray-400">({ev.statusCode})</span>
                      )}
                    </p>
                    <p className="text-[11px] text-gray-600 font-medium">
                      {ev.location || 'Delhivery Network'}
                      {ev.instructions ? ` — ${ev.instructions}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-gray-400 shrink-0">
                    {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Return / Exchange Reverse Pickup (RVP) Section */}
      {(canCreateReversePickup || hasActiveReverseShipment || currentOrder.reverseAwbNumber) && (
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-indigo-600" />
              <div>
                <p className="text-xs font-extrabold text-gray-900">
                  Delhivery Return / Exchange Reverse Pickup (RVP)
                </p>
                <p className="text-[11px] text-gray-500 font-medium">
                  Customer doorstep pickup to warehouse ({configStatus?.pickupLocation || 'Warehouse'}) via payment_mode: Pickup
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={reverseDeliveryStatus} />
              {currentOrder.reverseAwbNumber && (
                <span className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-[11px] font-mono font-bold text-indigo-900">
                  RVP AWB: {currentOrder.reverseAwbNumber}
                </span>
              )}
            </div>
          </div>

          {canCreateReversePickup && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                  Pickup Type
                </label>
                <select
                  value={rvpType}
                  onChange={(e) => setRvpType(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-900"
                >
                  <option value="RETURN">Return (Refund)</option>
                  <option value="EXCHANGE">Size / Product Exchange</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                  Return / Exchange Reason
                </label>
                <input
                  type="text"
                  value={rvpReason}
                  onChange={(e) => setRvpReason(e.target.value)}
                  placeholder="e.g. Size exchange 6-7Y to 8-9Y or defective item"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-900"
                />
              </div>
              <button
                type="button"
                onClick={handleCreateReversePickup}
                disabled={Boolean(busyAction)}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                {busyAction === 'createRvp' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5" />
                )}
                <span>Schedule Reverse Pickup</span>
              </button>
            </div>
          )}

          {hasActiveReverseShipment && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSyncReverseTracking}
                disabled={Boolean(busyAction)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gray-900 text-white text-xs font-extrabold hover:bg-gray-800 transition-all cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'syncRvp' ? 'animate-spin' : ''}`} />
                <span>Sync Reverse Status</span>
              </button>

              {canCancelReversePickup && (
                <button
                  type="button"
                  onClick={handleCancelReversePickup}
                  disabled={Boolean(busyAction)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-extrabold hover:bg-red-100 transition-all cursor-pointer disabled:opacity-60"
                >
                  {busyAction === 'cancelRvp' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5" />
                  )}
                  <span>Cancel Reverse Pickup</span>
                </button>
              )}
            </div>
          )}

          {Array.isArray(currentOrder.reverseTrackingEvents) &&
            currentOrder.reverseTrackingEvents.length > 0 && (
              <div className="divide-y divide-indigo-100 rounded-xl border border-indigo-100 bg-white">
                {currentOrder.reverseTrackingEvents.map((ev, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                  >
                    <div>
                      <p className="font-extrabold text-gray-900">{ev.status}</p>
                      <p className="text-[11px] text-gray-600">
                        {ev.location || 'Delhivery Network'}
                        {ev.instructions ? ` — ${ev.instructions}` : ''}
                      </p>
                    </div>
                    <span className="text-[10px] font-semibold text-gray-400">
                      {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
        </div>
      )}

      {/* Printable Delhivery Packing Slip / Shipping Label Modal */}
      {labelModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-xl border border-pink-100 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h4 className="font-heading font-extrabold text-base text-gray-900">
                Delhivery Shipping Label
              </h4>
              <button
                type="button"
                onClick={() => setLabelModalOpen(false)}
                className="p-1.5 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="border-2 border-dashed border-gray-300 rounded-2xl p-4 space-y-3 text-xs font-sans">
              <div className="flex items-start justify-between border-b border-gray-200 pb-3">
                <div>
                  <p className="font-black text-base tracking-tight text-gray-900">DELHIVERY B2C</p>
                  <p className="text-[11px] font-bold text-gray-600">
                    AWB: <span className="font-mono text-gray-900">{currentOrder.awbNumber}</span>
                  </p>
                  {labelData?.payload?.sort_code && (
                    <p className="text-[11px] font-extrabold text-gray-800">
                      Sort Code: {labelData.payload.sort_code}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <span className="inline-block px-2.5 py-1 rounded-lg bg-gray-900 text-white font-black text-xs">
                    {isCodOrder ? `COD ₹${codAmount}` : 'PRE-PAID'}
                  </span>
                  <p className="text-[10px] font-bold text-gray-500 mt-1">
                    Order #{currentOrder.id}
                  </p>
                </div>
              </div>

              {labelData?.payload?.barcode && (
                <div className="flex justify-center py-1">
                  <img
                    src={labelData.payload.barcode}
                    alt={`Barcode ${currentOrder.awbNumber}`}
                    className="max-h-16 object-contain"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 border-b border-gray-200 pb-3">
                <div>
                  <p className="text-[10px] font-extrabold uppercase text-gray-400">Ship To</p>
                  <p className="font-extrabold text-gray-900">{currentOrder.customerName}</p>
                  <p className="text-[11px] text-gray-700">
                    {currentOrder.shippingAddress?.flat}, {currentOrder.shippingAddress?.street}
                  </p>
                  <p className="text-[11px] font-bold text-gray-900">
                    {currentOrder.shippingAddress?.city}, {currentOrder.shippingAddress?.state} - {destinationPincode}
                  </p>
                  <p className="text-[11px] text-gray-600">Ph: {currentOrder.customerPhone}</p>
                </div>
                <div>
                  <p className="text-[10px] font-extrabold uppercase text-gray-400">Return / Pickup</p>
                  <p className="font-extrabold text-gray-900">
                    {currentOrder.pickupLocation || configStatus?.pickupLocation || 'Configured Pickup Location'}
                  </p>
                  <p className="text-[11px] text-gray-700">
                    {labelData?.payload?.radd ||
                      [configStatus?.pickupCity, configStatus?.pickupState, configStatus?.pickupPincode]
                        .filter(Boolean)
                        .join(', ')}
                  </p>
                  <p className="text-[11px] text-gray-600 mt-1">
                    Weight: {currentOrder.packageWeight || weightGrams}g ({currentOrder.packageLength || lengthCm}x{currentOrder.packageBreadth || breadthCm}x{currentOrder.packageHeight || heightCm}cm)
                  </p>
                </div>
              </div>

              <div>
                <p className="text-[10px] font-extrabold uppercase text-gray-400 mb-1">Contents</p>
                <p className="text-[11px] font-semibold text-gray-800">
                  {(currentOrder.items || [])
                    .map((i) => `${i.name} (${i.size || 'Std'}) x${i.qty}`)
                    .join(', ')}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleDownloadPdfLabel}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-extrabold text-gray-800 hover:bg-gray-50 cursor-pointer flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-[#D81B60] text-white text-xs font-extrabold hover:bg-[#ad1457] cursor-pointer flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Label
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
