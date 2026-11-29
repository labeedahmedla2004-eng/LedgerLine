import { useRef, useState } from 'react';
import { type User } from 'firebase/auth';
import { Check, Download, Mail, RotateCcw, Upload } from 'lucide-react';
import { AppTheme, BusinessProfile, ClientRecord, CurrencyCode, Invoice } from '../types/invoice';
import { ACCENT_SWATCHES, CURRENCY_OPTIONS } from '../utils/calculations';
import { GoogleSignInButton } from './GoogleSignInButton';
import { THEME_OPTIONS, ThemeSelector } from './ThemeSelector';

interface BusinessProfileViewProps {
  profile: BusinessProfile;
  invoices: Invoice[];
  clients: ClientRecord[];
  theme: AppTheme;
  onThemeChange: (theme: AppTheme) => void;
  gmailUser: User | null;
  hasGmailToken: boolean;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onSaveProfile: (profile: BusinessProfile) => void;
  onImportBackup: (data: {
    invoices?: Invoice[];
    clients?: ClientRecord[];
    profile?: BusinessProfile;
  }) => void;
  onResetSampleData: () => void;
}

export function BusinessProfileView({
  profile,
  invoices,
  clients,
  theme,
  onThemeChange,
  gmailUser,
  hasGmailToken,
  onGoogleSignIn,
  onGoogleSignOut,
  onSaveProfile,
  onImportBackup,
  onResetSampleData,
}: BusinessProfileViewProps) {
  const [form, setForm] = useState<BusinessProfile>(profile);
  const [gmailConnecting, setGmailConnecting] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile(form);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2200);
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      profile,
      clients,
      invoices,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledgerline-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid JSON backup file.');
      }
      onImportBackup({
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : undefined,
        clients: Array.isArray(parsed.clients) ? parsed.clients : undefined,
        profile: parsed.profile && typeof parsed.profile === 'object' ? parsed.profile : undefined,
      });
      if (parsed.profile) {
        setForm({ ...form, ...parsed.profile });
      }
    } catch {
      setImportError('Could not read backup file. Please select a valid Ledgerline JSON export.');
    } finally {
      e.target.value = '';
    }
  };

  const inputBase =
    'w-full rounded-md border border-line bg-input px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15';
  const labelBase = 'block text-xs font-medium text-ink-secondary mb-1';
  const activeThemeOption = THEME_OPTIONS.find((t) => t.value === theme) ?? THEME_OPTIONS[0];

  return (
    <div className="max-w-4xl mx-auto w-full px-3 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5 sm:space-y-6">
      <form
        onSubmit={handleSubmit}
        className="bg-card border border-line rounded-lg overflow-hidden"
      >
        <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-line flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-ink tracking-tight">
              Business Profile & Defaults
            </h1>
            <p className="text-sm text-ink-muted mt-0.5">
              Default sender identity, numbering prefix, tax rate, and payment instructions for new
              invoices.
            </p>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            {savedToast ? (
              <>
                <Check className="w-4 h-4" />
                <span>Saved</span>
              </>
            ) : (
              <span>Save Defaults</span>
            )}
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-7 sm:space-y-8">
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={labelBase}>Business / Studio Name</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputBase}
              />
            </div>

            <div>
              <label className={labelBase}>Your Name</label>
              <input
                type="text"
                value={form.contactName}
                onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                className={inputBase}
              />
            </div>

            <div>
              <label className={labelBase}>Billing Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputBase}
              />
            </div>

            <div>
              <label className={labelBase}>Phone</label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={inputBase}
              />
            </div>

            <div>
              <label className={labelBase}>Tax / EIN / VAT Registration</label>
              <input
                type="text"
                value={form.taxId}
                onChange={(e) => setForm({ ...form, taxId: e.target.value })}
                className={`${inputBase} font-mono`}
              />
            </div>

            <div className="sm:col-span-2">
              <label className={labelBase}>Business Address</label>
              <textarea
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className={inputBase}
              />
            </div>
          </section>

          <hr className="border-line" />

          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelBase}>Invoice Number Prefix</label>
              <input
                type="text"
                value={form.invoicePrefix}
                onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
                placeholder="INV-2026-"
                className={`${inputBase} font-mono`}
              />
            </div>

            <div>
              <label className={labelBase}>Default Currency</label>
              <select
                value={form.defaultCurrency}
                onChange={(e) =>
                  setForm({ ...form, defaultCurrency: e.target.value as CurrencyCode })
                }
                className={inputBase}
              >
                {CURRENCY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className={labelBase}>Tax Label</label>
                <input
                  type="text"
                  value={form.defaultTaxLabel}
                  onChange={(e) => setForm({ ...form, defaultTaxLabel: e.target.value })}
                  className={inputBase}
                />
              </div>
              <div>
                <label className={labelBase}>Default Tax %</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={form.defaultTaxRate}
                  onChange={(e) =>
                    setForm({ ...form, defaultTaxRate: parseFloat(e.target.value) || 0 })
                  }
                  className={`${inputBase} font-mono tabular-nums text-right`}
                />
              </div>
            </div>

            <div className="sm:col-span-3">
              <label className={labelBase}>Default Accent Color</label>
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 pt-1">
                {ACCENT_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => setForm({ ...form, defaultAccentColor: swatch.hex })}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                      form.defaultAccentColor === swatch.hex
                        ? 'border-ink bg-subtle text-ink'
                        : 'border-line bg-card text-ink-secondary hover:border-line-strong'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: swatch.hex }}
                    />
                    <span>{swatch.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-3">
              <label className={labelBase}>Default Payment Instructions</label>
              <textarea
                rows={3}
                value={form.defaultPaymentTerms}
                onChange={(e) => setForm({ ...form, defaultPaymentTerms: e.target.value })}
                className={inputBase}
              />
            </div>

            <div className="sm:col-span-3">
              <label className={labelBase}>Default Client Notes</label>
              <textarea
                rows={2}
                value={form.defaultNotes}
                onChange={(e) => setForm({ ...form, defaultNotes: e.target.value })}
                className={inputBase}
              />
            </div>
          </section>
        </div>
      </form>

      {/* Appearance & Theme */}
      <div className="bg-card border border-line rounded-lg p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-ink">
              Appearance & Theme
            </h2>
            <p className="text-xs text-ink-muted mt-1">
              {activeThemeOption.description} The printable invoice sheet stays white for print
              accuracy.
            </p>
          </div>

          <div className="shrink-0">
            <label htmlFor="settings-theme-select" className="sr-only">
              Workspace Theme
            </label>
            <ThemeSelector
              id="settings-theme-select"
              value={theme}
              onChange={onThemeChange}
            />
          </div>
        </div>
      </div>

      {/* Data Backup & Reset */}
      <div className="bg-card border border-line rounded-lg p-4 sm:p-6">
        <h2 className="font-display text-sm font-semibold text-ink">
          Workspace Data & Backups
        </h2>
        <p className="text-xs text-ink-muted mt-1 mb-4">
          All invoices, clients, and profile settings are saved locally in your browser. Export a
          JSON backup anytime or restore from a previous file.
        </p>

        {importError && (
          <div className="mb-4 px-3 py-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-md">
            {importError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink-secondary bg-card border border-line rounded-md hover:bg-surface-hover transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON Backup</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink-secondary bg-card border border-line rounded-md hover:bg-surface-hover transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Backup</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />

          <div className="sm:ml-auto w-full sm:w-auto">
            {confirmReset ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-ink-secondary">Restore initial sample invoices?</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetSampleData();
                    setConfirmReset(false);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-md hover:bg-red-700"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-1.5 text-xs font-medium text-ink-secondary bg-muted-surface rounded-md hover:bg-surface-hover"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink-secondary hover:text-red-700 dark:hover:text-red-400 border border-line hover:border-red-300 dark:hover:border-red-800 rounded-md transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Sample Data</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Gmail Delivery Connection */}
      <div className="bg-card border border-line rounded-lg p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <Mail className="w-4 h-4 text-brand-ink mt-0.5 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-ink">
                Gmail Invoice Delivery
              </h2>
              <p className="text-xs text-ink-muted mt-1 break-words">
                {hasGmailToken && gmailUser
                  ? `Connected as ${gmailUser.email || 'Google account'}. Marking an invoice as Sent can email the PDF invoice directly to your customer.`
                  : 'Connect your Gmail account to automatically send PDF invoices to customers when you click Sent.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasGmailToken && gmailUser ? (
              <button
                type="button"
                onClick={() => void onGoogleSignOut()}
                className="px-3.5 py-2 text-xs font-medium text-ink-secondary bg-card border border-line rounded-md hover:bg-surface-hover transition-colors"
              >
                Disconnect Gmail
              </button>
            ) : (
              <GoogleSignInButton
                loading={gmailConnecting}
                onClick={async () => {
                  setGmailError(null);
                  setGmailConnecting(true);
                  try {
                    await onGoogleSignIn();
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'Sign in failed.';
                    if (!msg.includes('popup-closed-by-user')) {
                      setGmailError(msg);
                    }
                  } finally {
                    setGmailConnecting(false);
                  }
                }}
              />
            )}
          </div>
        </div>

        {gmailError && (
          <div className="mt-3 px-3 py-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-md">
            {gmailError}
          </div>
        )}
      </div>
    </div>
  );
}
