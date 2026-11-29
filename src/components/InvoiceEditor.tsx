import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  List,
  Mail,
  Plus,
  Printer,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  BusinessProfile,
  ClientRecord,
  CurrencyCode,
  DiscountType,
  Invoice,
  InvoiceStatus,
  LineItem,
} from '../types/invoice';
import {
  ACCENT_SWATCHES,
  CURRENCY_OPTIONS,
  addDaysToIsoDate,
  calculateInvoiceTotals,
  calculateLineTotal,
  formatCurrency,
  generateId,
  getTodayIsoDate,
} from '../utils/calculations';
import { exportInvoiceToPdf } from '../utils/pdfExport';
import { AudioTranscribeButton } from './AudioTranscribeButton';
import { InvoicePreview } from './InvoicePreview';
import { PlaceAddressAutocomplete } from './PlaceAddressAutocomplete';

interface InvoiceEditorProps {
  invoice: Invoice;
  allInvoices: Invoice[];
  clients: ClientRecord[];
  businessProfile: BusinessProfile;
  mapsEnabled?: boolean;
  onChange: (updated: Invoice) => void;
  onSelectInvoice: (id: string) => void;
  onDuplicateInvoice: (invoice: Invoice) => void;
  onSaveClient: (client: Omit<ClientRecord, 'id'>) => void;
  onSaveProfileFromInvoice: (from: Invoice['from']) => void;
  onOpenTracker: () => void;
  onRequestSendInvoice: (invoice: Invoice) => void;
}

export function InvoiceEditor({
  invoice,
  allInvoices,
  clients,
  businessProfile,
  mapsEnabled = false,
  onChange,
  onSelectInvoice,
  onDuplicateInvoice,
  onSaveClient,
  onSaveProfileFromInvoice,
  onOpenTracker,
  onRequestSendInvoice,
}: InvoiceEditorProps) {
  const [fromExpanded, setFromExpanded] = useState(false);
  const [zoomMode, setZoomMode] = useState<'fit' | 'actual'>('fit');
  const [mobileTab, setMobileTab] = useState<'edit' | 'preview'>('edit');
  const [fitScale, setFitScale] = useState(0.75);
  const [clientSavedToast, setClientSavedToast] = useState(false);
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const previewContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;

    const updateScale = () => {
      const gutter = window.innerWidth < 640 ? 24 : 48;
      const available = el.clientWidth - gutter;
      if (available > 0) {
        const nextScale = Math.min(1, Math.max(0.25, available / 794));
        setFitScale(Number(nextScale.toFixed(3)));
      }
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, [mobileTab]);

  const totals = calculateInvoiceTotals(invoice);

  const patchInvoice = (partial: Partial<Invoice>) => {
    onChange({
      ...invoice,
      ...partial,
      updatedAt: new Date().toISOString(),
    });
  };

  const patchBillTo = (partial: Partial<Invoice['billTo']>) => {
    patchInvoice({
      billTo: { ...invoice.billTo, ...partial },
    });
  };

  const patchFrom = (partial: Partial<Invoice['from']>) => {
    patchInvoice({
      from: { ...invoice.from, ...partial },
    });
  };

  const handleStatusChange = (nextStatus: InvoiceStatus) => {
    if (nextStatus === 'sent' && invoice.status !== 'sent') {
      onRequestSendInvoice(invoice);
      return;
    }
    const updates: Partial<Invoice> = { status: nextStatus };
    if (nextStatus === 'paid' && !invoice.paidDate) {
      updates.paidDate = getTodayIsoDate();
    }
    patchInvoice(updates);
  };

  const handleSelectSavedClient = (clientId: string) => {
    const found = clients.find((c) => c.id === clientId);
    if (!found) return;
    patchInvoice({
      billTo: {
        name: found.name,
        contactName: found.contactName,
        email: found.email,
        phone: found.phone,
        address: found.address,
        taxId: found.taxId,
      },
    });
  };

  const handleSaveCurrentClient = () => {
    if (!invoice.billTo.name.trim()) return;
    onSaveClient({
      name: invoice.billTo.name.trim(),
      contactName: invoice.billTo.contactName.trim(),
      email: invoice.billTo.email.trim(),
      phone: invoice.billTo.phone.trim(),
      address: invoice.billTo.address.trim(),
      taxId: invoice.billTo.taxId.trim(),
      notes: '',
    });
    setClientSavedToast(true);
    setTimeout(() => setClientSavedToast(false), 2000);
  };

  const handleAddLineItem = () => {
    const newItem: LineItem = {
      id: generateId('li'),
      description: '',
      details: '',
      quantity: 1,
      unit: 'hrs',
      rate: 0,
    };
    patchInvoice({ items: [...invoice.items, newItem] });
  };

  const handleUpdateLineItem = (id: string, partial: Partial<LineItem>) => {
    patchInvoice({
      items: invoice.items.map((item) => (item.id === id ? { ...item, ...partial } : item)),
    });
  };

  const handleDuplicateLineItem = (index: number) => {
    const source = invoice.items[index];
    if (!source) return;
    const copy: LineItem = { ...source, id: generateId('li') };
    const next = [...invoice.items];
    next.splice(index + 1, 0, copy);
    patchInvoice({ items: next });
  };

  const handleMoveLineItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= invoice.items.length) return;
    const next = [...invoice.items];
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed);
    patchInvoice({ items: next });
  };

  const handleRemoveLineItem = (id: string) => {
    patchInvoice({
      items: invoice.items.filter((item) => item.id !== id),
    });
  };

  const matchedClient = clients.find(
    (c) => c.name.trim().toLowerCase() === invoice.billTo.name.trim().toLowerCase()
  );

  const inputBase =
    'w-full rounded-md border border-line bg-input px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 transition-colors';
  const labelBase = 'block text-xs font-medium text-ink-secondary mb-1';

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Workspace Action Bar */}
      <div className="no-print bg-card border-b border-line px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3 w-full sm:w-auto min-w-0">
          <button
            type="button"
            onClick={onOpenTracker}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink py-1.5 px-2.5 rounded-md border border-line hover:border-line-strong bg-card transition-colors whitespace-nowrap shrink-0"
          >
            <List className="w-3.5 h-3.5" aria-hidden="true" />
            <span>All Invoices ({allInvoices.length})</span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-1 sm:flex-initial min-w-0">
            <label htmlFor="invoice-switcher" className="sr-only">
              Switch Invoice
            </label>
            <select
              id="invoice-switcher"
              value={invoice.id}
              onChange={(e) => onSelectInvoice(e.target.value)}
              className="flex-1 sm:flex-initial min-w-0 w-full sm:w-auto rounded-md border border-line bg-subtle px-2.5 py-1.5 text-xs font-medium text-ink focus:border-blue-600 focus:outline-none sm:max-w-[240px] truncate"
            >
              {allInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} — {inv.billTo.name || 'Untitled Client'} (
                  {inv.status.charAt(0).toUpperCase() + inv.status.slice(1)})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => onDuplicateInvoice(invoice)}
              title="Duplicate this invoice"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink py-1.5 px-2 sm:px-2.5 rounded-md hover:bg-surface-hover transition-colors whitespace-nowrap shrink-0"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Duplicate</span>
            </button>
          </div>
        </div>

        {/* Right controls: Status segmented control + Print + Export PDF */}
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap w-full sm:w-auto">
          <div
            role="group"
            aria-label="Invoice status"
            className="inline-flex items-center p-0.5 bg-muted-surface rounded-md border border-line"
          >
            {(['draft', 'sent', 'paid'] as InvoiceStatus[]).map((st) => {
              const active = invoice.status === st;
              const activeClass =
                st === 'paid'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : st === 'sent'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'bg-card text-ink shadow-xs';
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => handleStatusChange(st)}
                  className={`px-2.5 sm:px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    active ? activeClass : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {st.charAt(0).toUpperCase() + st.slice(1)}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onRequestSendInvoice(invoice)}
            title="Email PDF invoice to customer via Gmail"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-ink-secondary bg-card border border-line rounded-md hover:bg-surface-hover hover:border-line-strong transition-colors whitespace-nowrap shrink-0"
          >
            <Mail className="w-3.5 h-3.5 text-brand-ink" aria-hidden="true" />
            <span>{invoice.sentAt ? 'Resend' : 'Send Email'}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-ink-secondary bg-card border border-line rounded-md hover:bg-surface-hover hover:border-line-strong transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Print</span>
          </button>

          <button
            type="button"
            onClick={() => exportInvoiceToPdf(invoice)}
            className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Mobile Edit/Preview Tab Switcher */}
      <div className="no-print lg:hidden bg-card border-b border-line px-3 sm:px-4 py-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMobileTab('edit')}
          className={`flex-1 min-w-0 py-2 px-2 text-xs font-semibold rounded-md transition-colors truncate ${
            mobileTab === 'edit'
              ? 'bg-inverted text-inverted-ink'
              : 'bg-muted-surface text-ink-secondary hover:text-ink'
          }`}
        >
          Edit Details
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('preview')}
          className={`flex-1 min-w-0 py-2 px-2 text-xs font-semibold rounded-md transition-colors truncate ${
            mobileTab === 'preview'
              ? 'bg-inverted text-inverted-ink'
              : 'bg-muted-surface text-ink-secondary hover:text-ink'
          }`}
        >
          Preview ({formatCurrency(totals.total, invoice.currency)})
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Left: Structured Invoice Form */}
        <div
          className={`no-print w-full lg:w-[48%] xl:w-[46%] bg-card lg:border-r border-line lg:overflow-y-auto studio-scroll ${
            mobileTab === 'edit' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="p-4 sm:p-8 space-y-7 sm:space-y-8 max-w-2xl mx-auto">
            {/* Section 1: Invoice Metadata */}
            <section>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="font-display text-sm font-semibold text-ink">
                  Invoice Details
                </h2>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-ink-muted">Accent</span>
                  <div className="flex items-center gap-1.5">
                    {ACCENT_SWATCHES.map((swatch) => (
                      <button
                        key={swatch.hex}
                        type="button"
                        title={swatch.name}
                        aria-label={`Set accent color to ${swatch.name}`}
                        onClick={() => patchInvoice({ accentColor: swatch.hex })}
                        className={`w-4 h-4 rounded-full transition-transform ${
                          invoice.accentColor === swatch.hex
                            ? 'ring-2 ring-offset-2 ring-offset-card ring-ink scale-110'
                            : 'hover:scale-110'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="inv-number" className={labelBase}>
                    Invoice Number
                  </label>
                  <input
                    id="inv-number"
                    type="text"
                    value={invoice.invoiceNumber}
                    onChange={(e) => patchInvoice({ invoiceNumber: e.target.value })}
                    placeholder="INV-2026-001"
                    className={`${inputBase} font-mono`}
                  />
                </div>

                <div>
                  <label htmlFor="inv-currency" className={labelBase}>
                    Currency
                  </label>
                  <select
                    id="inv-currency"
                    value={invoice.currency}
                    onChange={(e) => patchInvoice({ currency: e.target.value as CurrencyCode })}
                    className={inputBase}
                  >
                    {CURRENCY_OPTIONS.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="inv-issue-date" className={labelBase}>
                    Issue Date
                  </label>
                  <input
                    id="inv-issue-date"
                    type="date"
                    value={invoice.issueDate}
                    onChange={(e) => patchInvoice({ issueDate: e.target.value })}
                    className={`${inputBase} tabular-nums`}
                  />
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                    <label htmlFor="inv-due-date" className="text-xs font-medium text-ink-secondary">
                      Due Date
                    </label>
                    <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                      <button
                        type="button"
                        onClick={() => patchInvoice({ dueDate: invoice.issueDate })}
                        className="hover:text-brand-ink transition-colors"
                      >
                        Receipt
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() =>
                          patchInvoice({ dueDate: addDaysToIsoDate(invoice.issueDate, 14) })
                        }
                        className="hover:text-brand-ink transition-colors"
                      >
                        Net 14
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() =>
                          patchInvoice({ dueDate: addDaysToIsoDate(invoice.issueDate, 30) })
                        }
                        className="hover:text-brand-ink transition-colors"
                      >
                        Net 30
                      </button>
                    </div>
                  </div>
                  <input
                    id="inv-due-date"
                    type="date"
                    value={invoice.dueDate}
                    onChange={(e) => patchInvoice({ dueDate: e.target.value })}
                    className={`${inputBase} tabular-nums`}
                  />
                </div>

                {invoice.status === 'paid' && (
                  <div className="sm:col-span-2">
                    <label htmlFor="inv-paid-date" className={labelBase}>
                      Payment Received Date
                    </label>
                    <input
                      id="inv-paid-date"
                      type="date"
                      value={invoice.paidDate ?? ''}
                      onChange={(e) => patchInvoice({ paidDate: e.target.value })}
                      className={`${inputBase} tabular-nums max-w-xs`}
                    />
                  </div>
                )}
              </div>

              <label className="mt-4 inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={invoice.showStatusStamp}
                  onChange={(e) => patchInvoice({ showStatusStamp: e.target.checked })}
                  className="rounded border-line-strong text-blue-700 focus:ring-blue-600"
                />
                <span>Show status stamp ({invoice.status.toUpperCase()}) on preview & PDF</span>
              </label>
            </section>

            <hr className="border-line" />

            {/* Section 2: Client Details */}
            <section>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="font-display text-sm font-semibold text-ink">
                  Client Details (Bill To)
                </h2>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  {clients.length > 0 && (
                    <select
                      aria-label="Load saved client"
                      value={matchedClient?.id ?? ''}
                      onChange={(e) => handleSelectSavedClient(e.target.value)}
                      className="rounded-md border border-line bg-subtle px-2.5 py-1 text-xs font-medium text-ink-secondary focus:border-blue-600 focus:outline-none max-w-full sm:max-w-[190px] min-w-0 flex-1 sm:flex-initial"
                    >
                      <option value="">Fill from saved client...</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {invoice.billTo.name.trim() && (
                    <button
                      type="button"
                      onClick={handleSaveCurrentClient}
                      className="inline-flex items-center gap-1 text-xs font-medium text-brand-ink hover:opacity-80 px-2 py-1 rounded hover:bg-brand-soft transition-colors whitespace-nowrap"
                    >
                      {clientSavedToast ? (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Saved</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{matchedClient ? 'Update Client' : 'Save Client'}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="client-name" className={labelBase}>
                    Client or Company Name
                  </label>
                  <input
                    id="client-name"
                    type="text"
                    value={invoice.billTo.name}
                    onChange={(e) => patchBillTo({ name: e.target.value })}
                    placeholder="Acme Studio LLC"
                    className={inputBase}
                  />
                </div>

                <div>
                  <label htmlFor="client-contact" className={labelBase}>
                    Contact Person
                  </label>
                  <input
                    id="client-contact"
                    type="text"
                    value={invoice.billTo.contactName}
                    onChange={(e) => patchBillTo({ contactName: e.target.value })}
                    placeholder="Alex Morgan"
                    className={inputBase}
                  />
                </div>

                <div>
                  <label htmlFor="client-email" className={labelBase}>
                    Billing Email
                  </label>
                  <input
                    id="client-email"
                    type="email"
                    value={invoice.billTo.email}
                    onChange={(e) => patchBillTo({ email: e.target.value })}
                    placeholder="accounts@client.com"
                    className={inputBase}
                  />
                </div>

                <div>
                  <label htmlFor="client-phone" className={labelBase}>
                    Phone (Optional)
                  </label>
                  <input
                    id="client-phone"
                    type="tel"
                    value={invoice.billTo.phone}
                    onChange={(e) => patchBillTo({ phone: e.target.value })}
                    placeholder="+1 (555) 012-3456"
                    className={inputBase}
                  />
                </div>

                <div>
                  <label htmlFor="client-tax" className={labelBase}>
                    Client Tax / VAT ID (Optional)
                  </label>
                  <input
                    id="client-tax"
                    type="text"
                    value={invoice.billTo.taxId}
                    onChange={(e) => patchBillTo({ taxId: e.target.value })}
                    placeholder="EIN / VAT ID"
                    className={`${inputBase} font-mono`}
                  />
                </div>

                <div className="sm:col-span-2 space-y-2">
                  <label htmlFor="client-address" className={labelBase}>
                    Billing Address
                  </label>
                  {mapsEnabled && (
                    <PlaceAddressAutocomplete
                      placeholder="Lookup verified address with Google Places..."
                      onPlaceSelect={(place) =>
                        patchBillTo({
                          address: place.formattedAddress,
                          location: place.location,
                          name: invoice.billTo.name.trim() ? invoice.billTo.name : place.displayName,
                        })
                      }
                    />
                  )}
                  <textarea
                    id="client-address"
                    rows={2}
                    value={invoice.billTo.address}
                    onChange={(e) => patchBillTo({ address: e.target.value })}
                    placeholder="Street address, suite, city, state/postal code"
                    className={inputBase}
                  />
                </div>
              </div>
            </section>

            <hr className="border-line" />

            {/* Section 3: Line Items */}
            <section>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="font-display text-sm font-semibold text-ink">
                  Line Items ({invoice.items.length})
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <AudioTranscribeButton
                    compact
                    label="Dictate Item"
                    prompt="Transcribe this voice memo describing a freelance deliverable or line item."
                    onTranscribed={(transcript) => {
                      const newItem: LineItem = {
                        id: generateId('li'),
                        description: transcript,
                        details: '',
                        quantity: 1,
                        unit: 'hrs',
                        rate: 0,
                      };
                      patchInvoice({ items: [...invoice.items, newItem] });
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleAddLineItem}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-ink px-2.5 py-1.5 rounded-md border border-brand-border bg-brand-soft hover:bg-brand-soft-hover transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add Line Item</span>
                  </button>
                </div>
              </div>

              {invoice.items.length === 0 ? (
                <div className="border border-dashed border-line-strong rounded-md py-8 px-4 text-center">
                  <p className="text-sm text-ink-muted mb-3">
                    No billable items on this invoice yet.
                  </p>
                  <button
                    type="button"
                    onClick={handleAddLineItem}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add First Item</span>
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-line border-y border-line">
                  {invoice.items.map((item, idx) => {
                    const lineTotal = calculateLineTotal(
                      item.quantity,
                      item.rate,
                      invoice.currency
                    );
                    return (
                      <div key={item.id} className="py-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <label htmlFor={`item-desc-${item.id}`} className="sr-only">
                              Item description
                            </label>
                            <input
                              id={`item-desc-${item.id}`}
                              type="text"
                              value={item.description}
                              onChange={(e) =>
                                handleUpdateLineItem(item.id, { description: e.target.value })
                              }
                              placeholder="Service or deliverable name"
                              className={`${inputBase} font-medium`}
                            />
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0 pt-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveLineItem(idx, -1)}
                              title="Move up"
                              aria-label="Move line item up"
                              className="p-1.5 text-ink-faint hover:text-ink-secondary disabled:opacity-30 rounded hover:bg-surface-hover transition-colors"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === invoice.items.length - 1}
                              onClick={() => handleMoveLineItem(idx, 1)}
                              title="Move down"
                              aria-label="Move line item down"
                              className="p-1.5 text-ink-faint hover:text-ink-secondary disabled:opacity-30 rounded hover:bg-surface-hover transition-colors"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateLineItem(idx)}
                              title="Duplicate row"
                              aria-label="Duplicate line item"
                              className="p-1.5 text-ink-faint hover:text-ink-secondary rounded hover:bg-surface-hover transition-colors"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveLineItem(item.id)}
                              title="Remove item"
                              aria-label="Remove line item"
                              className="p-1.5 text-ink-faint hover:text-red-600 dark:hover:text-red-400 rounded hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div>
                          <label htmlFor={`item-details-${item.id}`} className="sr-only">
                            Item details
                          </label>
                          <input
                            id={`item-details-${item.id}`}
                            type="text"
                            value={item.details}
                            onChange={(e) =>
                              handleUpdateLineItem(item.id, { details: e.target.value })
                            }
                            placeholder="Optional scope note or deliverable breakdown"
                            className="w-full rounded-md border border-line bg-subtle px-3 py-1.5 text-xs text-ink-secondary placeholder:text-ink-faint focus:border-blue-600 focus:bg-input focus:outline-none transition-colors"
                          />
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5 items-end">
                          <div className="col-span-1 sm:col-span-3 min-w-0">
                            <label htmlFor={`item-qty-${item.id}`} className={labelBase}>
                              Qty
                            </label>
                            <input
                              id={`item-qty-${item.id}`}
                              type="number"
                              min="0"
                              step="0.25"
                              value={item.quantity}
                              onChange={(e) =>
                                handleUpdateLineItem(item.id, {
                                  quantity: parseFloat(e.target.value) || 0,
                                })
                              }
                              className={`${inputBase} font-mono tabular-nums text-right`}
                            />
                          </div>

                          <div className="col-span-1 sm:col-span-3 min-w-0">
                            <label htmlFor={`item-unit-${item.id}`} className={labelBase}>
                              Unit
                            </label>
                            <input
                              id={`item-unit-${item.id}`}
                              type="text"
                              value={item.unit}
                              onChange={(e) =>
                                handleUpdateLineItem(item.id, { unit: e.target.value })
                              }
                              placeholder="hrs"
                              className={inputBase}
                            />
                          </div>

                          <div className="col-span-1 sm:col-span-3 min-w-0">
                            <label htmlFor={`item-rate-${item.id}`} className={labelBase}>
                              Rate
                            </label>
                            <input
                              id={`item-rate-${item.id}`}
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.rate}
                              onChange={(e) =>
                                handleUpdateLineItem(item.id, {
                                  rate: parseFloat(e.target.value) || 0,
                                })
                              }
                              className={`${inputBase} font-mono tabular-nums text-right`}
                            />
                          </div>

                          <div className="col-span-1 sm:col-span-3 text-right pb-2 min-w-0">
                            <div className="text-[11px] text-ink-faint mb-0.5">Amount</div>
                            <div className="font-mono text-sm font-semibold text-ink tabular-nums truncate">
                              {formatCurrency(lineTotal, invoice.currency)}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 4: Discount & Tax */}
            <section>
              <h2 className="font-display text-sm font-semibold text-ink mb-4">
                Discounts & Tax
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                    <label htmlFor="inv-discount" className="text-xs font-medium text-ink-secondary">
                      Discount
                    </label>
                    <div className="inline-flex rounded border border-line bg-muted-surface p-0.5 text-[11px]">
                      {(['percentage', 'fixed'] as DiscountType[]).map((dt) => (
                        <button
                          key={dt}
                          type="button"
                          onClick={() => patchInvoice({ discountType: dt })}
                          className={`px-2 py-0.5 rounded font-medium transition-colors ${
                            invoice.discountType === dt
                              ? 'bg-card text-ink shadow-2xs'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {dt === 'percentage' ? '%' : invoice.currency}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    id="inv-discount"
                    type="number"
                    min="0"
                    step="0.5"
                    max={invoice.discountType === 'percentage' ? 100 : undefined}
                    value={invoice.discountValue}
                    onChange={(e) =>
                      patchInvoice({ discountValue: parseFloat(e.target.value) || 0 })
                    }
                    className={`${inputBase} font-mono tabular-nums text-right`}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="inv-tax-label" className={labelBase}>
                      Tax Label
                    </label>
                    <input
                      id="inv-tax-label"
                      type="text"
                      value={invoice.taxLabel}
                      onChange={(e) => patchInvoice({ taxLabel: e.target.value })}
                      placeholder="Tax / VAT"
                      className={inputBase}
                    />
                  </div>
                  <div>
                    <label htmlFor="inv-tax-rate" className={labelBase}>
                      Tax Rate (%)
                    </label>
                    <input
                      id="inv-tax-rate"
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={invoice.taxRate}
                      onChange={(e) => patchInvoice({ taxRate: parseFloat(e.target.value) || 0 })}
                      className={`${inputBase} font-mono tabular-nums text-right`}
                    />
                  </div>
                </div>
              </div>

              {/* Quick Totals Strip */}
              <div className="mt-4 bg-subtle border border-line rounded-md px-4 py-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="min-w-0">
                  <div className="text-ink-muted">Subtotal</div>
                  <div className="font-mono font-medium text-ink tabular-nums mt-0.5 break-words">
                    {formatCurrency(totals.subtotal, invoice.currency)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-ink-muted">Discount</div>
                  <div className="font-mono font-medium text-ink-secondary tabular-nums mt-0.5 break-words">
                    -{formatCurrency(totals.discountAmount, invoice.currency)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-ink-muted">
                    {invoice.taxLabel || 'Tax'} ({invoice.taxRate}%)
                  </div>
                  <div className="font-mono font-medium text-ink tabular-nums mt-0.5 break-words">
                    {formatCurrency(totals.taxAmount, invoice.currency)}
                  </div>
                </div>
                <div className="min-w-0 sm:text-right">
                  <div className="text-ink-muted">Total Due</div>
                  <div className="font-mono font-bold text-brand-ink tabular-nums mt-0.5 break-words">
                    {formatCurrency(totals.total, invoice.currency)}
                  </div>
                </div>
              </div>
            </section>

            <hr className="border-line" />

            {/* Section 5: Notes & Payment Instructions */}
            <section className="space-y-4">
              <h2 className="font-display text-sm font-semibold text-ink">
                Payment Terms & Notes
              </h2>

              <div>
                <label htmlFor="inv-payment-terms" className={labelBase}>
                  Payment Instructions
                </label>
                <textarea
                  id="inv-payment-terms"
                  rows={3}
                  value={invoice.paymentTerms}
                  onChange={(e) => patchInvoice({ paymentTerms: e.target.value })}
                  placeholder="Bank routing, ACH details, PayPal/Stripe link, or check instructions"
                  className={inputBase}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="inv-notes" className="text-xs font-medium text-ink-secondary">
                    Client Notes
                  </label>
                  <AudioTranscribeButton
                    compact
                    label="Dictate Note"
                    onTranscribed={(transcript) =>
                      patchInvoice({
                        notes: invoice.notes ? `${invoice.notes}\n${transcript}` : transcript,
                      })
                    }
                  />
                </div>
                <textarea
                  id="inv-notes"
                  rows={2}
                  value={invoice.notes}
                  onChange={(e) => patchInvoice({ notes: e.target.value })}
                  placeholder="Thank you for your business or project reference notes"
                  className={inputBase}
                />
              </div>
            </section>

            <hr className="border-line" />

            {/* Section 6: Sender / Business Details (Collapsible) */}
            <section>
              <button
                type="button"
                onClick={() => setFromExpanded((v) => !v)}
                className="w-full flex items-center justify-between py-1 text-left group"
              >
                <div>
                  <h2 className="font-display text-sm font-semibold text-ink group-hover:text-brand-ink transition-colors">
                    Your Business Details (From)
                  </h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {invoice.from.name || 'Not configured'} · {invoice.from.email || 'No email'}
                  </p>
                </div>
                {fromExpanded ? (
                  <ChevronDown className="w-4 h-4 text-ink-faint" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-ink-faint" />
                )}
              </button>

              {fromExpanded && (
                <div className="mt-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line-subtle">
                    <button
                      type="button"
                      onClick={() =>
                        patchInvoice({
                          from: {
                            name: businessProfile.name,
                            contactName: businessProfile.contactName,
                            email: businessProfile.email,
                            phone: businessProfile.phone,
                            address: businessProfile.address,
                            taxId: businessProfile.taxId,
                          },
                        })
                      }
                      className="text-xs font-medium text-ink-secondary hover:text-ink underline underline-offset-2"
                    >
                      Reset to Default Profile
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSaveProfileFromInvoice(invoice.from);
                        setProfileSavedToast(true);
                        setTimeout(() => setProfileSavedToast(false), 2000);
                      }}
                      className="text-xs font-medium text-brand-ink hover:opacity-80 inline-flex items-center gap-1"
                    >
                      {profileSavedToast && <Check className="w-3.5 h-3.5" />}
                      <span>
                        {profileSavedToast ? 'Saved as Default' : 'Save as Default Profile'}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label htmlFor="from-name" className={labelBase}>
                        Studio / Business Name
                      </label>
                      <input
                        id="from-name"
                        type="text"
                        value={invoice.from.name}
                        onChange={(e) => patchFrom({ name: e.target.value })}
                        className={inputBase}
                      />
                    </div>
                    <div>
                      <label htmlFor="from-contact" className={labelBase}>
                        Your Name
                      </label>
                      <input
                        id="from-contact"
                        type="text"
                        value={invoice.from.contactName}
                        onChange={(e) => patchFrom({ contactName: e.target.value })}
                        className={inputBase}
                      />
                    </div>
                    <div>
                      <label htmlFor="from-email" className={labelBase}>
                        Email
                      </label>
                      <input
                        id="from-email"
                        type="email"
                        value={invoice.from.email}
                        onChange={(e) => patchFrom({ email: e.target.value })}
                        className={inputBase}
                      />
                    </div>
                    <div>
                      <label htmlFor="from-phone" className={labelBase}>
                        Phone
                      </label>
                      <input
                        id="from-phone"
                        type="tel"
                        value={invoice.from.phone}
                        onChange={(e) => patchFrom({ phone: e.target.value })}
                        className={inputBase}
                      />
                    </div>
                    <div>
                      <label htmlFor="from-tax" className={labelBase}>
                        Tax ID / EIN / VAT
                      </label>
                      <input
                        id="from-tax"
                        type="text"
                        value={invoice.from.taxId}
                        onChange={(e) => patchFrom({ taxId: e.target.value })}
                        className={`${inputBase} font-mono`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="from-address" className={labelBase}>
                        Business Address
                      </label>
                      <textarea
                        id="from-address"
                        rows={2}
                        value={invoice.from.address}
                        onChange={(e) => patchFrom({ address: e.target.value })}
                        className={inputBase}
                      />
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>

        {/* Right: Live Print-Ready Preview Canvas (Desk is themed; paper sheet stays crisp white) */}
        <div
          ref={previewContainerRef}
          className={`print-only-root w-full lg:w-[52%] xl:w-[54%] bg-desk lg:overflow-y-auto studio-scroll ${
            mobileTab === 'preview' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="no-print sticky top-0 z-10 bg-desk-bar backdrop-blur-xs border-b border-line-strong px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span className="font-medium text-ink-secondary">
              <span className="hidden sm:inline">Live Print Preview · </span>A4 Sheet
            </span>
            <div className="inline-flex items-center p-0.5 bg-card border border-line rounded-md shrink-0">
              <button
                type="button"
                onClick={() => setZoomMode('fit')}
                className={`px-2 sm:px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  zoomMode === 'fit'
                    ? 'bg-inverted text-inverted-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Fit Width ({Math.round(fitScale * 100)}%)
              </button>
              <button
                type="button"
                onClick={() => setZoomMode('actual')}
                className={`px-2 sm:px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  zoomMode === 'actual'
                    ? 'bg-inverted text-inverted-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                100%
              </button>
            </div>
          </div>

          <div className="p-3 sm:p-6 overflow-x-auto">
            <InvoicePreview invoice={invoice} scale={zoomMode === 'fit' ? fitScale : 1} />
          </div>
        </div>
      </div>
    </div>
  );
}
