"use client";

import React, { use, useMemo, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { Button, useToast } from "@/app/components/ui";
import { pdf } from "@react-pdf/renderer";
import { InvoicePDFData, InvoicePDFDocument } from "@/app/components/InvoicePDFDocument";
import { InvoicePreviewCard } from "@/app/components/InvoicePreviewCard";
import { InvoiceShareMenu } from "@/app/components/InvoiceShareMenu";
import { RecordPaymentModal } from "@/app/components/RecordPaymentModal";
import { useAuth } from "@/app/providers/AuthProvider";
import { queryKeys, useInvoiceDetail, useProfile } from "@/app/lib/queries";
import { InvoiceStatus } from "@/app/lib/types";
import { canReceivePayment } from "@/app/lib/invoiceAccounting";

export default function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const invoiceId = resolvedParams.id;

  const queryClient = useQueryClient();
  const { user, loading: authLoading, supabase } = useAuth();
  const { data: profile } = useProfile();
  const {
    data: inv,
    isLoading: invoiceLoading,
    error: invoiceError,
    refetch: refetchInvoice,
  } = useInvoiceDetail(invoiceId);

  const [isExporting, setIsExporting] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(null);
  const { showToast } = useToast();

  const loadState: "loading" | "ready" | "not-found" | "error" =
    authLoading || (invoiceLoading && inv === undefined)
      ? "loading"
      : invoiceError
        ? "error"
        : !inv
          ? "not-found"
          : "ready";

  const loadError = invoiceError ? (invoiceError as Error).message || "Unknown error" : null;
  const currentStatus: InvoiceStatus = (inv?.status as InvoiceStatus) || "draft";

  const invoiceData = useMemo<InvoicePDFData | null>(() => {
    if (!inv) return null;

    const profileInfo = {
      accountHolder: profile?.account_holder || profile?.full_name || "",
      accountNumber: profile?.account_number || "",
      bankName: profile?.bank_name || "",
      companyEmail: profile?.email || user?.email || "",
      companyName: profile?.company_name || profile?.full_name || "",
      companyPhone: profile?.phone || "",
    };

    const itemsMapped = (inv.invoice_items || []).map(
      (it: { description: string; price: number; quantity: number }) => ({
        description: it.description,
        price: Number(it.price) || 0,
        quantity: Number(it.quantity) || 1,
      })
    );

    return {
      number: inv.number,
      projectName: inv.project_name || undefined,
      language: profile?.invoice_language === "en" ? "en" : "id",
      status: inv.status,
      date: inv.date,
      dueDate: inv.due_date,
      ...profileInfo,
      bankName: inv.bank_name || profileInfo.bankName,
      accountNumber: inv.account_number || profileInfo.accountNumber,
      accountHolder: inv.account_holder || profileInfo.accountHolder,
      qrisImageUrl: inv.qris_image_url || null,
      clientName: inv.clients?.name || "Unspecified Client",
      clientEmail: inv.clients?.email || "-",
      clientAddress: inv.clients?.address || "-",
      items: itemsMapped,
      subtotal: Number(inv.subtotal) || 0,
      discount: Number(inv.discount) || 0,
      tax: Number(inv.tax) || 0,
      total: Number(inv.total) || 0,
      paidAmount: Number(inv.paid_amount) || 0,
      payments: [...(inv.invoice_payments || [])]
        .sort((a, b) => a.paid_at.localeCompare(b.paid_at))
        .map((p) => ({
          amount: Number(p.amount) || 0,
          paidAt: p.paid_at,
          method: p.method,
          note: p.note,
        })),
      notes: inv.notes || "Thank you for your business.",
    };
  }, [inv, profile, user]);

  const handleMarkAsPaid = async () => {
    const { error } = await supabase.rpc("mark_invoice_as_paid", {
      p_invoice_id: invoiceId,
    });

    if (error) {
      showToast(error.message || "Gagal memperbarui status invoice.", "error");
    } else {
      showToast("Invoice berhasil ditandai sebagai PAID!", "success");
      queryClient.invalidateQueries({ queryKey: queryKeys.invoiceDetail(invoiceId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices(user?.id) });
      if (inv?.client_id) {
        queryClient.invalidateQueries({ queryKey: queryKeys.clientDetail(inv.client_id) });
      }
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (deletingPaymentId || !window.confirm("Hapus catatan pembayaran ini dan hitung ulang sisa tagihan?")) return;
    setDeletingPaymentId(paymentId);
    const { error } = await supabase.rpc("delete_invoice_payment", {
      p_payment_id: paymentId,
    });
    if (error) {
      showToast(error.message || "Gagal menghapus catatan pembayaran.", "error");
    } else {
      showToast("Catatan pembayaran dihapus.", "info");
      queryClient.invalidateQueries({ queryKey: queryKeys.invoiceDetail(invoiceId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices(user?.id) });
      if (inv?.client_id) {
        queryClient.invalidateQueries({ queryKey: queryKeys.clientDetail(inv.client_id) });
      }
    }
    setDeletingPaymentId(null);
  };

  const handleDownloadPDF = async () => {
    if (!invoiceData) return;
    setIsExporting(true);
    showToast("Meng-generate dokumen PDF resmi...", "info");

    try {
      let pdfData: InvoicePDFData = invoiceData;
      if (invoiceData.qrisImageUrl && invoiceData.qrisImageUrl.startsWith("http")) {
        try {
          const res = await fetch(invoiceData.qrisImageUrl);
          if (res.ok) {
            const imgBlob = await res.blob();
            const dataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(String(reader.result || ""));
              reader.onerror = () => reject(new Error("Failed to read QRIS image"));
              reader.readAsDataURL(imgBlob);
            });
            pdfData = { ...invoiceData, qrisImageUrl: dataUrl || null };
          } else {
            pdfData = { ...invoiceData, qrisImageUrl: null };
          }
        } catch {
          pdfData = { ...invoiceData, qrisImageUrl: null };
        }
      }

      const blob = await pdf(<InvoicePDFDocument data={pdfData} />).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Invoice-${invoiceData.number}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      showToast("Dokumen PDF berhasil diunduh!", "success");
    } catch (err) {
      console.error(err);
      showToast("Gagal membuat dokumen PDF.", "error");
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loadState === "loading") {
    return (
      <div className="p-12 text-center">
        <div className="inline-block w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xs text-gray-400 mt-2">Loading invoice details...</p>
      </div>
    );
  }

  if (loadState === "not-found") {
    return (
      <div className="bg-surface border border-gray-100 rounded-xl2 p-12 text-center max-w-md mx-auto">
        <div className="w-12 h-12 rounded-full bg-gray-100 text-gray-400 flex items-center justify-center mx-auto mb-3">
          <Icon icon="solar:document-text-linear" className="text-2xl" />
        </div>
        <h2 className="font-semibold text-gray-900 text-sm">Invoice tidak ditemukan.</h2>
        <p className="text-xs text-gray-400 mt-1 mb-4">
          Invoice ini mungkin telah dihapus atau link tidak valid.
        </p>
        <Link href="/invoices">
          <Button variant="secondary" size="sm">Kembali ke Invoices</Button>
        </Link>
      </div>
    );
  }

  if (loadState === "error" || !invoiceData) {
    return (
      <div role="alert" className="bg-surface border border-gray-100 rounded-xl2 p-12 text-center max-w-md mx-auto">
        <div className="w-12 h-12 rounded-full bg-red-50 text-red-400 flex items-center justify-center mx-auto mb-3">
          <Icon icon="solar:danger-triangle-bold" className="text-2xl" />
        </div>
        <h2 className="font-semibold text-gray-900 text-sm">
          Gagal memuat invoice: {loadError || "Terjadi kesalahan"}
        </h2>
        <div className="flex justify-center gap-2 mt-4">
          <Link href="/invoices">
            <Button variant="secondary" size="sm">Kembali ke Invoices</Button>
          </Link>
          <Button variant="primary" size="sm" onClick={() => refetchInvoice()}>
            Coba lagi
          </Button>
        </div>
      </div>
    );
  }

  const hasPaymentInfo = !!(
    (invoiceData.bankName && invoiceData.accountNumber && invoiceData.accountHolder) ||
    invoiceData.qrisImageUrl
  );

  return (
    <div>
      {/* Action Header */}
      <div className="max-w-2xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3 mb-3 print:hidden">
        <div>
          <Link
            href="/invoices"
            className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-600 mb-1.5 cursor-pointer"
          >
            <Icon icon="solar:arrow-left-linear" /> Back to Invoices
          </Link>
          <h1 className="text-xl font-semibold text-gray-900">Invoice {invoiceData.number}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/invoices/edit?id=${invoiceId}`}>
            <Button variant="secondary" size="sm" icon="solar:pen-2-linear">
              Edit
            </Button>
          </Link>
          <Button
            variant="secondary"
            size="sm"
            icon="solar:download-linear"
            isLoading={isExporting}
            onClick={handleDownloadPDF}
          >
            Download PDF
          </Button>
          <Button variant="secondary" size="sm" icon="solar:printer-linear" onClick={handlePrint}>
            Print
          </Button>
          <InvoiceShareMenu data={invoiceData} clientPhone={inv?.clients?.phone} />
          {canReceivePayment(currentStatus) && (
            <>
              <Button
                variant="secondary"
                size="sm"
                icon="solar:wallet-money-linear"
                onClick={() => setIsPaymentModalOpen(true)}
              >
                Record Payment
              </Button>
              <Button variant="primary" size="sm" icon="solar:check-circle-bold" onClick={handleMarkAsPaid}>
                Mark as Paid
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Missing payment info warning (never printed) */}
      {!hasPaymentInfo && (
        <div
          role="alert"
          className="max-w-2xl mx-auto mb-4 flex items-center justify-between gap-3 rounded-xl2 border border-amber-800/60 bg-amber-50 px-4 py-3 text-xs text-amber-300 print:hidden"
        >
          <span>
            Rekening pembayaran belum diisi. Lengkapi di{" "}
            <Link href="/settings" className="font-semibold underline hover:text-amber-200">
              Settings &rarr; Payment
            </Link>{" "}
            sebelum mengirim invoice ini.
          </span>
        </div>
      )}

      {/* On-screen Preview Card */}
      <InvoicePreviewCard data={invoiceData} />

      {/* Payment History (never printed) */}
      {(inv?.invoice_payments?.length || 0) > 0 && (
        <div className="max-w-2xl mx-auto mt-4 bg-surface border border-gray-100 rounded-xl2 p-4 print:hidden">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-xs font-semibold text-gray-900">Riwayat Pembayaran</h2>
            <span className="text-xs text-gray-400 tabular-nums">
              Terbayar Rp {(Number(inv?.paid_amount) || 0).toLocaleString("id-ID")} dari Rp{" "}
              {invoiceData.total.toLocaleString("id-ID")}
            </span>
          </div>
          <div className="divide-y divide-gray-100">
            {[...(inv?.invoice_payments || [])]
              .sort((a, b) => a.paid_at.localeCompare(b.paid_at))
              .map((pay) => (
                <div key={pay.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-gray-800 truncate">
                      {pay.note || "Pembayaran"}
                      {pay.method ? ` · ${pay.method}` : ""}
                    </p>
                    <p className="text-[11px] text-gray-400 tabular-nums">{pay.paid_at}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-semibold text-brand-400 tabular-nums">
                      Rp {(Number(pay.amount) || 0).toLocaleString("id-ID")}
                    </span>
                    <button
                      type="button"
                      disabled={deletingPaymentId === pay.id}
                      onClick={() => handleDeletePayment(pay.id)}
                      aria-label="Hapus catatan pembayaran"
                      title="Hapus pembayaran"
                      className="p-1 rounded-md text-gray-400 hover:text-red-400 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                    >
                      <Icon icon="solar:trash-bin-trash-linear" className="text-sm" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      <RecordPaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        invoiceId={invoiceId}
        invoiceNumber={invoiceData.number}
        clientId={inv?.client_id}
        total={invoiceData.total}
        paidAmount={Number(inv?.paid_amount) || 0}
      />
    </div>
  );
}
