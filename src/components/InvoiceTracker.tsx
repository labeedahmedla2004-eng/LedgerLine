import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FilePlus2,
  Mail,
  Pencil,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { CurrencyCode, Invoice, InvoiceStatus } from '../types/invoice';
import {
  calculateInvoiceTotals,
  formatCurrency,
  formatDateDisplay,
  getTodayIsoDate,
  isInvoiceOverdue,
} from '../utils/calculations';
import { exportInvoiceToPdf } from '../utils/pdfExport';
import { IssueDateRange, IssueDateRangePicker } from './IssueDateRangePicker';
import { RevenueTrendChart } from './RevenueTrendChart';
import { StatusIndicator } from './StatusIndicator';

interface InvoiceTrackerProps {
  invoices: Invoice[];
  primaryCurrency: CurrencyCode;
  onEditInvoice: (id: string) => void;
  onCreateInvoice: () => void;
  onDuplicateInvoice: (invoice: Invoice) => void;
  onUpdateStatus: (id: string, status: InvoiceStatus) => void;
  onBulkUpdateStatus: (ids: string[], status: InvoiceStatus) => void;
  onRequestSendInvoices: (invoices: Invoice[]) => void;
  onDeleteInvoice: (id: string) => void;
}

type FilterStatus = 'all' | InvoiceStatus;
type SortKey = 'newest' | 'due' | 'amount_desc' | 'number';

export function InvoiceTracker({
  invoices,
  primaryCurrency,
  onEditInvoice,
  onCreateInvoice,
  onDuplicateInvoice,
  onUpdateStatus,
  onBulkUpdateStatus,
  onRequestSendInvoices,
  onDeleteInvoice,
}: InvoiceTrackerProps) {
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateRange, setDateRange] = useState<IssueDateRange>({ from: '', to: '' });
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const today = getTodayIsoDate();

  const summary = useMemo(() => {
    const byStatus: Record<InvoiceStatus, { count: number; byCurrency: Record<string, number> }> = {
      paid: { count: 0, byCurrency: {} },
      sent: { count: 0, byCurrency: {} },
      draft: { count: 0, byCurrency: {} },
    };
    let overdueCount = 0;

    for (const inv of invoices) {
      const { total } = calculateInvoiceTotals(inv);
      const bucket = byStatus[inv.status];
      bucket.count += 1;
      bucket.byCurrency[inv.currency] = (bucket.byCurrency[inv.currency] ?? 0) + total;
      if (isInvoiceOverdue(inv, today)) {
        overdueCount += 1;
      }
    }

    const formatBucketPrimary = (bucket: { byCurrency: Record<string, number> }) => {
      const entries = Object.entries(bucket.byCurrency);
      if (entries.length === 0) return formatCurrency(0, primaryCurrency);
      if (entries.length === 1) {
        const [cur, val] = entries[0];
        return formatCurrency(val, cur as CurrencyCode);
      }
      // Show primary currency first, or largest bucket
      const primaryVal = bucket.byCurrency[primaryCurrency];
      if (primaryVal !== undefined) {
        const others = entries
          .filter(([c]) => c !== primaryCurrency)
          .map(([c, v]) => formatCurrency(v, c as CurrencyCode))
          .join(' + ');
        return `${formatCurrency(primaryVal, primaryCurrency)} (+ ${others})`;
      }
      return entries.map(([c, v]) => formatCurrency(v, c as CurrencyCode)).join(' · ');
    };

    const totalBilledByCurrency: Record<string, number> = {};
    for (const inv of invoices) {
      if (inv.status === 'sent' || inv.status === 'paid') {
        const { total } = calculateInvoiceTotals(inv);
        totalBilledByCurrency[inv.currency] = (totalBilledByCurrency[inv.currency] ?? 0) + total;
      }
    }

    return {
      paidCount: byStatus.paid.count,
      paidText: formatBucketPrimary(byStatus.paid),
      sentCount: byStatus.sent.count,
      sentText: formatBucketPrimary(byStatus.sent),
      draftCount: byStatus.draft.count,
      draftText: formatBucketPrimary(byStatus.draft),
      billedCount: byStatus.paid.count + byStatus.sent.count,
      billedText: formatBucketPrimary({ byCurrency: totalBilledByCurrency }),
      overdueCount,
    };
  }, [invoices, primaryCurrency, today]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/\s+/g, ' ');
    const qNoHash = q.startsWith('#') ? q.slice(1) : q;
    const list = invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (dateRange.from && inv.issueDate < dateRange.from) return false;
      if (dateRange.to && inv.issueDate > dateRange.to) return false;
      if (!q) return true;
      const statusTerms = isInvoiceOverdue(inv, today) ? `${inv.status} overdue` : inv.status;
      const invoiceNum = (inv.invoiceNumber || 'DRAFT').toLowerCase();
      if (qNoHash && invoiceNum.includes(qNoHash)) return true;
      const hay = [
        invoiceNum,
        inv.billTo.name,
        inv.billTo.contactName,
        inv.billTo.email,
        statusTerms,
        ...inv.items.map((i) => i.description),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'due') {
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (sortBy === 'amount_desc') {
        return calculateInvoiceTotals(b).total - calculateInvoiceTotals(a).total;
      }
      if (sortBy === 'number') {
        return b.invoiceNumber.localeCompare(a.invoiceNumber);
      }
      // newest
      return b.issueDate.localeCompare(a.issueDate) || b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [dateRange.from, dateRange.to, invoices, searchQuery, sortBy, statusFilter, today]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'all' ||
    dateRange.from !== '' ||
    dateRange.to !== '';

  const validSelectedIds = useMemo(() => {
    const existingIds = new Set(invoices.map((inv) => inv.id));
    return selectedIds.filter((id) => existingIds.has(id));
  }, [invoices, selectedIds]);

  const selectedSet = useMemo(() => new Set(validSelectedIds), [validSelectedIds]);

  const filteredSelectedCount = useMemo(
    () => filteredInvoices.reduce((acc, inv) => acc + (selectedSet.has(inv.id) ? 1 : 0), 0),
    [filteredInvoices, selectedSet]
  );

  const allFilteredSelected =
    filteredInvoices.length > 0 && filteredSelectedCount === filteredInvoices.length;
  const someFilteredSelected =
    filteredSelectedCount > 0 && filteredSelectedCount < filteredInvoices.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someFilteredSelected;
    }
  }, [someFilteredSelected]);

  const toggleSelectAllVisible = () => {
    const visibleIds = filteredInvoices.map((inv) => inv.id);
    if (allFilteredSelected) {
      const visibleSet = new Set(visibleIds);
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkStatus = (status: InvoiceStatus) => {
    if (validSelectedIds.length === 0) return;
    if (status === 'sent') {
      const targetSet = new Set(validSelectedIds);
      const selected = invoices.filter((inv) => targetSet.has(inv.id));
      setSelectedIds([]);
      onRequestSendInvoices(selected);
      return;
    }
    onBulkUpdateStatus(validSelectedIds, status);
    setSelectedIds([]);
  };

  return (
    <div className="max-w-7xl mx-auto w-full px-3 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5 sm:space-y-6">
      {/* Page Title & Financial Summary Strip */}
      <div className="bg-card border border-line rounded-lg overflow-hidden">
        <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-line flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-ink tracking-tight">
              Invoice Tracker
            </h1>
            <p className="text-sm text-ink-muted mt-0.5">
              Monitor draft estimates, sent receivables, and collected payments.
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto sm:flex-1 sm:max-w-md justify-end">
            <div className="relative flex-1 min-w-[180px]">
              <Search
                className="w-4 h-4 text-ink-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by client, invoice #, or status..."
                aria-label="Global invoice search"
                className="w-full rounded-md border border-line bg-subtle pl-9 pr-8 py-2 text-xs text-ink placeholder:text-ink-faint focus:border-blue-600 focus:bg-input focus:outline-none focus:ring-2 focus:ring-blue-600/15 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-ink-faint hover:text-ink-secondary rounded"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onCreateInvoice}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-4 h-4" aria-hidden="true" />
              <span>New Invoice</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-line">
          <div className="px-4 sm:px-6 py-4 min-w-0">
            <div className="text-xs font-medium text-ink-muted">Collected (Paid)</div>
            <div className="mt-1 font-mono text-lg sm:text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums break-words">
              {summary.paidText}
            </div>
            <div className="mt-1 text-xs text-ink-muted tabular-nums">
              {summary.paidCount} {summary.paidCount === 1 ? 'invoice' : 'invoices'} settled
            </div>
          </div>

          <div className="px-4 sm:px-6 py-4 min-w-0 sm:border-l lg:border-l-0 border-line">
            <div className="text-xs font-medium text-ink-muted">Awaiting Payment (Sent)</div>
            <div className="mt-1 font-mono text-lg sm:text-xl font-semibold text-amber-700 dark:text-amber-400 tabular-nums break-words">
              {summary.sentText}
            </div>
            <div className="mt-1 text-xs text-ink-muted tabular-nums">
              {summary.sentCount} open
              {summary.overdueCount > 0 && (
                <span className="text-red-700 dark:text-red-400 font-medium">
                  {' '}
                  · {summary.overdueCount} overdue
                </span>
              )}
            </div>
          </div>

          <div className="px-4 sm:px-6 py-4 min-w-0">
            <div className="text-xs font-medium text-ink-muted">Draft Pipeline</div>
            <div className="mt-1 font-mono text-lg sm:text-xl font-semibold text-ink-secondary tabular-nums break-words">
              {summary.draftText}
            </div>
            <div className="mt-1 text-xs text-ink-muted tabular-nums">
              {summary.draftCount} {summary.draftCount === 1 ? 'draft' : 'drafts'} in progress
            </div>
          </div>

          <div className="px-4 sm:px-6 py-4 min-w-0 sm:border-l lg:border-l-0 border-line">
            <div className="text-xs font-medium text-ink-muted">Total Billed (Sent + Paid)</div>
            <div className="mt-1 font-mono text-lg sm:text-xl font-semibold text-ink tabular-nums break-words">
              {summary.billedText}
            </div>
            <div className="mt-1 text-xs text-ink-muted tabular-nums">
              {summary.billedCount} issued invoices
            </div>
          </div>
        </div>
      </div>

      {/* 6-Month Revenue Trend Chart */}
      <RevenueTrendChart invoices={invoices} primaryCurrency={primaryCurrency} />

      {/* Filter Bar + High-Density Table */}
      <div className="bg-card border border-line rounded-lg">
        <div className="px-4 sm:px-6 py-3.5 border-b border-line flex flex-wrap items-center justify-between gap-3 rounded-t-lg">
          {/* Segmented Status Filter */}
          <div
            role="tablist"
            aria-label="Filter invoices by status"
            className="inline-flex max-w-full overflow-x-auto items-center p-0.5 bg-muted-surface rounded-md border border-line"
          >
            {(
              [
                { key: 'all', label: 'All', count: invoices.length },
                { key: 'draft', label: 'Draft', count: summary.draftCount },
                { key: 'sent', label: 'Sent', count: summary.sentCount },
                { key: 'paid', label: 'Paid', count: summary.paidCount },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    active
                      ? 'bg-card text-ink shadow-2xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>

          {/* Match count, Issue Date Range & Sort */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto sm:ml-auto">
            {hasActiveFilters && (
              <span className="text-xs text-ink-muted tabular-nums whitespace-nowrap mr-0.5">
                Showing {filteredInvoices.length} of {invoices.length}
              </span>
            )}

            <IssueDateRangePicker value={dateRange} onChange={setDateRange} />

            <select
              aria-label="Sort invoices"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="rounded-md border border-line bg-input px-2.5 py-1.5 text-xs font-medium text-ink-secondary focus:border-blue-600 focus:outline-none"
            >
              <option value="newest">Sort: Issue Date</option>
              <option value="due">Sort: Due Date</option>
              <option value="amount_desc">Sort: Highest Total</option>
              <option value="number">Sort: Invoice #</option>
            </select>
          </div>
        </div>

        {validSelectedIds.length > 0 && (
          <div
            role="region"
            aria-label="Bulk invoice actions"
            className="px-4 sm:px-6 py-2.5 border-b border-brand-border bg-brand-soft flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-ink tabular-nums">
                {validSelectedIds.length}{' '}
                {validSelectedIds.length === 1 ? 'invoice' : 'invoices'} selected
              </span>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-xs font-medium text-brand-ink hover:opacity-80 underline underline-offset-2"
              >
                Clear
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-ink-muted uppercase tracking-wider mr-1">
                Set status:
              </span>
              <button
                type="button"
                onClick={() => handleBulkStatus('paid')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Mark Paid</span>
              </button>
              <button
                type="button"
                onClick={() => handleBulkStatus('sent')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-ink-secondary bg-card border border-line rounded-md hover:bg-surface-hover transition-colors whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>Mark Sent</span>
              </button>
              <button
                type="button"
                onClick={() => handleBulkStatus('draft')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-ink-secondary bg-card border border-line rounded-md hover:bg-surface-hover transition-colors whitespace-nowrap"
              >
                <span>Mark Draft</span>
              </button>
            </div>
          </div>
        )}

        {filteredInvoices.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <p className="text-sm font-medium text-ink">No matching invoices</p>
            <p className="text-xs text-ink-muted mt-1 mb-4">
              {invoices.length === 0
                ? 'Create your first invoice to start tracking drafts, sent bills, and payments.'
                : 'Try clearing your search query, issue date range, or status filter.'}
            </p>
            {invoices.length === 0 ? (
              <button
                type="button"
                onClick={onCreateInvoice}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Create First Invoice</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setSearchQuery('');
                  setDateRange({ from: '', to: '' });
                }}
                className="px-3.5 py-1.5 text-xs font-medium text-ink-secondary border border-line rounded-md hover:bg-surface-hover transition-colors"
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-b-lg">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-subtle text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
                  <th className="py-2.5 pl-4 sm:pl-6 pr-2 w-10">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAllVisible}
                      aria-label="Select all visible invoices"
                      className="h-4 w-4 rounded border-line-strong text-blue-700 focus:ring-2 focus:ring-blue-600/20 focus:ring-offset-0 cursor-pointer align-middle"
                    />
                  </th>
                  <th className="py-2.5 px-4">Invoice #</th>
                  <th className="py-2.5 px-4">Client</th>
                  <th className="py-2.5 px-4">Issued</th>
                  <th className="py-2.5 px-4">Due</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4 sm:px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle text-sm">
                {filteredInvoices.map((inv) => {
                  const totals = calculateInvoiceTotals(inv);
                  const overdue = isInvoiceOverdue(inv, today);
                  const isConfirmingDelete = confirmDeleteId === inv.id;
                  const isSelected = selectedSet.has(inv.id);

                  return (
                    <tr
                      key={inv.id}
                      className={`transition-colors group ${
                        isSelected ? 'bg-brand-soft hover:bg-brand-soft-hover' : 'hover:bg-subtle'
                      }`}
                    >
                      <td className="py-3 pl-4 sm:pl-6 pr-2 whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectOne(inv.id)}
                          aria-label={`Select invoice ${inv.invoiceNumber || 'DRAFT'}`}
                          className="h-4 w-4 rounded border-line-strong text-blue-700 focus:ring-2 focus:ring-blue-600/20 focus:ring-offset-0 cursor-pointer align-middle"
                        />
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onEditInvoice(inv.id)}
                          className="font-mono text-xs font-semibold text-brand-ink hover:underline underline-offset-2 tabular-nums"
                        >
                          {inv.invoiceNumber || 'DRAFT'}
                        </button>
                      </td>

                      <td className="py-3 px-4 min-w-[180px]">
                        <div className="font-medium text-ink text-sm truncate max-w-[260px]">
                          {inv.billTo.name || 'Untitled Client'}
                        </div>
                        {inv.billTo.email && (
                          <div className="text-xs text-ink-muted truncate max-w-[260px]">
                            {inv.billTo.email}
                            {inv.sentAt && (
                              <span className="text-ink-faint">
                                {' '}
                                · Emailed {formatDateDisplay(inv.sentAt.slice(0, 10))}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-xs text-ink-secondary tabular-nums whitespace-nowrap">
                        {formatDateDisplay(inv.issueDate)}
                      </td>

                      <td className="py-3 px-4 text-xs tabular-nums whitespace-nowrap">
                        <span className={overdue ? 'text-red-700 dark:text-red-400 font-semibold' : 'text-ink-secondary'}>
                          {formatDateDisplay(inv.dueDate)}
                        </span>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <StatusIndicator status={inv.status} overdue={overdue} />
                          <select
                            aria-label={`Change status for ${inv.invoiceNumber}`}
                            value={inv.status}
                            onChange={(e) => {
                              const next = e.target.value as InvoiceStatus;
                              if (next === 'sent' && inv.status !== 'sent') {
                                onRequestSendInvoices([inv]);
                                return;
                              }
                              onUpdateStatus(inv.id, next);
                            }}
                            className="rounded border border-line bg-input px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary hover:border-line-strong focus:border-blue-600 focus:outline-none"
                          >
                            <option value="draft">Draft</option>
                            <option value="sent">Sent</option>
                            <option value="paid">Paid</option>
                          </select>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono text-sm font-semibold text-ink tabular-nums whitespace-nowrap">
                        {formatCurrency(totals.total, inv.currency)}
                      </td>

                      <td className="py-3 px-4 sm:px-6 text-right whitespace-nowrap">
                        {isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteInvoice(inv.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 text-xs font-semibold text-white bg-red-600 rounded hover:bg-red-700 transition-colors"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-xs font-medium text-ink-secondary bg-muted-surface rounded hover:bg-surface-hover transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onRequestSendInvoices([inv])}
                              title={inv.sentAt ? 'Resend invoice via Gmail' : 'Send invoice via Gmail'}
                              className="p-1.5 text-ink-muted hover:text-brand-ink rounded hover:bg-brand-soft transition-colors"
                            >
                              <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="sr-only">Send via Gmail</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditInvoice(inv.id)}
                              title="Edit & preview"
                              className="p-1.5 text-ink-muted hover:text-brand-ink rounded hover:bg-brand-soft transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="sr-only">Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => exportInvoiceToPdf(inv)}
                              title="Download PDF"
                              className="p-1.5 text-ink-muted hover:text-ink rounded hover:bg-surface-hover transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="sr-only">Download PDF</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateInvoice(inv)}
                              title="Duplicate invoice"
                              className="p-1.5 text-ink-muted hover:text-ink rounded hover:bg-surface-hover transition-colors"
                            >
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="sr-only">Duplicate</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(inv.id)}
                              title="Delete invoice"
                              className="p-1.5 text-ink-faint hover:text-red-600 dark:hover:text-red-400 rounded hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="sr-only">Delete</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
