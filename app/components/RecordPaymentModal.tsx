"use client";

import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Input, Modal, Select, useToast } from "@/app/components/ui";
import { useAuth } from "@/app/providers/AuthProvider";
import { queryKeys } from "@/app/lib/queries";
import { invoiceDay } from "@/app/lib/invoiceAccounting";

export interface RecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoiceId: string;
  invoiceNumber: string;
  clientId?: string | null;
  total: number;
  paidAmount: number;
}

export function RecordPaymentModal(props: RecordPaymentModalProps) {
  if (!props.isOpen) return null;
  return <PaymentForm key={props.invoiceId} {...props} />;
}

const PaymentForm: React.FC<RecordPaymentModalProps> = ({
  isOpen,
  onClose,
  invoiceId,
  invoiceNumber,
  clientId,
  total,
  paidAmount,
}) => {
  const { user, supabase } = useAuth();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const remaining = Math.max(0, total - paidAmount);

  const [amount, setAmount] = useState(() => remaining > 0 ? String(remaining) : "");
  const [paidAt, setPaidAt] = useState(() => invoiceDay());
  const [method, setMethod] = useState<string>("Transfer Bank");
  const [note, setNote] = useState<string>("");
  const [saving, setSaving] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      showToast("Nominal pembayaran harus lebih dari 0.", "warning");
      return;
    }

    if (numericAmount > remaining) {
      showToast("Nominal melebihi sisa tagihan.", "warning");
      return;
    }
    if (!paidAt || paidAt > invoiceDay()) {
      showToast("Pilih tanggal pembayaran hari ini atau sebelumnya.", "warning");
      return;
    }

    setSaving(true);
    const { error } = await supabase.rpc("record_invoice_payment", {
      p_invoice_id: invoiceId,
      p_amount: numericAmount,
      p_paid_at: paidAt,
      p_method: method,
      p_note: note.trim() || null,
    });

    if (error) {
      showToast(error.message || "Gagal mencatat pembayaran.", "error");
      queryClient.invalidateQueries({ queryKey: queryKeys.invoiceDetail(invoiceId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices(user?.id) });
      setSaving(false);
      return;
    }

    showToast(`Pembayaran untuk ${invoiceNumber} berhasil dicatat.`, "success");
    queryClient.invalidateQueries({ queryKey: queryKeys.invoices(user?.id) });
    queryClient.invalidateQueries({ queryKey: queryKeys.invoiceDetail(invoiceId) });
    if (clientId) {
      queryClient.invalidateQueries({ queryKey: queryKeys.clientDetail(clientId) });
    }
    setSaving(false);
    onClose();
  };

  const dp50 = Math.round(total * 0.5);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Record Payment · ${invoiceNumber}`} maxWidth="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-lg border border-gray-100 bg-gray-50/60 p-3 space-y-1.5 text-xs">
          <div className="flex justify-between text-gray-400">
            <span>Total Invoice</span>
            <span className="text-gray-700 tabular-nums">Rp {total.toLocaleString("id-ID")}</span>
          </div>
          <div className="flex justify-between text-gray-400">
            <span>Sudah Dibayar</span>
            <span className="text-gray-700 tabular-nums">Rp {paidAmount.toLocaleString("id-ID")}</span>
          </div>
          <div className="flex justify-between pt-1.5 border-t border-gray-100 font-semibold">
            <span className="text-gray-900">Sisa Tagihan</span>
            <span className="text-brand-400 tabular-nums">Rp {remaining.toLocaleString("id-ID")}</span>
          </div>
        </div>

        <div>
          <Input
            label="Nominal Bayar (Rp)"
            type="number"
            min="1"
            max={remaining}
            required
            step="1"
            placeholder="0"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              if (note === "Pelunasan" || note === "DP 50%") setNote("");
            }}
          />
          <div className="flex flex-wrap gap-1.5 mt-2">
            {dp50 > 0 && paidAmount === 0 && (
              <button
                type="button"
                onClick={() => {
                  setAmount(String(dp50));
                  if (!note.trim()) setNote("DP 50%");
                }}
                className="px-2.5 py-1 rounded-md border border-gray-200 bg-gray-50 text-[11px] font-medium text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                DP 50% (Rp {dp50.toLocaleString("id-ID")})
              </button>
            )}
            {remaining > 0 && (
              <button
                type="button"
                onClick={() => {
                  setAmount(String(remaining));
                  if (paidAmount > 0) setNote("Pelunasan");
                }}
                className="px-2.5 py-1 rounded-md border border-gray-200 bg-gray-50 text-[11px] font-medium text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                Lunasi Sisa (Rp {remaining.toLocaleString("id-ID")})
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Tanggal Bayar"
            type="date"
            max={invoiceDay()}
            required
            value={paidAt}
            onChange={(e) => setPaidAt(e.target.value)}
          />
          <Select
            label="Metode"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            options={[
              { value: "Transfer Bank", label: "Transfer Bank" },
              { value: "QRIS", label: "QRIS" },
              { value: "Cash", label: "Cash" },
              { value: "Lainnya", label: "Lainnya" },
            ]}
          />
        </div>

        <Input
          label="Catatan (Opsional)"
          type="text"
          placeholder="e.g. DP 50% / Termin 2 / Pelunasan"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />

        <div className="flex justify-end gap-2.5 pt-2">
          <Button type="button" variant="secondary" size="sm" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" isLoading={saving} disabled={remaining <= 0}>
            Save Payment
          </Button>
        </div>
      </form>
    </Modal>
  );
};
