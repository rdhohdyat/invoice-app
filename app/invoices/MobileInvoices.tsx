import { useEffect, useRef } from "react";
import Link from "next/link";
import { Icon } from "@iconify/react";
import { StatusBadge } from "@/app/components/ui";
import type { ContextMenuItem } from "@/app/components/ui/ContextMenu";
import type { InvoiceDisplayItem } from "./page";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatDate(date: string) {
  return date ? dateFormat.format(new Date(date)) : "—";
}

function InvoiceAmount({ invoice }: { invoice: InvoiceDisplayItem }) {
  const remaining = invoice.amount - invoice.paidAmount;
  return (
    <div className="min-w-0 tabular-nums [overflow-wrap:anywhere]">
      <p className="font-semibold text-base text-gray-900">Rp {invoice.amount.toLocaleString("id-ID")}</p>
      {invoice.paidAmount > 0 && remaining > 0 && (
        <p className="text-xs text-amber-300">Sisa Rp {remaining.toLocaleString("id-ID")}</p>
      )}
    </div>
  );
}

interface MobileListProps {
  invoices: InvoiceDisplayItem[];
  moving: boolean;
  onRestore: (invoice: InvoiceDisplayItem) => void;
  onActions: (invoice: InvoiceDisplayItem) => void;
}

function InvoiceSummary({ invoice }: { invoice: InvoiceDisplayItem }) {
  const showDue = invoice.dueDate && invoice.status !== "paid" && invoice.status !== "cancelled";
  return (
    <>
      <div className={`flex min-h-11 items-center gap-2 ${invoice.deleted ? "pr-16" : "pr-10"}`}>
        <span className="truncate font-mono text-xs font-medium text-gray-500">{invoice.number}</span>
        <StatusBadge status={invoice.status} />
      </div>
      <p className="truncate text-sm font-semibold text-gray-900">{invoice.clientName}</p>
      {invoice.projectName && <p className="mt-0.5 truncate text-xs text-gray-400">{invoice.projectName}</p>}
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <InvoiceAmount invoice={invoice} />
        <p className={`text-xs ${invoice.status === "overdue" ? "text-red-300" : "text-gray-400"}`}>
          {showDue ? `Due ${formatDate(invoice.dueDate)}` : `Issued ${formatDate(invoice.date)}`}
        </p>
      </div>
    </>
  );
}

export function MobileInvoiceList({ invoices, moving, onRestore, onActions }: MobileListProps) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:hidden" aria-label="Invoices">
      {invoices.map((inv) => (
        <li key={inv.id} className="relative min-w-0 rounded-xl2 border border-gray-100 bg-surface">
          {inv.deleted ? (
            <>
              <div className="px-4 pb-3.5 pt-1.5">
                <InvoiceSummary invoice={inv} />
              </div>
              <button
                type="button"
                disabled={moving}
                onClick={() => onRestore(inv)}
                aria-label={`Restore ${inv.number}`}
                className="absolute top-1.5 right-2 min-h-11 rounded-lg px-2 text-xs font-semibold text-brand-300 active:bg-brand-100 disabled:opacity-50"
              >
                Restore
              </button>
            </>
          ) : (
            <>
              <Link
                href={`/invoices/${inv.id}`}
                aria-label={inv.number}
                className="block h-full rounded-xl2 px-4 pb-3.5 pt-1.5 active:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <InvoiceSummary invoice={inv} />
              </Link>
              <button
                type="button"
                aria-label={`Actions for invoice ${inv.number}`}
                aria-haspopup="dialog"
                onClick={() => onActions(inv)}
                className="absolute top-1.5 right-2 grid size-11 place-items-center rounded-lg text-gray-500 active:bg-gray-100 focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <circle cx="4" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="16" cy="10" r="1.6" />
                </svg>
              </button>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

interface MobileActionsProps {
  invoice: InvoiceDisplayItem;
  items: ContextMenuItem[];
  onClose: () => void;
}

export function MobileInvoiceActions({ invoice, items, onClose }: MobileActionsProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      id="invoice-actions"
      ref={dialog}
      aria-labelledby="invoice-actions-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className="fixed inset-x-0 bottom-0 top-auto mx-auto mb-0 w-full max-w-lg max-h-[95dvh] overflow-y-auto overscroll-contain rounded-t-2xl bg-surface text-gray-800 backdrop:bg-black/60"
    >
      <div className="px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3">
          <h2 id="invoice-actions-title" className="min-w-0 font-mono text-sm font-semibold [overflow-wrap:anywhere]">{invoice.number}</h2>
          <StatusBadge status={invoice.status} />
          <button type="button" aria-label="Close actions" onClick={() => dialog.current?.close()}
            className="ml-auto -mr-1.5 grid size-11 shrink-0 place-items-center rounded-lg active:bg-gray-100">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="mb-3 space-y-1 border-b border-gray-100 pb-4 text-sm [overflow-wrap:anywhere]">
          <p className="font-medium">{invoice.clientName}</p>
          {invoice.projectName && <p className="text-gray-500">{invoice.projectName}</p>}
          <p className="text-xs text-gray-400">Issued {formatDate(invoice.date)} · Due {formatDate(invoice.dueDate)}</p>
          <InvoiceAmount invoice={invoice} />
        </div>
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            className={`flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-sm font-medium active:bg-gray-100 ${item.danger ? "text-red-400" : "text-gray-800"}`}
            onClick={() => {
              dialog.current?.close();
              item.onClick();
            }}
          >
            {item.icon && <Icon icon={item.icon} className="text-lg" aria-hidden="true" />}
            {item.label}
          </button>
        ))}
      </div>
    </dialog>
  );
}
