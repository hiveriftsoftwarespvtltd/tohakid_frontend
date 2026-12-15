import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  CreditCard,
  IndianRupee,
  RotateCcw,
  RefreshCw,
  Download,
  Copy,
  Check,
} from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import { paymentService } from '../../services/paymentService';
import DataTable from '../components/DataTable';
import StatusBadge from '../components/StatusBadge';

const isInternalGatewayBlob = (row) => {
  const method = String(row?.method || row?.paymentMethod || '').toLowerCase();
  const txnId = String(row?.txnId || row?.id || '').toLowerCase();
  const name = String(row?.customerName || '').trim();
  return (
    method.startsWith('indisell_') ||
    txnId.startsWith('quote_') ||
    txnId.startsWith('idem_') ||
    name.startsWith('{"quoteId":') ||
    name.startsWith('{"orderId":')
  );
};

const formatDateTime = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export default function AdminPayments() {
  const { transactionsList, ordersList, showToast } = useAdmin();

  const [livePayments, setLivePayments] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('All');
  const [copiedId, setCopiedId] = useState('');

  const loadPayments = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setIsLoading(true);
      try {
        const res = await paymentService.getAllAdminPayments();
        if (Array.isArray(res?.data)) {
          setLivePayments(res.data);
        }
      } catch (err) {
        if (!silent) {
          showToast(err?.message || 'Could not refresh payment logs.');
        }
      } finally {
        setIsLoading(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  const tableData = useMemo(() => {
    const rawList =
      livePayments.length > 0
        ? livePayments
        : transactionsList && transactionsList.length > 0
          ? transactionsList
          : [];

    const orderMap = new Map(
      (ordersList || []).map((o) => [String(o.id || o._id || ''), o]),
    );

    if (rawList.length > 0) {
      return rawList
        .filter((row) => !isInternalGatewayBlob(row))
        .map((row) => {
          const ord = orderMap.get(String(row.orderId || ''));
          const txnRef = row.txnId || row.id || `TXN-${row.orderId || 'LOG'}`;
          const rawName = String(row.customerName || '').trim();
          const safeName =
            rawName && !rawName.startsWith('{') && !rawName.startsWith('[')
              ? rawName
              : ord?.customerName || 'Customer';
          const status = String(row.status || ord?.paymentStatus || 'PAID').toUpperCase();
          const orderStatus = String(row.orderStatus || ord?.orderStatus || '').toUpperCase();

          return {
            id: txnRef,
            txnId: txnRef,
            orderId: row.orderId || ord?.id || '',
            customerName: safeName,
            customerEmail: row.customerEmail || ord?.customerEmail || '',
            customerPhone: row.customerPhone || ord?.customerPhone || '',
            paymentMethod: row.method || row.paymentMethod || ord?.paymentMethod || 'Razorpay Online',
            amount: Number(row.amount ?? ord?.totalAmount ?? 0),
            gatewayTxnId: row.gatewayTxnId || ord?.razorpayPaymentId || '',
            status,
            orderStatus,
            isCancelledOrder: orderStatus === 'CANCELLED',
            createdAt: row.createdAt || ord?.createdAt || null,
            date: formatDateTime(row.createdAt || row.date || ord?.createdAt),
          };
        });
    }

    return (ordersList || []).map((o) => {
      const orderStatus = String(o.orderStatus || o.status || '').toUpperCase();
      const paymentStatus = String(
        o.paymentStatus ||
          (orderStatus === 'CANCELLED' ? 'REFUNDED' : 'PAID'),
      ).toUpperCase();
      const txnRef = `TXN-${o.id || String(o._id || '').slice(-6)}`;
      return {
        id: txnRef,
        txnId: txnRef,
        orderId: o.id || o._id,
        customerName: o.customerName || o.shippingAddress?.name || 'Customer',
        customerEmail: o.customerEmail || '',
        customerPhone: o.customerPhone || '',
        paymentMethod: o.paymentMethod || 'Razorpay Magic Checkout',
        amount: Number(o.totalAmount || o.total || 0),
        gatewayTxnId: o.razorpayPaymentId || '',
        status: paymentStatus,
        orderStatus,
        isCancelledOrder: orderStatus === 'CANCELLED',
        createdAt: o.createdAt || null,
        date: formatDateTime(o.createdAt || o.date),
      };
    });
  }, [livePayments, transactionsList, ordersList]);

  const { capturedTotal, activeNetTotal, refundTrailTotal, paidCount, refundCount } = useMemo(() => {
    let captured = 0;
    let activeNet = 0;
    let refundTrail = 0;
    let pCount = 0;
    let rCount = 0;

    tableData.forEach((t) => {
      const st = String(t.status || '').toUpperCase();
      const amt = Number(t.amount || 0);
      if (st === 'PAID' || st === 'SUCCESSFUL') {
        captured += amt;
        pCount += 1;
        if (t.isCancelledOrder) {
          refundTrail += amt;
          rCount += 1;
        } else {
          activeNet += amt;
        }
      } else if (st === 'REFUNDED') {
        refundTrail += amt;
        rCount += 1;
      }
    });

    return {
      capturedTotal: captured,
      activeNetTotal: activeNet,
      refundTrailTotal: refundTrail,
      paidCount: pCount,
      refundCount: rCount,
    };
  }, [tableData]);

  const filteredData = useMemo(() => {
    return tableData.filter((t) => {
      const st = String(t.status || '').toUpperCase();
      if (statusFilter === 'All') return true;
      if (statusFilter === 'Paid') return st === 'PAID' || st === 'SUCCESSFUL';
      if (statusFilter === 'Cancelled / Refund') return st === 'REFUNDED' || t.isCancelledOrder;
      if (statusFilter === 'Pending') return st === 'PENDING' || st === 'COD';
      if (statusFilter === 'Failed') return st === 'FAILED';
      return true;
    });
  }, [tableData, statusFilter]);

  const handleCopy = async (val) => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedId(val);
      setTimeout(() => setCopiedId(''), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Transaction Ref',
      'Gateway Payment ID',
      'Order ID',
      'Customer Name',
      'Phone / Email',
      'Payment Method',
      'Amount (INR)',
      'Payment Status',
      'Order Status',
      'Timestamp',
    ];
    const rows = filteredData.map((r) =>
      [
        r.txnId,
        r.gatewayTxnId || '',
        r.orderId,
        `"${String(r.customerName || '').replace(/"/g, '""')}"`,
        `"${String(r.customerPhone || r.customerEmail || '').replace(/"/g, '""')}"`,
        `"${String(r.paymentMethod || '').replace(/"/g, '""')}"`,
        r.amount,
        r.status,
        r.orderStatus || '-',
        `"${r.date}"`,
      ].join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tohay-payments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const transactionColumns = [
    {
      key: 'txnId',
      label: 'Transaction Ref',
      render: (row) => (
        <div className="space-y-0.5 min-w-[130px]">
          <span className="font-mono font-extrabold text-gray-900 text-xs block">
            {row.txnId}
          </span>
          {row.gatewayTxnId && (
            <button
              type="button"
              onClick={() => handleCopy(row.gatewayTxnId)}
              title="Copy Razorpay Payment ID"
              className="inline-flex items-center gap-1 text-[10px] font-mono text-gray-500 hover:text-[#D81B60] cursor-pointer"
            >
              <span>{row.gatewayTxnId}</span>
              {copiedId === row.gatewayTxnId ? (
                <Check className="w-3 h-3 text-emerald-600" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
            </button>
          )}
        </div>
      ),
    },
    {
      key: 'orderId',
      label: 'Order ID',
      render: (row) => (
        <Link
          to={`/admin/orders/details/${row.orderId}`}
          className="font-mono font-extrabold text-[#D81B60] hover:underline whitespace-nowrap"
        >
          #{row.orderId}
        </Link>
      ),
    },
    {
      key: 'customerName',
      label: 'Payer Customer',
      render: (row) => (
        <div className="min-w-[140px]">
          <p className="font-bold text-gray-900 text-xs">{row.customerName}</p>
          {(row.customerPhone || row.customerEmail) && (
            <p className="text-[10px] text-gray-400 font-medium truncate max-w-[180px]">
              {row.customerPhone || row.customerEmail}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'paymentMethod',
      label: 'Payment Channel',
      render: (row) => (
        <span className="font-semibold text-gray-700 text-xs whitespace-nowrap">
          {row.paymentMethod}
        </span>
      ),
    },
    {
      key: 'amount',
      label: 'Amount',
      render: (row) => (
        <span className="font-black text-gray-900 text-sm font-mono whitespace-nowrap">
          ₹{Number(row.amount || 0).toLocaleString('en-IN')}
        </span>
      ),
    },
    {
      key: 'createdAt',
      label: 'Timestamp',
      render: (row) => (
        <span className="text-xs text-gray-500 font-semibold whitespace-nowrap">
          {row.date}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={row.status} />
          {row.isCancelledOrder && row.status !== 'REFUNDED' && (
            <span className="text-[10px] font-bold text-rose-600 whitespace-nowrap">
              Order Cancelled
            </span>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-heading font-extrabold text-2xl text-gray-900">
            Payments & Gateway Transactions
          </h1>
          <p className="text-xs text-gray-500 font-semibold">
            Real-time Razorpay transaction logs, gateway IDs, order sync & refund trails
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => loadPayments()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-pink-50 border border-pink-200 text-[#D81B60] rounded-xl text-xs font-extrabold transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Sync Live</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-extrabold transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Dynamic KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-3xl border border-pink-100/80 shadow-2xs space-y-2">
          <div className="flex justify-between items-center text-xs font-bold text-gray-500">
            <span className="inline-flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-[#D81B60]" />
              <span>Gateway Collected ({paidCount})</span>
            </span>
            <span className="text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full font-extrabold">
              Live
            </span>
          </div>
          <p className="font-black text-2xl text-gray-900 font-mono">
            ₹{capturedTotal.toLocaleString('en-IN')}
          </p>
          <p className="text-[10px] text-gray-400 font-semibold">
            Total verified Razorpay / Prepaid payments
          </p>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-pink-100/80 shadow-2xs space-y-2">
          <div className="flex justify-between items-center text-xs font-bold text-gray-500">
            <span className="inline-flex items-center gap-1.5">
              <IndianRupee className="w-3.5 h-3.5 text-emerald-600" />
              <span>Active Net Settlement</span>
            </span>
            <span className="text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full font-extrabold">
              Live
            </span>
          </div>
          <p className="font-black text-2xl text-gray-900 font-mono">
            ₹{activeNetTotal.toLocaleString('en-IN')}
          </p>
          <p className="text-[10px] text-gray-400 font-semibold">
            Paid excluding cancelled / refunded orders
          </p>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-pink-100/80 shadow-2xs space-y-2">
          <div className="flex justify-between items-center text-xs font-bold text-gray-500">
            <span className="inline-flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5 text-purple-600" />
              <span>Cancelled / Refund Trail ({refundCount})</span>
            </span>
            <span className="text-purple-600 bg-purple-50 px-2 py-0.5 rounded-full font-extrabold">
              Live
            </span>
          </div>
          <p className="font-black text-2xl text-gray-900 font-mono">
            ₹{refundTrailTotal.toLocaleString('en-IN')}
          </p>
          <p className="text-[10px] text-gray-400 font-semibold">
            Cancelled paid orders & refunded transactions
          </p>
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex items-center gap-2 flex-wrap bg-white p-3 rounded-2xl border border-pink-100 shadow-2xs text-xs font-bold">
        {['All', 'Paid', 'Cancelled / Refund', 'Pending', 'Failed'].map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`px-3.5 py-1.5 rounded-xl border transition-colors cursor-pointer ${
              statusFilter === tab
                ? 'bg-[#D81B60] text-white border-[#D81B60] shadow-2xs'
                : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Main Table */}
      <DataTable
        columns={transactionColumns}
        data={filteredData}
        searchKey={(r, q) =>
          String(r.txnId || '').toLowerCase().includes(q) ||
          String(r.gatewayTxnId || '').toLowerCase().includes(q) ||
          String(r.orderId || '').toLowerCase().includes(q) ||
          String(r.customerName || '').toLowerCase().includes(q) ||
          String(r.customerPhone || '').toLowerCase().includes(q) ||
          String(r.paymentMethod || '').toLowerCase().includes(q)
        }
        searchPlaceholder="Search TXN ref, Razorpay pay_id, order ID, customer..."
      />
    </div>
  );
}
