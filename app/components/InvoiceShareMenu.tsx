"use client";

import React, { useEffect, useRef, useState } from "react";
import { Icon } from "@iconify/react";
import { Button, useToast } from "@/app/components/ui";
import type { InvoicePDFData } from "@/app/components/InvoicePDFDocument";
import {
  copyInvoiceImageBlob,
  copyPaymentText,
  downloadInvoicePng,
  renderInvoiceToPngBlob,
  shareInvoiceViaWhatsApp,
} from "@/app/lib/invoiceShare";

export interface InvoiceShareMenuProps {
  data: InvoicePDFData;
  clientPhone?: string | null;
  size?: "sm" | "md";
}

export const InvoiceShareMenu: React.FC<InvoiceShareMenuProps> = ({
  data,
  clientPhone,
  size = "sm",
}) => {
  const { showToast } = useToast();
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleShareWhatsApp = async () => {
    setOpen(false);
    setBusy(true);
    try {
      const result = await shareInvoiceViaWhatsApp(data, clientPhone);
      if (result === "native-shared") {
        showToast("Invoice siap dibagikan ke WhatsApp.", "success");
      } else if (result === "wa-clipboard") {
        showToast("Gambar invoice disalin. Tekan Ctrl+V di chat WhatsApp untuk melampirkan.", "success");
      } else if (result === "wa-downloaded") {
        showToast("Gambar invoice diunduh dan WhatsApp dibuka. Lampirkan gambar secara manual.", "info");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal membagikan invoice ke WhatsApp.";
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyText = async () => {
    setOpen(false);
    setBusy(true);
    try {
      await copyPaymentText(data);
      showToast("Teks pembayaran berhasil disalin.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyalin teks pembayaran.";
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyImage = async () => {
    setOpen(false);
    setBusy(true);
    try {
      const blob = await renderInvoiceToPngBlob(data);
      const copied = await copyInvoiceImageBlob(blob);
      if (copied) {
        showToast("Gambar invoice disalin. Tinggal Ctrl+V di WhatsApp atau chat lain.", "success");
      } else {
        downloadInvoicePng(blob, data.number);
        showToast("Browser memblokir salin gambar. File PNG otomatis diunduh.", "info");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyalin gambar invoice.";
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadImage = async () => {
    setOpen(false);
    setBusy(true);
    try {
      const blob = await renderInvoiceToPngBlob(data);
      downloadInvoicePng(blob, data.number);
      showToast("Gambar PNG invoice berhasil diunduh.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal mengunduh gambar invoice.";
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={containerRef} className="relative inline-block">
      <Button
        type="button"
        variant="secondary"
        size={size}
        icon="solar:share-linear"
        isLoading={busy}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        Share
      </Button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 w-56 rounded-lg border border-gray-200 bg-surface shadow-card py-1.5 z-50 text-xs"
        >
          <button
            type="button"
            role="menuitem"
            onClick={handleShareWhatsApp}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-brand-400 font-medium hover:bg-gray-50 cursor-pointer transition-colors"
          >
            <Icon icon="solar:chat-round-dots-bold" className="text-base shrink-0" aria-hidden="true" />
            <span>Share via WhatsApp</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleCopyText}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-gray-700 hover:bg-gray-50 cursor-pointer transition-colors"
          >
            <Icon icon="solar:copy-linear" className="text-base shrink-0 text-gray-400" aria-hidden="true" />
            <span>Salin Teks Pembayaran</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleCopyImage}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-gray-700 hover:bg-gray-50 cursor-pointer transition-colors"
          >
            <Icon icon="solar:gallery-send-linear" className="text-base shrink-0 text-gray-400" aria-hidden="true" />
            <span>Salin Gambar Invoice</span>
          </button>

          <div className="my-1 border-t border-gray-100" />

          <button
            type="button"
            role="menuitem"
            onClick={handleDownloadImage}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-gray-700 hover:bg-gray-50 cursor-pointer transition-colors"
          >
            <Icon icon="solar:download-minimalistic-linear" className="text-base shrink-0 text-gray-400" aria-hidden="true" />
            <span>Download Gambar (PNG)</span>
          </button>
        </div>
      )}
    </div>
  );
};
