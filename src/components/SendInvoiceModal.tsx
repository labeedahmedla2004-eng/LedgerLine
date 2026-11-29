import { useEffect, useState } from 'react';
import { type User } from 'firebase/auth';
import { AlertCircle, Mail, Paperclip, Send, X } from 'lucide-react';
import { Invoice } from '../types/invoice';
import { calculateInvoiceTotals, formatCurrency, formatDateDisplay } from '../utils/calculations';
import {
  buildDefaultInvoiceEmailMessage,
  buildDefaultInvoiceEmailSubject,
  GmailAuthError,
  sendInvoiceViaGmail,
} from '../utils/gmailSender';
import { clearCachedGmailToken, getGmailAccessToken } from '../utils/googleAuth';
import { GoogleSignInButton } from './GoogleSignInButton';

export interface SentDeliveryRecord {
  id: string;
  email: string;
}

interface SendInvoiceModalProps {
  invoices: Invoice[];
  gmailUser: User | null;
  hasGmailToken: boolean;
  onGoogleSignIn: () => Promise<void>;
  onMarkSentWithoutEmail: (invoiceIds: string[]) => void;
  onEmailSentSuccess: (sentRecords: SentDeliveryRecord[]) => void;
  onClose: () => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SendInvoiceModal({
  invoices,
  gmailUser,
  hasGmailToken,
  onGoogleSignIn,
  onMarkSentWithoutEmail,
  onEmailSentSuccess,
  onClose,
}: SendInvoiceModalProps) {
  const isBulk = invoices.length > 1;
  const primary = invoices[0];

  const [recipientMap, setRecipientMap] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const inv of invoices) {
      map[inv.id] = inv.billTo.email || '';
    }
    return map;
  });

  const [subject, setSubject] = useState(() =>
    primary ? buildDefaultInvoiceEmailSubject(primary) : ''
  );
  const [message, setMessage] = useState(() =>
    primary ? buildDefaultInvoiceEmailMessage(primary) : ''
  );

  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendProgress, setSendProgress] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [authLost, setAuthLost] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSending) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isSending, onClose]);

  if (!primary) return null;

  const isGmailReady = Boolean(hasGmailToken && gmailUser && !authLost && getGmailAccessToken());

  const missingOrInvalidRecipients = invoices.filter((inv) => {
    const val = (recipientMap[inv.id] ?? '').trim();
    return !EMAIL_REGEX.test(val);
  });

  const handleConnectGoogle = async () => {
    setErrorMsg(null);
    setIsConnectingGoogle(true);
    try {
      await onGoogleSignIn();
      setAuthLost(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMsg(msg);
      }
    } finally {
      setIsConnectingGoogle(false);
    }
  };

  const handleConfirmSend = async () => {
    setErrorMsg(null);

    if (missingOrInvalidRecipients.length > 0) {
      setErrorMsg(
        isBulk
          ? 'Please enter a valid customer email address for each invoice before sending.'
          : 'Please enter a valid customer email address before sending.'
      );
      return;
    }

    const accessToken = getGmailAccessToken();
    if (!accessToken) {
      setAuthLost(true);
      setErrorMsg('Please sign in with Google to authorize sending emails from your Gmail account.');
      return;
    }

    setIsSending(true);
    const sentRecords: SentDeliveryRecord[] = [];

    try {
      for (let i = 0; i < invoices.length; i++) {
        const inv = invoices[i];
        const toEmail = (recipientMap[inv.id] ?? '').trim();
        setSendProgress(
          isBulk
            ? `Sending ${i + 1} of ${invoices.length} (${inv.invoiceNumber || 'DRAFT'})...`
            : `Sending ${inv.invoiceNumber || 'DRAFT'} to ${toEmail}...`
        );

        await sendInvoiceViaGmail({
          accessToken,
          invoice: inv,
          toEmail,
          subject: isBulk ? buildDefaultInvoiceEmailSubject(inv) : subject,
          message: isBulk ? buildDefaultInvoiceEmailMessage(inv) : message,
        });

        sentRecords.push({ id: inv.id, email: toEmail });
      }

      onEmailSentSuccess(sentRecords);
    } catch (err) {
      if (err instanceof GmailAuthError) {
        clearCachedGmailToken();
        setAuthLost(true);
      }
      // Still mark any invoices that succeeded before an error
      if (sentRecords.length > 0) {
        onEmailSentSuccess(sentRecords);
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send invoice via Gmail.');
    } finally {
      setIsSending(false);
      setSendProgress(null);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-invoice-modal-title"
    >
      <div className="bg-card border border-line rounded-lg shadow-xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-line flex items-start justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h2
              id="send-invoice-modal-title"
              className="font-display text-base font-bold text-ink"
            >
              {isBulk
                ? `Send ${invoices.length} Invoices to Customers`
                : `Send Invoice ${primary.invoiceNumber || 'DRAFT'}`}
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Confirm recipient details to email the PDF invoice from your Gmail account and mark{' '}
              {isBulk ? 'these invoices' : 'this invoice'} as Sent.
            </p>
          </div>
          <button
            type="button"
            disabled={isSending}
            onClick={onClose}
            aria-label="Close send dialog"
            className="p-1 text-ink-faint hover:text-ink-secondary rounded hover:bg-surface-hover disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-6 overflow-y-auto studio-scroll space-y-5">
          {/* Gmail Account Connection Status */}
          <div className="rounded-md border border-line bg-subtle p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Mail className="w-4 h-4 text-brand-ink shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink">
                  {isGmailReady ? 'Gmail Connected' : 'Connect Gmail to Send'}
                </div>
                <div className="text-[11px] text-ink-muted truncate">
                  {isGmailReady
                    ? `Emails will be sent from ${gmailUser?.email || 'your Google account'}`
                    : 'Sign in with Google to authorize sending invoice emails on your behalf.'}
                </div>
              </div>
            </div>

            {isGmailReady ? (
              <button
                type="button"
                disabled={isSending}
                onClick={handleConnectGoogle}
                className="text-xs font-medium text-brand-ink hover:opacity-80 underline underline-offset-2 whitespace-nowrap shrink-0"
              >
                Switch account
              </button>
            ) : (
              <GoogleSignInButton
                onClick={() => void handleConnectGoogle()}
                loading={isConnectingGoogle}
                disabled={isSending}
              />
            )}
          </div>

          {!isBulk ? (
            <>
              {/* Single Invoice Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 border border-line rounded-md p-3 bg-subtle text-xs">
                <div>
                  <div className="text-ink-muted">Customer</div>
                  <div className="font-medium text-ink truncate mt-0.5">
                    {primary.billTo.name || 'Untitled Client'}
                  </div>
                </div>
                <div>
                  <div className="text-ink-muted">Total Due</div>
                  <div className="font-mono font-semibold text-ink tabular-nums mt-0.5">
                    {formatCurrency(calculateInvoiceTotals(primary).total, primary.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-ink-muted">Due Date</div>
                  <div className="font-mono text-ink-secondary tabular-nums mt-0.5">
                    {formatDateDisplay(primary.dueDate)}
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="send-recipient-email"
                  className="block text-xs font-medium text-ink-secondary mb-1"
                >
                  Customer Email (To)
                </label>
                <input
                  id="send-recipient-email"
                  type="email"
                  value={recipientMap[primary.id] ?? ''}
                  onChange={(e) =>
                    setRecipientMap((prev) => ({ ...prev, [primary.id]: e.target.value }))
                  }
                  placeholder="billing@clientcompany.com"
                  disabled={isSending}
                  className="w-full rounded-md border border-line bg-input px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
              </div>

              <div>
                <label
                  htmlFor="send-email-subject"
                  className="block text-xs font-medium text-ink-secondary mb-1"
                >
                  Subject
                </label>
                <input
                  id="send-email-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  disabled={isSending}
                  className="w-full rounded-md border border-line bg-input px-3 py-2 text-sm text-ink focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
              </div>

              <div>
                <label
                  htmlFor="send-email-message"
                  className="block text-xs font-medium text-ink-secondary mb-1"
                >
                  Message
                </label>
                <textarea
                  id="send-email-message"
                  rows={6}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  disabled={isSending}
                  className="w-full rounded-md border border-line bg-input px-3 py-2 text-xs leading-relaxed text-ink-secondary focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
              </div>

              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <Paperclip className="w-3.5 h-3.5 text-ink-faint shrink-0" aria-hidden="true" />
                <span>
                  Attachment:{' '}
                  <span className="font-mono text-ink-secondary">
                    {(primary.invoiceNumber || 'invoice').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf
                  </span>
                </span>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="text-xs font-medium text-ink-secondary">
                Affected Invoices ({invoices.length}) — each receives its PDF invoice attachment:
              </div>
              <div className="border border-line rounded-md divide-y divide-line max-h-64 overflow-y-auto studio-scroll">
                {invoices.map((inv) => {
                  const total = calculateInvoiceTotals(inv).total;
                  const emailVal = recipientMap[inv.id] ?? '';
                  const valid = EMAIL_REGEX.test(emailVal.trim());
                  return (
                    <div key={inv.id} className="p-3 space-y-1.5 bg-card">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="font-medium text-ink truncate">
                          <span className="font-mono text-brand-ink mr-2">
                            {inv.invoiceNumber || 'DRAFT'}
                          </span>
                          <span>{inv.billTo.name || 'Untitled Client'}</span>
                        </div>
                        <span className="font-mono font-semibold text-ink tabular-nums shrink-0">
                          {formatCurrency(total, inv.currency)}
                        </span>
                      </div>
                      <input
                        type="email"
                        value={emailVal}
                        onChange={(e) =>
                          setRecipientMap((prev) => ({ ...prev, [inv.id]: e.target.value }))
                        }
                        aria-label={`Customer email for ${inv.invoiceNumber || 'DRAFT'}`}
                        placeholder="Enter customer email..."
                        disabled={isSending}
                        className={`w-full rounded border px-2.5 py-1.5 text-xs focus:outline-none ${
                          valid
                            ? 'border-line bg-subtle text-ink-secondary focus:border-blue-600 focus:bg-input'
                            : 'border-amber-400 dark:border-amber-600 bg-amber-50/50 dark:bg-amber-950/30 text-ink focus:border-amber-500'
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-md border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300 flex items-start gap-2"
            >
              <AlertCircle
                className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </div>
          )}

          {sendProgress && (
            <div className="rounded-md border border-brand-border bg-brand-soft px-3.5 py-2.5 text-xs text-brand-ink font-medium">
              {sendProgress}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 py-4 border-t border-line bg-subtle flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={isSending}
            onClick={() => onMarkSentWithoutEmail(invoices.map((i) => i.id))}
            className="text-xs font-medium text-ink-secondary hover:text-ink underline underline-offset-2 disabled:opacity-50"
          >
            Mark as Sent without emailing
          </button>

          <div className="flex flex-wrap items-center gap-2.5 sm:ml-auto w-full sm:w-auto justify-end">
            <button
              type="button"
              disabled={isSending}
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-ink-secondary bg-card border border-line rounded-md hover:bg-surface-hover disabled:opacity-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSending || !isGmailReady || missingOrInvalidRecipients.length > 0}
              onClick={() => void handleConfirmSend()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              {isSending ? (
                <span>Sending...</span>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {isBulk ? `Confirm & Send (${invoices.length})` : 'Confirm & Send'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
