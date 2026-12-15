import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Warehouse,
  AlertTriangle,
  Package,
  IndianRupee,
  X,
  RefreshCw,
  History,
  Download,
  Loader2,
  SlidersHorizontal,
} from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import { adminService } from '../../services/adminService';
import { getSizeCompactLabel } from '../../utils/sizeConstants';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import DataTable from '../components/DataTable';

const getThreshold = (product) =>
  product?.lowStockThreshold !== undefined && product?.lowStockThreshold !== null
    ? Math.max(0, Number(product.lowStockThreshold))
    : 10;

const getEffectiveStock = (product) => {
  const variants = Array.isArray(product?.sizeVariants) ? product.sizeVariants : [];
  if (variants.length > 0) {
    return variants.reduce((sum, v) => {
      if (v?.isAvailable === false) return sum;
      return sum + Math.max(0, Math.floor(Number(v?.stock) || 0));
    }, 0);
  }
  return Math.max(0, Math.floor(Number(product?.stock) || 0));
};

const getStockState = (product) => {
  const stock = getEffectiveStock(product);
  const threshold = getThreshold(product);
  if (stock <= 0) return 'Out of Stock';
  if (stock <= threshold) return 'Low Stock';
  return 'In Stock';
};

const formatLogDate = (iso) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
};

export default function AdminInventory() {
  const { productsList, adjustStock, storeSettings, showToast } = useAdmin();

  const [liveInventory, setLiveInventory] = useState([]);
  const [recentLogs, setRecentLogs] = useState([]);
  const [isLoadingLive, setIsLoadingLive] = useState(true);
  const [activeView, setActiveView] = useState('stock'); // 'stock' | 'logs'
  const [statusFilter, setStatusFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');

  // Adjust Modal State
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedSize, setSelectedSize] = useState('');
  const [adjustmentType, setAdjustmentType] = useState('add'); // 'add' | 'subtract' | 'set'
  const [adjustmentQty, setAdjustmentQty] = useState(5);
  const [thresholdInput, setThresholdInput] = useState(10);
  const [reason, setReason] = useState('New Shipment Arrival');
  const [customReason, setCustomReason] = useState('');
  const [isSavingAdjust, setIsSavingAdjust] = useState(false);

  // Per-Product History Modal State
  const [historyProduct, setHistoryProduct] = useState(null);
  const [historyLogs, setHistoryLogs] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadInventoryAndLogs = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setIsLoadingLive(true);
    try {
      const [invRes, logsRes] = await Promise.all([
        adminService.getInventoryList(),
        adminService.getInventoryLogs(60),
      ]);
      if (Array.isArray(invRes?.data)) {
        setLiveInventory(invRes.data);
      }
      if (Array.isArray(logsRes?.data)) {
        setRecentLogs(logsRes.data);
      }
    } catch (err) {
      if (!silent) {
        showToast(err?.message || 'Could not refresh live inventory.');
      }
    } finally {
      setIsLoadingLive(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadInventoryAndLogs();
  }, [loadInventoryAndLogs]);

  const inventoryItems = useMemo(() => {
    const base = liveInventory.length > 0 ? liveInventory : productsList || [];
    return base.map((item) => {
      const matchedCtx = (productsList || []).find((p) => p.id === item.id);
      const merged = matchedCtx ? { ...matchedCtx, ...item } : item;
      return {
        ...merged,
        stock: getEffectiveStock(merged),
        lowStockThreshold: getThreshold(merged),
      };
    });
  }, [liveInventory, productsList]);

  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(inventoryItems.map((p) => String(p.category || '').trim()).filter(Boolean)),
    );
    return ['All', ...unique];
  }, [inventoryItems]);

  // Metrics
  const { totalStockCount, totalInventoryValue, lowStockCount, outOfStockCount } = useMemo(() => {
    let units = 0;
    let value = 0;
    let low = 0;
    let oos = 0;
    inventoryItems.forEach((p) => {
      const stock = getEffectiveStock(p);
      const state = getStockState(p);
      units += stock;
      value += (Number(p.price) || 0) * stock;
      if (state === 'Low Stock') low += 1;
      if (state === 'Out of Stock') oos += 1;
    });
    return {
      totalStockCount: units,
      totalInventoryValue: value,
      lowStockCount: low,
      outOfStockCount: oos,
    };
  }, [inventoryItems]);

  const filteredInventory = useMemo(() => {
    return inventoryItems.filter((p) => {
      if (statusFilter !== 'All' && getStockState(p) !== statusFilter) {
        return false;
      }
      if (categoryFilter !== 'All' && String(p.category || '') !== categoryFilter) {
        return false;
      }
      return true;
    });
  }, [inventoryItems, statusFilter, categoryFilter]);

  const openAdjustModal = (product, initialSize = '') => {
    const variants = Array.isArray(product?.sizeVariants) ? product.sizeVariants : [];
    const defaultSize =
      initialSize || (variants.length > 0 ? variants[0].size : '');
    const matchedVar = variants.find((v) => v.size === defaultSize);

    setSelectedProduct(product);
    setSelectedSize(defaultSize);
    setAdjustmentType('add');
    setAdjustmentQty(
      matchedVar ? Math.max(1, 5) : 5,
    );
    setThresholdInput(getThreshold(product));
    setReason('New Shipment Arrival');
    setCustomReason('');
  };

  const openProductHistory = async (product) => {
    setHistoryProduct(product);
    setHistoryLogs([]);
    setHistoryLoading(true);
    try {
      const res = await adminService.getProductInventoryLogs(product.id);
      setHistoryLogs(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      showToast(err?.message || 'Failed to load stock history.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const currentModalTargetStock = useMemo(() => {
    if (!selectedProduct) return 0;
    const variants = Array.isArray(selectedProduct.sizeVariants) ? selectedProduct.sizeVariants : [];
    if (variants.length > 0 && selectedSize) {
      const matched = variants.find((v) => v.size === selectedSize);
      return Math.max(0, Math.floor(Number(matched?.stock) || 0));
    }
    return getEffectiveStock(selectedProduct);
  }, [selectedProduct, selectedSize]);

  const previewModalNewStock = useMemo(() => {
    const qty = Math.max(0, Math.floor(Number(adjustmentQty) || 0));
    if (adjustmentType === 'set') return qty;
    if (adjustmentType === 'subtract') return Math.max(0, currentModalTargetStock - qty);
    return currentModalTargetStock + qty;
  }, [adjustmentType, adjustmentQty, currentModalTargetStock]);

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    if (!selectedProduct || isSavingAdjust) return;

    const qty = Math.max(0, Math.floor(Number(adjustmentQty) || 0));
    const finalReason =
      reason === 'Other' ? customReason.trim() || 'Manual Adjustment' : reason;

    const payload = {
      reason: finalReason,
      lowStockThreshold: Math.max(0, Math.floor(Number(thresholdInput) || 0)),
      ...(selectedSize ? { size: selectedSize } : {}),
    };

    if (adjustmentType === 'set') {
      payload.mode = 'set';
      payload.exactStock = qty;
    } else {
      if (qty <= 0) {
        showToast('Please enter a quantity greater than 0.');
        return;
      }
      payload.mode = 'delta';
      payload.adjustment = adjustmentType === 'add' ? qty : -qty;
    }

    setIsSavingAdjust(true);
    try {
      const res = await adjustStock(selectedProduct.id, payload);
      if (res?.data) {
        setLiveInventory((prev) =>
          prev.map((item) => (item.id === selectedProduct.id ? { ...item, ...res.data } : item)),
        );
      }
      if (res?.log) {
        setRecentLogs((prev) => [res.log, ...prev].slice(0, 60));
      } else {
        await loadInventoryAndLogs({ silent: true });
      }
      setSelectedProduct(null);
    } catch {
      // toast already handled in AdminContext
    } finally {
      setIsSavingAdjust(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'SKU',
      'Product Name',
      'Category',
      'Price (INR)',
      'Total Stock',
      'Reorder Threshold',
      'Status',
      'Size Breakdown',
    ];
    const rows = filteredInventory.map((p) => {
      const variants = Array.isArray(p.sizeVariants) ? p.sizeVariants : [];
      const sizeStr = variants
        .map((v) => `${v.size}:${Math.max(0, Math.floor(Number(v.stock) || 0))}`)
        .join(' | ');
      return [
        p.id,
        `"${String(p.name || '').replace(/"/g, '""')}"`,
        `"${String(p.category || '').replace(/"/g, '""')}"`,
        Number(p.price) || 0,
        getEffectiveStock(p),
        getThreshold(p),
        getStockState(p),
        `"${sizeStr}"`,
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tohay-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const inventoryColumns = [
    {
      key: 'images',
      label: 'Image',
      sortable: false,
      render: (row) => (
        <img
          src={
            row.images?.[0] ||
            'https://images.unsplash.com/photo-1596870230751-ebdfce98ec42?auto=format&fit=crop&w=200&q=80'
          }
          alt={row.name}
          className="w-12 h-12 rounded-xl object-cover border border-pink-100 shrink-0"
        />
      ),
    },
    {
      key: 'name',
      label: 'Product & Size Stock',
      render: (row) => {
        const variants = Array.isArray(row.sizeVariants) ? row.sizeVariants : [];
        const threshold = getThreshold(row);
        return (
          <div className="space-y-1.5 max-w-md">
            <div>
              <p className="font-extrabold text-gray-900">{row.name}</p>
              <p className="text-[10px] text-gray-400 font-mono">
                SKU: {row.id} • Reorder At: ≤{threshold}
              </p>
            </div>
            {variants.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {variants.map((v) => {
                  const vQty = v.isAvailable === false ? 0 : Math.max(0, Math.floor(Number(v.stock) || 0));
                  const compactAge = getSizeCompactLabel(v.size, storeSettings?.customSizeAges);
                  return (
                    <button
                      key={v.size}
                      type="button"
                      onClick={() => openAdjustModal(row, v.size)}
                      title={`Click to adjust size ${v.size}`}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                        vQty <= 0
                          ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                          : vQty <= Math.max(2, Math.floor(threshold / 3))
                            ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                            : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-pink-50 hover:border-pink-200'
                      }`}
                    >
                      {v.size}
                      {compactAge ? ` (${compactAge})` : ''}: <strong>{vQty}</strong>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'category',
      label: 'Category',
      render: (row) => <span className="font-bold text-gray-700">{row.category}</span>,
    },
    {
      key: 'stock',
      label: 'Available Stock',
      render: (row) => (
        <div>
          <span className="font-black text-gray-900 text-sm">{getEffectiveStock(row)} units</span>
          {Array.isArray(row.sizeVariants) && row.sizeVariants.length > 0 && (
            <p className="text-[10px] text-gray-400 font-semibold">
              Across {row.sizeVariants.length} sizes
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'price',
      label: 'Unit Value',
      render: (row) => (
        <span className="font-bold text-gray-900">
          ₹{Number(row.price || 0).toLocaleString('en-IN')}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Stock Status',
      render: (row) => <StatusBadge status={getStockState(row)} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      render: (row) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openAdjustModal(row)}
            className="px-3 py-1.5 bg-[#D81B60] hover:bg-[#C2185B] text-white font-extrabold text-xs rounded-xl shadow-2xs transition-all cursor-pointer whitespace-nowrap"
          >
            Adjust Stock
          </button>
          <button
            type="button"
            onClick={() => openProductHistory(row)}
            className="p-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl transition-colors cursor-pointer"
            title="View Stock Audit History"
          >
            <History className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  const logColumns = [
    {
      key: 'createdAt',
      label: 'Timestamp',
      render: (row) => (
        <span className="text-xs text-gray-600 font-mono whitespace-nowrap">
          {formatLogDate(row.createdAt)}
        </span>
      ),
    },
    {
      key: 'productName',
      label: 'Product',
      render: (row) => (
        <div>
          <p className="font-extrabold text-gray-900 text-xs">{row.productName}</p>
          <p className="text-[10px] text-gray-400 font-mono">
            SKU: {row.productId}
            {row.size ? ` • Size: ${row.size}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'type',
      label: 'Type',
      render: (row) => (
        <span
          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
            row.type === 'SALE'
              ? 'bg-blue-50 text-blue-700 border border-blue-200'
              : row.adjustment > 0
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-rose-50 text-rose-700 border border-rose-200'
          }`}
        >
          {String(row.type || 'MANUAL').replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      key: 'adjustment',
      label: 'Change',
      render: (row) => {
        const diff = Number(row.adjustment) || 0;
        return (
          <div className="text-xs font-mono">
            <span className={diff >= 0 ? 'text-emerald-700 font-black' : 'text-rose-700 font-black'}>
              {diff > 0 ? `+${diff}` : diff}
            </span>
            <span className="text-gray-400 text-[11px] ml-1.5">
              ({row.previousStock} → {row.newStock})
            </span>
          </div>
        );
      },
    },
    {
      key: 'reason',
      label: 'Reason',
      render: (row) => <span className="text-xs text-gray-700 font-medium">{row.reason || '-'}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-heading font-extrabold text-2xl text-gray-900">
            Inventory & Stock Dashboard
          </h1>
          <p className="text-xs text-gray-500 font-semibold">
            Live size-wise quantities, reorder points, stock adjustments & movement audit logs
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => loadInventoryAndLogs()}
            disabled={isLoadingLive}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-pink-50 border border-pink-200 text-[#D81B60] rounded-xl text-xs font-extrabold transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLive ? 'animate-spin' : ''}`} />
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

      {/* KPI Cards (Clickable quick filters) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div onClick={() => { setActiveView('stock'); setStatusFilter('All'); }} className="cursor-pointer">
          <StatCard
            title="Total Units in Warehouse"
            value={`${totalStockCount.toLocaleString('en-IN')} units`}
            subtitle={`Across ${inventoryItems.length} SKUs`}
            icon={Warehouse}
            iconBg="bg-pink-50 text-[#D81B60]"
          />
        </div>
        <StatCard
          title="Estimated Inventory Value"
          value={`₹${totalInventoryValue.toLocaleString('en-IN')}`}
          subtitle="Selling price valuation"
          icon={IndianRupee}
          iconBg="bg-emerald-50 text-emerald-600"
        />
        <div onClick={() => { setActiveView('stock'); setStatusFilter('Low Stock'); }} className="cursor-pointer">
          <StatCard
            title="Low Stock Items"
            value={`${lowStockCount} items`}
            subtitle="Below reorder point (click to filter)"
            icon={AlertTriangle}
            iconBg="bg-amber-50 text-amber-600"
          />
        </div>
        <div onClick={() => { setActiveView('stock'); setStatusFilter('Out of Stock'); }} className="cursor-pointer">
          <StatCard
            title="Out of Stock Items"
            value={`${outOfStockCount} items`}
            subtitle="Unavailable for customers"
            icon={Package}
            iconBg="bg-rose-50 text-rose-600"
          />
        </div>
      </div>

      {/* View Switcher + Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-pink-100 shadow-2xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveView('stock')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
              activeView === 'stock'
                ? 'bg-[#D81B60] text-white shadow-2xs'
                : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
            }`}
          >
            Live Stock Table ({inventoryItems.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveView('logs')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeView === 'logs'
                ? 'bg-[#D81B60] text-white shadow-2xs'
                : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Movement Audit Logs ({recentLogs.length})</span>
          </button>
        </div>

        {activeView === 'stock' && (
          <div className="flex items-center gap-2 flex-wrap text-xs font-bold">
            {['All', 'In Stock', 'Low Stock', 'Out of Stock'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl border transition-colors cursor-pointer ${
                  statusFilter === st
                    ? 'bg-pink-50 border-[#D81B60] text-[#D81B60]'
                    : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                }`}
              >
                {st}
              </button>
            ))}

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-gray-50 border border-gray-200 text-xs font-bold text-gray-700"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Categories' : cat}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Main Table */}
      {activeView === 'stock' ? (
        <DataTable
          columns={inventoryColumns}
          data={filteredInventory}
          searchKey={(r, q) =>
            String(r.name || '').toLowerCase().includes(q) ||
            String(r.id || '').toLowerCase().includes(q) ||
            String(r.category || '').toLowerCase().includes(q)
          }
          searchPlaceholder="Search product by name, SKU, or category..."
        />
      ) : (
        <DataTable
          columns={logColumns}
          data={recentLogs}
          searchKey={(r, q) =>
            String(r.productName || '').toLowerCase().includes(q) ||
            String(r.productId || '').toLowerCase().includes(q) ||
            String(r.reason || '').toLowerCase().includes(q) ||
            String(r.size || '').toLowerCase().includes(q)
          }
          searchPlaceholder="Search logs by product, SKU, size, or reason..."
        />
      )}

      {/* Stock Adjustment Modal */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => !isSavingAdjust && setSelectedProduct(null)}
          />
          <form
            onSubmit={handleAdjustSubmit}
            className="relative bg-white rounded-3xl p-6 sm:p-7 max-w-md w-full z-10 shadow-2xl border border-pink-100 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#D81B60]" />
                <h3 className="font-heading font-extrabold text-lg text-gray-900">
                  Adjust Stock & Reorder Point
                </h3>
              </div>
              <button
                type="button"
                disabled={isSavingAdjust}
                onClick={() => setSelectedProduct(null)}
                className="p-1 rounded-full text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-pink-50/50 p-3.5 rounded-2xl border border-pink-100 flex items-center gap-3">
              <img
                src={selectedProduct.images?.[0]}
                alt={selectedProduct.name}
                className="w-12 h-12 rounded-xl object-cover shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-gray-900 truncate">
                  {selectedProduct.name}
                </p>
                <p className="text-[11px] font-bold text-[#D81B60]">
                  Total Product Stock: {getEffectiveStock(selectedProduct)} units
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {/* Size Variant Selector */}
              {Array.isArray(selectedProduct.sizeVariants) &&
                selectedProduct.sizeVariants.length > 0 && (
                  <div>
                    <label className="text-[11px] font-extrabold uppercase text-gray-600 tracking-wider">
                      Select Size to Adjust
                    </label>
                    <select
                      value={selectedSize}
                      onChange={(e) => setSelectedSize(e.target.value)}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-extrabold text-gray-900 mt-1"
                    >
                      {selectedProduct.sizeVariants.map((v) => {
                        const compactAge = getSizeCompactLabel(
                          v.size,
                          storeSettings?.customSizeAges,
                        );
                        const qty =
                          v.isAvailable === false
                            ? 0
                            : Math.max(0, Math.floor(Number(v.stock) || 0));
                        return (
                          <option key={v.size} value={v.size}>
                            Size {v.size}
                            {compactAge ? ` (${compactAge})` : ''} — Current: {qty} units
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

              <div>
                <label className="text-[11px] font-extrabold uppercase text-gray-600 tracking-wider">
                  Adjustment Mode
                </label>
                <div className="grid grid-cols-3 gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => setAdjustmentType('add')}
                    className={`py-2 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                      adjustmentType === 'add'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                        : 'bg-gray-50 border-gray-200 text-gray-600'
                    }`}
                  >
                    + Add
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustmentType('subtract')}
                    className={`py-2 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                      adjustmentType === 'subtract'
                        ? 'bg-rose-50 text-rose-700 border-rose-300'
                        : 'bg-gray-50 border-gray-200 text-gray-600'
                    }`}
                  >
                    - Reduce
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustmentType('set');
                      setAdjustmentQty(currentModalTargetStock);
                    }}
                    className={`py-2 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                      adjustmentType === 'set'
                        ? 'bg-pink-50 text-[#D81B60] border-pink-300'
                        : 'bg-gray-50 border-gray-200 text-gray-600'
                    }`}
                  >
                    = Set Exact
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-extrabold uppercase text-gray-600 tracking-wider">
                    {adjustmentType === 'set'
                      ? 'Exact Quantity'
                      : `Quantity (${adjustmentType === 'add' ? '+' : '-'})`}
                  </label>
                  <input
                    type="number"
                    min={adjustmentType === 'set' ? 0 : 1}
                    value={adjustmentQty}
                    onChange={(e) => setAdjustmentQty(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-extrabold text-gray-900 mt-1"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-extrabold uppercase text-gray-600 tracking-wider">
                    Reorder Alert At
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={thresholdInput}
                    onChange={(e) => setThresholdInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-extrabold text-gray-900 mt-1"
                  />
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200 text-xs flex items-center justify-between font-bold">
                <span className="text-gray-500">
                  {selectedSize ? `Size ${selectedSize} Stock:` : 'Stock Change:'}
                </span>
                <span className="font-mono text-gray-900">
                  {currentModalTargetStock} →{' '}
                  <strong className="text-[#D81B60]">{previewModalNewStock} units</strong>
                </span>
              </div>

              <div>
                <label className="text-[11px] font-extrabold uppercase text-gray-600 tracking-wider">
                  Reason for Adjustment
                </label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-800 mt-1"
                >
                  <option value="New Shipment Arrival">New Shipment Arrival</option>
                  <option value="Physical Audit Count">Physical Audit Count</option>
                  <option value="Damaged Stock Return">Damaged Stock Return</option>
                  <option value="Customer Return Restocked">Customer Return Restocked</option>
                  <option value="Offline / Wholesale Sale">Offline / Wholesale Sale</option>
                  <option value="Other">Other Reason...</option>
                </select>
                {reason === 'Other' && (
                  <input
                    type="text"
                    placeholder="Enter custom reason..."
                    value={customReason}
                    onChange={(e) => setCustomReason(e.target.value)}
                    className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-800 mt-2"
                  />
                )}
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                disabled={isSavingAdjust}
                onClick={() => setSelectedProduct(null)}
                className="flex-1 py-2.5 border border-gray-200 text-gray-700 font-bold text-xs rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingAdjust}
                className="flex-1 py-2.5 bg-[#D81B60] hover:bg-[#C2185B] disabled:bg-gray-400 text-white font-extrabold text-xs rounded-xl shadow-xs cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                {isSavingAdjust ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>Save Stock</span>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Product Stock History Modal */}
      {historyProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setHistoryProduct(null)}
          />
          <div className="relative bg-white rounded-3xl p-6 max-w-2xl w-full z-10 shadow-2xl border border-pink-100 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3 shrink-0">
              <div>
                <h3 className="font-heading font-extrabold text-base text-gray-900">
                  Stock Movement History
                </h3>
                <p className="text-[11px] text-gray-500 font-semibold">
                  {historyProduct.name} ({historyProduct.id})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryProduct(null)}
                className="p-1 rounded-full text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 space-y-2.5 pr-1">
              {historyLoading ? (
                <div className="py-10 text-center text-xs text-gray-500 flex flex-col items-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-[#D81B60]" />
                  <span>Loading audit logs...</span>
                </div>
              ) : historyLogs.length === 0 ? (
                <div className="py-10 text-center text-xs text-gray-500 bg-gray-50 rounded-2xl border border-gray-100">
                  No stock adjustments or order deductions logged yet for this product.
                </div>
              ) : (
                historyLogs.map((log, i) => {
                  const diff = Number(log.adjustment) || 0;
                  return (
                    <div
                      key={log._id || i}
                      className="p-3.5 rounded-2xl bg-gray-50/80 border border-gray-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`font-mono font-black ${
                              diff >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {diff > 0 ? `+${diff}` : diff} units
                          </span>
                          <span className="text-gray-400 font-mono text-[11px]">
                            ({log.previousStock} → {log.newStock})
                          </span>
                          {log.size && (
                            <span className="px-2 py-0.5 rounded-lg bg-pink-50 text-[#D81B60] font-bold text-[10px]">
                              Size: {log.size}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-gray-600 font-medium">{log.reason}</p>
                      </div>
                      <span className="text-[11px] font-mono text-gray-400 shrink-0">
                        {formatLogDate(log.createdAt)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
