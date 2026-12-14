import React from 'react';

export default function StatusBadge({ status, type = 'order' }) {
  const getBadgeStyle = () => {
    const s = (status || '').toLowerCase().replace(/_/g, ' ').trim();

    // Order & Delhivery shipment status badges
    if (
      s === 'delivered' ||
      s === 'successful' ||
      s === 'active' ||
      s === 'approved' ||
      s === 'in stock' ||
      s === 'confirmed' ||
      s === 'paid' ||
      s === 'received' ||
      s === 'returned'
    ) {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (
      s === 'processing' ||
      s === 'shipped' ||
      s === 'requested' ||
      s === 'shipment created' ||
      s === 'manifested' ||
      s === 'pickup scheduled' ||
      s === 'picked up' ||
      s === 'in transit' ||
      s === 'out for delivery'
    ) {
      return 'bg-sky-50 text-sky-700 border-sky-200';
    }
    if (
      s === 'pending' ||
      s === 'low stock' ||
      s === 'draft' ||
      s === 'not shipped' ||
      s === 'cod' ||
      s === 'return requested'
    ) {
      return 'bg-amber-50 text-amber-700 border-amber-200';
    }
    if (
      s === 'cancelled' ||
      s === 'rejected' ||
      s === 'failed' ||
      s === 'out of stock' ||
      s === 'expired' ||
      s === 'delivery failed' ||
      s === 'rto' ||
      s === 'exception'
    ) {
      return 'bg-rose-50 text-rose-700 border-rose-200';
    }
    if (s === 'refunded') {
      return 'bg-purple-50 text-purple-700 border-purple-200';
    }

    return 'bg-gray-100 text-gray-700 border-gray-200';
  };

  const formattedLabel = (status || '').includes('_')
    ? status.replace(/_/g, ' ')
    : status;

  return (
      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-extrabold border whitespace-nowrap shrink-0 leading-none ${getBadgeStyle()}`}>
        <span className="w-1.5 h-1.5 rounded-full bg-current mr-1.5 opacity-80 shrink-0" />
        {formattedLabel}
      </span>
      );
}
