"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { Button, ComboboxOption, CreatableCombobox, useToast } from "@/app/components/ui";
import { InvoicePreviewCard } from "@/app/components/InvoicePreviewCard";
import { InvoicePDFData } from "@/app/components/InvoicePDFDocument";
import { invoiceDay } from "@/app/lib/invoiceAccounting";
import { useAuth } from "@/app/providers/AuthProvider";
import { queryKeys, useClients, useProfile, useServices } from "@/app/lib/queries";

interface InvoiceFormItem {
  id: string;
  description: string;
  quantity: number;
  price: number;
}

export default function CreateInvoicePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { user, supabase } = useAuth();

  const { data: rawClients } = useClients();
  const { data: rawServices } = useServices();
  const { data: profile } = useProfile();

  const clients = useMemo(
    () => [...(rawClients ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [rawClients]
  );
  const services = useMemo(
    () => [...(rawServices ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [rawServices]
  );

  const clientOptions = useMemo<ComboboxOption[]>(
    () =>
      clients.map((c) => ({
        id: c.id,
        label: c.name,
        sublabel: c.company || undefined,
      })),
    [clients]
  );

  const serviceOptions = useMemo<ComboboxOption[]>(
    () =>
      services.map((s) => ({
        id: s.id,
        label: s.name,
        sublabel: `Rp ${(Number(s.price) || 0).toLocaleString("id-ID")}`,
      })),
    [services]
  );

  const [saving, setSaving] = useState<boolean>(false);

  // Form states
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [clientInput, setClientInput] = useState<string>("");
  const [projectName, setProjectName] = useState<string>("");
  const [date, setDate] = useState<string>(() => invoiceDay());
  const [dueDate, setDueDate] = useState<string>(() =>
    invoiceDay(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000))
  );
  const [items, setItems] = useState<InvoiceFormItem[]>([
    { id: "1", description: "Website Development", quantity: 1, price: 3000000 },
  ]);
  const [discount, setDiscount] = useState<number>(0);
  const [taxRate, setTaxRate] = useState<number>(11); // 11% tax default
  const [notes, setNotes] = useState<string>("Thank you for your business.");

  const [bankName, setBankName] = useState<string>("");
  const [accountNumber, setAccountNumber] = useState<string>("");
  const [accountHolder, setAccountHolder] = useState<string>("");
  const [includeQris, setIncludeQris] = useState<boolean>(true);
  const profileHydratedRef = useRef(false);
  const [mobileTab, setMobileTab] = useState<"form" | "preview">("form");

  // Populate default bank info once when profile is available
  useEffect(() => {
    if (!profile || profileHydratedRef.current) return;
    profileHydratedRef.current = true;
    setBankName(profile.bank_name || "");
    setAccountNumber(profile.account_number || "");
    setAccountHolder(profile.account_holder || "");
  }, [profile]);

  const businessProfile = useMemo(
    () => ({
      companyName: profile?.company_name || profile?.full_name || "",
      companyEmail: profile?.email || user?.email || "",
      companyPhone: profile?.phone || "",
    }),
    [profile, user]
  );

  // Item calculations
  const subtotal = items.reduce((acc, item) => acc + item.quantity * item.price, 0);
  const taxAmount = Math.round((Math.max(0, subtotal - discount) * taxRate) / 100);
  const total = Math.max(0, subtotal - discount + taxAmount);

  const selectedClient = clients.find((c) => c.id === selectedClientId);
  const activeQrisUrl = includeQris ? profile?.qris_image_url || null : null;
  const previewData: InvoicePDFData = {
    number: "DRAFT (Auto)",
    projectName: projectName.trim() || undefined,
    language: profile?.invoice_language === "en" ? "en" : "id",
    status: "draft",
    date,
    dueDate,
    companyName: businessProfile.companyName,
    companyEmail: businessProfile.companyEmail,
    companyPhone: businessProfile.companyPhone,
    clientName: selectedClient?.name || clientInput.trim() || "Unspecified Client",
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
    qrisImageUrl: activeQrisUrl,
    notes,
  };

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

  const handleItemDescriptionChange = (index: number, value: string, selectedOption?: ComboboxOption) => {
    const srv = selectedOption ? services.find((s) => s.id === selectedOption.id) : undefined;
    setItems((prev) =>
      prev.map((item, i) =>
        i === index
          ? {
              ...item,
              description: value,
              price: srv ? Number(srv.price) || 0 : item.price,
            }
          : item
      )
    );
  };

  const handleSaveInvoice = async (status: "draft" | "sent" = "sent") => {
    const trimmedClient = clientInput.trim();
    if (!selectedClientId && !trimmedClient) {
      showToast("Pilih atau ketik nama client terlebih dahulu.", "warning");
      return;
    }
    if (items.some((i) => !i.description.trim())) {
      showToast("Deskripsi semua item wajib diisi.", "warning");
      return;
    }

    setSaving(true);

    const { data, error } = await supabase.rpc("create_invoice_with_items", {
      p_invoice: {
        client_id: selectedClientId || null,
        client_name: selectedClientId ? null : trimmedClient,
        project_name: projectName.trim() || null,
        status,
        date,
        due_date: dueDate,
        discount,
        tax_rate: taxRate,
        bank_name: bankName,
        account_number: accountNumber,
        account_holder: accountHolder,
        qris_image_url: activeQrisUrl,
        notes,
      },
      p_items: items.map(({ description, quantity, price }) => ({ description, quantity, price })),
    });

    if (error || !data) {
      showToast(error?.message || "Gagal membuat invoice.", "error");
      setSaving(false);
      return;
    }

    showToast(`Invoice ${data.number} berhasil dibuat!`, "success");
    queryClient.invalidateQueries({ queryKey: queryKeys.invoices(user?.id) });
    if (!selectedClientId) {
      queryClient.invalidateQueries({ queryKey: queryKeys.clients(user?.id) });
    }
    if (data.client_id) {
      queryClient.invalidateQueries({ queryKey: queryKeys.clientDetail(data.client_id) });
    }
    router.push(`/invoices/${data.id}`);
    setSaving(false);
  };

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
          <h1 className="text-xl font-semibold text-gray-900">Create Invoice</h1>
        </div>
        <div className="flex gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            isLoading={saving}
            onClick={() => handleSaveInvoice("draft")}
          >
            Save Draft
          </Button>
          <Button
            variant="primary"
            size="sm"
            isLoading={saving}
            onClick={() => handleSaveInvoice("sent")}
          >
            Save & Send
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
          {/* Invoice Header Form */}
          <div className="bg-surface border border-gray-100 rounded-xl2 shadow-soft p-5">
            <h3 className="font-semibold text-gray-900 text-sm mb-4">Invoice Information</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Invoice Number</label>
                <input
                  type="text"
                  value="Dibuat otomatis saat disimpan"
                  disabled
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm bg-gray-50 text-gray-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Client *</label>
                <CreatableCombobox
                  aria-label="Client"
                  value={clientInput}
                  options={clientOptions}
                  allowCreateHint={true}
                  placeholder="Pilih atau ketik nama client..."
                  emptyMessage="Ketik nama client baru"
                  onChange={(val, opt) => {
                    setClientInput(val);
                    setSelectedClientId(opt?.id || "");
                  }}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Invoice Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Due Date</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Project Name (Optional)</label>
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="e.g. Company Profile Website"
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200 placeholder:text-gray-300"
                />
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="bg-surface border border-gray-100 rounded-xl2 shadow-soft p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-900 text-sm">Invoice Items</h3>
              {services.length > 0 && (
                <span className="text-xs text-gray-400">Pilih dari Master Service atau ketik manual</span>
              )}
            </div>

            <div className="space-y-3">
              {items.map((item, index) => (
                <div key={item.id} className="p-3 bg-gray-50/70 rounded-lg border border-gray-100 space-y-2">
                  <div>
                    <CreatableCombobox
                      aria-label={`Item ${index + 1} description`}
                      value={item.description}
                      options={serviceOptions}
                      allowCreateHint={false}
                      placeholder="Pilih dari Service atau ketik item baru..."
                      emptyMessage="Tekan simpan atau lanjut isi harga untuk item baru"
                      onChange={(val, opt) => handleItemDescriptionChange(index, val, opt)}
                    />
                  </div>

                  <div className="grid grid-cols-12 gap-2 items-center pt-1">
                    <div className="col-span-4 sm:col-span-3">
                      <label className="block text-[10px] text-gray-400 mb-0.5">Qty</label>
                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((it, i) =>
                              i === index ? { ...it, quantity: Math.max(1, parseInt(e.target.value) || 1) } : it
                            )
                          )
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-gray-200 text-sm bg-surface text-center focus:outline-none focus:ring-2 focus:ring-brand-200"
                      />
                    </div>
                    <div className="col-span-7 sm:col-span-5">
                      <label className="block text-[10px] text-gray-400 mb-0.5">Harga Satuan (Rp)</label>
                      <input
                        type="number"
                        value={item.price}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((it, i) =>
                              i === index ? { ...it, price: parseInt(e.target.value) || 0 } : it
                            )
                          )
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-gray-200 text-sm bg-surface focus:outline-none focus:ring-2 focus:ring-brand-200"
                      />
                    </div>
                    <div className="col-span-12 sm:col-span-3 flex items-center justify-between pt-2 sm:pt-0">
                      <div>
                        <span className="block text-[10px] text-gray-400">Total Item</span>
                        <span className="text-sm font-semibold text-gray-800">
                          Rp {(item.quantity * item.price).toLocaleString("id-ID")}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        className="text-gray-400 hover:text-red-500 p-1.5 rounded-lg hover:bg-gray-200 cursor-pointer"
                      >
                        <Icon icon="solar:trash-bin-trash-linear" className="text-lg" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-4"
              icon="solar:add-bold"
              onClick={handleAddItem}
            >
              Add Item
            </Button>
          </div>

          <div className="bg-surface border border-gray-100 rounded-xl2 shadow-soft p-5">
            <h3 className="font-semibold text-gray-900 text-sm mb-3">Payment Bank Details</h3>
            <p className="text-xs text-gray-400 mb-4">
              Informasi rekening ini diambil dari Settings, tetapi dapat Anda sesuaikan khusus untuk invoice ini.
            </p>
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

            <div className="mt-4 pt-4 border-t border-gray-100">
              {profile?.qris_image_url ? (
                <label className="flex items-center gap-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeQris}
                    onChange={(e) => setIncludeQris(e.target.checked)}
                    className="w-4 h-4 rounded border-gray-300 accent-brand-500 cursor-pointer"
                  />
                  <div className="bg-white p-1 rounded-md border border-gray-200 shrink-0">
                    <img
                      src={profile.qris_image_url}
                      alt="QRIS preview"
                      className="w-9 h-9 object-contain"
                    />
                  </div>
                  <div className="text-xs">
                    <p className="font-medium text-gray-800">Tampilkan QRIS di invoice ini</p>
                    <p className="text-gray-400">QRIS statis dari Settings akan muncul di preview dan PDF.</p>
                  </div>
                </label>
              ) : (
                <p className="text-xs text-gray-400">
                  QRIS statis belum diatur.{" "}
                  <Link href="/settings" className="text-brand-400 hover:underline font-medium">
                    Unggah di Settings
                  </Link>
                </p>
              )}
            </div>
          </div>

          <div className="bg-surface border border-gray-100 rounded-xl2 shadow-soft p-5">
            <h3 className="font-semibold text-gray-900 text-sm mb-3">Notes & Terms</h3>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200 placeholder:text-gray-300"
              placeholder="Catatan tambahan untuk invoice ini..."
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

            <div className="flex flex-col sm:flex-row sm:justify-end gap-2.5 mt-5">
              <Button
                variant="secondary"
                size="sm"
                className="w-full sm:w-auto"
                isLoading={saving}
                onClick={() => handleSaveInvoice("draft")}
              >
                Save Draft
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="w-full sm:w-auto"
                isLoading={saving}
                onClick={() => handleSaveInvoice("sent")}
              >
                Save & Send Invoice
              </Button>
            </div>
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
