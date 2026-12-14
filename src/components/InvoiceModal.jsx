import React, { useEffect, useRef, useState } from 'react';
import { X, Printer } from 'lucide-react';
import { adminService } from '../services/adminService';

const DEFAULT_STORE_INFO = {
  storeName: 'Tohay Kids Festive Wear',
  legalEntityName: 'Tohay Kids',
  gstin: '08AXXPK4042L1ZU',
  pan: 'AXXPK4042L',
  state: 'Rajasthan',
  hsnCode: '6209',
  invoicePrefix: 'INV-',
  contactEmail: 'tohaykids@gmail.com',
  supportPhone: '+91 92618 74142',
  address:
    '7-KHA-9 Jaipur Jawahar Nagar Sector 7, Behind Old Antra Hospital, Jaipur, Rajasthan 302004',
  gstTaxRate: 5,
};

let cachedStoreSettings = null;

function formatCurrency(val) {
  const num = Number(val || 0);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function InvoiceModal({ isOpen, onClose, order, storeSettings: propSettings }) {
  const invoiceRef = useRef(null);
  const [liveSettings, setLiveSettings] = useState(() => cachedStoreSettings || DEFAULT_STORE_INFO);

  useEffect(() => {
    if (!isOpen) return;
    if (propSettings) {
      setLiveSettings({ ...DEFAULT_STORE_INFO, ...propSettings });
      return;
    }
    if (cachedStoreSettings) {
      setLiveSettings(cachedStoreSettings);
      return;
    }

    let cancelled = false;
    adminService
      .getStoreSettings()
      .then((res) => {
        if (!cancelled && res?.data) {
          const merged = { ...DEFAULT_STORE_INFO, ...res.data };
          cachedStoreSettings = merged;
          setLiveSettings(merged);
        }
      })
      .catch(() => {
        // Fallback to default Tohay Kids billing details cleanly
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, propSettings]);

  if (!isOpen || !order) return null;

  const store = { ...DEFAULT_STORE_INFO, ...(propSettings || liveSettings) };

  const orderId = order.id || order.orderNumber || order._id || 'ORDER';
  const invoiceNumber = `${store.invoicePrefix || 'INV-'}${orderId}`;

  const formattedDate = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

  const customerName =
    order.customerName ||
    order.shippingAddress?.name ||
    order.shippingAddress?.fullName ||
    order.fullName ||
    'Valued Customer';
  const customerPhone =
    order.customerPhone || order.shippingAddress?.phone || order.phone || '';
  const customerEmail =
    order.customerEmail || order.shippingAddress?.email || order.email || '';

  const addrLine = [
    order.shippingAddress?.flat || order.flat,
    order.shippingAddress?.street || order.street,
  ]
    .filter(Boolean)
    .join(', ');
  const cityStatePin = [
    [order.shippingAddress?.city || order.city, order.shippingAddress?.state || order.state]
      .filter(Boolean)
      .join(', '),
    order.shippingAddress?.pincode || order.pincode,
  ]
    .filter(Boolean)
    .join(' - ');

  const sellerState = String(store.state || 'Rajasthan').trim().toLowerCase();
  const customerState = String(order.shippingAddress?.state || order.state || '').trim().toLowerCase();
  const isIntraState = Boolean(customerState && sellerState && customerState === sellerState);

  const items = Array.isArray(order.items) ? order.items : [];
  const computedSubtotal = items.reduce((sum, item) => {
    const unit = Number(item.price ?? item.product?.price ?? 0);
    const qty = Number(item.qty || item.quantity || 1);
    return sum + unit * qty;
  }, 0);

  const subtotal = Number(order.subtotal || computedSubtotal || 0);
  const discountAmount = Number(order.discount ?? order.discountAmount ?? 0);
  const shippingFee = Number(order.shipping ?? order.shippingFee ?? 0);
  const totalAmount = Number(
    order.totalAmount ??
      order.total ??
      order.cartTotal ??
      Math.max(0, subtotal - discountAmount + shippingFee),
  );

  const gstRate = Number(store.gstTaxRate ?? 5);
  const taxableTotal =
    gstRate > 0 ? Number((totalAmount / (1 + gstRate / 100)).toFixed(2)) : totalAmount;
  const totalGst = Number(Math.max(0, totalAmount - taxableTotal).toFixed(2));
  const halfGst = Number((totalGst / 2).toFixed(2));

  const awbNumber = order.awbNumber || order.courier?.trackingNumber || '';
  const courierName =
    order.deliveryProvider === 'DELHIVERY'
      ? 'Delhivery B2C'
      : order.courier?.name || 'Delhivery B2C';

  const handlePrintPdf = () => {
    const itemsRowsHtml = items
      .map((item, idx) => {
        const name = item.product?.name || item.name || 'Ethnic Outfit';
        const price = Number(item.price ?? item.product?.price ?? 0);
        const qty = Number(item.qty || item.quantity || 1);
        const size = item.size || 'Std';
        const lineGross = price * qty;
        const lineTaxable = gstRate > 0 ? lineGross / (1 + gstRate / 100) : lineGross;
        const lineTax = lineGross - lineTaxable;

        return `
          <tr>
            <td>${idx + 1}</td>
            <td><strong>${escapeHtml(name)}</strong><br/><span style="color:#64748b;font-size:10px;">Size: ${escapeHtml(size)}</span></td>
            <td style="font-family:monospace;">${escapeHtml(store.hsnCode || '6209')}</td>
            <td style="text-align:center;">${qty}</td>
            <td style="text-align:right;font-family:monospace;">${formatCurrency(price)}</td>
            <td style="text-align:right;font-family:monospace;">${formatCurrency(lineTaxable.toFixed(2))}</td>
            <td style="text-align:right;font-family:monospace;">${gstRate}% (${formatCurrency(lineTax.toFixed(2))})</td>
            <td style="text-align:right;font-family:monospace;font-weight:700;">${formatCurrency(lineGross)}</td>
          </tr>
        `;
      })
      .join('');

    const html = `
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>${escapeHtml(invoiceNumber)}</title>
          <style>
            @page { size: A4; margin: 12mm; }
            * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; }
            body { margin: 0; color: #1e293b; font-size: 12px; line-height: 1.45; }
            .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 16px; }
            .brand { font-size: 22px; font-weight: 800; color: #D81B60; margin: 0; }
            .muted { color: #64748b; font-size: 11px; margin: 2px 0; }
            .badge { display: inline-block; padding: 4px 10px; background: #fdf2f8; color: #D81B60; border: 1px solid #fbcfe8; border-radius: 6px; font-weight: 800; font-family: monospace; font-size: 13px; }
            .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; margin-bottom: 16px; }
            .section-title { font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #D81B60; font-weight: 800; margin: 0 0 6px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
            th, td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: left; vertical-align: top; font-size: 11px; }
            th { background: #f1f5f9; font-weight: 800; color: #0f172a; }
            .summary-wrap { display: flex; justify-content: flex-end; }
            .summary { width: 290px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; }
            .summary-row { display: flex; justify-content: space-between; margin: 4px 0; font-size: 11px; }
            .summary-total { border-top: 2px solid #cbd5e1; margin-top: 8px; padding-top: 8px; font-size: 14px; font-weight: 800; color: #0f172a; }
            .footer { margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 10px; text-align: center; color: #64748b; font-size: 10px; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <p class="brand">${escapeHtml(store.storeName)}</p>
              <p class="muted"><strong>${escapeHtml(store.legalEntityName)}</strong></p>
              <p class="muted">${escapeHtml(store.address)}</p>
              <p class="muted">GSTIN: <strong>${escapeHtml(store.gstin)}</strong> | PAN: <strong>${escapeHtml(store.pan)}</strong></p>
              <p class="muted">Email: ${escapeHtml(store.contactEmail)} | Phone: ${escapeHtml(store.supportPhone)}</p>
            </div>
            <div style="text-align:right;">
              <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;margin-bottom:4px;">Tax Invoice (Original for Recipient)</div>
              <div class="badge">${escapeHtml(invoiceNumber)}</div>
              <p class="muted">Order ID: <strong>#${escapeHtml(orderId)}</strong></p>
              <p class="muted">Date: <strong>${escapeHtml(formattedDate)}</strong></p>
              <p class="muted">Payment: <strong>${escapeHtml(order.paymentMethod || 'Prepaid')}</strong> (${escapeHtml(order.paymentStatus || 'PAID')})</p>
              ${order.razorpayPaymentId ? `<p class="muted">Txn ID: ${escapeHtml(order.razorpayPaymentId)}</p>` : ''}
            </div>
          </div>

          <div class="grid">
            <div>
              <p class="section-title">Billed &amp; Shipped To</p>
              <p style="margin:0;font-weight:700;font-size:12px;">${escapeHtml(customerName)}</p>
              ${addrLine ? `<p class="muted">${escapeHtml(addrLine)}</p>` : ''}
              ${cityStatePin ? `<p class="muted">${escapeHtml(cityStatePin)}</p>` : ''}
              ${customerPhone ? `<p class="muted">Phone: ${escapeHtml(customerPhone)}</p>` : ''}
              ${customerEmail ? `<p class="muted">Email: ${escapeHtml(customerEmail)}</p>` : ''}
              ${order.gstin ? `<p class="muted">Customer GSTIN: <strong>${escapeHtml(order.gstin)}</strong></p>` : ''}
            </div>
            <div style="text-align:right;">
              <p class="section-title">Dispatch &amp; Tax Info</p>
              <p class="muted">Place of Supply: <strong>${escapeHtml(order.shippingAddress?.state || store.state || 'India')}</strong></p>
              <p class="muted">Order Status: <strong>${escapeHtml(order.orderStatus || order.status || 'Confirmed')}</strong></p>
              <p class="muted">Courier: <strong>${escapeHtml(courierName)}</strong></p>
              ${awbNumber ? `<p class="muted">AWB No: <strong style="font-family:monospace;">${escapeHtml(awbNumber)}</strong></p>` : ''}
              ${order.couponCode ? `<p class="muted">Coupon: <strong>${escapeHtml(order.couponCode)}</strong></p>` : ''}
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Item Description</th>
                <th>HSN</th>
                <th style="text-align:center;">Qty</th>
                <th style="text-align:right;">Unit Price</th>
                <th style="text-align:right;">Taxable</th>
                <th style="text-align:right;">GST</th>
                <th style="text-align:right;">Total</th>
              </tr>
            </thead>
            <tbody>${itemsRowsHtml}</tbody>
          </table>

          <div class="summary-wrap">
            <div class="summary">
              <div class="summary-row"><span>Gross Subtotal (Incl. GST):</span><span>${formatCurrency(subtotal)}</span></div>
              ${discountAmount > 0 ? `<div class="summary-row" style="color:#059669;"><span>Discount:</span><span>-${formatCurrency(discountAmount)}</span></div>` : ''}
              ${shippingFee > 0 ? `<div class="summary-row"><span>Shipping Fee:</span><span>${formatCurrency(shippingFee)}</span></div>` : ''}
              <div class="summary-row"><span>Taxable Value:</span><span>${formatCurrency(taxableTotal)}</span></div>
              ${
                isIntraState
                  ? `<div class="summary-row"><span>CGST (${(gstRate / 2).toFixed(1)}%):</span><span>${formatCurrency(halfGst)}</span></div>
                     <div class="summary-row"><span>SGST (${(gstRate / 2).toFixed(1)}%):</span><span>${formatCurrency(halfGst)}</span></div>`
                  : `<div class="summary-row"><span>IGST (${gstRate}%):</span><span>${formatCurrency(totalGst)}</span></div>`
              }
              <div class="summary-row summary-total">
                <span>Grand Total:</span>
                <span style="color:#D81B60;">${formatCurrency(totalAmount)}</span>
              </div>
            </div>
          </div>

          <div class="footer">
            <p>All prices are inclusive of GST as applicable. This is a computer-generated Tax Invoice; no signature is required.</p>
            <p>&copy; ${new Date().getFullYear()} ${escapeHtml(store.legalEntityName)} (${escapeHtml(store.storeName)})</p>
          </div>
        </body>
      </html>
    `;

    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc) {
        iframe.remove();
        window.print();
        return;
      }
      doc.open();
      doc.write(html);
      doc.close();

      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
          iframe.remove();
        }, 1000);
      }, 200);
    } catch {
      window.print();
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 animate-fadeIn">
      <div className="bg-white rounded-3xl max-w-3xl w-full p-6 sm:p-8 space-y-6 shadow-2xl border border-pink-100 relative max-h-[92vh] overflow-y-auto">
        {/* Modal Action Header */}
        <div className="flex items-center justify-between border-b border-gray-100 pb-4">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-heading font-extrabold text-lg text-gray-900">
              GST Tax Invoice
            </span>
            <span className="bg-emerald-100 text-emerald-800 text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full uppercase">
              {order.paymentStatus || 'PAID'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-[#D81B60] text-white font-extrabold text-xs rounded-xl shadow-xs hover:bg-[#C2185B] transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print / Save PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Invoice Preview */}
        <div ref={invoiceRef} className="space-y-6 text-gray-800 text-xs font-medium p-1">
          {/* Seller & Invoice Header */}
          <div className="flex flex-col sm:flex-row justify-between items-start gap-4 border-b border-gray-200 pb-5">
            <div className="space-y-0.5">
              <span className="font-heading font-extrabold text-2xl text-[#D81B60]">
                {store.storeName}
              </span>
              <p className="text-[11px] text-gray-700 font-bold">{store.legalEntityName}</p>
              <p className="text-[11px] text-gray-500 max-w-sm">{store.address}</p>
              <p className="text-[11px] text-gray-700 font-mono">
                GSTIN: <strong>{store.gstin}</strong> | PAN: <strong>{store.pan}</strong>
              </p>
              <p className="text-[11px] text-gray-500">
                {store.contactEmail} | {store.supportPhone}
              </p>
            </div>

            <div className="sm:text-right space-y-1">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                Tax Invoice (Original)
              </p>
              <span className="inline-block px-3 py-1 bg-pink-50 text-[#D81B60] font-mono font-extrabold text-sm rounded-lg border border-pink-100">
                {invoiceNumber}
              </span>
              <p className="text-[11px] text-gray-500 font-mono">
                Order: <strong>#{orderId}</strong> · Date: <strong>{formattedDate}</strong>
              </p>
              <p className="text-[11px] text-gray-600">
                Payment: <strong>{order.paymentMethod || 'Prepaid'}</strong>
              </p>
              {order.razorpayPaymentId && (
                <p className="text-[10px] text-gray-400 font-mono">
                  Txn: {order.razorpayPaymentId}
                </p>
              )}
            </div>
          </div>

          {/* Customer & Logistics Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-gray-50 rounded-2xl border border-gray-100 text-xs">
            <div className="space-y-0.5">
              <p className="font-extrabold uppercase tracking-wider text-[10px] text-[#D81B60] mb-1">
                Billed &amp; Shipped To:
              </p>
              <p className="font-bold text-gray-900">{customerName}</p>
              {addrLine && <p className="text-gray-600">{addrLine}</p>}
              {cityStatePin && <p className="text-gray-600">{cityStatePin}</p>}
              {customerPhone && (
                <p className="text-gray-600 font-mono">Phone: {customerPhone}</p>
              )}
              {customerEmail && <p className="text-gray-500">{customerEmail}</p>}
              {order.gstin && (
                <p className="text-gray-700 font-mono font-bold">
                  Buyer GSTIN: {order.gstin}
                </p>
              )}
            </div>

            <div className="sm:text-right space-y-0.5">
              <p className="font-extrabold uppercase tracking-wider text-[10px] text-[#D81B60] mb-1">
                Dispatch &amp; Tax Info:
              </p>
              <p className="text-gray-600">
                Place of Supply:{' '}
                <strong className="text-gray-900">
                  {order.shippingAddress?.state || store.state || 'India'}
                </strong>
              </p>
              <p className="text-gray-700">
                Status:{' '}
                <strong className="text-emerald-700">
                  {order.orderStatus || order.status || 'Confirmed'}
                </strong>
              </p>
              <p className="text-gray-600">
                Courier: <strong className="text-gray-900">{courierName}</strong>
              </p>
              {awbNumber && (
                <p className="text-gray-700 font-mono">
                  AWB: <strong>{awbNumber}</strong>
                </p>
              )}
              {order.couponCode && (
                <p className="text-gray-600 font-mono">
                  Coupon: <strong>{order.couponCode}</strong>
                </p>
              )}
            </div>
          </div>

          {/* Invoice Items Table */}
          <div className="overflow-x-auto rounded-2xl border border-gray-200">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-gray-100 text-gray-800 font-extrabold border-b border-gray-200">
                  <th className="p-3">Item Description</th>
                  <th className="p-3">HSN</th>
                  <th className="p-3">Size</th>
                  <th className="p-3 text-center">Qty</th>
                  <th className="p-3 text-right">Taxable</th>
                  <th className="p-3 text-right">GST ({gstRate}%)</th>
                  <th className="p-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-medium">
                {items.map((item, idx) => {
                  const name = item.product?.name || item.name || 'Ethnic Outfit';
                  const price = Number(item.price ?? item.product?.price ?? 0);
                  const qty = Number(item.qty || item.quantity || 1);
                  const size = item.size || 'Std';
                  const lineGross = price * qty;
                  const lineTaxable =
                    gstRate > 0 ? lineGross / (1 + gstRate / 100) : lineGross;
                  const lineTax = lineGross - lineTaxable;

                  return (
                    <tr key={idx}>
                      <td className="p-3 font-bold text-gray-900">{name}</td>
                      <td className="p-3 font-mono text-gray-500">{store.hsnCode || '6209'}</td>
                      <td className="p-3 text-gray-600">{size}</td>
                      <td className="p-3 text-center font-mono">{qty}</td>
                      <td className="p-3 text-right font-mono">
                        {formatCurrency(lineTaxable.toFixed(2))}
                      </td>
                      <td className="p-3 text-right font-mono text-gray-600">
                        {formatCurrency(lineTax.toFixed(2))}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-gray-900">
                        {formatCurrency(lineGross)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* GST & Financial Breakdown Summary */}
          <div className="flex justify-end pt-1">
            <div className="w-72 space-y-1.5 text-xs text-gray-600 bg-gray-50 p-4 rounded-2xl border border-gray-200">
              <div className="flex justify-between">
                <span>Subtotal (Incl. GST):</span>
                <span className="font-mono text-gray-900 font-bold">
                  {formatCurrency(subtotal)}
                </span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-600 font-medium">
                  <span>Discount:</span>
                  <span className="font-mono">-{formatCurrency(discountAmount)}</span>
                </div>
              )}
              {shippingFee > 0 && (
                <div className="flex justify-between">
                  <span>Shipping Fee:</span>
                  <span className="font-mono text-gray-900">
                    {formatCurrency(shippingFee)}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-gray-200 pt-1.5">
                <span>Taxable Value:</span>
                <span className="font-mono text-gray-800">{formatCurrency(taxableTotal)}</span>
              </div>
              {isIntraState ? (
                <>
                  <div className="flex justify-between">
                    <span>CGST ({(gstRate / 2).toFixed(1)}%):</span>
                    <span className="font-mono text-gray-800">{formatCurrency(halfGst)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>SGST ({(gstRate / 2).toFixed(1)}%):</span>
                    <span className="font-mono text-gray-800">{formatCurrency(halfGst)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between">
                  <span>IGST ({gstRate}%):</span>
                  <span className="font-mono text-gray-800">{formatCurrency(totalGst)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-extrabold text-gray-900 border-t border-gray-300 pt-2">
                <span>Grand Total:</span>
                <span className="font-mono text-[#D81B60]">{formatCurrency(totalAmount)}</span>
              </div>
            </div>
          </div>

          {/* Terms Footer */}
          <div className="border-t border-gray-100 pt-4 text-[10px] text-gray-400 text-center space-y-1">
            <p>
              All prices are inclusive of GST as applicable. This is a computer-generated Tax Invoice. No signature required.
            </p>
            <p>
              © {new Date().getFullYear()} {store.legalEntityName} ({store.storeName})
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
