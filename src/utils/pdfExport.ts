import { jsPDF } from 'jspdf';
import { Invoice } from '../types/invoice';
import {
  calculateInvoiceTotals,
  calculateLineTotal,
  formatCurrency,
  formatDateDisplay,
} from './calculations';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [29, 78, 216];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return [29, 78, 216];
  return [r, g, b];
}

function buildInvoicePdfDocument(invoice: Invoice): { doc: jsPDF; filename: string } {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const marginX = 18;
  const contentWidth = pageWidth - marginX * 2;
  const [accentR, accentG, accentB] = hexToRgb(invoice.accentColor || '#1D4ED8');

  // Top accent bar
  doc.setFillColor(accentR, accentG, accentB);
  doc.rect(0, 0, pageWidth, 2.5, 'F');

  let y = 18;

  // Header left: Sender name + details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(invoice.from.name || 'Your Studio Name', marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);

  let leftY = y + 5.5;
  const fromLines: string[] = [];
  if (invoice.from.contactName) fromLines.push(invoice.from.contactName);
  if (invoice.from.address) {
    fromLines.push(...invoice.from.address.split('\n').map((l) => l.trim()).filter(Boolean));
  }
  if (invoice.from.email) fromLines.push(invoice.from.email);
  if (invoice.from.phone) fromLines.push(invoice.from.phone);
  if (invoice.from.taxId) fromLines.push(invoice.from.taxId);

  for (const line of fromLines) {
    const wrapped = doc.splitTextToSize(line, 86);
    doc.text(wrapped, marginX, leftY);
    leftY += wrapped.length * 4.1;
  }

  // Header right: INVOICE title & metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(15, 23, 42);
  doc.text('INVOICE', pageWidth - marginX, y + 1, { align: 'right' });

  doc.setFont('courier', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(accentR, accentG, accentB);
  doc.text(invoice.invoiceNumber || 'DRAFT', pageWidth - marginX, y + 8, { align: 'right' });

  // Optional status stamp badge on PDF
  if (invoice.showStatusStamp) {
    const stampLabel = invoice.status.toUpperCase();
    const stampColors: Record<Invoice['status'], [number, number, number]> = {
      paid: [21, 128, 61],
      sent: [180, 83, 9],
      draft: [100, 116, 139],
    };
    const [sr, sg, sb] = stampColors[invoice.status];
    doc.setDrawColor(sr, sg, sb);
    doc.setLineWidth(0.5);
    doc.roundedRect(pageWidth - marginX - 24, y + 11.5, 24, 6.5, 1, 1, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(sr, sg, sb);
    doc.text(stampLabel, pageWidth - marginX - 12, y + 15.8, { align: 'center' });
  }

  y = Math.max(leftY, y + 23) + 6;

  // Hairline divider
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 8;

  // Bill To (left) & Dates/Summary (right)
  const billToStartY = y;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('BILL TO', marginX, y);

  let billY = y + 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(invoice.billTo.name || 'Client Name', marginX, billY);
  billY += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);

  const billLines: string[] = [];
  if (invoice.billTo.contactName) billLines.push(`Attn: ${invoice.billTo.contactName}`);
  if (invoice.billTo.address) {
    billLines.push(...invoice.billTo.address.split('\n').map((l) => l.trim()).filter(Boolean));
  }
  if (invoice.billTo.email) billLines.push(invoice.billTo.email);
  if (invoice.billTo.phone) billLines.push(invoice.billTo.phone);
  if (invoice.billTo.taxId) billLines.push(invoice.billTo.taxId);

  for (const line of billLines) {
    const wrapped = doc.splitTextToSize(line, 92);
    doc.text(wrapped, marginX, billY);
    billY += wrapped.length * 4.1;
  }

  // Right metadata block
  const totals = calculateInvoiceTotals(invoice);
  const metaRows: [string, string][] = [
    ['Issue Date', formatDateDisplay(invoice.issueDate)],
    ['Due Date', formatDateDisplay(invoice.dueDate)],
    ['Currency', invoice.currency],
  ];
  if (invoice.status === 'paid' && invoice.paidDate) {
    metaRows.push(['Paid Date', formatDateDisplay(invoice.paidDate)]);
  }

  let metaY = billToStartY;
  const metaLabelX = pageWidth - marginX - 58;
  const metaValX = pageWidth - marginX;
  for (const [label, val] of metaRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label, metaLabelX, metaY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(val, metaValX, metaY, { align: 'right' });
    metaY += 5.2;
  }

  // Amount Due / Total highlight box in right meta column
  metaY += 2;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(metaLabelX - 3, metaY - 4.2, 61, 12.5, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(invoice.status === 'paid' ? 'AMOUNT PAID' : 'BALANCE DUE', metaLabelX, metaY + 0.5);

  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(formatCurrency(totals.total, invoice.currency), metaValX - 2, metaY + 5.8, {
    align: 'right',
  });

  y = Math.max(billY, metaY + 11) + 9;

  // Line Items Table Header
  const drawTableHeader = (startY: number) => {
    doc.setFillColor(248, 250, 252);
    doc.rect(marginX, startY, contentWidth, 8, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(marginX, startY, pageWidth - marginX, startY);
    doc.line(marginX, startY + 8, pageWidth - marginX, startY + 8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('DESCRIPTION', marginX + 2, startY + 5.2);
    doc.text('QTY', marginX + 108, startY + 5.2, { align: 'right' });
    doc.text('RATE', marginX + 138, startY + 5.2, { align: 'right' });
    doc.text('AMOUNT', pageWidth - marginX - 2, startY + 5.2, { align: 'right' });
    return startY + 8;
  };

  y = drawTableHeader(y) + 5;

  // Line Items Rows
  for (const item of invoice.items) {
    const descLines = doc.splitTextToSize(item.description || 'Untitled Item', 90);
    const detailLines = item.details ? doc.splitTextToSize(item.details, 90) : [];
    const rowHeight = Math.max(8, descLines.length * 4.4 + detailLines.length * 3.8 + 4.5);

    if (y + rowHeight > pageHeight - 52) {
      doc.addPage();
      y = 18;
      y = drawTableHeader(y) + 5;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(descLines, marginX + 2, y);

    let itemTextY = y + descLines.length * 4.4;
    if (detailLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(detailLines, marginX + 2, itemTextY);
      itemTextY += detailLines.length * 3.8;
    }

    const qtyDisplay = item.unit ? `${item.quantity} ${item.unit}` : `${item.quantity}`;
    const lineAmount = calculateLineTotal(item.quantity, item.rate, invoice.currency);

    doc.setFont('courier', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text(qtyDisplay, marginX + 108, y, { align: 'right' });
    doc.text(formatCurrency(item.rate, invoice.currency), marginX + 138, y, { align: 'right' });

    doc.setFont('courier', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(formatCurrency(lineAmount, invoice.currency), pageWidth - marginX - 2, y, {
      align: 'right',
    });

    y = Math.max(y + 6, itemTextY) + 2;
    doc.setDrawColor(241, 245, 249);
    doc.setLineWidth(0.25);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 5;
  }

  // Ensure space for Totals + Notes
  if (y > pageHeight - 72) {
    doc.addPage();
    y = 20;
  }

  y += 3;

  // Totals Summary (right-aligned)
  const summaryLabelX = pageWidth - marginX - 66;
  const summaryValX = pageWidth - marginX - 2;

  const drawSummaryRow = (label: string, value: string, muted = false) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(muted ? 100 : 71, muted ? 116 : 85, muted ? 139 : 105);
    doc.text(label, summaryLabelX, y);

    doc.setFont('courier', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(value, summaryValX, y, { align: 'right' });
    y += 6;
  };

  drawSummaryRow('Subtotal', formatCurrency(totals.subtotal, invoice.currency));

  if (totals.discountAmount > 0) {
    const discLabel =
      invoice.discountType === 'percentage'
        ? `Discount (${invoice.discountValue}%)`
        : 'Discount';
    drawSummaryRow(discLabel, `-${formatCurrency(totals.discountAmount, invoice.currency)}`, true);
  }

  if (invoice.taxRate > 0) {
    drawSummaryRow(
      `${invoice.taxLabel || 'Tax'} (${invoice.taxRate}%)`,
      formatCurrency(totals.taxAmount, invoice.currency)
    );
  }

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(summaryLabelX, y - 2, pageWidth - marginX, y - 2);
  y += 4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Total', summaryLabelX, y);

  doc.setFont('courier', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(accentR, accentG, accentB);
  doc.text(formatCurrency(totals.total, invoice.currency), summaryValX, y, { align: 'right' });

  y += 14;

  // Notes & Payment Instructions
  if (invoice.notes || invoice.paymentTerms) {
    if (y > pageHeight - 45) {
      doc.addPage();
      y = 20;
    }
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 7;

    const colWidth = invoice.notes && invoice.paymentTerms ? (contentWidth - 10) / 2 : contentWidth;

    if (invoice.paymentTerms) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text('PAYMENT INSTRUCTIONS', marginX, y);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(71, 85, 105);
      const termLines = doc.splitTextToSize(invoice.paymentTerms, colWidth);
      doc.text(termLines, marginX, y + 4.8);
    }

    if (invoice.notes) {
      const notesX = invoice.paymentTerms ? marginX + colWidth + 10 : marginX;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text('NOTES', notesX, y);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(71, 85, 105);
      const noteLines = doc.splitTextToSize(invoice.notes, colWidth);
      doc.text(noteLines, notesX, y + 4.8);
    }
  }

  const filename = `${(invoice.invoiceNumber || 'invoice').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  return { doc, filename };
}

export function exportInvoiceToPdf(invoice: Invoice): void {
  const { doc, filename } = buildInvoicePdfDocument(invoice);
  doc.save(filename);
}

export function getInvoicePdfAttachment(invoice: Invoice): {
  filename: string;
  base64: string;
} {
  const { doc, filename } = buildInvoicePdfDocument(invoice);
  const dataUri = doc.output('datauristring');
  const commaIdx = dataUri.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;
  return { filename, base64 };
}
