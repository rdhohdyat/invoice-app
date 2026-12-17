import React from "react";

export type StatusVariant = "paid" | "unpaid" | "partial" | "overdue" | "draft" | "sent" | "cancelled";

export interface StatusBadgeProps {
  status: StatusVariant | string;
  label?: string;
}

// Color carries the invoice state; the label carries it too, so the badge
// still reads without color.
const statusStyles: Record<string, { className: string; label: string }> = {
  paid: { className: "bg-emerald-50 text-emerald-300", label: "Paid" },
  unpaid: { className: "bg-amber-50 text-amber-300", label: "Unpaid" },
  partial: { className: "bg-violet-50 text-violet-300", label: "Partial" },
  overdue: { className: "bg-red-50 text-red-300", label: "Overdue" },
  draft: { className: "bg-gray-100 text-gray-600", label: "Draft" },
  sent: { className: "bg-blue-50 text-blue-300", label: "Sent" },
  cancelled: { className: "bg-gray-100 text-gray-500 line-through", label: "Cancelled" },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label }) => {
  const key = status.toLowerCase();
  const style = statusStyles[key] || {
    className: "bg-gray-100 text-gray-600",
    label: status.charAt(0).toUpperCase() + status.slice(1),
  };

  return <span className={`status-badge ${style.className}`}>{label || style.label}</span>;
};
