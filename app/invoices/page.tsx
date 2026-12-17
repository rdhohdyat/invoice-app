"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { Button, StatusBadge, Input, Modal, ContextMenu, useToast } from "@/app/components/ui";
import { InvoiceInspector } from "@/app/components/InvoiceInspector";
import { useAuth } from "@/app/providers/AuthProvider";
import { queryKeys, useInvoices } from "@/app/lib/queries";
import { InvoiceStatus } from "@/app/lib/types";

export interface InvoiceDisplayItem {
  id: string;
  number: string;
  projectName: string | null;
  clientName: string;
  date: string;
  dueDate: string;
  amount: number;
  paidAmount: number;
  status: InvoiceStatus;
}

type SortField = "date" | "dueDate" | "amount" | "number" | "status";

export default function InvoicesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, loading: authLoading, supabase } = useAuth();
  const {
    data: rawInvoices,
    isLoading: invoicesLoading,
    error: invoicesError,
    refetch: refetchInvoices,
  } = useInvoices();

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("All");
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectorId, setInspectorId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    invoice: InvoiceDisplayItem;
  } | null>(null);
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);

  const { showToast } = useToast();

  const loading = authLoading || (invoicesLoading && !rawInvoices);
  const error = Boolean(invoicesError);

  const invoices = useMemo<InvoiceDisplayItem[]>(() => {
    if (!rawInvoices) return [];
    return rawInvoices.map((inv) => ({
      id: inv.id,
      number: inv.number,
      projectName: inv.project_name || null,
      clientName: inv.clients?.name || inv.clients?.company || "Unspecified Client",
      date: inv.date,
      dueDate: inv.due_date,
      amount: Number(inv.total) || 0,
      paidAmount: Number(inv.paid_amount) || 0,
      status: inv.status as InvoiceStatus,
    }));
  }, [rawInvoices]);

  const handleDeleteInvoice = async () => {
    if (selectedInvoiceId) {
      const { error: delErr } = await supabase
        .from("invoices")
        .delete()
        .eq("id", selectedInvoiceId);

      if (delErr) {
        showToast(delErr.message || "Gagal menghapus invoice.", "error");
      } else {
        showToast("Invoice berhasil dihapus.", "info");
        if (selectedId === selectedInvoiceId) setSelectedId(null);
        if (inspectorId === selectedInvoiceId) setInspectorId(null);
        queryClient.invalidateQueries({ queryKey: queryKeys.invoices(user?.id) });
        queryClient.removeQueries({ queryKey: queryKeys.invoiceDetail(selectedInvoiceId) });
      }
    }
    setActiveModal(null);
    setSelectedInvoiceId(null);
  };

  const handleMarkAsPaid = async (inv: InvoiceDisplayItem) => {
    const { error: updErr } = await supabase.rpc("mark_invoice_as_paid", {
      p_invoice_id: inv.id,
    });

    if (updErr) {
      showToast(updErr.message || "Could not update invoice status.", "error");
    } else {
      showToast(`${inv.number} marked as paid.`, "success");
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices(user?.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.invoiceDetail(inv.id) });
    }
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(field === "amount" || field === "date" ? "desc" : "asc");
    }
  };

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return invoices.filter((inv) => {
      const matchesSearch =
        inv.number.toLowerCase().includes(q) ||
        (inv.projectName || "").toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q);
      const matchesFilter =
        filterStatus === "All" || inv.status.toLowerCase() === filterStatus.toLowerCase();
      return matchesSearch && matchesFilter;
    });
  }, [invoices, searchQuery, filterStatus]);

  const sortedInvoices = useMemo(() => {
    const list = [...filteredInvoices];
    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === "amount") {
        cmp = a.amount - b.amount;
      } else {
        cmp = String(a[sortField] || "").localeCompare(String(b[sortField] || ""));
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [filteredInvoices, sortField, sortDir]);

  useEffect(() => {
    if (loading || error || sortedInvoices.length === 0) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (activeModal || contextMenu) return;
      const target = e.target as HTMLElement | null;
      const isEditing =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isEditing) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        const idx = sortedInvoices.findIndex((inv) => inv.id === selectedId);
        const nextIdx = idx < 0 ? 0 : Math.min(idx + 1, sortedInvoices.length - 1);
        setSelectedId(sortedInvoices[nextIdx].id);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const idx = sortedInvoices.findIndex((inv) => inv.id === selectedId);
        const prevIdx = idx <= 0 ? 0 : idx - 1;
        setSelectedId(sortedInvoices[prevIdx].id);
      } else if (e.key === "Enter" && selectedId) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === "A" || activeTag === "BUTTON") return;
        e.preventDefault();
        router.push(`/invoices/${selectedId}`);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
        e.preventDefault();
        setSelectedInvoiceId(selectedId);
        setActiveModal("modal-delete");
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [loading, error, sortedInvoices, selectedId, activeModal, contextMenu, router]);

  return (
    <div>
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Invoices</h1>
          <p className="text-sm text-gray-400 mt-0.5">Create and manage invoices for your clients.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/invoices/create">
            <Button variant="primary" icon="solar:add-bold">
              Create Invoice
            </Button>
          </Link>
        </div>
      </div>

      <div className="bg-surface border border-gray-100 rounded-xl2 shadow-soft overflow-hidden">
        {/* Search & Filter Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 border-b border-gray-100">
          <div className="max-w-xs w-full">
            <Input
              placeholder="Search invoices..."
              icon="solar:magnifer-linear"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["All", "Draft", "Sent", "Unpaid", "Partial", "Paid", "Overdue", "Cancelled"].map((status) => (
              <button
                key={status}
                onClick={() => setFilterStatus(status)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${filterStatus === status
                    ? "bg-brand-500 text-neutral-950 font-semibold"
                    : "text-gray-500 hover:bg-gray-50"
                  }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {/* State 1: Loading Skeleton */}
        {loading && (
          <div className="p-8 text-center">
            <div className="inline-block w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin"></div>
            <p className="text-xs text-gray-400 mt-2">Memuat data invoice dari Supabase...</p>
          </div>
        )}

        {/* State 2: Error State */}
        {!loading && error && (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-3">
              <Icon icon="solar:danger-triangle-bold" className="text-2xl" />
            </div>
            <h3 className="font-semibold text-gray-800 text-sm">Gagal Memuat Data</h3>
            <p className="text-xs text-gray-400 mt-1 max-w-xs mx-auto">
              Terjadi kesalahan saat menghubungkan ke database Supabase.
            </p>
            <Button variant="secondary" size="sm" className="mt-4" icon="solar:restart-bold" onClick={() => refetchInvoices()}>
              Coba Lagi
            </Button>
          </div>
        )}

        {/* State 3: Empty State */}
        {!loading && !error && filteredInvoices.length === 0 && (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-3 text-gray-400">
              <Icon icon="solar:document-text-linear" className="text-2xl" />
            </div>
            <h3 className="font-semibold text-gray-700 text-sm">Belum Ada Invoice</h3>
            <p className="text-xs text-gray-400 mt-1 max-w-xs mx-auto">
              {searchQuery || filterStatus !== "All"
                ? "Tidak ada invoice yang cocok dengan pencarian atau filter."
                : "Belum ada invoice yang dibuat. Klik 'Create Invoice' untuk membuat invoice pertama."}
            </p>
            <Link href="/invoices/create" className="inline-block mt-4">
              <Button variant="primary" size="sm" icon="solar:add-bold">
                Create Invoice
              </Button>
            </Link>
          </div>
        )}

        {/* State 4: Data Table + Split Inspector */}
        {!loading && !error && sortedInvoices.length > 0 && (
          <div className="flex items-stretch min-w-0">
            <div className="flex-1 min-w-0 overflow-x-auto">
              <table className="w-full text-sm md:text-[13px]">
                <thead className="sticky top-0 z-10 bg-gray-50">
                  <tr className="text-left text-gray-400 text-xs border-b border-gray-100">
                    {(
                      [
                        { field: "number", label: "Invoice" },
                        { field: null, label: "Project" },
                        { field: "date", label: "Date" },
                        { field: "dueDate", label: "Due Date" },
                        { field: "amount", label: "Amount" },
                        { field: "status", label: "Status" },
                      ] as const
                    ).map((col) => (
                      <th
                        key={col.label}
                        aria-sort={
                          col.field && sortField === col.field
                            ? sortDir === "asc"
                              ? "ascending"
                              : "descending"
                            : undefined
                        }
                        className="font-medium px-4 py-2.5"
                      >
                        {col.field ? (
                          <button
                            type="button"
                            onClick={() => toggleSort(col.field)}
                            className="inline-flex items-center gap-1 hover:text-gray-700 cursor-pointer"
                          >
                            <span>{col.label}</span>
                            {sortField === col.field && (
                              <Icon
                                icon={
                                  sortDir === "asc"
                                    ? "solar:alt-arrow-up-linear"
                                    : "solar:alt-arrow-down-linear"
                                }
                                className="text-xs text-brand-400"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        ) : (
                          col.label
                        )}
                      </th>
                    ))}
                    <th className="font-medium px-3 py-2.5 w-12 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {sortedInvoices.map((inv) => {
                    const isSelected = selectedId === inv.id;
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => setSelectedId(inv.id)}
                        onDoubleClick={() => setInspectorId(inv.id)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setSelectedId(inv.id);
                          setContextMenu({ x: e.clientX, y: e.clientY, invoice: inv });
                        }}
                        className={`group transition cursor-pointer ${
                          isSelected ? "bg-brand-50/60" : "hover:bg-gray-50/60"
                        }`}
                      >
                        <td className="px-4 py-3 md:py-2 font-mono font-medium text-gray-800 whitespace-nowrap">
                          <Link
                            href={`/invoices/${inv.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="hover:text-brand-300 hover:underline"
                          >
                            {inv.number}
                          </Link>
                        </td>
                        <td className={`px-4 py-3 md:py-2 ${inv.projectName ? "text-gray-700" : "text-gray-400"}`}>
                          {inv.projectName || "-"}
                        </td>
                        <td className="px-4 py-3 md:py-2 text-gray-500 whitespace-nowrap">{inv.date}</td>
                        <td className="px-4 py-3 md:py-2 text-gray-500 whitespace-nowrap">{inv.dueDate}</td>
                        <td className="px-4 py-3 md:py-2 text-gray-800 font-medium whitespace-nowrap tabular-nums">
                          <div>Rp {inv.amount.toLocaleString("id-ID")}</div>
                          {inv.status === "partial" && inv.amount - inv.paidAmount > 0 && (
                            <div className="text-[11px] font-normal text-gray-400">
                              Sisa Rp {Math.max(0, inv.amount - inv.paidAmount).toLocaleString("id-ID")}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 md:py-2">
                          <StatusBadge status={inv.status} />
                        </td>
                        <td className="px-3 py-3 md:py-2 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              setSelectedId(inv.id);
                              setContextMenu({
                                x: rect.left - 150,
                                y: rect.bottom + 4,
                                invoice: inv,
                              });
                            }}
                            title="More actions"
                            aria-label={`Actions for invoice ${inv.number}`}
                            className="w-11 h-11 md:w-7 md:h-7 rounded-md hover:bg-gray-100 inline-flex items-center justify-center text-gray-400 hover:text-gray-900 transition-opacity cursor-pointer md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
                          >
                            <Icon icon="solar:menu-dots-bold" className="text-base" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {inspectorId && (
              <InvoiceInspector
                invoiceId={inspectorId}
                onClose={() => setInspectorId(null)}
                onStatusUpdated={() => {
                  queryClient.invalidateQueries({ queryKey: queryKeys.invoices(user?.id) });
                }}
                onDelete={(id) => {
                  setSelectedInvoiceId(id);
                  setActiveModal("modal-delete");
                }}
              />
            )}
          </div>
        )}
      </div>

      <ContextMenu
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        isOpen={!!contextMenu}
        onClose={() => setContextMenu(null)}
        items={
          contextMenu
            ? [
                {
                  label: "Quick Preview",
                  icon: "solar:sidebar-minimalistic-linear",
                  onClick: () => setInspectorId(contextMenu.invoice.id),
                },
                {
                  label: "Open Detail",
                  icon: "solar:eye-linear",
                  onClick: () => router.push(`/invoices/${contextMenu.invoice.id}`),
                },
                {
                  label: "Edit Invoice",
                  icon: "solar:pen-2-linear",
                  onClick: () => router.push(`/invoices/edit?id=${contextMenu.invoice.id}`),
                },
                ...(contextMenu.invoice.status !== "paid"
                  ? [
                      {
                        label: "Mark as Paid",
                        icon: "solar:check-circle-bold",
                        onClick: () => handleMarkAsPaid(contextMenu.invoice),
                      },
                    ]
                  : []),
                {
                  label: "Delete Invoice",
                  icon: "solar:trash-bin-trash-linear",
                  danger: true,
                  onClick: () => {
                    setSelectedInvoiceId(contextMenu.invoice.id);
                    setActiveModal("modal-delete");
                  },
                },
              ]
            : []
        }
      />

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={activeModal === "modal-delete"}
        onClose={() => setActiveModal(null)}
        title="Delete Invoice"
        maxWidth="sm"
      >
        <div className="text-center py-2">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-3">
            <Icon icon="solar:danger-triangle-bold" className="text-2xl" />
          </div>
          <p className="text-sm text-gray-600">
            Apakah kamu yakin ingin menghapus invoice ini? Tindakan ini tidak dapat dibatalkan.
          </p>
          <div className="flex gap-2.5 mt-5">
            <Button variant="secondary" className="flex-1" onClick={() => setActiveModal(null)}>
              Cancel
            </Button>
            <Button variant="danger" className="flex-1" onClick={handleDeleteInvoice}>
              Delete
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
