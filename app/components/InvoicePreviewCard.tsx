import React from "react";
import { StatusBadge } from "@/app/components/ui";
import { InvoicePDFData } from "@/app/components/InvoicePDFDocument";

export interface InvoicePreviewCardProps {
  data: InvoicePDFData;
  compact?: boolean;
}

export const InvoicePreviewCard: React.FC<InvoicePreviewCardProps> = ({ data, compact = false }) => {
  const hasPaymentInfo = !!(data.bankName && data.accountNumber && data.accountHolder);

  return (
    <div
      className={`bg-surface border border-gray-100 rounded-xl2 shadow-card mx-auto print:shadow-none print:border-none print:p-0 ${
        compact ? "p-5 sm:p-6" : "p-6 sm:p-10 max-w-3xl"
      }`}
    >
      <div className={`flex flex-col sm:flex-row sm:justify-between gap-4 ${compact ? "mb-6" : "mb-10"}`}>
        <div>
          <div className="mb-2">
            <img
              src="/logo.png"
              alt={data.companyName || "Business Logo"}
              width={100}
              height={32}
              className="h-7 w-auto object-contain print:hidden"
            />
            <img
              src="/logo-light.png"
              alt={data.companyName || "Business Logo"}
              width={100}
              height={32}
              className="h-7 w-auto object-contain hidden print:block"
            />
          </div>
          {(data.companyEmail || data.companyPhone) && (
            <p className="text-xs text-gray-400 leading-relaxed">
              {data.companyEmail}
              {data.companyEmail && data.companyPhone ? <br /> : null}
              {data.companyPhone}
            </p>
          )}
        </div>
        <div className="sm:text-right">
          <h2 className="text-xl font-semibold text-gray-900 tracking-wide">INVOICE</h2>
          <p className="text-xs font-mono text-gray-400">{data.number}</p>
          {data.projectName && (
            <p className="text-xs text-gray-500 mt-1">
              Project: <span className="font-medium text-gray-700">{data.projectName}</span>
            </p>
          )}
          <div className="mt-2 inline-flex">
            <StatusBadge status={data.status} />
          </div>
        </div>
      </div>

      <div className={`grid grid-cols-1 sm:grid-cols-3 gap-4 border-b border-gray-100 ${compact ? "mb-5 pb-5" : "mb-8 pb-8"}`}>
        <div>
          <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Bill To</p>
          <p className="text-sm font-medium text-gray-800">{data.clientName || "Unspecified Client"}</p>
          <p className="text-xs text-gray-400">{data.clientEmail || "-"}</p>
          <p className="text-xs text-gray-400">{data.clientAddress || "-"}</p>
        </div>
        <div>
          <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Invoice Date</p>
          <p className="text-sm text-gray-700 tabular-nums">{data.date || "-"}</p>
        </div>
        <div>
          <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Due Date</p>
          <p className="text-sm text-gray-700 tabular-nums">{data.dueDate || "-"}</p>
        </div>
      </div>

      <table className={`w-full text-xs sm:text-sm ${compact ? "mb-5" : "mb-8"}`}>
        <thead>
          <tr className="text-left text-gray-400 text-xs border-b border-gray-100">
            <th className="font-medium py-2">Description</th>
            <th className="font-medium py-2 text-center">Qty</th>
            <th className="font-medium py-2 text-right">Price</th>
            <th className="font-medium py-2 text-right">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {data.items.map((item, idx) => (
            <tr key={idx}>
              <td className="py-2.5 text-gray-700">{item.description || "-"}</td>
              <td className="py-2.5 text-center text-gray-500 tabular-nums">{item.quantity}</td>
              <td className="py-2.5 text-right text-gray-500 tabular-nums">
                Rp {item.price.toLocaleString("id-ID")}
              </td>
              <td className="py-2.5 text-right text-gray-700 font-medium tabular-nums">
                Rp {(item.quantity * item.price).toLocaleString("id-ID")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className={`flex justify-end ${compact ? "mb-5" : "mb-8"}`}>
        <div className="w-full sm:w-64 space-y-1.5 text-xs sm:text-sm">
          <div className="flex justify-between text-gray-400">
            <span>Subtotal</span>
            <span className="text-gray-600 tabular-nums">Rp {data.subtotal.toLocaleString("id-ID")}</span>
          </div>
          <div className="flex justify-between text-gray-400">
            <span>Discount</span>
            <span className="text-gray-600 tabular-nums">Rp {data.discount.toLocaleString("id-ID")}</span>
          </div>
          <div className="flex justify-between text-gray-400">
            <span>Tax</span>
            <span className="text-gray-600 tabular-nums">Rp {data.tax.toLocaleString("id-ID")}</span>
          </div>
          <div className="flex justify-between pt-2 border-t border-gray-100 text-sm sm:text-base">
            <span className="font-semibold text-gray-900">TOTAL</span>
            <span className="font-semibold text-brand-400 tabular-nums">
              Rp {data.total.toLocaleString("id-ID")}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-5 border-t border-dashed border-gray-200">
        {hasPaymentInfo && (
          <div>
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1">
              Payment Information
            </p>
            <p className="text-xs sm:text-sm text-gray-700">{data.bankName}</p>
            <p className="text-xs sm:text-sm text-gray-700">{data.accountNumber}</p>
            <p className="text-xs sm:text-sm text-gray-700">{data.accountHolder}</p>
          </div>
        )}
        <div>
          <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Notes</p>
          <p className="text-xs sm:text-sm text-gray-500">{data.notes}</p>
        </div>
      </div>
    </div>
  );
};
