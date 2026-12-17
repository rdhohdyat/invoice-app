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
import { canReceivePayment } from "@/app/lib/invoiceAccounting";
import { MobileInvoiceActions, MobileInvoiceList } from "./MobileInvoices";

export interface InvoiceDisplayItem {
  id: string;
  number: string;
  projectName: string | null;
  clientName: string;
  date: string;
  dueDate: string;
  amount: number;
  paidAmount: number;
  deleted: boolean;
  clientId: string | null;
  status: InvoiceStatus;
}

type SortField = "date" | "dueDate" | "amount" | "number" | "status";

const STATUS_OPTIONS = ["All", "Draft", "Sent", "Unpaid", "Partial", "Paid", "Overdue", "Cancelled", "Trash"];
const SORT_OPTIONS = [
  ["date", "desc", "Newest first"],
  ["date", "asc", "Oldest first"],
  ["dueDate", "asc", "Due first"],
  ["dueDate", "desc", "Due last"],
  ["amount", "desc", "Highest amount"],
  ["amount", "asc", "Lowest amount"],
  ["number", "asc", "Invoice A–Z"],
  ["number", "desc", "Invoice Z–A"],
  ["status", "asc", "Status A–Z"],
  ["status", "desc", "Status Z–A"],
] as const;

export default function InvoicesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, loading: authLoading, supabase } = useAuth();
  const {
    data: rawInvoices,
    isLoading: invoicesLoading,
    error: invoicesError,
    refetch: refetchInvoices,
  } = useInvoices(true);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("All");
  const inTrash = filterStatus === "Trash";
  const [moving, setMoving] = useState(false);
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectorId, setInspectorId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    mobile?: boolean;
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
      clientId: inv.client_id,
      deleted: Boolean(inv.deleted_at),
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

  const pendingInvoice = invoices.find(inv => inv.id === selectedInvoiceId);

  const moveInvoice = async (inv: InvoiceDisplayItem) => {
    if (moving || !user || inv.paidAmount > 0) return;
    setMoving(true);
    const { error } = await supabase.from("invoices")
      .update({ deleted_at: inv.deleted ? null : new Date().toISOString() })
      .eq("user_id", user.id).eq("id", inv.id).eq("paid_amount", 0)
      .select("id").single();
    if (error) {
      showToast(error.code === "PGRST204" ? "Migrasi invoice 008 belum diterapkan." : error.message, "error");
    } else {
      showToast(inv.deleted ? "Invoice dipulihkan." : "Invoice dipindahkan ke Trash.", "success");
      setSelectedId(null);
      setInspectorId(null);
      queryClient.invalidateQueries({ queryKey: queryKeys.invoiceDetail(inv.id) });
      if (inv.clientId) queryClient.invalidateQueries({ queryKey: queryKeys.clientDetail(inv.clientId) });
    }
    queryClient.invalidateQueries({ queryKey: queryKeys.invoices(user.id) });
    setMoving(false);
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
      if (inv.clientId) queryClient.invalidateQueries({ queryKey: queryKeys.clientDetail(inv.clientId) });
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
      if (inv.deleted !== inTrash) return false;
      const matchesSearch =
        inv.number.toLowerCase().includes(q) ||
        (inv.projectName || "").toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q);
      const matchesFilter =
        inTrash || filterStatus === "All" || inv.status.toLowerCase() === filterStatus.toLowerCase() ||
        (filterStatus === "Partial" && inv.paidAmount > 0 && inv.paidAmount < inv.amount);
      return matchesSearch && matchesFilter;
    });
  }, [invoices, searchQuery, filterStatus, inTrash]);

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
    if (loading || error || inTrash || sortedInvoices.length === 0) return;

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
        const selected = sortedInvoices.find(inv => inv.id === selectedId);
        if (!selected) return;
        if (selected.paidAmount > 0) {
          showToast("Invoice dengan pembayaran tidak dapat dihapus.", "warning");
          return;
        }
        setSelectedInvoiceId(selectedId);
        setActiveModal("modal-delete");
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [loading, error, sortedInvoices, selectedId, activeModal, contextMenu, router, inTrash, showToast]);

  const changeFilter = (status: string) => {
    setFilterStatus(status);
    setSelectedId(null);
    setInspectorId(null);
    setContextMenu(null);
  };

  const actionInvoice = contextMenu?.invoice;
  const actions = actionInvoice ? [
    {
      label: "Open Detail",
      icon: "solar:eye-linear",
      onClick: () => router.push(`/invoices/${actionInvoice.id}`),
    },
    {
      label: "Edit Invoice",
      icon: "solar:pen-2-linear",
      onClick: () => router.push(`/invoices/edit?id=${actionInvoice.id}`),
    },
    ...(canReceivePayment(actionInvoice.status) ? [{
      label: "Mark as Paid",
      icon: "solar:check-circle-bold",
      onClick: () => handleMarkAsPaid(actionInvoice),
    }] : []),
    ...(actionInvoice.paidAmount === 0 ? [{
      label: "Move to Trash",
      icon: "solar:trash-bin-trash-linear",
      danger: true,
      onClick: () => {
        setSelectedInvoiceId(actionInvoice.id);
        setActiveModal("modal-delete");
      },
    }] : []),
  ] : [];

  return (
    <div>
      <div className="hidden md:flex md:items-center md:justify-between gap-4 mb-6">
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

      <div className="md:bg-surface md:border md:border-gray-100 md:rounded-xl2 md:shadow-soft md:overflow-hidden">
        {/* Search & Filter Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-1 md:gap-3 md:p-4 md:border-b md:border-gray-100 mb-2 md:mb-0">
          <div className="md:max-w-xs w-full flex items-center gap-2">
            <Input
              type="search"
              aria-label="Search invoices"
              className="max-md:h-11 max-md:bg-surface max-md:text-base max-md:border-gray-100 max-md:placeholder:text-gray-400"
              placeholder="Search invoices..."
              icon="solar:magnifer-linear"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <Link
              href="/invoices/create"
              aria-label="Create Invoice"
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-brand-500 px-3 text-[13px] font-semibold text-neutral-950 active:bg-brand-400 md:hidden"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 2v12M2 8h12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
              <span>New<span className="max-[23rem]:hidden"> invoice</span></span>
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 md:hidden">
            <label className="relative flex rounded-lg has-focus-visible:ring-2 has-focus-visible:ring-brand-500 min-h-11 items-center gap-2 text-xs font-medium text-gray-600">
              <Icon icon="solar:filter-linear" className="shrink-0 text-lg" aria-hidden="true" />
              <span className={filterStatus !== "All" ? "text-brand-300" : ""}>
                {filterStatus === "All" ? "All statuses" : filterStatus}
              </span>
              <Icon icon="solar:alt-arrow-down-linear" className="text-sm" aria-hidden="true" />
              <select
                aria-label="Filter by status"
                value={filterStatus}
                onChange={(e) => changeFilter(e.target.value)}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
              >
                {STATUS_OPTIONS.map(status => <option key={status} value={status}>{status === "All" ? "All statuses" : status}</option>)}
              </select>
            </label>
            <label className="relative flex rounded-lg has-focus-visible:ring-2 has-focus-visible:ring-brand-500 min-h-11 items-center justify-end gap-2 text-xs font-medium text-gray-600">
              <Icon icon="solar:sort-vertical-linear" className="shrink-0 text-lg" aria-hidden="true" />
              <span>{SORT_OPTIONS.find(([field, dir]) => field === sortField && dir === sortDir)?.[2]}</span>
              <Icon icon="solar:alt-arrow-down-linear" className="text-sm" aria-hidden="true" />
              <select
                aria-label="Sort invoices"
                value={`${sortField}-${sortDir}`}
                onChange={(e) => {
                  const option = SORT_OPTIONS[e.target.selectedIndex];
                  setSortField(option[0]);
                  setSortDir(option[1]);
                }}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
              >
                {SORT_OPTIONS.map(([field, dir, label]) => (
                  <option key={`${field}-${dir}`} value={`${field}-${dir}`}>{label}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="hidden md:flex flex-wrap gap-1.5">
            {STATUS_OPTIONS.map((status) => (
              <button
                key={status}
                aria-pressed={filterStatus === status}
                onClick={() => changeFilter(status)}
                className={`min-h-11 md:min-h-8 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition focus-visible:outline-2 focus-visible:outline-brand-500 ${filterStatus === status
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
            <h3 className="font-semibold text-gray-700 text-sm">{inTrash && !searchQuery ? "Trash kosong" : "Tidak ada invoice"}</h3>
            <p className="text-xs text-gray-400 mt-1 max-w-xs mx-auto">
              {inTrash && !searchQuery ? "Invoice yang dipindahkan ke Trash bisa dipulihkan di sini."
                : searchQuery || filterStatus !== "All"
                ? "Tidak ada invoice yang cocok dengan pencarian atau filter."
                : "Belum ada invoice yang dibuat. Klik 'Create Invoice' untuk membuat invoice pertama."}
            </p>
            {(searchQuery || (filterStatus !== "All" && !inTrash)) && (
              <button
                type="button"
                className="mt-3 min-h-11 rounded-lg px-4 text-sm font-medium text-brand-300 active:bg-brand-100 md:hidden"
                onClick={() => {
                  setSearchQuery("");
                  if (!inTrash) changeFilter("All");
                }}
              >
                {inTrash ? "Clear search" : "Reset filters"}
              </button>
            )}
            {!inTrash && <Link href="/invoices/create" className="hidden md:inline-block mt-4">
              <Button variant="primary" size="sm" icon="solar:add-bold">
                Create Invoice
              </Button>
            </Link>}
          </div>
        )}

        {!loading && !error && sortedInvoices.length > 0 && (
          <MobileInvoiceList
            invoices={sortedInvoices}
            moving={moving}
            onRestore={moveInvoice}
            onActions={(invoice) => setContextMenu({ mobile: true, invoice, x: 0, y: 0 })}
          />
        )}

        {/* State 4: Data Table + Split Inspector */}
        {!loading && !error && sortedInvoices.length > 0 && (
          <div className="hidden md:flex items-stretch min-w-0">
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
                        onDoubleClick={() => { if (!inTrash) setInspectorId(inv.id); }}
                        onContextMenu={(e) => {
                          if (inTrash) return;
                          e.preventDefault();
                          setSelectedId(inv.id);
                          setContextMenu({ x: e.clientX, y: e.clientY, invoice: inv });
                        }}
                        className={`group transition cursor-pointer ${
                          isSelected ? "bg-brand-50/60" : "hover:bg-gray-50/60"
                        }`}
                      >
                        <td className="px-4 py-3 md:py-2 font-mono font-medium text-gray-800 whitespace-nowrap">
                          {inTrash ? inv.number : <Link
                            href={`/invoices/${inv.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="hover:text-brand-300 hover:underline"
                          >
                            {inv.number}
                          </Link>}
                        </td>
                        <td className={`px-4 py-3 md:py-2 ${inv.projectName ? "text-gray-700" : "text-gray-400"}`}>
                          {inv.projectName || "-"}
                        </td>
                        <td className="px-4 py-3 md:py-2 text-gray-500 whitespace-nowrap">{inv.date}</td>
                        <td className="px-4 py-3 md:py-2 text-gray-500 whitespace-nowrap">{inv.dueDate}</td>
                        <td className="px-4 py-3 md:py-2 text-gray-800 font-medium whitespace-nowrap tabular-nums">
                          <div>Rp {inv.amount.toLocaleString("id-ID")}</div>
                          {inv.paidAmount > 0 && inv.amount > inv.paidAmount && (
                            <div className="text-[11px] font-normal text-gray-400">
                              Sisa Rp {Math.max(0, inv.amount - inv.paidAmount).toLocaleString("id-ID")}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 md:py-2">
                          <StatusBadge status={inv.status} />
                        </td>
                        <td className="px-3 py-3 md:py-2 text-right">
                          {inTrash ? (
                            <Button
                              type="button"
                              variant="secondary"
                              className="min-h-11 md:min-h-9"
                              aria-label={`Restore ${inv.number}`}
                              disabled={moving}
                              onClick={() => moveInvoice(inv)}
                            >
                              Restore
                            </Button>
                          ) : <button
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
                          </button>}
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

      {contextMenu?.mobile ? (
        <MobileInvoiceActions invoice={contextMenu.invoice} items={actions} onClose={() => setContextMenu(null)} />
      ) : contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          isOpen
          onClose={() => setContextMenu(null)}
          items={[
            {
              label: "Quick Preview",
              icon: "solar:sidebar-minimalistic-linear",
              onClick: () => setInspectorId(contextMenu.invoice.id),
            },
            ...actions,
          ]}
        />
      )}

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={activeModal === "modal-delete"}
        onClose={() => setActiveModal(null)}
        title="Move to Trash"
        maxWidth="sm"
      >
        <div className="text-center py-2">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-3">
            <Icon icon="solar:danger-triangle-bold" className="text-2xl" />
          </div>
          <p className="text-sm text-gray-600">
            Pindahkan {pendingInvoice?.number} ke Trash? Invoice bisa dipulihkan dari filter Trash.
          </p>
          <div className="flex gap-2.5 mt-5">
            <Button variant="secondary" className="flex-1" onClick={() => setActiveModal(null)}>
              Cancel
            </Button>
            <Button variant="danger" className="flex-1" isLoading={moving}
              disabled={!pendingInvoice || pendingInvoice.paidAmount > 0}
              onClick={() => pendingInvoice && moveInvoice(pendingInvoice)}>
              Move to Trash
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
