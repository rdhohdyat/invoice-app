"use client";

import React, { useState, useEffect, useMemo, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { Button, Input, Select, useToast } from "@/app/components/ui";
import { InvoicePreviewCard } from "@/app/components/InvoicePreviewCard";
import { InvoicePDFData } from "@/app/components/InvoicePDFDocument";
import { useAuth } from "@/app/providers/AuthProvider";
import { queryKeys, useClients, useInvoiceDetail, useInvoices, useProfile } from "@/app/lib/queries";
import { InvoiceStatus } from "@/app/lib/types";

interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  price: number;
}

function EditInvoiceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const invoiceIdParam = searchParams.get("id");

  const queryClient = useQueryClient();
  const { user, loading: authLoading, supabase } = useAuth();
  const { data: rawClients } = useClients();
  const { data: profile } = useProfile();
  const { data: rawInvoices, isLoading: invoicesLoading } = useInvoices();

  const targetInvoiceId = invoiceIdParam ?? rawInvoices?.[0]?.id ?? null;
  const {
    data: targetInv,
    isLoading: detailLoading,
    error: detailError,
  } = useInvoiceDetail(targetInvoiceId);

  const clients = useMemo(
    () => [...(rawClients ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [rawClients]
  );

  const [updating, setUpdating] = useState<boolean>(false);

  const [invoiceId, setInvoiceId] = useState<string>("");
  const [invoiceNumber, setInvoiceNumber] = useState<string>("INV-2026-001");
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [projectName, setProjectName] = useState<string>("");
  const [invoiceDate, setInvoiceDate] = useState<string>("");
  const [dueDate, setDueDate] = useState<string>("");
  const [status, setStatus] = useState<InvoiceStatus>("draft");
  const [notes, setNotes] = useState<string>("");

  const [bankName, setBankName] = useState<string>("");
  const [accountNumber, setAccountNumber] = useState<string>("");
  const [accountHolder, setAccountHolder] = useState<string>("");

  const [items, setItems] = useState<InvoiceLineItem[]>([]);
  const [discount, setDiscount] = useState<number>(0);
  const [taxRate, setTaxRate] = useState<number>(10);
  const [mobileTab, setMobileTab] = useState<"form" | "preview">("form");
  const hydratedIdRef = useRef<string | null>(null);

  const { showToast } = useToast();

  const businessProfile = useMemo(
    () => ({
      companyName: profile?.company_name || profile?.full_name || "",
      companyEmail: profile?.email || user?.email || "",
      companyPhone: profile?.phone || "",
    }),
    [profile, user]
  );

  useEffect(() => {
    if (detailError || (targetInvoiceId && !detailLoading && targetInv === null)) {
      showToast("Invoice tidak ditemukan.", "error");
    }
  }, [detailError, targetInvoiceId, detailLoading, targetInv, showToast]);

  useEffect(() => {
    if (!targetInv || hydratedIdRef.current === targetInv.id) return;
    hydratedIdRef.current = targetInv.id;

    setInvoiceId(targetInv.id);
    setInvoiceNumber(targetInv.number);
    setSelectedClientId(targetInv.client_id || "");
    setProjectName(targetInv.project_name || "");
    setInvoiceDate(targetInv.date);
    setDueDate(targetInv.due_date);
    setStatus(targetInv.status as InvoiceStatus);
    setNotes(targetInv.notes || "");
    setDiscount(Number(targetInv.discount) || 0);

    setBankName(targetInv.bank_name || "");
    setAccountNumber(targetInv.account_number || "");
    setAccountHolder(targetInv.account_holder || "");

    const sub = Number(targetInv.subtotal) || 0;
    const disc = Number(targetInv.discount) || 0;
    const tx = Number(targetInv.tax) || 0;
    const storedRate = Number(targetInv.tax_rate) || 0;
    if (storedRate > 0) {
      setTaxRate(storedRate);
    } else if (tx > 0 && sub - disc > 0) {
      setTaxRate(Math.round((tx / (sub - disc)) * 100));
    } else {
      setTaxRate(0);
    }

    if (targetInv.invoice_items && targetInv.invoice_items.length > 0) {
      const mappedItems: InvoiceLineItem[] = targetInv.invoice_items.map(
        (it: { id: string; description: string; quantity: number; price: number }) => ({
          id: it.id,
          description: it.description,
          quantity: Number(it.quantity) || 1,
          price: Number(it.price) || 0,
        })
      );
      setItems(mappedItems);
    } else {
      setItems([{ id: "1", description: "Service Item", quantity: 1, price: 0 }]);
    }
  }, [targetInv]);

  const loading =
    authLoading ||
    (!invoiceIdParam && invoicesLoading && !rawInvoices) ||
    (Boolean(targetInvoiceId) && detailLoading && !targetInv);

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      { id: String(Date.now()), description: "", quantity: 1, price: 0 },
    ]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) {
      showToast("Invoice minimal memiliki 1 item.", "warning");
      return;
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleItemChange = (id: string, field: keyof InvoiceLineItem, value: any) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  // Calculations
  const subtotal = items.reduce((acc, item) => acc + item.quantity * item.price, 0);
  const taxAmount = Math.round((Math.max(0, subtotal - discount) * taxRate) / 100);
  const total = Math.max(0, subtotal - discount + taxAmount);

  const selectedClient = clients.find((c) => c.id === selectedClientId);
  const previewData: InvoicePDFData = {
    number: invoiceNumber,
    projectName: projectName.trim() || undefined,
    status,
    date: invoiceDate,
    dueDate,
    companyName: businessProfile.companyName,
    companyEmail: businessProfile.companyEmail,
    companyPhone: businessProfile.companyPhone,
    clientName: selectedClient?.name || "Unspecified Client",
    clientEmail: selectedClient?.email || "-",
    clientAddress: selectedClient?.address || "-",
    items: items.map(({ description, quantity, price }) => ({ description, quantity, price })),
    subtotal,
    discount,
    tax: taxAmount,
    total,
    bankName,
    accountNumber,
    accountHolder,
    notes,
  };

  const handleUpdateInvoice = async () => {
    if (!invoiceId) return;
    if (!selectedClientId) {
      showToast("Pilih Client terlebih dahulu.", "warning");
      return;
    }

    setUpdating(true);

    const { data, error: rpcErr } = await supabase.rpc("update_invoice_with_items", {
      p_invoice_id: invoiceId,
      p_invoice: {
        client_id: selectedClientId,
        project_name: projectName.trim() || null,
        status,
        date: invoiceDate,
        due_date: dueDate,
        discount,
        tax_rate: taxRate,
        bank_name: bankName,
        account_number: accountNumber,
        account_holder: accountHolder,
        notes,
      },
      p_items: items.map(({ description, quantity, price }) => ({ description, quantity, price })),
    });

    if (rpcErr || !data) {
      showToast(rpcErr?.message || "Gagal memperbarui invoice.", "error");
    } else {
      showToast(`Invoice ${invoiceNumber} berhasil diperbarui!`, "success");
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices(user?.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.invoiceDetail(invoiceId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.clientDetail(selectedClientId) });
      router.push(`/invoices/${invoiceId}`);
    }
    setUpdating(false);
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-xs text-gray-400">
        Memuat data edit invoice dari Supabase...
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <Link
            href="/invoices"
            className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-600 mb-1.5 cursor-pointer"
          >
            <Icon icon="solar:arrow-left-linear" /> Back to Invoices
          </Link>
          <h1 className="text-xl font-semibold text-gray-900">Edit Invoice {invoiceNumber}</h1>
        </div>
        <div className="flex gap-2.5">
          <Link href="/invoices">
            <Button variant="secondary" size="sm">Cancel</Button>
          </Link>
          <Button
            variant="primary"
            size="sm"
            icon="solar:disk-bold"
            isLoading={updating}
            onClick={handleUpdateInvoice}
          >
            Update Invoice
          </Button>
        </div>
      </div>

      {/* Mobile / Tablet Form vs Preview Toggle */}
      <div className="flex xl:hidden gap-1.5 mb-4 p-1 rounded-lg bg-surface border border-gray-100 w-fit">
        <button
          type="button"
          onClick={() => setMobileTab("form")}
          className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition ${
            mobileTab === "form" ? "bg-brand-50 text-brand-300" : "text-gray-400 hover:text-gray-700"
          }`}
        >
          Form
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("preview")}
          className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition ${
            mobileTab === "preview" ? "bg-brand-50 text-brand-300" : "text-gray-400 hover:text-gray-700"
          }`}
        >
          Preview
        </button>
      </div>

      <div className="xl:grid xl:grid-cols-12 xl:gap-6 items-start">
        <div className={`xl:col-span-6 space-y-5 ${mobileTab === "preview" ? "hidden xl:block" : ""}`}>
          {/* Invoice Info */}
          <div className="bg-surface border border-gray-100 rounded-xl2 shadow-soft p-5">
            <h3 className="font-semibold text-gray-900 text-sm mb-4">Invoice Information</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Invoice Number" value={invoiceNumber} disabled />
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Client *</label>
                <select
                  value={selectedClientId}
                  onChange={(e) => setSelectedClientId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200"
                >
                  <option value="">-- Select Client --</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.company ? `(${c.company})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <Input
                label="Invoice Date"
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
              />
              <Input
                label="Due Date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
              <Select
                label="Status"
                value={status}
                onChange={(e) => setStatus(e.target.value as InvoiceStatus)}
                options={[
                  { value: "draft", label: "Draft" },
                  { value: "sent", label: "Sent" },
                  { value: "unpaid", label: "Unpaid" },
                  { value: "paid", label: "Paid" },
                  { value: "overdue", label: "Overdue" },
                  { value: "cancelled", label: "Cancelled" },
                ]}
              />
              <Input
                label="Project Name (Optional)"
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="e.g. Company Profile Website"
              />
            </div>
          </div>

          {/* Invoice Items */}
          <div className="bg-surface border border-gray-100 rounded-xl2 shadow-soft p-5">
            <h3 className="font-semibold text-gray-900 text-sm mb-4">Invoice Items</h3>
            <div className="hidden sm:grid grid-cols-12 gap-2 text-xs font-medium text-gray-400 px-1 mb-2">
              <span className="col-span-5">Description</span>
              <span className="col-span-2">Quantity</span>
              <span className="col-span-2">Price</span>
              <span className="col-span-2">Total</span>
              <span className="col-span-1 text-right">Action</span>
            </div>
            <div className="space-y-2.5">
              {items.map((item) => (
                <div key={item.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={item.description}
                    placeholder="Item description"
                    onChange={(e) => handleItemChange(item.id, "description", e.target.value)}
                    className="col-span-12 sm:col-span-5 px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200"
                  />
                  <input
                    type="number"
                    min="1"
                    value={item.quantity}
                    onChange={(e) =>
                      handleItemChange(item.id, "quantity", Math.max(1, parseInt(e.target.value) || 1))
                    }
                    className="col-span-4 sm:col-span-2 px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200 text-center"
                  />
                  <input
                    type="number"
                    value={item.price}
                    onChange={(e) =>
                      handleItemChange(item.id, "price", parseInt(e.target.value) || 0)
                    }
                    className="col-span-5 sm:col-span-2 px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200"
                  />
                  <span className="col-span-2 sm:col-span-2 text-sm font-medium text-gray-700 px-1">
                    Rp{(item.quantity * item.price).toLocaleString("id-ID")}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(item.id)}
                    className="col-span-1 text-gray-300 hover:text-red-500 p-1 rounded hover:bg-gray-100 flex items-center justify-center"
                  >
                    <Icon icon="solar:trash-bin-trash-linear" />
                  </button>
                </div>
              ))}
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-4"
              icon="solar:add-circle-bold"
              onClick={handleAddItem}
            >
              Add Item
            </Button>
          </div>

          <div className="bg-surface border border-gray-100 rounded-xl2 shadow-soft p-5">
            <h3 className="font-semibold text-gray-900 text-sm mb-3">Payment Bank Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Bank Name</label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. Bank BCA"
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Account Number</label>
                <input
                  type="text"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="e.g. 1234567890"
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Account Holder</label>
                <input
                  type="text"
                  value={accountHolder}
                  onChange={(e) => setAccountHolder(e.target.value)}
                  placeholder="e.g. Ridho Hidayat"
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200"
                />
              </div>
            </div>
          </div>

          <div className="bg-surface border border-gray-100 rounded-xl2 shadow-soft p-5">
            <h3 className="font-semibold text-gray-900 text-sm mb-3">Notes & Terms</h3>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200 placeholder:text-gray-300"
            ></textarea>
          </div>

          {/* Summary */}
          <div className="bg-surface border border-gray-100 rounded-xl2 shadow-soft p-5">
            <h3 className="font-semibold text-gray-900 text-sm mb-4">Summary</h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-gray-500">
                <span>Subtotal</span>
                <span className="font-medium text-gray-800">Rp {subtotal.toLocaleString("id-ID")}</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-gray-500">
                <span>Diskon (Rp)</span>
                <input
                  type="number"
                  value={discount}
                  onChange={(e) => setDiscount(Math.max(0, parseInt(e.target.value) || 0))}
                  className="w-28 px-2 py-1 rounded-lg border border-gray-200 text-right text-sm"
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-gray-500">
                <span>Pajak (%)</span>
                <input
                  type="number"
                  value={taxRate}
                  onChange={(e) => setTaxRate(Math.max(0, parseInt(e.target.value) || 0))}
                  className="w-20 px-2 py-1 rounded-lg border border-gray-200 text-right text-sm"
                />
              </div>
              <div className="flex justify-between text-xs text-gray-400">
                <span>Nominal Pajak</span>
                <span>Rp {taxAmount.toLocaleString("id-ID")}</span>
              </div>
              <div className="flex justify-between pt-3 border-t border-gray-100 text-base font-semibold">
                <span className="text-gray-900">Total</span>
                <span className="text-brand-600">Rp {total.toLocaleString("id-ID")}</span>
              </div>
            </div>

            <Button
              variant="primary"
              size="sm"
              className="w-full mt-5"
              isLoading={updating}
              onClick={handleUpdateInvoice}
            >
              Update Invoice
            </Button>
          </div>
        </div>

        {/* Live Preview Column */}
        <div className={`xl:col-span-6 xl:sticky xl:top-4 mt-5 xl:mt-0 ${mobileTab === "form" ? "hidden xl:block" : ""}`}>
          <p className="text-[11px] font-medium text-gray-400 mb-2 select-none">Live Preview</p>
          <InvoicePreviewCard data={previewData} compact />
        </div>
      </div>
    </div>
  );
}

export default function EditInvoicePage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-xs text-gray-400">Loading Edit Form...</div>}>
      <EditInvoiceContent />
    </Suspense>
  );
}
