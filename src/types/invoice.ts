export type InvoiceStatus = 'draft' | 'sent' | 'paid';

export type DiscountType = 'percentage' | 'fixed';

export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD' | 'JPY' | 'PKR';

export interface LineItem {
  id: string;
  description: string;
  details: string;
  quantity: number;
  unit: string;
  rate: number;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface PartyDetails {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  location?: GeoPoint;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  paidDate?: string;
  currency: CurrencyCode;
  accentColor: string;
  from: PartyDetails;
  billTo: PartyDetails;
  items: LineItem[];
  discountType: DiscountType;
  discountValue: number;
  taxLabel: string;
  taxRate: number;
  notes: string;
  paymentTerms: string;
  showStatusStamp: boolean;
  sentAt?: string;
  sentToEmail?: string;
  updatedAt: string;
}

export interface ClientRecord {
  id: string;
  name: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  notes: string;
  location?: GeoPoint;
}

export interface BusinessProfile extends PartyDetails {
  defaultCurrency: CurrencyCode;
  defaultTaxLabel: string;
  defaultTaxRate: number;
  defaultPaymentTerms: string;
  defaultNotes: string;
  defaultAccentColor: string;
  invoicePrefix: string;
}

export interface InvoiceTotals {
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  total: number;
}

export type WorkspaceView = 'editor' | 'tracker' | 'clients' | 'assistant' | 'profile';

export type AppTheme = 'light' | 'dark' | 'gray';

