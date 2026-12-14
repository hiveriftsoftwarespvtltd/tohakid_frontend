import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, XCircle, RotateCcw, Loader2 } from 'lucide-react';
import Swal from 'sweetalert2';
import { useAdmin } from '../context/AdminContext';
import DataTable from '../components/DataTable';
import StatusBadge from '../components/StatusBadge';
import deliveryService from '../../services/deliveryService';

export default function AdminReturns() {
  const { returnsList, updateReturnStatus, syncReturnInList, syncOrderInList, showToast } = useAdmin();
  const [busyReturnMap, setBusyReturnMap] = useState({});

  const setRowBusy = (id, state) => {
    setBusyReturnMap((prev) => {
      const next = { ...prev };
      if (state) next[id] = state;
      else delete next[id];
      return next;
    });
  };

  const handleScheduleRvp = async (row) => {
    if (!row?.orderId || busyReturnMap[row.id]) return;

    const { value: typeChoice, isConfirmed } = await Swal.fire({
      title: `Schedule Delhivery Reverse Pickup`,
      html: `<div style="font-size:13px;text-align:left;line-height:1.5">Order: <b>#${row.orderId}</b><br/>Customer: <b>${row.customerName}</b><br/>Item: <b>${row.productName}</b></div>`,
      input: 'select',
      inputOptions: {
        RETURN: 'Return (Refund)',
        EXCHANGE: 'Size / Product Exchange',
      },
      inputValue: row.type || 'RETURN',
      showCancelButton: true,
      confirmButtonText: 'Create Delhivery RVP',
      confirmButtonColor: '#4f46e5',
    });

    if (!isConfirmed) return;

    setRowBusy(row.id, 'createRvp');
    try {
      const res = await deliveryService.createReversePickup({
        orderId: row.orderId,
        returnId: row.id,
        type: typeChoice || 'RETURN',
        reason: row.reason,
        idempotencyKey: `rvp-ret-${row.id}-${typeChoice || 'RETURN'}`,
      });
      if (res?.data?.order) syncOrderInList?.(res.data.order);
      if (res?.data?.returnRequest) {
        syncReturnInList?.(res.data.returnRequest);
      } else if (res?.data?.awbNumber) {
        syncReturnInList?.({
          ...row,
          status: 'PICKUP_SCHEDULED',
          reverseAwbNumber: res.data.awbNumber,
          reverseDeliveryStatus: 'PICKUP_SCHEDULED',
        });
      }
      showToast?.(res?.message || `Reverse Pickup created for Order #${row.orderId}`);
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Reverse Pickup Failed',
        text: err?.message || 'Unable to create Delhivery reverse pickup.',
        confirmButtonColor: '#D81B60',
      });
    } finally {
      setRowBusy(row.id, null);
    }
  };

  const handleSyncRvp = async (row) => {
    if (!row?.orderId || busyReturnMap[row.id]) return;
    setRowBusy(row.id, 'syncRvp');
    try {
      const res = await deliveryService.syncReverseTracking(row.orderId);
      if (res?.data?.order) syncOrderInList?.(res.data.order);
      if (res?.data?.returnRequest) {
        syncReturnInList?.(res.data.returnRequest);
      } else if (res?.data?.reverseDeliveryStatus) {
        syncReturnInList?.({
          ...row,
          reverseDeliveryStatus: res.data.reverseDeliveryStatus,
        });
      }
      showToast?.(`RVP synced: ${res?.data?.reverseDeliveryStatus || 'Updated'}`);
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Sync Failed',
        text: err?.message || 'Unable to sync Delhivery reverse tracking.',
        confirmButtonColor: '#D81B60',
      });
    } finally {
      setRowBusy(row.id, null);
    }
  };

  const handleCancelRvp = async (row) => {
    if (!row?.orderId || busyReturnMap[row.id]) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: 'Cancel Delhivery Reverse Pickup?',
      html: `<div style="font-size:13px;line-height:1.5">Return: <b>#${row.id}</b> · Order: <b>#${row.orderId}</b><br/>RVP AWB: <b>${row.reverseAwbNumber}</b></div>`,
      showCancelButton: true,
      confirmButtonText: 'Yes, Cancel RVP',
      confirmButtonColor: '#dc2626',
    });
    if (!confirm.isConfirmed) return;

    setRowBusy(row.id, 'cancelRvp');
    try {
      const res = await deliveryService.cancelReversePickup(row.orderId, 'Cancelled from Returns panel');
      if (res?.data?.order) syncOrderInList?.(res.data.order);
      if (res?.data?.returnRequest) {
        syncReturnInList?.(res.data.returnRequest);
      } else {
        syncReturnInList?.({
          ...row,
          status: 'CANCELLED',
          reverseDeliveryStatus: 'CANCELLED',
        });
      }
      showToast?.(res?.message || `Reverse pickup cancelled for #${row.orderId}`);
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Cancel Failed',
        text: err?.message || 'Unable to cancel Delhivery reverse pickup.',
        confirmButtonColor: '#D81B60',
      });
    } finally {
      setRowBusy(row.id, null);
    }
  };

  const returnColumns = [
    {
      key: 'id',
      label: 'Return ID',
      render: (row) => <span className="font-extrabold text-gray-900 font-mono">{row.id}</span>
    },
    {
      key: 'orderId',
      label: 'Order Reference',
      render: (row) => (
        <Link to={`/admin/orders/details/${row.orderId}`} className="font-extrabold text-[#D81B60] hover:underline">
          #{row.orderId}
        </Link>
      )
    },
    {
      key: 'customerName',
      label: 'Customer',
      render: (row) => (
        <div>
          <p className="font-bold text-gray-900">{row.customerName}</p>
          <p className="text-[10px] text-gray-400 font-medium">{row.customerEmail}</p>
        </div>
      )
    },
    {
      key: 'productName',
      label: 'Returned Outfit',
      render: (row) => <span className="font-semibold text-gray-800 line-clamp-1">{row.productName}</span>
    },
    {
      key: 'reason',
      label: 'Reason for Return',
      render: (row) => <span className="text-xs text-gray-600 font-medium">{row.reason}</span>
    },
    {
      key: 'refundAmount',
      label: 'Refund Value',
      render: (row) => (
        <span className="font-black text-[#D81B60] text-sm">₹{row.refundAmount?.toLocaleString('en-IN')}</span>
      )
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge status={row.status} />
    },
    {
      key: 'reverseAwbNumber',
      label: 'Delhivery RVP',
      render: (row) => {
        const busy = busyReturnMap[row.id];
        const rvpStatus = String(row.reverseDeliveryStatus || 'NOT_SHIPPED').toUpperCase();
        const hasActiveRvp =
          Boolean(row.reverseAwbNumber) &&
          rvpStatus !== 'NOT_SHIPPED' &&
          rvpStatus !== 'CANCELLED';
        const retStatus = String(row.status || '').toUpperCase();
        const canCreate = !hasActiveRvp && !['REJECTED', 'CANCELLED', 'REFUNDED'].includes(retStatus);

        return (
          <div className="space-y-1 whitespace-nowrap">
            {hasActiveRvp ? (
              <>
                <div className="flex items-center gap-1.5">
                  <StatusBadge status={rvpStatus} />
                  <button
                    type="button"
                    onClick={() => handleSyncRvp(row)}
                    disabled={Boolean(busy)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-gray-200 bg-white hover:bg-gray-50 text-[10px] font-extrabold text-gray-700 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3 h-3 ${busy === 'syncRvp' ? 'animate-spin' : ''}`} />
                    <span>Sync</span>
                  </button>
                  {rvpStatus !== 'DELIVERED' && rvpStatus !== 'RTO' && (
                    <button
                      type="button"
                      onClick={() => handleCancelRvp(row)}
                      disabled={Boolean(busy)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-[10px] font-extrabold text-red-700 cursor-pointer disabled:opacity-60"
                    >
                      <XCircle className="w-3 h-3" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>
                <p className="text-[10px] font-mono font-bold text-indigo-800">
                  AWB: {row.reverseAwbNumber}
                </p>
              </>
            ) : canCreate ? (
              <button
                type="button"
                onClick={() => handleScheduleRvp(row)}
                disabled={Boolean(busy)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold cursor-pointer disabled:opacity-60"
              >
                {busy === 'createRvp' ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RotateCcw className="w-3 h-3" />
                )}
                <span>Create RVP</span>
              </button>
            ) : (
              <span className="text-[10px] text-gray-400 font-medium">
                {row.reverseAwbNumber ? `Cancelled (${row.reverseAwbNumber})` : '—'}
              </span>
            )}
          </div>
        );
      }
    },
    {
      key: 'actions',
      label: 'Approval Action',
      sortable: false,
      render: (row) => {
        const st = String(row.status || '').toUpperCase();
        return (
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            {!['APPROVED', 'PICKUP_SCHEDULED', 'RECEIVED', 'REFUNDED', 'REJECTED'].includes(st) && (
              <button
                type="button"
                onClick={() => updateReturnStatus(row.id, 'APPROVED')}
                className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-[11px] font-extrabold hover:bg-emerald-100 transition-colors cursor-pointer"
              >
                Approve Return
              </button>
            )}

            {['APPROVED', 'PICKUP_SCHEDULED', 'RECEIVED'].includes(st) && (
              <button
                type="button"
                onClick={() => updateReturnStatus(row.id, 'REFUNDED')}
                className="px-2.5 py-1 bg-purple-50 text-purple-700 border border-purple-200 rounded-lg text-[11px] font-extrabold hover:bg-purple-100 transition-colors cursor-pointer"
              >
                Process Refund
              </button>
            )}

            {!['REJECTED', 'REFUNDED', 'CANCELLED'].includes(st) && (
              <button
                type="button"
                onClick={() => updateReturnStatus(row.id, 'REJECTED')}
                className="px-2.5 py-1 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-[11px] font-extrabold hover:bg-rose-100 transition-colors cursor-pointer"
              >
                Reject
              </button>
            )}
          </div>
        );
      }
    }
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="font-heading font-extrabold text-2xl text-gray-900">Returns & Refund Requests</h1>
        <p className="text-xs text-gray-500 font-semibold">Review customer exchange/refund claims, schedule Delhivery Reverse Pickups (RVP), and process refunds</p>
      </div>

      {/* Main Table */}
      <DataTable
        columns={returnColumns}
        data={returnsList}
        searchKey={(r, q) =>
          (r.id || '').toLowerCase().includes(q) ||
          (r.orderId || '').toLowerCase().includes(q) ||
          (r.customerName || '').toLowerCase().includes(q) ||
          (r.reason || '').toLowerCase().includes(q) ||
          (r.reverseAwbNumber || '').toLowerCase().includes(q)
        }
        searchPlaceholder="Search return ID, order ID, RVP AWB, customer name..."
      />
    </div>
  );
}
