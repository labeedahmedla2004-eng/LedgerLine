import { CurrencyCode, Invoice, InvoiceTotals } from '../types/invoice';

export const CURRENCY_OPTIONS: { code: CurrencyCode; label: string; symbol: string }[] = [
  { code: 'USD', label: 'USD — US Dollar', symbol: '$' },
  { code: 'EUR', label: 'EUR — Euro', symbol: '€' },
  { code: 'GBP', label: 'GBP — British Pound', symbol: '£' },
  { code: 'CAD', label: 'CAD — Canadian Dollar', symbol: 'CA$' },
  { code: 'AUD', label: 'AUD — Australian Dollar', symbol: 'A$' },
  { code: 'JPY', label: 'JPY — Japanese Yen', symbol: '¥' },
  { code: 'PKR', label: 'PKR — Pakistani Rupee', symbol: 'PKR' },
];

export const ACCENT_SWATCHES: { name: string; hex: string }[] = [
  { name: 'Cobalt Ink', hex: '#1D4ED8' },
  { name: 'Obsidian', hex: '#0F172A' },
  { name: 'Forest', hex: '#0F766E' },
  { name: 'Burgundy', hex: '#9F1239' },
  { name: 'Graphite', hex: '#334155' },
];

function roundCurrency(value: number, currency: CurrencyCode): number {
  if (currency === 'JPY') {
    return Math.round(value);
  }
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateLineTotal(quantity: number, rate: number, currency: CurrencyCode): number {
  const safeQty = Number.isFinite(quantity) ? Math.max(0, quantity) : 0;
  const safeRate = Number.isFinite(rate) ? Math.max(0, rate) : 0;
  return roundCurrency(safeQty * safeRate, currency);
}

export function calculateInvoiceTotals(invoice: Invoice): InvoiceTotals {
  const subtotalRaw = invoice.items.reduce((sum, item) => {
    const lineTotal = calculateLineTotal(item.quantity, item.rate, invoice.currency);
    return sum + lineTotal;
  }, 0);
  const subtotal = roundCurrency(subtotalRaw, invoice.currency);

  const safeDiscountVal = Number.isFinite(invoice.discountValue)
    ? Math.max(0, invoice.discountValue)
    : 0;

  let discountAmount = 0;
  if (invoice.discountType === 'percentage') {
    const pct = Math.min(100, safeDiscountVal);
    discountAmount = roundCurrency(subtotal * (pct / 100), invoice.currency);
  } else {
    discountAmount = roundCurrency(Math.min(subtotal, safeDiscountVal), invoice.currency);
  }

  const taxableAmount = roundCurrency(Math.max(0, subtotal - discountAmount), invoice.currency);
  const safeTaxRate = Number.isFinite(invoice.taxRate) ? Math.max(0, invoice.taxRate) : 0;
  const taxAmount = roundCurrency(taxableAmount * (safeTaxRate / 100), invoice.currency);
  const total = roundCurrency(taxableAmount + taxAmount, invoice.currency);

  return {
    subtotal,
    discountAmount,
    taxableAmount,
    taxAmount,
    total,
  };
}

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const digits = currency === 'JPY' ? 0 : 2;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(digits)}`;
  }
}

export function formatDateDisplay(isoDate: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [year, month, day] = parts;
  const date = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [year, month, day] = parts;
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isInvoiceOverdue(invoice: Invoice, referenceIsoDate?: string): boolean {
  if (invoice.status !== 'sent' || !invoice.dueDate) return false;
  const today = referenceIsoDate ?? getTodayIsoDate();
  return invoice.dueDate < today;
}

export function getNextInvoiceNumber(invoices: Invoice[], prefix = 'INV-2026-'): string {
  let maxSeq = 0;
  for (const inv of invoices) {
    const match = inv.invoiceNumber.match(/(\d+)$/);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (!Number.isNaN(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }
  const next = String(maxSeq + 1).padStart(3, '0');
  return `${prefix}${next}`;
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}
