import { Invoice } from '../types/invoice';
import {
  calculateInvoiceTotals,
  calculateLineTotal,
  formatCurrency,
  formatDateDisplay,
} from '../utils/calculations';

interface InvoicePreviewProps {
  invoice: Invoice;
  scale?: number;
}

export function InvoicePreview({ invoice, scale = 1 }: InvoicePreviewProps) {
  const totals = calculateInvoiceTotals(invoice);
  const accent = invoice.accentColor || '#1D4ED8';

  const stampStyles: Record<Invoice['status'], { label: string; color: string; border: string }> = {
    paid: { label: 'PAID', color: '#15803D', border: '#15803D' },
    sent: { label: 'SENT', color: '#B45309', border: '#B45309' },
    draft: { label: 'DRAFT', color: '#64748B', border: '#94A3B8' },
  };
  const stamp = stampStyles[invoice.status];

  const scaledWidth = scale !== 1 ? Math.round(794 * scale) : undefined;

  return (
    <div
      className="print-sheet-wrapper mx-auto"
      style={scaledWidth ? { width: `${scaledWidth}px` } : undefined}
    >
      <div
        className={`print-sheet bg-white text-slate-900 border border-slate-200/90 shadow-[0_8px_30px_rgb(15,23,42,0.06)] transition-transform duration-150 ${
          scale !== 1 ? 'origin-top-left' : 'mx-auto origin-top'
        }`}
        style={{
          width: '794px',
          minHeight: '1123px',
          transform: scale !== 1 ? `scale(${scale})` : undefined,
          marginBottom: scale !== 1 ? `${(scale - 1) * 1123}px` : undefined,
        }}
      >
      {/* Top hairline accent rule */}
      <div className="h-1.5 w-full" style={{ backgroundColor: accent }} />

      <div className="px-12 py-11 flex flex-col justify-between min-h-[1115px]">
        <div>
          {/* Header Row: Sender Details + Invoice Title */}
          <div className="flex items-start justify-between gap-8 pb-8 border-b border-slate-200">
            <div className="min-w-0 max-w-[340px]">
              <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 break-words">
                {invoice.from.name || 'Your Business Name'}
              </h2>
              <div className="mt-2 space-y-0.5 text-[13px] leading-relaxed text-slate-600">
                {invoice.from.contactName && (
                  <p className="font-medium text-slate-700">{invoice.from.contactName}</p>
                )}
                {invoice.from.address && (
                  <p className="whitespace-pre-line">{invoice.from.address}</p>
                )}
                {invoice.from.email && <p>{invoice.from.email}</p>}
                {invoice.from.phone && <p className="tabular-nums">{invoice.from.phone}</p>}
                {invoice.from.taxId && (
                  <p className="font-mono text-xs text-slate-500 pt-0.5">{invoice.from.taxId}</p>
                )}
              </div>
            </div>

            <div className="text-right shrink-0">
              <div className="font-display text-[32px] font-bold tracking-tight leading-none text-slate-900">
                INVOICE
              </div>
              <div
                className="mt-2 font-mono text-sm font-semibold tracking-tight tabular-nums"
                style={{ color: accent }}
              >
                {invoice.invoiceNumber || 'DRAFT'}
              </div>

              {invoice.showStatusStamp && (
                <div
                  className="mt-3 inline-block px-2.5 py-0.5 text-[11px] font-mono font-semibold tracking-widest border rounded"
                  style={{ color: stamp.color, borderColor: stamp.border }}
                >
                  {stamp.label}
                </div>
              )}
            </div>
          </div>

          {/* Bill To + Dates & Balance Summary */}
          <div className="grid grid-cols-12 gap-8 py-8">
            <div className="col-span-7 min-w-0">
              <div className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Bill To
              </div>
              <div className="mt-2 text-base font-semibold text-slate-900 break-words">
                {invoice.billTo.name || 'Client Name'}
              </div>
              <div className="mt-1 space-y-0.5 text-[13px] leading-relaxed text-slate-600">
                {invoice.billTo.contactName && <p>Attn: {invoice.billTo.contactName}</p>}
                {invoice.billTo.address && (
                  <p className="whitespace-pre-line">{invoice.billTo.address}</p>
                )}
                {invoice.billTo.email && <p>{invoice.billTo.email}</p>}
                {invoice.billTo.phone && <p className="tabular-nums">{invoice.billTo.phone}</p>}
                {invoice.billTo.taxId && (
                  <p className="font-mono text-xs text-slate-500 pt-0.5">{invoice.billTo.taxId}</p>
                )}
              </div>
            </div>

            <div className="col-span-5">
              <dl className="space-y-2 text-[13px]">
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-500">Issue Date</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">
                    {formatDateDisplay(invoice.issueDate)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-500">Due Date</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">
                    {formatDateDisplay(invoice.dueDate)}
                  </dd>
                </div>
                {invoice.status === 'paid' && invoice.paidDate && (
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-slate-500">Paid Date</dt>
                    <dd className="font-medium text-emerald-700 tabular-nums">
                      {formatDateDisplay(invoice.paidDate)}
                    </dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-500">Currency</dt>
                  <dd className="font-mono text-xs font-medium text-slate-700">
                    {invoice.currency}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 bg-slate-50 border border-slate-200 rounded-md px-4 py-3 flex items-baseline justify-between gap-3">
                <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  {invoice.status === 'paid' ? 'Amount Paid' : 'Balance Due'}
                </span>
                <span className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {formatCurrency(totals.total, invoice.currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="mt-2">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-slate-50 border-y border-slate-200 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  <th className="py-2.5 px-3 text-left">Description</th>
                  <th className="py-2.5 px-3 text-right w-28">Qty</th>
                  <th className="py-2.5 px-3 text-right w-32">Rate</th>
                  <th className="py-2.5 px-3 text-right w-36">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoice.items.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-sm text-slate-400">
                      No line items added yet.
                    </td>
                  </tr>
                ) : (
                  invoice.items.map((item) => {
                    const lineTotal = calculateLineTotal(
                      item.quantity,
                      item.rate,
                      invoice.currency
                    );
                    return (
                      <tr key={item.id} className="align-top">
                        <td className="py-3.5 px-3">
                          <div className="text-sm font-medium text-slate-900">
                            {item.description || 'Untitled Service'}
                          </div>
                          {item.details && (
                            <div className="mt-0.5 text-xs leading-relaxed text-slate-500 whitespace-pre-line">
                              {item.details}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono text-[13px] text-slate-700 tabular-nums whitespace-nowrap">
                          {item.quantity}
                          {item.unit ? ` ${item.unit}` : ''}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono text-[13px] text-slate-700 tabular-nums whitespace-nowrap">
                          {formatCurrency(item.rate, invoice.currency)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono text-[13px] font-medium text-slate-900 tabular-nums whitespace-nowrap">
                          {formatCurrency(lineTotal, invoice.currency)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Totals Breakdown */}
          <div className="mt-6 flex justify-end">
            <div className="w-72 space-y-2 text-[13px]">
              <div className="flex items-center justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono text-slate-900 tabular-nums">
                  {formatCurrency(totals.subtotal, invoice.currency)}
                </span>
              </div>

              {totals.discountAmount > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>
                    Discount
                    {invoice.discountType === 'percentage' ? ` (${invoice.discountValue}%)` : ''}
                  </span>
                  <span className="font-mono text-slate-700 tabular-nums">
                    -{formatCurrency(totals.discountAmount, invoice.currency)}
                  </span>
                </div>
              )}

              {invoice.taxRate > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>
                    {invoice.taxLabel || 'Tax'} ({invoice.taxRate}%)
                  </span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {formatCurrency(totals.taxAmount, invoice.currency)}
                  </span>
                </div>
              )}

              <div className="pt-2.5 border-t border-slate-300 flex items-baseline justify-between">
                <span className="font-display text-sm font-bold text-slate-900">Total</span>
                <span
                  className="font-mono text-xl font-semibold tabular-nums"
                  style={{ color: accent }}
                >
                  {formatCurrency(totals.total, invoice.currency)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer: Payment Instructions & Notes */}
        {(invoice.paymentTerms || invoice.notes) && (
          <div className="mt-12 pt-6 border-t border-slate-200 grid grid-cols-12 gap-8 text-xs leading-relaxed text-slate-600">
            {invoice.paymentTerms && (
              <div className={invoice.notes ? 'col-span-6' : 'col-span-12'}>
                <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase mb-1.5">
                  Payment Instructions
                </div>
                <p className="whitespace-pre-line">{invoice.paymentTerms}</p>
              </div>
            )}
            {invoice.notes && (
              <div className={invoice.paymentTerms ? 'col-span-6' : 'col-span-12'}>
                <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase mb-1.5">
                  Notes
                </div>
                <p className="whitespace-pre-line">{invoice.notes}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
    </div>
  );
}
