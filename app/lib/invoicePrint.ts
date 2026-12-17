import type { InvoicePDFData } from "../components/InvoicePDFDocument";
import { getInvoiceLabels, getLocalizedStatusLabel } from "./invoiceLabels";

export const ink = {
  text: "#132b24",
  muted: "#49635a",
  rule: "#ceddd6",
  header: "#103c30",
  accent: "#006444",
  tint: "#e0f6eb",
};

// Column proportions inside the padded table, shared by A4 and canvas.
export const tableWidths = { description: 43, quantity: 11, amount: 23 };

function statusColors(status: string) {
  switch (status.toLowerCase()) {
    case "paid":
      return { backgroundColor: ink.tint, color: ink.accent };
    case "unpaid":
    case "partial":
      return { backgroundColor: "#fff2d6", color: "#854600" };
    case "overdue":
      return { backgroundColor: "#ffebe8", color: "#9d2921" };
    default:
      return { backgroundColor: "#edf2f0", color: ink.muted };
  }
}

const rupiah = new Intl.NumberFormat("id-ID");
export const money = (value: number) => `Rp ${rupiah.format(value)}`;

export function dateLabel(value: string, english: boolean) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value || "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(english ? "en-GB" : "id-ID", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}

export function invoicePrintDetails(data: InvoicePDFData) {
  const labels = getInvoiceLabels(data.language);
  const english = data.language === "en";
  const metadata = [
    [labels.invoiceDate, dateLabel(data.date, english)],
    [labels.dueDate, dateLabel(data.dueDate, english)],
  ];
  if (data.projectName) metadata.push([labels.project, data.projectName]);

  const paid = Number(data.paidAmount) || 0;
  const summary = [
    [labels.subtotal, money(data.subtotal)],
    [labels.discount, money(data.discount)],
    [labels.tax, money(data.tax)],
  ];
  if (paid > 0) {
    summary.push([labels.grandTotal, money(data.total)], [labels.paid, `- ${money(paid)}`]);
  }

  return {
    labels, metadata, summary,
    status: getLocalizedStatusLabel(data.status, data.language),
    statusStyle: statusColors(data.status),
    client: data.clientName || labels.unspecifiedClient,
    contacts: [data.clientEmail, data.clientAddress].filter(value => value && value !== "-"),
    hasBank: Boolean(data.bankName && data.accountNumber && data.accountHolder),
    totalLabel: paid > 0 ? labels.balanceDue : labels.grandTotal,
    total: money(paid > 0 ? Math.max(0, data.total - paid) : data.total),
    columns: [labels.description, labels.qty, labels.price, labels.total],
    items: data.items.map(item => [
      item.description || "-", String(item.quantity), money(item.price), money(item.quantity * item.price),
    ]),
  };
}
