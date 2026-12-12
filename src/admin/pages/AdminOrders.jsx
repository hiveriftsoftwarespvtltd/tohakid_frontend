import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { Eye, Truck, Loader2, Download } from 'lucide-react';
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

    const getOrderShipmentInfo = (row) => {
      const deliveryStatus = String(row.deliveryStatus || 'NOT_SHIPPED').toUpperCase();
      const hasActiveShipment =
        row.deliveryProvider === 'DELHIVERY' &&
        Boolean(row.awbNumber) &&
        deliveryStatus !== 'NOT_SHIPPED' &&
        deliveryStatus !== 'CANCELLED';

      if (hasActiveShipment) {
        return { hasActiveShipment: true, eligible: false, reason: '' };
      }

      const status = String(row.orderStatus || '').trim().toUpperCase();
      const payStatus = String(row.paymentStatus || '').trim().toUpperCase();
      const isCod =
        (/\b(cod|cash\s*on\s*delivery)\b/i.test(row.paymentMethod || '') || payStatus === 'COD') &&
        payStatus !== 'PAID';

      if (!['CONFIRMED', 'PROCESSING'].includes(status)) {
        return { hasActiveShipment: false, eligible: false, reason: 'Confirm / Processing required' };
      }
      if (['FAILED', 'REFUNDED'].includes(payStatus)) {
        return { hasActiveShipment: false, eligible: false, reason: `Payment ${payStatus.toLowerCase()}` };
      }
      if (!isCod && payStatus === 'PENDING') {
        return { hasActiveShipment: false, eligible: false, reason: 'Payment pending' };
      }
      const pincode = String(row.shippingAddress?.pincode || '').trim();
      if (!/^[1-9]\d{5}$/.test(pincode)) {
        return { hasActiveShipment: false, eligible: false, reason: 'Invalid / missing pincode' };
      }

      return { hasActiveShipment: false, eligible: true, reason: '' };
    };

    const handleOneClickSendToDelhivery = async (row) => {
      if (!row?.id || busyOrderMap[row.id]) return;

      if (!idempotencyKeysRef.current[row.id]) {
        idempotencyKeysRef.current[row.id] = `ship-${row.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      }

      setBusyOrderMap((prev) => ({ ...prev, [row.id]: 'create' }));
      try {
        const res = await deliveryService.createShipment({
          orderId: row.id,
          packageWeight: Number(row.packageWeight) || 500,
          packageLength: Number(row.packageLength) || 30,
          packageBreadth: Number(row.packageBreadth) || 25,
          packageHeight: Number(row.packageHeight) || 8,
          shippingMode: 'Express',
          idempotencyKey: idempotencyKeysRef.current[row.id],
        });

        const data = res?.data;
        if (data?.order) {
          syncOrderInList?.(data.order);
        }
        const awb = data?.awbNumber || data?.order?.awbNumber || '';
        showToast?.(`Order #${row.id} sent to Delhivery!${awb ? ` AWB: ${awb}` : ''}`);
      } catch (err) {
        delete idempotencyKeysRef.current[row.id];
        Swal.fire({
          icon: 'error',
          title: `Delhivery Failed (#${row.id})`,
          text: err?.message || 'Unable to send order to Delhivery.',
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
          const { hasActiveShipment, eligible, reason } = getOrderShipmentInfo(row);
          const busy = busyOrderMap[row.id];

          return (
            <div className="space-y-1.5 whitespace-nowrap">
              <div className="flex items-center gap-2">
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
                <p className="text-[10px] font-mono font-bold text-gray-700">
                  AWB: {row.awbNumber}
                </p>
              ) : eligible ? (
                <button
                  type="button"
                  onClick={() => handleOneClickSendToDelhivery(row)}
                  disabled={Boolean(busy)}
                  title="1-Click: Send this order to Delhivery dashboard & generate AWB"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#D81B60] hover:bg-[#ad1457] text-white text-[11px] font-extrabold shadow-2xs transition-all cursor-pointer disabled:opacity-60"
                >
                  {busy === 'create' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Truck className="w-3 h-3" />
                  )}
                  <span>{busy === 'create' ? 'Sending...' : 'Send to Delhivery'}</span>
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
      </div >
    );
  }
