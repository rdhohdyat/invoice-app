import React from "react";
import { StatusBadge } from "@/app/components/ui";
import { InvoicePDFData } from "@/app/components/InvoicePDFDocument";
import { getInvoiceLabels, getLocalizedStatusLabel } from "@/app/lib/invoiceLabels";

export interface InvoicePreviewCardProps {
  data: InvoicePDFData;
  compact?: boolean;
}

export const InvoicePreviewCard: React.FC<InvoicePreviewCardProps> = ({ data, compact = false }) => {
  const labels = getInvoiceLabels(data.language);
  const statusLabel = getLocalizedStatusLabel(data.status, data.language);
  const hasBankInfo = !!(data.bankName && data.accountNumber && data.accountHolder);
  const hasPaymentInfo = hasBankInfo || Boolean(data.qrisImageUrl);
  const paidAmount = Number(data.paidAmount) || 0;
  const balanceDue = Math.max(0, data.total - paidAmount);

  return (
    <div
      className={`bg-surface border border-gray-100 rounded-xl2 shadow-card mx-auto print:shadow-none print:border-none print:p-0 print:max-w-none ${
        compact ? "p-4 sm:p-5" : "invoice-paper p-4 sm:p-5 max-w-2xl"
      }`}
    >
      <div className={`flex flex-col sm:flex-row sm:justify-between gap-3 ${compact ? "mb-4" : "mb-4"}`}>
        <div>
          <div className="mb-1">
            <img
              src="/logo.png"
              alt={data.companyName || "Business Logo"}
              width={100}
              height={32}
              className="h-6 w-auto object-contain print:hidden"
            />
            <img
              src="/logo-light.png"
              alt={data.companyName || "Business Logo"}
              width={100}
              height={32}
              className="h-6 w-auto object-contain hidden print:block"
            />
          </div>
          {(data.companyEmail || data.companyPhone) && (
            <p className="text-[11px] text-gray-400 leading-snug">
              {data.companyEmail}
              {data.companyEmail && data.companyPhone ? " · " : null}
              {data.companyPhone}
            </p>
          )}
        </div>
        <div className="sm:text-right">
          <div className="flex sm:justify-end items-center gap-2">
            <h2 className="text-base font-semibold text-gray-900 tracking-wide">{labels.title}</h2>
            <StatusBadge status={data.status} label={statusLabel} />
          </div>
          <p className="text-xs font-mono text-gray-400 mt-0.5">{data.number}</p>
          {data.projectName && (
            <p className="text-[11px] text-gray-500 mt-0.5">
              {labels.project}: <span className="font-medium text-gray-700">{data.projectName}</span>
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-b border-gray-100 mb-3.5 pb-3.5">
        <div>
          <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-0.5">{labels.billTo}</p>
          <p className="text-xs sm:text-sm font-medium text-gray-800">{data.clientName || labels.unspecifiedClient}</p>
          <p className="text-[11px] text-gray-400">{data.clientEmail || "-"}</p>
          <p className="text-[11px] text-gray-400">{data.clientAddress || "-"}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-0.5">{labels.invoiceDate}</p>
          <p className="text-xs sm:text-sm text-gray-700 tabular-nums">{data.date || "-"}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-0.5">{labels.dueDate}</p>
          <p className="text-xs sm:text-sm text-gray-700 tabular-nums">{data.dueDate || "-"}</p>
        </div>
      </div>

      <table className="w-full text-xs mb-3.5">
        <thead>
          <tr className="text-left text-gray-400 text-[11px] border-b border-gray-100">
            <th className="font-medium py-1.5">{labels.description}</th>
            <th className="font-medium py-1.5 text-center">{labels.qty}</th>
            <th className="font-medium py-1.5 text-right">{labels.price}</th>
            <th className="font-medium py-1.5 text-right">{labels.total}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {data.items.map((item, idx) => (
            <tr key={idx}>
              <td className="py-1.5 text-gray-700">{item.description || "-"}</td>
              <td className="py-1.5 text-center text-gray-500 tabular-nums">{item.quantity}</td>
              <td className="py-1.5 text-right text-gray-500 tabular-nums">
                Rp {item.price.toLocaleString("id-ID")}
              </td>
              <td className="py-1.5 text-right text-gray-700 font-medium tabular-nums">
                Rp {(item.quantity * item.price).toLocaleString("id-ID")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="invoice-summary flex justify-end mb-3.5">
        <div className="w-full sm:w-60 space-y-1 text-xs">
          <div className="flex justify-between text-gray-400">
            <span>{labels.subtotal}</span>
            <span className="text-gray-600 tabular-nums">Rp {data.subtotal.toLocaleString("id-ID")}</span>
          </div>
          <div className="flex justify-between text-gray-400">
            <span>{labels.discount}</span>
            <span className="text-gray-600 tabular-nums">Rp {data.discount.toLocaleString("id-ID")}</span>
          </div>
          <div className="flex justify-between text-gray-400">
            <span>{labels.tax}</span>
            <span className="text-gray-600 tabular-nums">Rp {data.tax.toLocaleString("id-ID")}</span>
          </div>
          <div className="flex justify-between pt-1.5 border-t border-gray-100 text-sm">
            <span className="font-semibold text-gray-900">{labels.grandTotal}</span>
            <span className="font-semibold text-brand-400 tabular-nums">
              Rp {data.total.toLocaleString("id-ID")}
            </span>
          </div>
          {paidAmount > 0 && (
            <>
              <div className="flex justify-between text-gray-400">
                <span>{labels.paid}</span>
                <span className="text-gray-600 tabular-nums">- Rp {paidAmount.toLocaleString("id-ID")}</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-gray-100 text-xs font-semibold">
                <span className="text-gray-900">{labels.balanceDue}</span>
                <span className={`tabular-nums ${balanceDue > 0 ? "text-amber-400" : "text-brand-400"}`}>
                  Rp {balanceDue.toLocaleString("id-ID")}
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-dashed border-gray-200">
        {hasPaymentInfo && (
          <div className="flex flex-wrap items-start gap-4">
            {hasBankInfo && (
              <div>
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-0.5">
                  {labels.paymentInfo}
                </p>
                <p className="text-xs text-gray-700">{data.bankName}</p>
                <p className="text-xs text-gray-700">{data.accountNumber}</p>
                <p className="text-xs text-gray-700">{data.accountHolder}</p>
              </div>
            )}
            {data.qrisImageUrl && (
              <div>
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">
                  {labels.scanQris}
                </p>
                <div className="inline-block bg-white p-1 rounded-lg border border-gray-200">
                  <img
                    src={data.qrisImageUrl}
                    alt="QRIS Payment"
                    className="max-h-24 w-auto max-w-[100px] object-contain block"
                  />
                </div>
              </div>
            )}
          </div>
        )}
        <div>
          <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-0.5">{labels.notes}</p>
          <p className="text-xs text-gray-500">{data.notes || labels.defaultNotes}</p>
        </div>
      </div>
    </div>
  );
};
