export type InvoiceLanguage = "id" | "en";

export interface InvoiceLabels {
  title: string;
  project: string;
  billTo: string;
  invoiceDate: string;
  dueDate: string;
  description: string;
  qty: string;
  price: string;
  total: string;
  subtotal: string;
  discount: string;
  tax: string;
  grandTotal: string;
  paid: string;
  balanceDue: string;
  paymentInfo: string;
  scanQris: string;
  notes: string;
  paymentHistory: string;
  defaultNotes: string;
  unspecifiedClient: string;
  statusLabels: Record<string, string>;
}

const LABELS: Record<InvoiceLanguage, InvoiceLabels> = {
  id: {
    title: "INVOICE",
    project: "Proyek",
    billTo: "Ditagihkan Kepada",
    invoiceDate: "Tanggal Invoice",
    dueDate: "Jatuh Tempo",
    description: "Deskripsi",
    qty: "Qty",
    price: "Harga",
    total: "Total",
    subtotal: "Subtotal",
    discount: "Diskon",
    tax: "Pajak",
    grandTotal: "TOTAL",
    paid: "Sudah Dibayar",
    balanceDue: "Sisa Tagihan",
    paymentInfo: "Informasi Pembayaran",
    scanQris: "Scan QRIS",
    notes: "Catatan",
    paymentHistory: "Riwayat Pembayaran",
    defaultNotes: "Terima kasih atas kerja sama Anda.",
    unspecifiedClient: "Klien Belum Dipilih",
    statusLabels: {
      paid: "Lunas",
      unpaid: "Belum Bayar",
      partial: "Sebagian (DP)",
      sent: "Terkirim",
      overdue: "Jatuh Tempo",
      draft: "Draf",
      cancelled: "Dibatalkan",
    },
  },
  en: {
    title: "INVOICE",
    project: "Project",
    billTo: "Bill To",
    invoiceDate: "Invoice Date",
    dueDate: "Due Date",
    description: "Description",
    qty: "Qty",
    price: "Price",
    total: "Total",
    subtotal: "Subtotal",
    discount: "Discount",
    tax: "Tax",
    grandTotal: "TOTAL",
    paid: "Paid",
    balanceDue: "Balance Due",
    paymentInfo: "Payment Information",
    scanQris: "Scan QRIS",
    notes: "Notes",
    paymentHistory: "Payment History",
    defaultNotes: "Thank you for your business.",
    unspecifiedClient: "Unspecified Client",
    statusLabels: {
      paid: "Paid",
      unpaid: "Unpaid",
      partial: "Partial",
      sent: "Sent",
      overdue: "Overdue",
      draft: "Draft",
      cancelled: "Cancelled",
    },
  },
};

export function getInvoiceLabels(language?: InvoiceLanguage): InvoiceLabels {
  return LABELS[language === "en" ? "en" : "id"];
}

export function getLocalizedStatusLabel(status: string, language?: InvoiceLanguage): string {
  const labels = getInvoiceLabels(language);
  const key = status.toLowerCase();
  return labels.statusLabels[key] || status.charAt(0).toUpperCase() + status.slice(1);
}
