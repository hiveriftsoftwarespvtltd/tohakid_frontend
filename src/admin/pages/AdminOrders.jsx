import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { Eye, Truck, Loader2, Download, Calendar, X, Package, CheckCircle2, AlertCircle } from 'lucide-react';
import Swal from 'sweetalert2';
import { useAdmin } from '../context/AdminContext';
import DataTable from '../components/DataTable';
import StatusBadge from '../components/StatusBadge';
import deliveryService from '../../services/deliveryService';

export default function AdminOrders() {
  const { filterType } = useParams(); // 'all', 'pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled'
  const navigate = useNavigate();
  const { ordersList, updateOrderStatus, syncOrderInList, showToast } = useAdmin();

  const [activeTab, setActiveTab] = useState((filterType || 'all').toLowerCase());
  const [paymentFilter, setPaymentFilter] = useState('All');
  const [busyOrderMap, setBusyOrderMap] = useState({});
  const [dispatchModal, setDispatchModal] = useState(null);
  const [isSubmittingDispatch, setIsSubmittingDispatch] = useState(false);
  const idempotencyKeysRef = useRef({});

  // Keep activeTab synced whenever sidebar route /admin/orders/:filterType changes
  useEffect(() => {
    setActiveTab((filterType || 'all').toLowerCase());
  }, [filterType]);

  const handleTabSelect = (tabId) => {
    const cleanTab = tabId.toLowerCase();
    setActiveTab(cleanTab);
    navigate(`/admin/orders/${cleanTab}`);
  };

  const matchesPaymentFilter = (ord) => {
    if (paymentFilter === 'All') return true;
    const payStatus = String(ord.paymentStatus || '').trim().toUpperCase();
    if (paymentFilter === 'PAID') {
      return payStatus === 'PAID' || payStatus === 'SUCCESSFUL' || payStatus === 'CAPTURED';
    }
    return payStatus === paymentFilter.toUpperCase();
  };

  // Tab Counts (respecting active payment filter)
  const tabCounts = useMemo(() => {
    const counts = {
      all: 0,
      pending: 0,
      confirmed: 0,
      processing: 0,
      shipped: 0,
      out_for_delivery: 0,
      delivered: 0,
      cancelled: 0,
    };

    for (const ord of ordersList) {
      if (!matchesPaymentFilter(ord)) continue;
      counts.all += 1;
      const status = String(ord.orderStatus || '').trim().toLowerCase();
      if (Object.prototype.hasOwnProperty.call(counts, status)) {
        counts[status] += 1;
      }
    }
    return counts;
  }, [ordersList, paymentFilter]);

  // Filter Logic
  const filteredOrders = useMemo(() => {
    const normalizedTab = activeTab.toLowerCase();
    return ordersList.filter((ord) => {
      const status = String(ord.orderStatus || '').trim().toLowerCase();
      if (normalizedTab !== 'all' && status !== normalizedTab) {
        return false;
      }
      if (!matchesPaymentFilter(ord)) {
        return false;
      }
      return true;
    });
  }, [ordersList, activeTab, paymentFilter]);

  const formatLocalYmd = (dateObj) => {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const getDefaultPickupSlot = () => {
    const now = new Date();
    const hour = now.getHours();
    if (hour < 10) return { pickupDate: formatLocalYmd(now), pickupTime: '11:00:00' };
    if (hour < 13) return { pickupDate: formatLocalYmd(now), pickupTime: '14:00:00' };
    if (hour < 16) return { pickupDate: formatLocalYmd(now), pickupTime: '17:00:00' };
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return { pickupDate: formatLocalYmd(tomorrow), pickupTime: '11:00:00' };
  };

  const getOrderShipmentInfo = (row) => {
    const deliveryStatus = String(row.deliveryStatus || 'NOT_SHIPPED').toUpperCase();
    const hasActiveShipment =
      row.deliveryProvider === 'DELHIVERY' &&
      Boolean(row.awbNumber) &&
      deliveryStatus !== 'NOT_SHIPPED' &&
      deliveryStatus !== 'CANCELLED';

    const pickupAlreadyRequested = ['SCHEDULED', 'REQUESTED', 'PICKED_UP'].includes(
      String(row.pickupRequestStatus || '').toUpperCase(),
    );

    if (hasActiveShipment) {
      return { hasActiveShipment: true, pickupAlreadyRequested, eligible: false, reason: '' };
    }

    const status = String(row.orderStatus || '').trim().toUpperCase();
    const payStatus = String(row.paymentStatus || '').trim().toUpperCase();
    const isCod =
      (/\b(cod|cash\s*on\s*delivery)\b/i.test(row.paymentMethod || '') || payStatus === 'COD') &&
      payStatus !== 'PAID';

    if (!['CONFIRMED', 'PROCESSING'].includes(status)) {
      return { hasActiveShipment: false, pickupAlreadyRequested: false, eligible: false, reason: 'Confirm / Processing required' };
    }
    if (['FAILED', 'REFUNDED'].includes(payStatus)) {
      return { hasActiveShipment: false, pickupAlreadyRequested: false, eligible: false, reason: `Payment ${payStatus.toLowerCase()}` };
    }
    if (!isCod && payStatus === 'PENDING') {
      return { hasActiveShipment: false, pickupAlreadyRequested: false, eligible: false, reason: 'Payment pending' };
    }
    const pincode = String(row.shippingAddress?.pincode || '').trim();
    if (!/^[1-9]\d{5}$/.test(pincode)) {
      return { hasActiveShipment: false, pickupAlreadyRequested: false, eligible: false, reason: 'Invalid / missing pincode' };
    }

    return { hasActiveShipment: false, pickupAlreadyRequested: false, eligible: true, reason: '' };
  };

  const openDispatchModal = (row, mode = 'create_and_pickup') => {
    const defaults = getDefaultPickupSlot();
    setDispatchModal({
      order: row,
      mode,
      weightGrams: Number(row.packageWeight) || 500,
      lengthCm: Number(row.packageLength) || 28,
      breadthCm: Number(row.packageBreadth) || 22,
      heightCm: Number(row.packageHeight) || 3,
      shippingMode: 'Express',
      schedulePickup: true,
      pickupDate: defaults.pickupDate,
      pickupTime: defaults.pickupTime,
      expectedPackageCount: 1,
      shipmentCreatedAwb: mode === 'pickup_only' ? row.awbNumber || '' : '',
      error: '',
    });
  };

  const handleDispatchSubmit = async (e) => {
    e.preventDefault();
    if (!dispatchModal?.order?.id || isSubmittingDispatch) return;

    const row = dispatchModal.order;
    setIsSubmittingDispatch(true);
    setDispatchModal((prev) => (prev ? { ...prev, error: '' } : null));

    let createdAwb = dispatchModal.shipmentCreatedAwb || '';

    try {
      // Step 1: Create Delhivery Shipment (if not already created)
      if (dispatchModal.mode === 'create_and_pickup' && !createdAwb) {
        if (!idempotencyKeysRef.current[row.id]) {
          idempotencyKeysRef.current[row.id] = `ship-${row.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        }

        const shipRes = await deliveryService.createShipment({
          orderId: row.id,
          packageWeight: Number(dispatchModal.weightGrams) || 500,
          packageLength: Number(dispatchModal.lengthCm) || 28,
          packageBreadth: Number(dispatchModal.breadthCm) || 22,
          packageHeight: Number(dispatchModal.heightCm) || 3,
          shippingMode: dispatchModal.shippingMode || 'Express',
          idempotencyKey: idempotencyKeysRef.current[row.id],
        });

        const shipData = shipRes?.data;
        if (shipData?.order) {
          syncOrderInList?.(shipData.order);
        }
        createdAwb = shipData?.awbNumber || shipData?.order?.awbNumber || '';

        if (!dispatchModal.schedulePickup) {
          showToast?.(`Order #${row.id} sent to Delhivery!${createdAwb ? ` AWB: ${createdAwb}` : ''}`);
          setDispatchModal(null);
          return;
        }
      }

      // Step 2: Schedule Warehouse Pickup Request
      try {
        const pickupRes = await deliveryService.raisePickupRequest({
          orderId: row.id,
          pickupDate: dispatchModal.pickupDate,
          pickupTime: dispatchModal.pickupTime,
          expectedPackageCount: Math.max(1, Number(dispatchModal.expectedPackageCount) || 1),
        });

        if (pickupRes?.data?.order) {
          syncOrderInList?.(pickupRes.data.order);
        }

        showToast?.(
          createdAwb && dispatchModal.mode === 'create_and_pickup'
            ? `Order #${row.id} sent to Delhivery (AWB: ${createdAwb}) & Pickup Scheduled!`
            : `Delhivery pickup scheduled for #${row.id} (${dispatchModal.pickupDate})!`,
        );
        setDispatchModal(null);
      } catch (pickupErr) {
        // Shipment succeeded, only pickup failed -> switch modal to pickup_only so user can adjust slot without re-creating shipment
        setDispatchModal((prev) =>
          prev
            ? {
              ...prev,
              mode: 'pickup_only',
              shipmentCreatedAwb: createdAwb || prev.shipmentCreatedAwb,
              error: pickupErr?.message || 'Unable to schedule pickup for the selected slot.',
            }
            : null,
        );
      }
    } catch (shipErr) {
      delete idempotencyKeysRef.current[row.id];
      setDispatchModal((prev) =>
        prev
          ? {
            ...prev,
            error: shipErr?.message || 'Unable to send order to Delhivery.',
          }
          : null,
      );
    } finally {
      setIsSubmittingDispatch(false);
    }
  };

  const handleOneClickDownloadLabel = async (row) => {
    if (!row?.id || busyOrderMap[row.id]) return;
    setBusyOrderMap((prev) => ({ ...prev, [row.id]: 'labelPdf' }));
    try {
      const blob = await deliveryService.downloadShippingLabelPdf(row.id, '4R');
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Delhivery-Label-${row.id}-${row.awbNumber || 'label'}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showToast?.(`Downloaded Delhivery 4R Label for #${row.id}`);
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Label Download Failed',
        text: err?.message || 'Unable to download Delhivery PDF label.',
        confirmButtonColor: '#D81B60',
      });
    } finally {
      setBusyOrderMap((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
    }
  };

  const formatPlacedDateTime = (row) => {
    const raw = row.createdAt || row.date;
    if (!raw) return { date: '—', time: '' };
    const d = new Date(raw);
    if (isNaN(d.getTime())) {
      return { date: String(row.date || '—'), time: '' };
    }
    return {
      date: d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      time: d.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }),
    };
  };

  const orderColumns = [
    {
      key: 'id',
      label: 'Order ID',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <Link
          to={`/admin/orders/details/${row.id}`}
          className="font-extrabold text-[#D81B60] hover:underline whitespace-nowrap"
        >
          #{row.id}
        </Link>
      )
    },
    {
      key: 'customerName',
      label: 'Customer Details',
      cellClassName: 'min-w-[175px]',
      render: (row) => (
        <div className="min-w-0 max-w-[220px]">
          <p className="font-bold text-gray-900 truncate">{row.customerName}</p>
          <p className="text-[11px] text-gray-400 font-medium truncate">{row.customerEmail}</p>
        </div>
      )
    },
    {
      key: 'itemsCount',
      label: 'Items',
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const count = row.itemsCount || row.items?.length || 1;
        return (
          <span className="font-extrabold text-gray-800 whitespace-nowrap">
            {count} {count === 1 ? 'item' : 'items'}
          </span>
        );
      }
    },
    {
      key: 'createdAt',
      label: 'Placed On',
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const { date, time } = formatPlacedDateTime(row);
        return (
          <div className="whitespace-nowrap">
            <p className="font-bold text-gray-800 text-xs">{date}</p>
            {time && <p className="text-[11px] font-medium text-gray-400 mt-0.5">{time}</p>}
          </div>
        );
      }
    },
    {
      key: 'totalAmount',
      label: 'Total Paid',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="font-black text-gray-900 text-sm font-mono whitespace-nowrap">
          ₹{row.totalAmount?.toLocaleString('en-IN')}
        </span>
      )
    },
    {
      key: 'paymentMethod',
      label: 'Payment Method',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div className="space-y-1 whitespace-nowrap">
          <p className="text-xs font-bold text-gray-700">{row.paymentMethod}</p>
          <StatusBadge status={row.paymentStatus} />
        </div>
      )
    },
    {
      key: 'orderStatus',
      label: 'Fulfillment Status',
      cellClassName: 'whitespace-nowrap',
      render: (row) => <StatusBadge status={row.orderStatus} />
    },
    {
      key: 'deliveryStatus',
      label: 'Delhivery / AWB',
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const { hasActiveShipment, pickupAlreadyRequested, eligible, reason } = getOrderShipmentInfo(row);
        const busy = busyOrderMap[row.id];

        return (
          <div className="space-y-1.5 whitespace-nowrap">
            <div className="flex items-center gap-1.5">
              <StatusBadge status={row.deliveryStatus || 'NOT_SHIPPED'} />
              {hasActiveShipment && (
                <button
                  type="button"
                  onClick={() => handleOneClickDownloadLabel(row)}
                  disabled={Boolean(busy)}
                  title="Download Delhivery 4R Shipping Label PDF"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-black text-white text-[10px] font-extrabold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {busy === 'labelPdf' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Download className="w-3 h-3" />
                  )}
                  <span>Label</span>
                </button>
              )}
            </div>

            {hasActiveShipment ? (
              <div className="space-y-1">
                <p className="text-[10px] font-mono font-bold text-gray-700">
                  AWB: {row.awbNumber}
                </p>
                {pickupAlreadyRequested ? (
                  <p className="text-[10px] font-bold text-emerald-700">
                    Pickup: {row.pickupScheduledDate || 'Scheduled'}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => openDispatchModal(row, 'pickup_only')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-extrabold transition-colors cursor-pointer"
                  >
                    <Calendar className="w-3 h-3" />
                    <span>Schedule Pickup</span>
                  </button>
                )}
              </div>
            ) : eligible ? (
              <button
                type="button"
                onClick={() => openDispatchModal(row, 'create_and_pickup')}
                disabled={Boolean(busy)}
                title="Send to Delhivery & schedule warehouse pickup"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#D81B60] hover:bg-[#ad1457] text-white text-[11px] font-extrabold shadow-2xs transition-all cursor-pointer disabled:opacity-60"
              >
                <Truck className="w-3 h-3" />
                <span>Send to Delhivery</span>
              </button>
            ) : (
              <p className="text-[10px] text-gray-400 font-medium">{reason || 'No AWB yet'}</p>
            )}
          </div>
        );
      }
    },
    {
      key: 'actions',
      label: 'Quick Update',
      sortable: false,
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div className="flex items-center gap-2 whitespace-nowrap">
          <Link
            to={`/admin/orders/details/${row.id}`}
            className="p-1.5 text-gray-500 hover:text-[#D81B60] hover:bg-pink-50 rounded-lg transition-colors shrink-0"
            title="View Full Order Invoice & Timeline"
          >
            <Eye className="w-4 h-4" />
          </Link>

          <select
            value={String(row.orderStatus || '').trim().toUpperCase()}
            onChange={(e) => updateOrderStatus(row.id, e.target.value)}
            className="bg-gray-50 border border-gray-200 text-xs font-bold text-gray-800 rounded-xl px-2.5 py-1.5 focus:ring-1 focus:ring-[#D81B60] cursor-pointer"
          >
            <option value="PENDING">Pending</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="PROCESSING">Processing</option>
            <option value="SHIPPED">Shipped</option>
            <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
            <option value="DELIVERED">Delivered</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
      )
    }
  ];

  const filterTabs = [
    { id: 'all', label: 'All Orders' },
    { id: 'pending', label: 'Pending' },
    { id: 'confirmed', label: 'Confirmed' },
    { id: 'processing', label: 'Processing' },
    { id: 'shipped', label: 'Shipped' },
    { id: 'out_for_delivery', label: 'Out for Delivery' },
    { id: 'delivered', label: 'Delivered' },
    { id: 'cancelled', label: 'Cancelled' }
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-heading font-extrabold text-2xl text-gray-900">Orders Management</h1>
          <p className="text-xs text-gray-500 font-semibold">Track customer orders, status changes, and shipment dispatches</p>
        </div>

        {/* Payment Filter */}
        <div className="flex items-center gap-2 bg-white p-1.5 rounded-2xl border border-pink-100 shadow-2xs text-xs font-bold">
          <span className="text-gray-400 pl-2">Payment:</span>
          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-1 text-xs font-bold text-gray-800 focus:ring-1 focus:ring-[#D81B60]"
          >
            <option value="All">All Payments</option>
            <option value="PAID">Paid / Successful</option>
            <option value="PENDING">Pending</option>
            <option value="COD">COD</option>
            <option value="FAILED">Failed</option>
            <option value="REFUNDED">Refunded</option>
          </select>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 border-b border-gray-200">
        {filterTabs.map((tab) => {
          const isActive = activeTab.toLowerCase() === tab.id.toLowerCase();
          const count = tabCounts[tab.id] ?? 0;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabSelect(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer flex items-center gap-1.5 ${isActive
                ? 'bg-[#D81B60] text-white shadow-2xs'
                : 'bg-white text-gray-600 hover:bg-pink-50 border border-gray-200/80'
                }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${isActive ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'
                  }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Orders Table */}
      <DataTable
        columns={orderColumns}
        data={filteredOrders}
        searchKey={(row, q) =>
          (row.id || '').toLowerCase().includes(q) ||
          (row.customerName || '').toLowerCase().includes(q) ||
          (row.customerEmail || '').toLowerCase().includes(q) ||
          (row.customerPhone || '').toLowerCase().includes(q) ||
          (row.paymentMethod || '').toLowerCase().includes(q) ||
          (row.awbNumber || '').toLowerCase().includes(q)
        }
        searchPlaceholder="Search order ID, customer name, email, phone..."
        emptyTitle="No Orders Found"
        emptySub="No customer orders match the current filter selection."
      />

      {/* Delhivery Dispatch & Pickup Schedule Modal */}
      {dispatchModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmittingDispatch) setDispatchModal(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-pink-100 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-gradient-to-r from-[#0F172A] to-slate-800 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#D81B60] flex items-center justify-center shadow-md">
                  <Truck className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 className="font-heading font-extrabold text-sm">
                    {dispatchModal.mode === 'pickup_only'
                      ? `Schedule Delhivery Pickup (#${dispatchModal.order.id})`
                      : `Send to Delhivery & Schedule Pickup (#${dispatchModal.order.id})`}
                  </h3>
                  <p className="text-[11px] text-slate-300 font-medium">
                    {dispatchModal.order.customerName} · {dispatchModal.order.shippingAddress?.city || 'India'}{' '}
                    {dispatchModal.order.shippingAddress?.pincode ? `(${dispatchModal.order.shippingAddress.pincode})` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmittingDispatch}
                onClick={() => setDispatchModal(null)}
                className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body Form */}
            <form onSubmit={handleDispatchSubmit} className="p-6 space-y-5">
              {/* Success banner if shipment already created in step 1 */}
              {dispatchModal.shipmentCreatedAwb && (
                <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <span className="font-extrabold">Shipment Created!</span>{' '}
                    <span className="font-mono font-bold">AWB: {dispatchModal.shipmentCreatedAwb}</span>
                  </div>
                </div>
              )}

              {/* Error Alert */}
              {dispatchModal.error && (
                <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="font-semibold">{dispatchModal.error}</span>
                </div>
              )}

              {/* Parcel Dimensions & Weight (only when creating shipment) */}
              {dispatchModal.mode === 'create_and_pickup' && !dispatchModal.shipmentCreatedAwb && (
                <div className="space-y-3 bg-gray-50/80 p-4 rounded-2xl border border-gray-200/80">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5 text-[#D81B60]" />
                        <span>Parcel Specifications</span>
                      </p>
                        <span className="text-[10px] font-bold text-gray-500">
                          Chargeable:{' '}
                          <strong className="text-gray-900">
                            {Math.max(
                              Number(dispatchModal.weightGrams) || 0,
                              Math.ceil(
                                ((Number(dispatchModal.lengthCm) *
                                  Number(dispatchModal.breadthCm) *
                                  Number(dispatchModal.heightCm)) /
                                  5000) *
                                1000,
                              ) || 0,
                            )}g
                          </strong>{' '}
                          ·{' '}
                          {/\b(cod|cash\s*on\s*delivery)\b/i.test(dispatchModal.order.paymentMethod || '') &&
                            String(dispatchModal.order.paymentStatus || '').toUpperCase() !== 'PAID'
                            ? `COD: ₹${dispatchModal.order.totalAmount}`
                            : 'Pre-paid'}
                        </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                          Weight (g)
                        </label>
                        <input
                          type="number"
                          min="50"
                          required
                          value={dispatchModal.weightGrams}
                          onChange={(e) =>
                            setDispatchModal((prev) => ({ ...prev, weightGrams: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                          L (cm)
                        </label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={dispatchModal.lengthCm}
                          onChange={(e) =>
                            setDispatchModal((prev) => ({ ...prev, lengthCm: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                          B (cm)
                        </label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={dispatchModal.breadthCm}
                          onChange={(e) =>
                            setDispatchModal((prev) => ({ ...prev, breadthCm: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                          H (cm)
                        </label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={dispatchModal.heightCm}
                          onChange={(e) =>
                            setDispatchModal((prev) => ({ ...prev, heightCm: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                          Mode
                        </label>
                        <select
                          value={dispatchModal.shippingMode}
                          onChange={(e) =>
                            setDispatchModal((prev) => ({ ...prev, shippingMode: e.target.value }))
                          }
                          className="w-full px-2 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-900"
                        >
                          <option value="Express">Express</option>
                          <option value="Surface">Surface</option>
                        </select>
                      </div>
                    </div>
                  </div>
                          )}

                  {/* Pickup Schedule Section */}
                  <div className="space-y-3 bg-pink-50/40 p-4 rounded-2xl border border-pink-100">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#D81B60]" />
                        <span>Warehouse Pickup Schedule</span>
                      </p>
                      {dispatchModal.mode === 'create_and_pickup' && !dispatchModal.shipmentCreatedAwb && (
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-gray-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={dispatchModal.schedulePickup}
                            onChange={(e) =>
                              setDispatchModal((prev) => ({ ...prev, schedulePickup: e.target.checked }))
                            }
                            className="w-3.5 h-3.5 rounded text-[#D81B60] focus:ring-[#D81B60]"
                          />
                          <span>Schedule Pickup Now</span>
                        </label>
                      )}
                    </div>

                    {(dispatchModal.mode === 'pickup_only' ||
                      dispatchModal.shipmentCreatedAwb ||
                      dispatchModal.schedulePickup) && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                              Pickup Date
                            </label>
                            <input
                              type="date"
                              required
                              min={formatLocalYmd(new Date())}
                              value={dispatchModal.pickupDate}
                              onChange={(e) =>
                                setDispatchModal((prev) => ({ ...prev, pickupDate: e.target.value }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-900"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                              Time Slot
                            </label>
                            <select
                              value={dispatchModal.pickupTime}
                              onChange={(e) =>
                                setDispatchModal((prev) => ({ ...prev, pickupTime: e.target.value }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-900"
                            >
                              <option value="11:00:00">11:00 AM (Morning)</option>
                              <option value="14:00:00">02:00 PM (Afternoon)</option>
                              <option value="17:00:00">05:00 PM (Evening)</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                              Packages
                            </label>
                            <input
                              type="number"
                              min="1"
                              required
                              value={dispatchModal.expectedPackageCount}
                              onChange={(e) =>
                                setDispatchModal((prev) => ({
                                  ...prev,
                                  expectedPackageCount: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-900"
                            />
                          </div>
                        </div>
                      )}
                  </div>

                  {/* Modal Actions */}
                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={isSubmittingDispatch}
                      onClick={() => setDispatchModal(null)}
                      className="px-4 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-gray-700 cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingDispatch}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D81B60] hover:bg-[#ad1457] text-white text-xs font-extrabold shadow-sm transition-all cursor-pointer disabled:opacity-60"
                    >
                      {isSubmittingDispatch ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Processing...</span>
                        </>
                      ) : dispatchModal.mode === 'pickup_only' || dispatchModal.shipmentCreatedAwb ? (
                        <>
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Confirm & Schedule Pickup</span>
                        </>
                      ) : dispatchModal.schedulePickup ? (
                        <>
                          <Truck className="w-3.5 h-3.5" />
                          <span>Send to Delhivery & Schedule Pickup</span>
                        </>
                      ) : (
                        <>
                          <Truck className="w-3.5 h-3.5" />
                          <span>Create Shipment Only</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
                      </div>
        </div>
      )}
    </div >
  );
}
