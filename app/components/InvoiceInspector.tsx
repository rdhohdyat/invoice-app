"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { Button, StatusBadge, useToast } from "@/app/components/ui";
import type { InvoicePDFData } from "@/app/components/InvoicePDFDocument";
import { InvoiceShareMenu } from "@/app/components/InvoiceShareMenu";
import { RecordPaymentModal } from "@/app/components/RecordPaymentModal";
import { useAuth } from "@/app/providers/AuthProvider";
import { queryKeys, useInvoiceDetail, useProfile } from "@/app/lib/queries";
import { InvoiceStatus } from "@/app/lib/types";
import { canReceivePayment } from "@/app/lib/invoiceAccounting";

export interface InvoiceInspectorProps {
  invoiceId: string;
  onClose: () => void;
  onStatusUpdated: (id: string, status: InvoiceStatus) => void;
  onDelete: (id: string) => void;
}

interface InspectorData {
  id: string;
  number: string;
  projectName: string | null;
  status: InvoiceStatus;
  date: string;
  dueDate: string;
  clientName: string;
  clientEmail: string;
  items: { description: string; quantity: number; price: number }[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paidAmount: number;
  notes: string;
}

export const InvoiceInspector: React.FC<InvoiceInspectorProps> = ({
  invoiceId,
  onClose,
  onStatusUpdated,
  onDelete,
}) => {
  const { user, supabase } = useAuth();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { data: profile } = useProfile();

  const {
    data: inv,
    isLoading,
    error: queryError,
    refetch,
  } = useInvoiceDetail(invoiceId);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  const data = useMemo<InspectorData | null>(() => {
    if (!inv) return null;
    return {
      id: inv.id,
      number: inv.number,
      projectName: inv.project_name || null,
      status: inv.status as InvoiceStatus,
      date: inv.date,
      dueDate: inv.due_date,
      clientName: inv.clients?.name || inv.clients?.company || "Unspecified Client",
      clientEmail: inv.clients?.email || "-",
      items: (inv.invoice_items || []).map(
        (it: { description: string; quantity: number; price: number }) => ({
          description: it.description,
          quantity: Number(it.quantity) || 1,
          price: Number(it.price) || 0,
        })
      ),
      subtotal: Number(inv.subtotal) || 0,
      discount: Number(inv.discount) || 0,
      tax: Number(inv.tax) || 0,
      total: Number(inv.total) || 0,
      paidAmount: Number(inv.paid_amount) || 0,
      notes: inv.notes || "",
    };
  }, [inv]);

  const shareData = useMemo<InvoicePDFData | null>(() => {
    if (!inv || !data) return null;
    return {
      number: data.number,
      projectName: data.projectName || undefined,
      language: profile?.invoice_language === "en" ? "en" : "id",
      status: data.status,
      date: data.date,
      dueDate: data.dueDate,
      companyName: profile?.company_name || profile?.full_name || "",
      companyEmail: profile?.email || user?.email || "",
      companyPhone: profile?.phone || "",
      clientName: data.clientName,
      clientEmail: data.clientEmail,
      clientAddress: inv.clients?.address || "-",
      items: data.items,
      subtotal: data.subtotal,
      discount: data.discount,
      tax: data.tax,
      total: data.total,
      paidAmount: data.paidAmount,
      payments: [...(inv.invoice_payments || [])]
        .sort((a, b) => a.paid_at.localeCompare(b.paid_at))
        .map((p) => ({
          amount: Number(p.amount) || 0,
          paidAt: p.paid_at,
          method: p.method,
          note: p.note,
        })),
      bankName: inv.bank_name || profile?.bank_name || "",
      accountNumber: inv.account_number || profile?.account_number || "",
      accountHolder: inv.account_holder || profile?.account_holder || profile?.full_name || "",
      qrisImageUrl: inv.qris_image_url || null,
      notes: data.notes || "Thank you for your business.",
    };
  }, [inv, data, profile, user]);

  const loadState: "loading" | "error" | "ready" =
    isLoading && !inv ? "loading" : queryError || !inv ? "error" : "ready";
  const loadError = queryError
    ? (queryError as Error).message || "Could not load invoice details."
    : !inv && !isLoading
      ? "Could not load invoice details."
      : null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleMarkAsPaid = async () => {
    if (!data) return;
    setUpdatingStatus(true);
    const { error } = await supabase.rpc("mark_invoice_as_paid", {
      p_invoice_id: data.id,
    });

    if (error) {
      showToast(error.message || "Could not update invoice status.", "error");
    } else {
      showToast(`${data.number} marked as paid.`, "success");
      queryClient.invalidateQueries({ queryKey: queryKeys.invoiceDetail(data.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices(user?.id) });
      if (inv?.client_id) {
        queryClient.invalidateQueries({ queryKey: queryKeys.clientDetail(inv.client_id) });
      }
      onStatusUpdated(data.id, "paid");
    }
    setUpdatingStatus(false);
  };

  return (
    <aside
      aria-label="Invoice inspector"
      className="hidden xl:flex flex-col w-[400px] shrink-0 border-l border-gray-100 bg-surface"
    >
      {/* Inspector Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-gray-100 select-none">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-gray-400">Inspector</p>
          <p className="text-sm font-mono font-semibold text-gray-900 truncate">
            {data ? data.number : "Loading..."}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspector"
          title="Close inspector (Esc)"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-50 hover:text-gray-700 cursor-pointer"
        >
          <Icon icon="solar:close-bold" className="text-lg" aria-hidden="true" />
        </button>
      </div>

      {loadState === "loading" && (
        <div className="p-8 text-center">
          <div className="inline-block w-5 h-5 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-gray-400 mt-2">Loading invoice...</p>
        </div>
      )}

      {loadState === "error" && (
        <div role="alert" className="p-6 text-center">
          <p className="text-xs text-red-400 mb-3">{loadError}</p>
          <Button variant="secondary" size="sm" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      )}

      {loadState === "ready" && data && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Quick Actions */}
          <div className="flex flex-wrap gap-1.5 pb-3 border-b border-gray-100">
            {canReceivePayment(data.status) && (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  icon="solar:check-circle-bold"
                  isLoading={updatingStatus}
                  onClick={handleMarkAsPaid}
                >
                  Mark as Paid
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon="solar:wallet-money-linear"
                  onClick={() => setIsPaymentModalOpen(true)}
                >
                  Record Payment
                </Button>
              </>
            )}
            <Link href={`/invoices/edit?id=${data.id}`}>
              <Button variant="secondary" size="sm" icon="solar:pen-2-linear">
                Edit
              </Button>
            </Link>
            <Link href={`/invoices/${data.id}`}>
              <Button variant="secondary" size="sm" icon="solar:arrow-right-up-linear">
                Full View
              </Button>
            </Link>
            {shareData && <InvoiceShareMenu data={shareData} clientPhone={inv?.clients?.phone} />}
            {data.paidAmount === 0 && (
              <Button
                variant="ghost"
                size="sm"
                icon="solar:trash-bin-trash-linear"
                aria-label={`Move ${data.number} to Trash`}
                onClick={() => onDelete(data.id)}
                className="text-red-400 hover:bg-red-50 hover:text-red-300"
              />
            )}
          </div>

          {/* Status & Client */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-gray-400">Client</p>
              <p className="text-sm font-medium text-gray-900 truncate">{data.clientName}</p>
              <p className="text-xs text-gray-400 truncate">{data.clientEmail}</p>
            </div>
            <StatusBadge status={data.status} />
          </div>

          {data.projectName && (
            <div className="rounded-lg border border-gray-100 bg-gray-50/50 px-3 py-2 text-xs">
              <p className="text-gray-400">Project</p>
              <p className="font-medium text-gray-800 mt-0.5">{data.projectName}</p>
            </div>
          )}

          {/* Dates */}
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-gray-100 bg-gray-50/50 p-3 text-xs">
            <div>
              <p className="text-gray-400">Issued</p>
              <p className="font-medium text-gray-800 mt-0.5 tabular-nums">{data.date}</p>
            </div>
            <div>
              <p className="text-gray-400">Due Date</p>
              <p className="font-medium text-gray-800 mt-0.5 tabular-nums">{data.dueDate || "-"}</p>
            </div>
          </div>

          {/* Line Items */}
          <div>
            <p className="text-[11px] font-medium text-gray-400 mb-2">
              Items ({data.items.length})
            </p>
            <div className="divide-y divide-gray-100 rounded-lg border border-gray-100">
              {data.items.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="text-gray-800 font-medium truncate">{item.description}</p>
                    <p className="text-gray-400 tabular-nums">
                      {item.quantity} &times; Rp {item.price.toLocaleString("id-ID")}
                    </p>
                  </div>
                  <p className="font-medium text-gray-900 tabular-nums shrink-0">
                    Rp {(item.quantity * item.price).toLocaleString("id-ID")}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Summary */}
          <div className="space-y-1.5 border-t border-gray-100 pt-3 text-xs">
            <div className="flex justify-between text-gray-400">
              <span>Subtotal</span>
              <span className="text-gray-700 tabular-nums">Rp {data.subtotal.toLocaleString("id-ID")}</span>
            </div>
            <div className="flex justify-between text-gray-400">
              <span>Discount</span>
              <span className="text-gray-700 tabular-nums">Rp {data.discount.toLocaleString("id-ID")}</span>
            </div>
            <div className="flex justify-between text-gray-400">
              <span>Tax</span>
              <span className="text-gray-700 tabular-nums">Rp {data.tax.toLocaleString("id-ID")}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-gray-100 text-sm font-semibold">
              <span className="text-gray-900">Total</span>
              <span className="text-brand-400 tabular-nums">Rp {data.total.toLocaleString("id-ID")}</span>
            </div>
            {data.paidAmount > 0 && (
              <>
                <div className="flex justify-between text-gray-400">
                  <span>Paid</span>
                  <span className="text-gray-700 tabular-nums">Rp {data.paidAmount.toLocaleString("id-ID")}</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span className="text-gray-900">Remaining</span>
                  <span className="text-amber-400 tabular-nums">
                    Rp {Math.max(0, data.total - data.paidAmount).toLocaleString("id-ID")}
                  </span>
                </div>
              </>
            )}
          </div>

          {data.notes && (
            <div className="border-t border-gray-100 pt-3">
              <p className="text-[11px] font-medium text-gray-400 mb-1">Notes</p>
              <p className="text-xs text-gray-500 leading-relaxed">{data.notes}</p>
            </div>
          )}
        </div>
      )}

      {data && (
        <RecordPaymentModal
          isOpen={isPaymentModalOpen}
          onClose={() => setIsPaymentModalOpen(false)}
          invoiceId={data.id}
          invoiceNumber={data.number}
          clientId={inv?.client_id}
          total={data.total}
          paidAmount={data.paidAmount}
        />
      )}
    </aside>
  );
};
