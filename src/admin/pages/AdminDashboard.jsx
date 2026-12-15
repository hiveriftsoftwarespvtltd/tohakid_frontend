import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  IndianRupee,
  ShoppingBag,
  Users,
  Package,
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  AlertTriangle,
  ArrowRight,
  Eye,
  Lock,
} from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import DataTable from '../components/DataTable';
import TohayLoader from '../../components/TohayLoader';

const normalizeOrderStatus = (val) => {
  const clean = String(val || '').trim().toUpperCase().replace(/\s+/g, '_');
  if (!clean) return 'PENDING';
  return clean;
};

const isOrderCancelled = (o) =>
  normalizeOrderStatus(o?.orderStatus || o?.status) === 'CANCELLED';

const isOrderDelivered = (o) =>
  normalizeOrderStatus(o?.orderStatus || o?.status) === 'DELIVERED';

const isOrderActionablePending = (o) => {
  const st = normalizeOrderStatus(o?.orderStatus || o?.status);
  return st === 'PENDING' || st === 'CONFIRMED' || st === 'PROCESSING';
};

export default function AdminDashboard() {
  const {
    analyticsMetrics,
    ordersList,
    productsList,
    customersList,
    storeSettings,
    updateOrderStatus,
    isLoading,
    isRefreshing,
    lastSyncedAt,
    refreshBackendData,
  } = useAdmin();

  const [chartTimeframe, setChartTimeframe] = useState('7 Days');

  const adminDisplayName = useMemo(() => {
    const profileName = storeSettings?.adminProfile?.name;
    if (profileName) return profileName;
    try {
      const saved = JSON.parse(localStorage.getItem('tohay_admin_user') || 'null');
      return saved?.name || (saved?.email ? saved.email.split('@')[0] : 'Admin');
    } catch {
      return 'Admin';
    }
  }, [storeSettings?.adminProfile]);

  // Real Low Stock items respecting each product's reorder point (default 10)
  const lowStockItems = useMemo(() => {
    return (productsList || []).filter((p) => {
      const threshold =
        p?.lowStockThreshold !== undefined && p?.lowStockThreshold !== null
          ? Math.max(0, Number(p.lowStockThreshold))
          : 10;
      return Number(p?.stock || 0) <= threshold;
    });
  }, [productsList]);

  const activeOrders = useMemo(
    () => (ordersList || []).filter((o) => !isOrderCancelled(o)),
    [ordersList],
  );

  // 100% live Revenue (excluding Cancelled orders)
  const totalRevenue = useMemo(() => {
    if (ordersList && ordersList.length >= 0) {
      return activeOrders.reduce((sum, o) => sum + Number(o.totalAmount || o.total || 0), 0);
    }
    return Number(analyticsMetrics?.totalRevenue || 0);
  }, [activeOrders, ordersList, analyticsMetrics]);

  const totalOrders = ordersList ? ordersList.length : Number(analyticsMetrics?.totalOrders || 0);

  const revenueGrowth =
    activeOrders.length > 0 ? `${activeOrders.length} active orders` : '0 active orders';

  const ordersGrowth =
    totalOrders > 0 ? `${totalOrders} total orders` : 'No orders yet';

  const totalCustomers = useMemo(() => {
    if (customersList && customersList.length > 0) return customersList.length;
    return Number(analyticsMetrics?.totalCustomers || 0);
  }, [customersList, analyticsMetrics]);

  const activeProducts = useMemo(
    () => (productsList || []).filter((p) => p.isActive !== false).length,
    [productsList],
  );

  const outOfStockProducts = useMemo(
    () => (productsList || []).filter((p) => Number(p.stock || 0) <= 0).length,
    [productsList],
  );

  const pendingOrdersCount = useMemo(
    () => (ordersList || []).filter(isOrderActionablePending).length,
    [ordersList],
  );

  const deliveredOrdersCount = useMemo(
    () => (ordersList || []).filter(isOrderDelivered).length,
    [ordersList],
  );

  const deliveredSuccessRate = useMemo(() => {
    if (totalOrders === 0) return '0% Delivery Rate';
    const pct = Math.round((deliveredOrdersCount / totalOrders) * 100);
    return `${pct}% Delivery Rate`;
  }, [deliveredOrdersCount, totalOrders]);

  const cancelledOrdersCount = useMemo(
    () => (ordersList || []).filter(isOrderCancelled).length,
    [ordersList],
  );

  const cancelRateSubtitle = useMemo(() => {
    if (totalOrders === 0) return '0% Cancel Rate';
    const pct = ((cancelledOrdersCount / totalOrders) * 100).toFixed(1);
    return `${pct}% Cancel Rate`;
  }, [cancelledOrdersCount, totalOrders]);

  const refundAmountTotal = useMemo(() => {
    if (analyticsMetrics?.refundAmountTotal !== undefined) {
      return Number(analyticsMetrics.refundAmountTotal || 0);
    }
    return (ordersList || [])
      .filter(isOrderCancelled)
      .reduce((sum, o) => sum + Number(o.totalAmount || o.total || 0), 0);
  }, [ordersList, analyticsMetrics]);

  // 100% Real Date-Aware Revenue Trend Chart
  const currentChartData = useMemo(() => {
    if (analyticsMetrics?.salesTrend?.[chartTimeframe]) {
      return analyticsMetrics.salesTrend[chartTimeframe];
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (chartTimeframe === 'Today') {
      const slots = [
        { label: '12AM-6AM', startH: 0, endH: 6, value: 0 },
        { label: '6AM-12PM', startH: 6, endH: 12, value: 0 },
        { label: '12PM-6PM', startH: 12, endH: 18, value: 0 },
        { label: '6PM-12AM', startH: 18, endH: 24, value: 0 },
      ];
      activeOrders.forEach((o) => {
        const dt = new Date(o.createdAt || o.date);
        if (Number.isNaN(dt.getTime()) || dt < startOfToday) return;
        const hr = dt.getHours();
        const s = slots.find((sl) => hr >= sl.startH && hr < sl.endH);
        if (s) s.value += Number(o.totalAmount || o.total || 0);
      });
      return slots.map(({ label, value }) => ({ label, value }));
    }

    if (chartTimeframe === '7 Days') {
      const fmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric' });
      const list = [];
      const map = new Map();
      for (let i = 6; i >= 0; i--) {
        const d = new Date(startOfToday);
        d.setDate(d.getDate() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const bucket = { key, label: fmt.format(d), value: 0 };
        list.push(bucket);
        map.set(key, bucket);
      }
      activeOrders.forEach((o) => {
        const dt = new Date(o.createdAt || o.date);
        if (Number.isNaN(dt.getTime())) return;
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        const bucket = map.get(key);
        if (bucket) bucket.value += Number(o.totalAmount || o.total || 0);
      });
      return list.map(({ label, value }) => ({ label, value }));
    }

    if (chartTimeframe === '30 Days') {
      const weeks = [
        { label: 'Days 1-7', minAge: 22, maxAge: 29, value: 0 },
        { label: 'Days 8-14', minAge: 15, maxAge: 21, value: 0 },
        { label: 'Days 15-21', minAge: 8, maxAge: 14, value: 0 },
        { label: 'Last 7d', minAge: 0, maxAge: 7, value: 0 },
      ];
      activeOrders.forEach((o) => {
        const dt = new Date(o.createdAt || o.date);
        if (Number.isNaN(dt.getTime())) return;
        const ageDays = Math.floor(
          (startOfToday.getTime() - new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime()) /
            86400000,
        );
        const wk = weeks.find((w) => ageDays >= w.minAge && ageDays <= w.maxAge);
        if (wk) wk.value += Number(o.totalAmount || o.total || 0);
      });
      return weeks.map(({ label, value }) => ({ label, value }));
    }

    const monthsCount = chartTimeframe === '3 Months' ? 3 : 12;
    const monthFmt = new Intl.DateTimeFormat('en-IN', { month: 'short' });
    const list = [];
    const map = new Map();
    for (let i = monthsCount - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const bucket = { key, label: monthFmt.format(d), value: 0 };
      list.push(bucket);
      map.set(key, bucket);
    }
    activeOrders.forEach((o) => {
      const dt = new Date(o.createdAt || o.date);
      if (Number.isNaN(dt.getTime())) return;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const bucket = map.get(key);
      if (bucket) bucket.value += Number(o.totalAmount || o.total || 0);
    });
    return list.map(({ label, value }) => ({ label, value }));
  }, [activeOrders, analyticsMetrics, chartTimeframe]);

  const maxChartValue = Math.max(...(currentChartData || []).map((d) => Number(d.value) || 0), 0);

  // 100% Real Category Sales computed strictly from actual active orders (never inventory stock*price!)
  const categorySalesList = useMemo(() => {
    if (Array.isArray(analyticsMetrics?.categorySales)) {
      return analyticsMetrics.categorySales;
    }

    const prodMap = new Map();
    (productsList || []).forEach((p) => {
      if (p?.id) prodMap.set(String(p.id), p);
      if (p?._id) prodMap.set(String(p._id), p);
    });

    const catMap = {};
    let totalSalesVal = 0;
    activeOrders.forEach((o) => {
      (o.items || []).forEach((item) => {
        const prod = prodMap.get(String(item?.productId || item?.id || ''));
        const cat = String(prod?.category || 'Festive Wear').trim() || 'Other';
        const val = (Number(item?.price) || 0) * Math.max(1, Number(item?.qty) || 1);
        catMap[cat] = (catMap[cat] || 0) + val;
        totalSalesVal += val;
      });
    });

    return Object.entries(catMap)
      .map(([category, sales]) => ({
        category,
        sales,
        percentage: totalSalesVal > 0 ? Math.round((sales / totalSalesVal) * 100) : 0,
      }))
      .sort((a, b) => b.sales - a.sales);
  }, [activeOrders, productsList, analyticsMetrics]);

  // 100% Real Payment Methods Split
  const paymentMethodSplitList = useMemo(() => {
    if (Array.isArray(analyticsMetrics?.paymentMethodSplit)) {
      return analyticsMetrics.paymentMethodSplit;
    }
    if (!ordersList || ordersList.length === 0) return [];
    const counts = {};
    ordersList.forEach((o) => {
      const pm = o.paymentMethod || 'Prepaid';
      counts[pm] = (counts[pm] || 0) + 1;
    });
    const total = ordersList.length;
    return Object.keys(counts)
      .map((pm) => ({
        method: pm,
        count: counts[pm],
        percentage: Math.round((counts[pm] / total) * 100),
      }))
      .sort((a, b) => b.percentage - a.percentage);
  }, [ordersList, analyticsMetrics]);

  const syncedTimeLabel = useMemo(() => {
    if (!lastSyncedAt) return 'Live MongoDB Sync';
    return `Synced at ${new Date(lastSyncedAt).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }, [lastSyncedAt]);

  // Recent Orders table columns
  const recentOrdersColumns = [
    {
      key: 'id',
      label: 'Order ID',
      render: (row) => (
        <Link
          to={`/admin/orders/details/${row.id}`}
          className="font-mono font-extrabold text-[#D81B60] hover:underline"
        >
          #{row.id}
        </Link>
      ),
    },
    {
      key: 'customerName',
      label: 'Customer',
      render: (row) => (
        <div>
          <p className="font-bold text-gray-900">{row.customerName}</p>
          <p className="text-[10px] text-gray-400 font-medium">
            {row.customerPhone || row.customerEmail}
          </p>
        </div>
      ),
    },
    {
      key: 'createdAt',
      label: 'Date',
      render: (row) => {
        const raw = row.createdAt || row.date;
        const formatted = raw
          ? new Date(raw).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })
          : '-';
        return <span className="font-semibold text-gray-600 text-xs whitespace-nowrap">{formatted}</span>;
      },
    },
    {
      key: 'totalAmount',
      label: 'Amount',
      render: (row) => (
        <span className="font-black text-gray-900 font-mono">
          ₹{Number(row.totalAmount || 0).toLocaleString('en-IN')}
        </span>
      ),
    },
    {
      key: 'paymentMethod',
      label: 'Payment',
      render: (row) => (
        <span className="text-[11px] font-bold text-gray-600">{row.paymentMethod}</span>
      ),
    },
    {
      key: 'orderStatus',
      label: 'Status',
      render: (row) => <StatusBadge status={row.orderStatus} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      render: (row) => {
        const normStatus = normalizeOrderStatus(row.orderStatus);
        const delivStatus = normalizeOrderStatus(row.deliveryStatus);
        const hasActiveAwb =
          row.deliveryProvider === 'DELHIVERY' &&
          Boolean(row.awbNumber) &&
          delivStatus !== 'CANCELLED';
        const isLocked =
          normStatus === 'CANCELLED' || normStatus === 'DELIVERED' || hasActiveAwb;

        return (
          <div className="flex items-center gap-1.5">
            <Link
              to={`/admin/orders/details/${row.id}`}
              className="p-1.5 text-gray-600 hover:text-[#D81B60] hover:bg-pink-50 rounded-lg transition-colors"
              title="View Details"
            >
              <Eye className="w-4 h-4" />
            </Link>

            {isLocked ? (
              <span
                title={
                  hasActiveAwb
                    ? 'Tracked via Delhivery — manage in Order Details'
                    : `Order is ${row.orderStatus}`
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-gray-100 text-gray-500 text-[10px] font-bold"
              >
                <Lock className="w-3 h-3" />
                <span>{hasActiveAwb ? 'Delhivery' : row.orderStatus}</span>
              </span>
            ) : (
              <select
                value={normStatus}
                onChange={(e) => updateOrderStatus(row.id, e.target.value)}
                className="bg-gray-50 border border-gray-200 text-[11px] font-bold text-gray-700 rounded-lg px-2 py-1 focus:ring-1 focus:ring-[#D81B60]"
              >
                <option value="PENDING">Pending</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="PROCESSING">Processing</option>
                <option value="CANCELLED">Cancel</option>
              </select>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-[#D81B60] via-[#C2185B] to-pink-900 text-white rounded-3xl p-6 sm:p-8 shadow-md relative overflow-hidden">
        <div className="relative z-10 space-y-1 max-w-xl">
          <span className="bg-white/20 backdrop-blur-md text-white text-[11px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wider">
            Admin Control Dashboard
          </span>
          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-white tracking-tight leading-tight">
            Welcome Back, {adminDisplayName}!
          </h1>
          <p className="text-xs text-pink-100 font-medium">
            Here is your live store performance, sales analytics, and active order pipeline.
          </p>
        </div>

        <div className="relative z-10 flex items-center gap-3">
          <button
            type="button"
            onClick={() => refreshBackendData(true)}
            disabled={isLoading || isRefreshing}
            className="bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold text-xs px-4 py-3 rounded-2xl transition-all flex items-center gap-2 cursor-pointer disabled:opacity-60"
            title="Refresh live dashboard data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading || isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Syncing...' : 'Refresh'}</span>
          </button>

          <Link
            to="/admin/catalog/add-product"
            className="bg-white hover:bg-pink-50 text-[#D81B60] font-extrabold text-xs px-5 py-3 rounded-2xl shadow-sm transition-all transform hover:-translate-y-0.5 cursor-pointer"
          >
            + Add New Product
          </Link>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-6 animate-fadeIn">
          <div className="bg-white rounded-3xl border border-pink-100/80 shadow-2xs py-6 px-4 flex flex-col items-center justify-center">
            <TohayLoader size="md" text="Loading live store metrics, orders & analytics..." />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[...Array(8)].map((_, i) => (
              <div
                key={i}
                className="bg-white rounded-3xl p-5 border border-pink-100/70 shadow-2xs animate-pulse space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="h-3 w-24 bg-gray-200 rounded-full" />
                  <div className="w-10 h-10 rounded-2xl bg-pink-50" />
                </div>
                <div className="h-7 w-28 bg-gray-200 rounded-lg" />
                <div className="h-3 w-20 bg-gray-100 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* 8 Live KPI Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Total Revenue"
              value={`₹${Number(totalRevenue).toLocaleString('en-IN')}`}
              growth={revenueGrowth}
              isPositive={true}
              icon={IndianRupee}
              iconBg="bg-emerald-50 text-emerald-600"
            />
            <StatCard
              title="Total Orders"
              value={Number(totalOrders).toLocaleString('en-IN')}
              growth={ordersGrowth}
              isPositive={true}
              icon={ShoppingBag}
              iconBg="bg-pink-50 text-[#D81B60]"
            />
            <StatCard
              title="Total Customers"
              value={Number(totalCustomers).toLocaleString('en-IN')}
              growth={`${totalCustomers} registered`}
              isPositive={true}
              icon={Users}
              iconBg="bg-sky-50 text-sky-600"
            />
            <StatCard
              title="Active Products"
              value={activeProducts}
              subtitle={`${outOfStockProducts} Out of stock`}
              icon={Package}
              iconBg="bg-purple-50 text-purple-600"
            />

            <StatCard
              title="Pending Fulfillment"
              value={pendingOrdersCount}
              subtitle="Pending / Confirmed / Processing"
              icon={Clock}
              iconBg="bg-amber-50 text-amber-600"
            />
            <StatCard
              title="Delivered Orders"
              value={deliveredOrdersCount}
              subtitle={deliveredSuccessRate}
              icon={CheckCircle2}
              iconBg="bg-emerald-50 text-emerald-600"
            />
            <StatCard
              title="Cancelled Orders"
              value={cancelledOrdersCount}
              subtitle={cancelRateSubtitle}
              icon={XCircle}
              isPositive={false}
              iconBg="bg-rose-50 text-rose-600"
            />
            <StatCard
              title="Cancelled / Refund Trail"
              value={`₹${Number(refundAmountTotal).toLocaleString('en-IN')}`}
              subtitle={`${cancelledOrdersCount} cancelled order(s)`}
              icon={RefreshCw}
              iconBg="bg-slate-100 text-slate-700"
            />
          </div>

          {/* Analytics Charts & Visuals Section */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Revenue Trend Chart (8 Cols) */}
            <div className="lg:col-span-8 bg-white rounded-3xl p-6 border border-pink-100/80 shadow-2xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-heading font-extrabold text-lg text-gray-900">
                    Revenue & Sales Trends
                  </h3>
                  <p className="text-xs text-gray-500 font-semibold">
                    Live gross revenue from active (non-cancelled) orders
                  </p>
                </div>

                {/* Timeframe Presets */}
                <div className="flex items-center gap-1.5 bg-gray-100/80 p-1 rounded-2xl border border-gray-200/60 self-start sm:self-auto flex-wrap">
                  {['Today', '7 Days', '30 Days', '3 Months', '1 Year'].map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setChartTimeframe(tf)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                        chartTimeframe === tf
                          ? 'bg-[#D81B60] text-white shadow-2xs'
                          : 'text-gray-600 hover:text-gray-900'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
              </div>

              {/* Responsive Bar Chart */}
              <div className="space-y-4 pt-2">
                <div className="h-56 flex items-end justify-between gap-2 sm:gap-3 pt-6 pb-2 border-b border-gray-100">
                  {currentChartData.map((d, index) => {
                    const val = Number(d.value || 0);
                    const heightPercent =
                      maxChartValue > 0 && val > 0
                        ? Math.max(8, Math.round((val / maxChartValue) * 100))
                        : 2;
                    return (
                      <div
                        key={index}
                        className="flex-1 flex flex-col items-center gap-2 group h-full justify-end"
                      >
                        <div className="text-[10px] font-bold text-[#D81B60] opacity-0 group-hover:opacity-100 transition-opacity bg-pink-50 px-2 py-0.5 rounded-md border border-pink-200 shrink-0 whitespace-nowrap">
                          ₹{val.toLocaleString('en-IN')}
                        </div>
                        <div
                          style={{ height: `${heightPercent}%` }}
                          className={`w-full max-w-[42px] rounded-t-xl transition-all ${
                            val > 0
                              ? 'bg-gradient-to-t from-[#D81B60] to-pink-400 group-hover:brightness-110 shadow-2xs'
                              : 'bg-gray-200'
                          }`}
                        />
                        <span className="text-[10px] sm:text-[11px] font-bold text-gray-500 shrink-0 text-center">
                          {d.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between text-xs font-semibold text-gray-500 pt-1">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-[#D81B60]" /> Active Order Revenue
                  </span>
                  <span>{syncedTimeLabel}</span>
                </div>
              </div>
            </div>

            {/* Category Breakdown & Payment Methods (4 Cols) */}
            <div className="lg:col-span-4 space-y-6">
              {/* Real Sales by Category */}
              <div className="bg-white rounded-3xl p-6 border border-pink-100/80 shadow-2xs space-y-4">
                <h3 className="font-heading font-extrabold text-base text-gray-900">
                  Sales by Category
                </h3>

                {categorySalesList.length === 0 ? (
                  <p className="text-xs text-gray-400 font-medium py-4 text-center bg-gray-50/70 rounded-2xl border border-gray-100">
                    No active order sales recorded yet
                  </p>
                ) : (
                  <div className="space-y-3">
                    {categorySalesList.map((cat, i) => (
                      <div key={i} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-gray-800">{cat.category}</span>
                          <span className="text-[#D81B60]">
                            ₹{Number(cat.sales || 0).toLocaleString('en-IN')} ({cat.percentage}%)
                          </span>
                        </div>
                        <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${cat.percentage}%` }}
                            className="h-full bg-gradient-to-r from-[#D81B60] to-pink-400 rounded-full"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Real Payment Split */}
              <div className="bg-white rounded-3xl p-6 border border-pink-100/80 shadow-2xs space-y-4">
                <h3 className="font-heading font-extrabold text-base text-gray-900">
                  Payment Methods
                </h3>

                {paymentMethodSplitList.length === 0 ? (
                  <p className="text-xs text-gray-400 font-medium py-3 text-center bg-gray-50/70 rounded-2xl border border-gray-100">
                    No transactions recorded yet
                  </p>
                ) : (
                  <div className="space-y-3">
                    {paymentMethodSplitList.map((pay, i) => (
                      <div key={i} className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-gray-700">{pay.method}</span>
                        <span className="font-extrabold text-gray-900">{pay.percentage}%</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Recent Orders Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-heading font-extrabold text-xl text-gray-900">
                  Recent Customer Orders
                </h3>
                <p className="text-xs text-gray-500 font-semibold">
                  Live order transactions and quick status controls
                </p>
              </div>
              <Link
                to="/admin/orders/all"
                className="text-xs font-extrabold text-[#D81B60] hover:underline flex items-center gap-1"
              >
                <span>View All Orders</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <DataTable
              columns={recentOrdersColumns}
              data={ordersList}
              searchKey={(r, q) =>
                String(r.id || '').toLowerCase().includes(q) ||
                String(r.customerName || '').toLowerCase().includes(q) ||
                String(r.customerPhone || '').toLowerCase().includes(q)
              }
              searchPlaceholder="Search recent orders by ID, customer, phone..."
            />
          </div>

          {/* Low Stock Alert Box */}
          {lowStockItems.length > 0 && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-3xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-amber-100 text-amber-800 rounded-2xl">
                    <AlertTriangle className="w-5 h-5 stroke-[2.2]" />
                  </div>
                  <div>
                    <h3 className="font-heading font-extrabold text-base text-amber-900">
                      Low Stock Alert ({lowStockItems.length} Products)
                    </h3>
                    <p className="text-xs text-amber-700 font-medium">
                      The following items are below their reorder threshold.
                    </p>
                  </div>
                </div>
                <Link
                  to="/admin/inventory"
                  className="text-xs font-extrabold text-amber-900 hover:underline flex items-center gap-1"
                >
                  <span>Manage Inventory</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {lowStockItems.slice(0, 3).map((item) => (
                  <div
                    key={item.id}
                    className="bg-white p-3.5 rounded-2xl border border-amber-200 flex items-center gap-3"
                  >
                    <img
                      src={item.images?.[0]}
                      alt={item.name}
                      className="w-12 h-12 rounded-xl object-cover"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-extrabold text-gray-900 truncate">
                        {item.name}
                      </p>
                      <p className="text-[11px] font-bold text-amber-700 mt-0.5">
                        Stock Left: {item.stock} units
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
