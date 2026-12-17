import type { Invoice, InvoicePayment, InvoiceStatus } from "./types";

const jakarta = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit",
});

export function invoiceDay(date = new Date()) {
  return jakarta.format(date);
}

type Balance = Pick<Invoice, "status" | "total" | "paid_amount" | "due_date">;

export function invoiceStatus(invoice: Balance, today = invoiceDay()): InvoiceStatus {
  const { status, due_date, total } = invoice;
  if (status === "draft" || status === "cancelled") return status;
  const paid = Number(invoice.paid_amount) || 0;
  if (paid >= Number(total)) return "paid";
  if (due_date && due_date < today) return "overdue";
  if (paid > 0) return "partial";
  return status === "sent" ? "sent" : "unpaid";
}

export function canReceivePayment(status: InvoiceStatus) {
  return status !== "draft" && status !== "cancelled" && status !== "paid";
}

type Receipt = Pick<InvoicePayment, "paid_at" | "amount">;

export function monthlyReceipts(
  invoices: { status: InvoiceStatus; invoice_payments?: Receipt[] | null }[],
  today: string
) {
  const [year, month] = today.split("-").map(Number);
  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(year, month - 6 + i, 1)));
  const keys = months.map(date => date.toISOString().slice(0, 7));
  const received = months.map(() => 0);
  for (const invoice of invoices) {
    if (invoice.status === "draft" || invoice.status === "cancelled") continue;
    for (const payment of invoice.invoice_payments ?? []) {
      const index = keys.indexOf(payment.paid_at.slice(0, 7));
      if (index >= 0 && payment.paid_at <= today) received[index] += Number(payment.amount);
    }
  }
  return {
    months: months.map(date => date.toLocaleString("en-US", { month: "short", timeZone: "UTC" })),
    received,
  };
}
