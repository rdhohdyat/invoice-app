"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { ProfileAvatar } from "@/app/components/ProfileAvatar";
import { DirectoryActions, MobileDirectoryToolbar } from "@/app/components/MobileDirectory";
import { Button, Input, Modal, ContextMenu, useToast } from "@/app/components/ui";
import { useAuth } from "@/app/providers/AuthProvider";
import { queryKeys, useClients } from "@/app/lib/queries";
import { Client as SupabaseClient } from "@/app/lib/types";

export interface ClientItem extends SupabaseClient {
  invoicesCount?: number;
  totalRevenue?: number;
}

export default function ClientsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, loading: authLoading, supabase } = useAuth();
  const {
    data: rawClients,
    isLoading: clientsLoading,
    error: clientsError,
    refetch: refetchClients,
  } = useClients();

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [filterBy, setFilterBy] = useState<string>("all");
  const [sortBy, setSortBy] = useState<string>("newest");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    mobile?: boolean;
    x: number;
    y: number;
    client: ClientItem;
  } | null>(null);

  // Form State for Add / Edit
  const [clientForm, setClientForm] = useState({
    name: "",
    company: "",
    email: "",
    phone: "",
    address: "",
    notes: "",
  });
  const [editingClient, setEditingClient] = useState<ClientItem | null>(null);
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);

  const { showToast } = useToast();

  const loading = authLoading || (clientsLoading && !rawClients);
  const loadError = clientsError ? (clientsError as Error).message || "Could not load clients." : null;

  const clients = useMemo<ClientItem[]>(() => {
    if (!rawClients) return [];
    return rawClients.map((c) => ({
      ...c,
      invoicesCount: 0,
      totalRevenue: 0,
    }));
  }, [rawClients]);

  const openAddModal = () => {
    setEditingClient(null);
    setClientForm({ name: "", company: "", email: "", phone: "", address: "", notes: "" });
    setActiveModal("modal-client-form");
  };

  const openEditModal = (client: ClientItem) => {
    setEditingClient(client);
    setClientForm({
      name: client.name,
      company: client.company || "",
      email: client.email || "",
      phone: client.phone || "",
      address: client.address || "",
      notes: client.notes || "",
    });
    setActiveModal("modal-client-form");
  };

  const handleSaveClient = async () => {
    if (!clientForm.name) {
      showToast("Nama klien wajib diisi.", "warning");
      return;
    }

    if (!user) {
      showToast("Sesi telah berakhir, silakan login kembali.", "error");
      return;
    }

    if (editingClient) {
      // Edit mode in Supabase
      const { error } = await supabase
        .from("clients")
        .update({
          name: clientForm.name,
          company: clientForm.company,
          email: clientForm.email,
          phone: clientForm.phone,
          address: clientForm.address,
          notes: clientForm.notes,
        })
        .eq("id", editingClient.id);

      if (error) {
        showToast(error.message || "Gagal memperbarui klien.", "error");
      } else {
        showToast(`Client ${clientForm.name} berhasil diperbarui!`, "success");
        queryClient.invalidateQueries({ queryKey: queryKeys.clients(user.id) });
        queryClient.invalidateQueries({ queryKey: queryKeys.clientDetail(editingClient.id) });
        queryClient.invalidateQueries({ queryKey: queryKeys.invoices(user.id) });
      }
    } else {
      // Add mode in Supabase
      const { error } = await supabase.from("clients").insert({
        user_id: user.id,
        name: clientForm.name,
        company: clientForm.company,
        email: clientForm.email,
        phone: clientForm.phone,
        address: clientForm.address,
        notes: clientForm.notes,
      });

      if (error) {
        showToast(error.message || "Gagal menambahkan klien.", "error");
      } else {
        showToast(`Client ${clientForm.name} berhasil ditambahkan!`, "success");
        queryClient.invalidateQueries({ queryKey: queryKeys.clients(user.id) });
      }
    }

    setActiveModal(null);
    setEditingClient(null);
  };

  const handleDeleteClient = async () => {
    if (deletingClientId) {
      const { error } = await supabase.from("clients").delete().eq("id", deletingClientId);
      if (error) {
        showToast(error.message || "Gagal menghapus klien.", "error");
      } else {
        showToast("Client berhasil dihapus", "info");
        queryClient.invalidateQueries({ queryKey: queryKeys.clients(user?.id) });
        queryClient.removeQueries({ queryKey: queryKeys.clientDetail(deletingClientId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.invoices(user?.id) });
      }
    }
    setActiveModal(null);
    setDeletingClientId(null);
  };

  // Data lama kadang menyimpan "-" sebagai pengganti nilai kosong.
  const hasValue = (v?: string | null) => !!v && v.trim() !== "" && v.trim() !== "-";
  const query = searchQuery.toLowerCase();
  const filteredClients = clients
    .filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        (c.company && c.company.toLowerCase().includes(query)) ||
        (c.email && c.email.toLowerCase().includes(query))
    )
    .filter((c) => {
      switch (filterBy) {
        case "has-email":
          return hasValue(c.email);
        case "has-phone":
          return hasValue(c.phone);
        case "no-contact":
          return !hasValue(c.email) && !hasValue(c.phone);
        default:
          return true;
      }
    })
    .sort((a, b) => {
      switch (sortBy) {
        case "oldest":
          return a.created_at.localeCompare(b.created_at);
        case "name-asc":
          return a.name.localeCompare(b.name, "id");
        case "name-desc":
          return b.name.localeCompare(a.name, "id");
        default:
          return b.created_at.localeCompare(a.created_at);
      }
    });
  const isFiltering = !!searchQuery || filterBy !== "all";

  useEffect(() => {
    if (loading || loadError || filteredClients.length === 0) return;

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
        const idx = filteredClients.findIndex((c) => c.id === selectedId);
        const nextIdx = idx < 0 ? 0 : Math.min(idx + 1, filteredClients.length - 1);
        setSelectedId(filteredClients[nextIdx].id);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const idx = filteredClients.findIndex((c) => c.id === selectedId);
        const prevIdx = idx <= 0 ? 0 : idx - 1;
        setSelectedId(filteredClients[prevIdx].id);
      } else if (e.key === "Enter" && selectedId) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === "A" || activeTag === "BUTTON") return;
        e.preventDefault();
        router.push(`/clients/detail?id=${selectedId}`);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
        e.preventDefault();
        setDeletingClientId(selectedId);
        setActiveModal("modal-delete");
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [loading, loadError, filteredClients, selectedId, activeModal, contextMenu, router]);

  return (
    <div className="directory-page">
      <div className="hidden md:flex md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Clients</h1>
          <p className="text-sm text-gray-400 mt-0.5">Manage your clients and their information.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="primary" icon="solar:add-bold" onClick={openAddModal}>
            Add Client
          </Button>
        </div>
      </div>

      <MobileDirectoryToolbar
        kind="client"
        search={searchQuery}
        onSearch={setSearchQuery}
        onAdd={openAddModal}
        sort={sortBy}
        onSort={setSortBy}
        filter={filterBy}
        onFilter={setFilterBy}
        count={filteredClients.length}
      />
      <div className="md:bg-surface md:border md:border-gray-100 md:rounded-xl2 md:shadow-soft md:overflow-hidden">
        {/* Search & Filter Bar */}
        <div className="hidden md:flex items-center justify-between gap-3 p-4 border-b border-gray-100">
          <div className="relative w-full sm:w-72">
            <Icon
              icon="solar:magnifer-linear"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              placeholder="Search clients..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-gray-50 border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200 placeholder:text-gray-300"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <label className="relative flex items-center">
              <Icon icon="solar:filter-linear" className="absolute left-3 text-gray-500 pointer-events-none" />
              <select
                aria-label="Filter clients"
                value={filterBy}
                onChange={(e) => setFilterBy(e.target.value)}
                className={`appearance-none pl-8 pr-3 py-2 rounded-lg border text-xs font-medium hover:bg-gray-50 cursor-pointer bg-surface focus:outline-none focus:ring-2 focus:ring-brand-200 ${
                  filterBy !== "all" ? "border-brand-300 text-brand-700" : "border-gray-200 text-gray-600"
                }`}
              >
                <option value="all">Filter: Semua</option>
                <option value="has-email">Punya email</option>
                <option value="has-phone">Punya telepon</option>
                <option value="no-contact">Tanpa kontak</option>
              </select>
            </label>
            <label className="relative flex items-center">
              <Icon icon="solar:sort-vertical-linear" className="absolute left-3 text-gray-500 pointer-events-none" />
              <select
                aria-label="Sort clients"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="appearance-none pl-8 pr-3 py-2 rounded-lg border border-gray-200 text-xs font-medium text-gray-600 hover:bg-gray-50 cursor-pointer bg-surface focus:outline-none focus:ring-2 focus:ring-brand-200"
              >
                <option value="newest">Terbaru</option>
                <option value="oldest">Terlama</option>
                <option value="name-asc">Nama A–Z</option>
                <option value="name-desc">Nama Z–A</option>
              </select>
            </label>
          </div>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="p-8 text-center">
            <div className="inline-block w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin"></div>
            <p className="text-xs text-gray-400 mt-2">Loading clients...</p>
          </div>
        )}

        {/* Error State */}
        {!loading && loadError && (
          <div role="alert" className="p-12 text-center">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-400 flex items-center justify-center mx-auto mb-3">
              <Icon icon="solar:danger-triangle-bold" className="text-2xl" />
            </div>
            <h3 className="font-semibold text-gray-800 text-sm">Could not load clients</h3>
            <p className="text-xs text-gray-400 mt-1 max-w-xs mx-auto">{loadError}</p>
            <Button variant="secondary" size="sm" className="mt-4" icon="solar:restart-bold" onClick={() => refetchClients()}>
              Try again
            </Button>
          </div>
        )}

        {/* Empty State */}
        {!loading && !loadError && filteredClients.length === 0 && (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-3 text-gray-400">
              <Icon icon="solar:users-group-two-rounded-linear" className="text-2xl" />
            </div>
            <h3 className="font-semibold text-gray-700 text-sm">No clients found</h3>
            <p className="text-xs text-gray-400 mt-1 max-w-xs mx-auto">
              {isFiltering ? "No clients match your search or filter." : "No clients yet. Click Add Client to create your first one."}
            </p>
            {!isFiltering && (
              <Button variant="primary" size="sm" className="mt-4 max-md:hidden" icon="solar:add-bold" onClick={openAddModal}>
                Add Client
              </Button>
            )}
          </div>
        )}

        {!loading && !loadError && filteredClients.length > 0 && (
          <ul aria-label="Clients" className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:hidden">
            {filteredClients.map((client) => (
              <li key={client.id} className="relative min-w-0 rounded-xl2 border border-gray-100 bg-surface">
                <Link href={`/clients/detail?id=${client.id}`}
                  className="block h-full rounded-xl2 p-4 active:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500">
                  <div className="flex items-center gap-3 pr-10">
                    <ProfileAvatar userId={client.id} size={36} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-gray-900">{client.name}</p>
                      {client.company && <p className="mt-0.5 truncate text-xs text-gray-400">{client.company}</p>}
                    </div>
                  </div>
                  <div className="mt-3 space-y-1.5 text-[13px] text-gray-600">
                    {([
                      ["solar:letter-linear", client.email],
                      ["solar:phone-linear", client.phone],
                      ["solar:map-point-linear", client.address],
                    ] as const).map(([icon, value]) => value && (
                      <p key={icon} className="flex items-center gap-2">
                        <span className="size-4 shrink-0 text-gray-400" aria-hidden><Icon icon={icon} className="text-base" /></span>
                        <span className="truncate">{value}</span>
                      </p>
                    ))}
                    {!client.email && !client.phone && !client.address && <p className="text-gray-400">No contact details</p>}
                  </div>
                </Link>
                <DirectoryActions name={client.name} onClick={() => setContextMenu({ x: 0, y: 0, mobile: true, client })} />
              </li>
            ))}
          </ul>
        )}

        {/* Desktop table */}
        {!loading && !loadError && filteredClients.length > 0 && (
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm md:text-[13px]">
              <thead className="sticky top-0 z-10 bg-gray-50">
                <tr className="text-left text-gray-400 text-xs border-b border-gray-100">
                  <th className="font-medium px-4 py-2.5">Client</th>
                  <th className="font-medium px-4 py-2.5">Email</th>
                  <th className="font-medium px-4 py-2.5">Phone</th>
                  <th className="font-medium px-4 py-2.5">Address</th>
                  <th className="font-medium px-3 py-2.5 w-12 text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filteredClients.map((client) => (
                  <tr
                    key={client.id}
                    onClick={() => setSelectedId(client.id)}
                    onDoubleClick={() => router.push(`/clients/detail?id=${client.id}`)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setSelectedId(client.id);
                      setContextMenu({ x: e.clientX, y: e.clientY, client });
                    }}
                    className={`group transition cursor-pointer ${
                      selectedId === client.id ? "bg-brand-50/60" : "hover:bg-gray-50/60"
                    }`}
                  >
                    <td className="px-4 py-3 md:py-2">
                      <div className="flex items-center gap-2.5">
                        <ProfileAvatar userId={client.id} size={32} />
                        <div>
                          <p className="font-medium text-gray-800">{client.name}</p>
                          <p className="text-xs text-gray-400">{client.company || "-"}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 md:py-2 text-gray-600 whitespace-nowrap">{client.email || "-"}</td>
                    <td className="px-4 py-3 md:py-2 text-gray-600 whitespace-nowrap">{client.phone || "-"}</td>
                    <td className="px-4 py-3 md:py-2 text-gray-600">{client.address || "-"}</td>
                    <td className="px-3 py-3 md:py-2 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          setSelectedId(client.id);
                          setContextMenu({
                            x: rect.left - 150,
                            y: rect.bottom + 4,
                            client,
                          });
                        }}
                        title="More actions"
                        aria-label={`Actions for ${client.name}`}
                        className="w-11 h-11 md:w-7 md:h-7 rounded-md hover:bg-gray-100 inline-flex items-center justify-center text-gray-400 hover:text-gray-900 transition-opacity cursor-pointer md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
                      >
                        <Icon icon="solar:menu-dots-bold" className="text-base" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Client Modal */}
      <Modal
        isOpen={activeModal === "modal-client-form"}
        onClose={() => setActiveModal(null)}
        title={editingClient ? "Edit Client" : "Add New Client"}
        maxWidth="md"
      >
        <div className="space-y-3.5">
          <Input
            label="Full Name *"
            placeholder="Client name"
            value={clientForm.name}
            onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })}
          />
          <Input
            label="Company"
            placeholder="Company name (optional)"
            value={clientForm.company}
            onChange={(e) => setClientForm({ ...clientForm, company: e.target.value })}
          />
          <Input
            label="Email"
            type="email"
            placeholder="email@example.com"
            value={clientForm.email}
            onChange={(e) => setClientForm({ ...clientForm, email: e.target.value })}
          />
          <Input
            label="Phone"
            placeholder="Phone number"
            value={clientForm.phone}
            onChange={(e) => setClientForm({ ...clientForm, phone: e.target.value })}
          />
          <Input
            label="Address"
            placeholder="City or full address"
            value={clientForm.address}
            onChange={(e) => setClientForm({ ...clientForm, address: e.target.value })}
          />
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Notes</label>
            <textarea
              rows={3}
              placeholder="Tambahkan catatan khusus mengenai klien ini..."
              value={clientForm.notes}
              onChange={(e) => setClientForm({ ...clientForm, notes: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200 placeholder:text-gray-300"
            ></textarea>
          </div>
        </div>
        <div className="flex gap-2.5 mt-5">
          <Button variant="secondary" className="flex-1" onClick={() => setActiveModal(null)}>
            Cancel
          </Button>
          <Button variant="primary" className="flex-1" onClick={handleSaveClient}>
            {editingClient ? "Update Client" : "Save Client"}
          </Button>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={activeModal === "modal-delete"}
        onClose={() => setActiveModal(null)}
        title="Delete Client"
        maxWidth="sm"
      >
        <div className="text-center py-2">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-3">
            <Icon icon="solar:danger-triangle-bold" className="text-2xl" />
          </div>
          <p className="text-sm text-gray-600">
            Apakah kamu yakin ingin menghapus client ini? Tindakan ini tidak dapat dibatalkan.
          </p>
          <div className="flex gap-2.5 mt-5">
            <Button variant="secondary" className="flex-1" onClick={() => setActiveModal(null)}>
              Cancel
            </Button>
            <Button variant="danger" className="flex-1" onClick={handleDeleteClient}>
              Delete
            </Button>
          </div>
        </div>
      </Modal>

      <ContextMenu
        mobileTitle={contextMenu?.mobile ? contextMenu.client.name : undefined}
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        isOpen={!!contextMenu}
        onClose={() => setContextMenu(null)}
        items={
          contextMenu
            ? [
                {
                  label: "View Detail",
                  icon: "solar:eye-linear",
                  onClick: () => router.push(`/clients/detail?id=${contextMenu.client.id}`),
                },
                {
                  label: "Edit Client",
                  icon: "solar:pen-2-linear",
                  onClick: () => openEditModal(contextMenu.client),
                },
                {
                  label: "Create Invoice",
                  icon: "solar:add-bold",
                  onClick: () => router.push("/invoices/create"),
                },
                {
                  label: "Delete Client",
                  icon: "solar:trash-bin-trash-linear",
                  danger: true,
                  onClick: () => {
                    setDeletingClientId(contextMenu.client.id);
                    setActiveModal("modal-delete");
                  },
                },
              ]
            : []
        }
      />
    </div>
  );
}
