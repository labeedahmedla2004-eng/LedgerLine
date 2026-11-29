import { CheckCircle2, Clock, FileEdit, AlertCircle } from 'lucide-react';
import { InvoiceStatus } from '../types/invoice';

interface StatusIndicatorProps {
  status: InvoiceStatus;
  overdue?: boolean;
}

export function StatusIndicator({ status, overdue = false }: StatusIndicatorProps) {
  if (overdue && status === 'sent') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Overdue</span>
      </span>
    );
  }

  if (status === 'paid') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Paid</span>
      </span>
    );
  }

  if (status === 'sent') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Sent</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted whitespace-nowrap">
      <FileEdit className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Draft</span>
    </span>
  );
}
