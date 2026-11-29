import { Invoice } from '../types/invoice';
import {
  calculateInvoiceTotals,
  formatCurrency,
  formatDateDisplay,
} from './calculations';
import { getInvoicePdfAttachment } from './pdfExport';

export class GmailAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GmailAuthError';
  }
}

export function buildDefaultInvoiceEmailSubject(invoice: Invoice): string {
  const num = invoice.invoiceNumber || 'DRAFT';
  const sender = invoice.from.name || 'Ledgerline';
  return `Invoice ${num} from ${sender}`;
}

export function buildDefaultInvoiceEmailMessage(invoice: Invoice): string {
  const totals = calculateInvoiceTotals(invoice);
  const recipient = invoice.billTo.contactName || invoice.billTo.name || 'there';
  const num = invoice.invoiceNumber || 'DRAFT';
  const amount = formatCurrency(totals.total, invoice.currency);
  const due = invoice.dueDate ? formatDateDisplay(invoice.dueDate) : 'upon receipt';
  const sender = invoice.from.contactName || invoice.from.name || 'Accounts';

  const lines = [
    `Hi ${recipient},`,
    '',
    `Please find attached invoice ${num} for ${amount}, due ${due}.`,
  ];

  if (invoice.paymentTerms.trim()) {
    lines.push('', 'Payment Instructions:', invoice.paymentTerms.trim());
  }

  if (invoice.notes.trim()) {
    lines.push('', invoice.notes.trim());
  }

  lines.push('', 'Thank you,', sender);
  return lines.join('\n');
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function utf8ToBase64(text: string): string {
  return uint8ToBase64(new TextEncoder().encode(text));
}

function encodeRfc2047(text: string): string {
  // Encode non-ASCII header text safely for UTF-8
  if (/^[\x20-\x7E]*$/.test(text)) {
    return text.replace(/[\r\n]+/g, ' ');
  }
  return `=?UTF-8?B?${utf8ToBase64(text.replace(/[\r\n]+/g, ' '))}?=`;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  return uint8ToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function wrapBase64Lines(base64: string, lineLength = 76): string {
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += lineLength) {
    chunks.push(base64.slice(i, i + lineLength));
  }
  return chunks.join('\r\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendInvoiceViaGmail(params: {
  accessToken: string;
  invoice: Invoice;
  toEmail: string;
  subject: string;
  message: string;
}): Promise<{ id: string }> {
  const { accessToken, invoice, toEmail, subject, message } = params;
  const cleanTo = toEmail.trim();
  if (!cleanTo) {
    throw new Error('Customer email address is required.');
  }

  const { filename, base64: pdfBase64 } = getInvoicePdfAttachment(invoice);
  const totals = calculateInvoiceTotals(invoice);
  const num = invoice.invoiceNumber || 'DRAFT';
  const amount = formatCurrency(totals.total, invoice.currency);
  const due = invoice.dueDate ? formatDateDisplay(invoice.dueDate) : 'Upon receipt';

  const htmlMessage = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; max-width: 600px; line-height: 1.55;">
      <div style="white-space: pre-wrap; font-size: 14px; color: #1e293b;">${escapeHtml(message)}</div>
      <div style="margin-top: 20px; padding: 14px 16px; border: 1px solid #e2e8f0; border-radius: 6px; background: #f8fafc;">
        <div style="font-size: 12px; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em;">Invoice Summary</div>
        <div style="margin-top: 6px; font-size: 14px;"><strong>Invoice #:</strong> ${escapeHtml(num)}</div>
        <div style="margin-top: 2px; font-size: 14px;"><strong>Total Due:</strong> ${escapeHtml(amount)}</div>
        <div style="margin-top: 2px; font-size: 14px;"><strong>Due Date:</strong> ${escapeHtml(due)}</div>
      </div>
    </div>
  `.trim();

  const mixedBoundary = `mixed_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const altBoundary = `alt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const mimeLines = [
    `To: ${cleanTo}`,
    `Subject: ${encodeRfc2047(subject.trim() || buildDefaultInvoiceEmailSubject(invoice))}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
    '',
    `--${mixedBoundary}`,
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    '',
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64Lines(utf8ToBase64(message)),
    '',
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64Lines(utf8ToBase64(htmlMessage)),
    '',
    `--${altBoundary}--`,
    '',
    `--${mixedBoundary}`,
    `Content-Type: application/pdf; name="${filename}"`,
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${filename}"`,
    '',
    wrapBase64Lines(pdfBase64),
    '',
    `--${mixedBoundary}--`,
  ];

  const raw = toBase64Url(mimeLines.join('\r\n'));

  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (response.status === 401 || response.status === 403) {
    throw new GmailAuthError('Your Gmail session expired or lacks send permission. Please sign in with Google again.');
  }

  if (!response.ok) {
    let errText = `Gmail API error (${response.status})`;
    try {
      const errJson = (await response.json()) as { error?: { message?: string } };
      if (errJson.error?.message) {
        errText = errJson.error.message;
      }
    } catch {
      // ignore parse errors
    }
    throw new Error(errText);
  }

  const data = (await response.json()) as { id?: string };
  return { id: data.id || '' };
}
