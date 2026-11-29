import {
  DEFAULT_BUSINESS_PROFILE,
  INITIAL_CLIENTS,
  INITIAL_INVOICES,
} from '../data/seedData';
import { AppTheme, BusinessProfile, ClientRecord, Invoice } from '../types/invoice';

const STORAGE_KEYS = {
  invoices: 'ledgerline_invoices_v1',
  clients: 'ledgerline_clients_v1',
  profile: 'ledgerline_profile_v1',
  activeInvoiceId: 'ledgerline_active_invoice_v1',
  pkrDefaultMigrated: 'ledgerline_pkr_default_v1',
  theme: 'ledgerline_theme_v1',
} as const;

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadInvoices(): Invoice[] {
  const data = safeReadJson<Invoice[] | null>(STORAGE_KEYS.invoices, null);
  return Array.isArray(data) ? data : INITIAL_INVOICES;
}

export function saveInvoices(invoices: Invoice[]): void {
  safeWriteJson(STORAGE_KEYS.invoices, invoices);
}

export function loadClients(): ClientRecord[] {
  const data = safeReadJson<ClientRecord[]>(STORAGE_KEYS.clients, INITIAL_CLIENTS);
  return Array.isArray(data) ? data : INITIAL_CLIENTS;
}

export function saveClients(clients: ClientRecord[]): void {
  safeWriteJson(STORAGE_KEYS.clients, clients);
}

export function loadBusinessProfile(): BusinessProfile {
  const data = safeReadJson<Partial<BusinessProfile>>(
    STORAGE_KEYS.profile,
    DEFAULT_BUSINESS_PROFILE
  );
  const merged: BusinessProfile = { ...DEFAULT_BUSINESS_PROFILE, ...data };
  try {
    if (!localStorage.getItem(STORAGE_KEYS.pkrDefaultMigrated)) {
      merged.defaultCurrency = 'PKR';
      localStorage.setItem(STORAGE_KEYS.pkrDefaultMigrated, '1');
      safeWriteJson(STORAGE_KEYS.profile, merged);
    }
  } catch {
    // Ignore storage access errors gracefully
  }
  return merged;
}

export function saveBusinessProfile(profile: BusinessProfile): void {
  safeWriteJson(STORAGE_KEYS.profile, profile);
}

export function loadActiveInvoiceId(invoices: Invoice[]): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.activeInvoiceId);
    if (saved && invoices.some((inv) => inv.id === saved)) {
      return saved;
    }
  } catch {
    // Ignore
  }
  return invoices[0]?.id ?? '';
}

export function saveActiveInvoiceId(id: string): void {
  try {
    localStorage.setItem(STORAGE_KEYS.activeInvoiceId, id);
  } catch {
    // Ignore
  }
}

export function loadTheme(): AppTheme {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    if (saved === 'light' || saved === 'dark' || saved === 'gray') {
      return saved;
    }
  } catch {
    // Ignore
  }
  return 'light';
}

export function saveTheme(theme: AppTheme): void {
  try {
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  } catch {
    // Ignore
  }
}

export function applyDocumentTheme(theme: AppTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.remove('dark', 'gray');
  if (theme === 'dark') {
    root.classList.add('dark');
  } else if (theme === 'gray') {
    root.classList.add('gray');
  }
  root.dataset.theme = theme;
}

