export const DEFAULT_SELLER_INFO = {
  storeName: 'Tohay Kids Festive Wear',
  legalEntityName: 'Tohay Kids',
  gstin: '08AXXPK4042L1ZU',
  pan: 'AXXPK4042L',
  state: 'Rajasthan',
  hsnCode: '6209',
  invoicePrefix: 'INV-',
  contactEmail: 'info@tohaykids.com',
  supportPhone: '+91 92618 74142',
  address:
    '7-KHA-9 Jaipur Jawahar Nagar Sector 7 behind old Antra Hospital, Jaipur, Rajasthan, India 302004',
  gstTaxRate: 5,
};

export function maskPanNumber(pan) {
  const clean = String(pan || '').trim().toUpperCase();
  if (!clean) return 'XXXXXX042L';
  if (clean.length <= 4) return clean;
  return `${'X'.repeat(clean.length - 4)}${clean.slice(-4)}`;
}
