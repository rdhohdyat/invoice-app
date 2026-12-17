"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { Button, Input, Select, useToast } from "@/app/components/ui";
import { QrisCropModal } from "@/app/components/QrisCropModal";
import { useAuth } from "@/app/providers/AuthProvider";
import { queryKeys, useProfile } from "@/app/lib/queries";

type SettingsTab = "profile" | "business" | "payment";

const TABS: { id: SettingsTab; label: string; icon: string; desc: string }[] = [
  { id: "profile", label: "Profile", icon: "solar:user-bold-duotone", desc: "Personal details and contact info" },
  { id: "business", label: "Business", icon: "solar:buildings-2-bold-duotone", desc: "Studio or company name shown on invoices" },
  { id: "payment", label: "Payment", icon: "solar:card-bold-duotone", desc: "Default bank account for incoming payments" },
];

const MAX_QRIS_BYTES = 2 * 1024 * 1024;
const ALLOWED_QRIS_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { user, loading: authLoading, supabase } = useAuth();
  const {
    data: profile,
    isLoading: profileLoading,
    error: profileError,
    refetch: refetchProfile,
  } = useProfile();

  const [settingsTab, setSettingsTab] = useState<SettingsTab>("profile");
  const [saving, setSaving] = useState<boolean>(false);
  const [qrisUploading, setQrisUploading] = useState<boolean>(false);
  const [qrisImageUrl, setQrisImageUrl] = useState<string | null>(null);
  const [pendingCropUrl, setPendingCropUrl] = useState<string | null>(null);
  const qrisInputRef = useRef<HTMLInputElement>(null);
  const hydratedRef = useRef(false);

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    companyName: "",
    invoiceLanguage: "id" as "id" | "en",
    bankName: "",
    accountNumber: "",
    accountHolder: "",
  });

  const { showToast } = useToast();

  useEffect(() => {
    if (authLoading || !user || hydratedRef.current) return;
    if (profile === undefined) return;
    hydratedRef.current = true;
    setForm({
      fullName: profile?.full_name || "",
      email: profile?.email || user.email || "",
      phone: profile?.phone || "",
      companyName: profile?.company_name || "",
      invoiceLanguage: profile?.invoice_language === "en" ? "en" : "id",
      bankName: profile?.bank_name || "",
      accountNumber: profile?.account_number || "",
      accountHolder: profile?.account_holder || "",
    });
    setQrisImageUrl(profile?.qris_image_url || null);
  }, [authLoading, user, profile]);

  const loading = authLoading || (profileLoading && profile === undefined);
  const loadError = !authLoading && !user
    ? "Session expired. Please sign in again."
    : profileError
      ? (profileError as Error).message || "Could not load your profile settings."
      : null;

  const handleSaveProfile = useCallback(async () => {
    setSaving(true);
    if (!user) {
      showToast("Session expired. Please sign in again.", "error");
      setSaving(false);
      return;
    }

    const payload = {
      id: user.id,
      full_name: form.fullName,
      email: form.email,
      phone: form.phone,
      company_name: form.companyName,
      invoice_language: form.invoiceLanguage,
      bank_name: form.bankName,
      account_number: form.accountNumber,
      account_holder: form.accountHolder,
      qris_image_url: qrisImageUrl,
    };

    const { error } = await supabase.from("profiles").upsert(payload, { onConflict: "id" });

    if (error) {
      console.error(error);
      showToast(error.message || "Could not save settings.", "error");
    } else {
      showToast("Settings saved.", "success");
      queryClient.invalidateQueries({ queryKey: queryKeys.profile(user.id) });
    }
    setSaving(false);
  }, [form, qrisImageUrl, user, supabase, queryClient, showToast]);

  const closeCropModal = useCallback(() => {
    setPendingCropUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  const handleSelectQrisFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!ALLOWED_QRIS_TYPES.has(file.type)) {
      showToast("Format QRIS harus PNG, JPG, atau WebP.", "warning");
      return;
    }
    if (file.size > MAX_QRIS_BYTES) {
      showToast("Ukuran gambar QRIS maksimal 2 MB.", "warning");
      return;
    }

    const nextUrl = URL.createObjectURL(file);
    setPendingCropUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
  };

  const handleConfirmCroppedQris = async (pngBlob: Blob) => {
    if (!user) {
      showToast("Session expired. Please sign in again.", "error");
      return;
    }

    setQrisUploading(true);
    try {
      const filePath = `${user.id}/qris.png`;
      const { error: uploadErr } = await supabase.storage
        .from("payment-assets")
        .upload(filePath, pngBlob, { upsert: true, contentType: "image/png" });

      if (uploadErr) throw uploadErr;

      const { data: pubData } = supabase.storage.from("payment-assets").getPublicUrl(filePath);
      const urlWithBust = `${pubData.publicUrl}?t=${Date.now()}`;

      const { error: dbErr } = await supabase
        .from("profiles")
        .upsert({ id: user.id, qris_image_url: urlWithBust }, { onConflict: "id" });

      if (dbErr) throw dbErr;

      setQrisImageUrl(urlWithBust);
      queryClient.invalidateQueries({ queryKey: queryKeys.profile(user.id) });
      closeCropModal();
      showToast("QRIS statis berhasil diunggah.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal mengunggah gambar QRIS.";
      showToast(msg, "error");
    } finally {
      setQrisUploading(false);
    }
  };

  const handleRemoveQris = async () => {
    if (!user) return;
    setQrisUploading(true);
    try {
      await supabase.storage.from("payment-assets").remove([`${user.id}/qris.png`]);
      const { error: dbErr } = await supabase
        .from("profiles")
        .upsert({ id: user.id, qris_image_url: null }, { onConflict: "id" });

      if (dbErr) throw dbErr;

      setQrisImageUrl(null);
      queryClient.invalidateQueries({ queryKey: queryKeys.profile(user.id) });
      showToast("QRIS statis dihapus.", "info");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menghapus QRIS.";
      showToast(msg, "error");
    } finally {
      setQrisUploading(false);
    }
  };

  // Support Ctrl+S / Cmd+S to save settings quickly
  useEffect(() => {
    if (loading || loadError) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key?.toLowerCase() === "s") {
        e.preventDefault();
        if (!saving) handleSaveProfile();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [loading, loadError, saving, handleSaveProfile]);

  const activeTabMeta = TABS.find((t) => t.id === settingsTab)!;

  return (
    <div className="max-w-4xl">
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-gray-900">Settings</h1>
        <p className="text-sm text-gray-400 mt-0.5">Manage your account, business, and payment defaults.</p>
      </div>

      {loading ? (
        <div className="bg-surface border border-gray-100 rounded-xl2 p-8 text-center">
          <div className="inline-block w-5 h-5 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-gray-400 mt-2">Loading settings...</p>
        </div>
      ) : loadError ? (
        <div role="alert" className="bg-surface border border-gray-100 rounded-xl2 p-10 text-center max-w-md">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-400 flex items-center justify-center mx-auto mb-3">
            <Icon icon="solar:danger-triangle-bold" className="text-2xl" />
          </div>
          <h3 className="font-semibold text-gray-800 text-sm">Could not load settings</h3>
          <p className="text-xs text-gray-400 mt-1 mb-4">{loadError}</p>
          <Button variant="secondary" size="sm" icon="solar:restart-bold" onClick={() => refetchProfile()}>
            Try again
          </Button>
        </div>
      ) : (
        <div className="bg-surface border border-gray-100 rounded-xl2 overflow-hidden flex flex-col lg:flex-row">
          {/* Left Settings Rail */}
          <div
            role="tablist"
            aria-label="Settings sections"
            className="lg:w-52 shrink-0 border-b lg:border-b-0 lg:border-r border-gray-100 p-2 flex lg:flex-col gap-1 overflow-x-auto select-none"
          >
            {TABS.map((tab) => {
              const active = settingsTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSettingsTab(tab.id)}
                  className={`relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-left shrink-0 transition-colors cursor-pointer ${
                    active
                      ? "bg-gray-100 text-gray-900 font-semibold"
                      : "text-gray-600 font-medium hover:bg-gray-50 hover:text-gray-900"
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden
                      className="hidden lg:block absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-brand-500"
                    />
                  )}
                  <Icon
                    icon={tab.icon}
                    className={`text-base shrink-0 ${active ? "text-brand-500" : ""}`}
                    aria-hidden="true"
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Right Content Pane */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveProfile();
            }}
            className="flex-1 min-w-0 flex flex-col"
          >
            <div className="p-5 md:p-6 flex-1 space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-sm font-semibold text-gray-900">{activeTabMeta.label}</h2>
                <p className="text-xs text-gray-400 mt-0.5">{activeTabMeta.desc}</p>
              </div>

              {settingsTab === "profile" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center gap-3.5">
                    <div className="w-12 h-12 rounded-full bg-brand-100 flex items-center justify-center text-brand-300 font-semibold text-base shrink-0">
                      {(form.fullName || form.email || "?").charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1 basis-36">
                      <p className="text-sm font-medium text-gray-900 truncate">
                        {form.fullName || "Your Name"}
                      </p>
                      <p className="text-xs text-gray-400 truncate">{form.email}</p>
                    </div>
                    <Link
                      href="/settings/password"
                      className="inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border border-gray-200 px-3 text-[13px] font-medium text-gray-700 hover:bg-gray-50 active:bg-gray-100 focus-visible:outline-2 focus-visible:outline-brand-500"
                    >
                      Change password
                    </Link>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Full Name"
                      type="text"
                      placeholder="Your Name"
                      value={form.fullName}
                      onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    />
                    <Input
                      label="Email"
                      type="email"
                      value={form.email}
                      disabled
                    />
                    <Input
                      label="Phone"
                      type="text"
                      placeholder="+62 812 0000 0000"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {settingsTab === "business" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <Input
                      label="Business / Studio Name"
                      type="text"
                      placeholder="Your Business Name"
                      value={form.companyName}
                      onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Select
                      label="Bahasa Invoice"
                      value={form.invoiceLanguage}
                      onChange={(e) =>
                        setForm({ ...form, invoiceLanguage: e.target.value === "en" ? "en" : "id" })
                      }
                      options={[
                        { value: "id", label: "Bahasa Indonesia" },
                        { value: "en", label: "English" },
                      ]}
                    />
                    <p className="text-[11px] text-gray-400 mt-1.5">
                      Digunakan pada tampilan preview, print, PDF, dan gambar PNG invoice.
                    </p>
                  </div>
                </div>
              )}

              {settingsTab === "payment" && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Bank Name"
                      type="text"
                      placeholder="e.g. Bank BCA"
                      value={form.bankName}
                      onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                    />
                    <Input
                      label="Account Number"
                      type="text"
                      placeholder="e.g. 1234567890"
                      value={form.accountNumber}
                      onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                    />
                    <div className="sm:col-span-2">
                      <Input
                        label="Account Holder Name"
                        type="text"
                        placeholder="Account holder name"
                        value={form.accountHolder}
                        onChange={(e) => setForm({ ...form, accountHolder: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Static QRIS Upload */}
                  <div className="pt-5 border-t border-gray-100">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div>
                        <h3 className="text-sm font-semibold text-gray-900">Static QRIS</h3>
                        <p className="text-xs text-gray-400 mt-0.5 max-w-md">
                          Unggah gambar QRIS statis (PNG, JPG, atau WebP, maks. 2 MB) untuk ditampilkan pada invoice dan PDF.
                        </p>
                      </div>
                      <input
                        ref={qrisInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleSelectQrisFile}
                        className="hidden"
                      />
                    </div>

                    <div className="mt-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                      {qrisImageUrl ? (
                        <div className="bg-white p-1.5 rounded-lg border border-gray-200 shrink-0">
                          <img
                            src={qrisImageUrl}
                            alt="Static QRIS"
                            className="max-h-44 w-auto max-w-[160px] object-contain block"
                          />
                        </div>
                      ) : (
                        <div className="w-32 h-32 rounded-lg border border-dashed border-gray-200 bg-gray-50/40 flex flex-col items-center justify-center text-gray-400 text-xs shrink-0">
                          <Icon icon="solar:qr-code-linear" className="text-2xl mb-1" aria-hidden="true" />
                          <span>No QRIS</span>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          icon="solar:upload-linear"
                          isLoading={qrisUploading}
                          onClick={() => qrisInputRef.current?.click()}
                        >
                          {qrisImageUrl ? "Replace QRIS" : "Upload QRIS"}
                        </Button>
                        {qrisImageUrl && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            icon="solar:trash-bin-trash-linear"
                            disabled={qrisUploading}
                            onClick={handleRemoveQris}
                            className="text-red-400 hover:bg-red-50 hover:text-red-300"
                          >
                            Remove QRIS
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Action Strip */}
            <div className="flex items-center justify-between gap-3 px-5 md:px-6 py-3 border-t border-gray-100 bg-gray-50/40">
              <span className="hidden sm:inline text-[11px] text-gray-400 select-none">
                Press <kbd className="rounded border border-gray-200 bg-surface px-1 py-0.5 font-mono text-[10px]">Ctrl+S</kbd> to save
              </span>
              <Button type="submit" variant="primary" isLoading={saving} className="ml-auto">
                Save Changes
              </Button>
            </div>
          </form>
        </div>
      )}

      <QrisCropModal
        imageUrl={pendingCropUrl}
        isUploading={qrisUploading}
        onClose={closeCropModal}
        onConfirm={handleConfirmCroppedQris}
      />
    </div>
  );
}
