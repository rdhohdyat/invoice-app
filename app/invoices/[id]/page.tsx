"use client";

import React, { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@iconify/react";
import { Button, useToast } from "@/app/components/ui";
import { pdf } from "@react-pdf/renderer";
import { InvoicePDFData, InvoicePDFDocument } from "@/app/components/InvoicePDFDocument";
import { InvoicePreviewCard } from "@/app/components/InvoicePreviewCard";
import { createClient } from "@/utils/supabase/client";
import { InvoiceStatus } from "@/app/lib/types";

export default function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const invoiceId = resolvedParams.id;

  const [invoiceData, setInvoiceData] = useState<InvoicePDFData | null>(null);
  const [currentStatus, setCurrentStatus] = useState<InvoiceStatus>("draft");
  const [loadState, setLoadState] = useState<"loading" | "ready" | "not-found" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const { showToast } = useToast();
  const supabase = createClient();

  const fetchInvoiceDetail = useCallback(async () => {
    setLoadState("loading");
    setLoadError(null);
    const { data: { user } } = await supabase.auth.getUser();

    // Fetch user profile info without hardcoded dummy defaults
    let profileInfo = {
      accountHolder: "",
      accountNumber: "",
      bankName: "",
      companyEmail: user?.email || "",
      companyName: "",
      companyPhone: "",
    };

    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();

      if (profile) {
        profileInfo = {
          accountHolder: profile.account_holder || profile.full_name || "",
          accountNumber: profile.account_number || "",
          bankName: profile.bank_name || "",
          companyEmail: profile.email || user.email || "",
          companyName: profile.company_name || profile.full_name || "",
          companyPhone: profile.phone || "",
        };
      }
    }

    // Fetch invoice + clients + invoice_items
    const { data: inv, error: invErr } = await supabase
      .from("invoices")
      .select("*, clients(*), invoice_items(*)")
      .eq("id", invoiceId)
      .single();

    if (invErr || !inv) {
      setInvoiceData(null);
      if (invErr?.code === "PGRST116" || (!invErr && !inv)) {
        setLoadState("not-found");
      } else {
        setLoadError(invErr?.message || "Unknown error");
        setLoadState("error");
      }
    } else {
      setCurrentStatus(inv.status as InvoiceStatus);
      const itemsMapped = (inv.invoice_items || []).map((it: { description: string; price: number; quantity: number }) => ({
        description: it.description,
        price: Number(it.price) || 0,
        quantity: Number(it.quantity) || 1,
      }));

      setInvoiceData({
        number: inv.number,
        status: inv.status,
        date: inv.date,
        dueDate: inv.due_date,
        ...profileInfo,
        bankName: inv.bank_name || profileInfo.bankName,
        accountNumber: inv.account_number || profileInfo.accountNumber,
        accountHolder: inv.account_holder || profileInfo.accountHolder,
        clientName: inv.clients?.name || "Unspecified Client",
        clientEmail: inv.clients?.email || "-",
        clientAddress: inv.clients?.address || "-",
        items: itemsMapped,
        subtotal: Number(inv.subtotal) || 0,
        discount: Number(inv.discount) || 0,
        tax: Number(inv.tax) || 0,
        total: Number(inv.total) || 0,
        notes: inv.notes || "Thank you for your business.",
      });
      setLoadState("ready");
    }
  }, [invoiceId, supabase]);

  useEffect(() => {
    fetchInvoiceDetail();
  }, [fetchInvoiceDetail]);

  const handleMarkAsPaid = async () => {
    const { error } = await supabase
      .from("invoices")
      .update({ status: "paid" })
      .eq("id", invoiceId);

    if (error) {
      showToast(error.message || "Gagal memperbarui status invoice.", "error");
    } else {
      showToast("Invoice berhasil ditandai sebagai PAID!", "success");
      setCurrentStatus("paid");
      if (invoiceData) {
        setInvoiceData({ ...invoiceData, status: "paid" });
      }
    }
  };

  const handleDownloadPDF = async () => {
    if (!invoiceData) return;
    setIsExporting(true);
    showToast("Meng-generate dokumen PDF resmi...", "info");

    try {
      const blob = await pdf(<InvoicePDFDocument data={invoiceData} />).toBlob();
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
          <Button variant="primary" size="sm" onClick={fetchInvoiceDetail}>
            Coba lagi
          </Button>
        </div>
      </div>
    );
  }

  const hasPaymentInfo = !!(invoiceData.bankName && invoiceData.accountNumber && invoiceData.accountHolder);

  return (
    <div>
      {/* Action Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 print:hidden">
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
          {currentStatus !== "paid" && (
            <Button variant="primary" size="sm" icon="solar:check-circle-bold" onClick={handleMarkAsPaid}>
              Mark as Paid
            </Button>
          )}
        </div>
      </div>

      {/* Missing payment info warning (never printed) */}
      {!hasPaymentInfo && (
        <div
          role="alert"
          className="max-w-3xl mx-auto mb-4 flex items-center justify-between gap-3 rounded-xl2 border border-amber-800/60 bg-amber-50 px-4 py-3 text-xs text-amber-300 print:hidden"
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
    </div>
  );
}
