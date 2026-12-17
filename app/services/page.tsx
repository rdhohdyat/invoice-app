"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { DirectoryActions, MobileDirectoryToolbar } from "@/app/components/MobileDirectory";
import { Button, Input, Modal, ContextMenu, useToast } from "@/app/components/ui";
import { useAuth } from "@/app/providers/AuthProvider";
import { queryKeys, useServices } from "@/app/lib/queries";
import { Service as SupabaseService } from "@/app/lib/types";

export interface ServiceItem extends SupabaseService {
  icon: string;
}

export default function ServicesPage() {
  const queryClient = useQueryClient();
  const { user, loading: authLoading, supabase } = useAuth();
  const {
    data: rawServices,
    isLoading: servicesLoading,
    error: servicesError,
    refetch: refetchServices,
  } = useServices();

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sortBy, setSortBy] = useState<string>("newest");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    mobile?: boolean;
    x: number;
    y: number;
    service: ServiceItem;
  } | null>(null);
  const [activeModal, setActiveModal] = useState<string | null>(null);

  // Form State
  const [serviceForm, setServiceForm] = useState<{ title: string; desc: string; price: string }>({
    title: "",
    desc: "",
    price: "",
  });
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [deletingServiceId, setDeletingServiceId] = useState<string | null>(null);

  const { showToast } = useToast();

  const loading = authLoading || (servicesLoading && !rawServices);
  const loadError = servicesError ? (servicesError as Error).message || "Could not load services." : null;

  const services = useMemo<ServiceItem[]>(() => {
    if (!rawServices) return [];
    return rawServices.map((s) => ({
      ...s,
      icon: "solar:box-bold-duotone",
    }));
  }, [rawServices]);

  const openAddModal = () => {
    setEditingService(null);
    setServiceForm({ title: "", desc: "", price: "" });
    setActiveModal("modal-service-form");
  };

  const openEditModal = (service: ServiceItem) => {
    setEditingService(service);
    setServiceForm({
      title: service.name,
      desc: service.description || "",
      price: String(service.price),
    });
    setActiveModal("modal-service-form");
  };

  const handleSaveService = async () => {
    if (!serviceForm.title.trim()) {
      showToast("Service name is required.", "warning");
      return;
    }

    const parsedPrice = parseInt(serviceForm.price.replace(/\D/g, "")) || 0;
    if (!user) {
      showToast("Session expired. Please sign in again.", "error");
      return;
    }

    if (editingService) {
      const { error } = await supabase
        .from("services")
        .update({
          name: serviceForm.title.trim(),
          description: serviceForm.desc.trim(),
          price: parsedPrice,
        })
        .eq("id", editingService.id);

      if (error) {
        showToast(error.message || "Could not update service.", "error");
      } else {
        showToast(`${serviceForm.title} updated.`, "success");
        queryClient.invalidateQueries({ queryKey: queryKeys.services(user.id) });
      }
    } else {
      const { error } = await supabase.from("services").insert({
        user_id: user.id,
        name: serviceForm.title.trim(),
        description: serviceForm.desc.trim(),
        price: parsedPrice,
      });

      if (error) {
        showToast(error.message || "Could not add service.", "error");
      } else {
        showToast(`${serviceForm.title} added.`, "success");
        queryClient.invalidateQueries({ queryKey: queryKeys.services(user.id) });
      }
    }

    setActiveModal(null);
    setEditingService(null);
  };

  const handleDeleteService = async () => {
    if (deletingServiceId) {
      const { error } = await supabase.from("services").delete().eq("id", deletingServiceId);
      if (error) {
        showToast(error.message || "Could not delete service.", "error");
      } else {
        showToast("Service deleted.", "info");
        if (selectedId === deletingServiceId) setSelectedId(null);
        queryClient.invalidateQueries({ queryKey: queryKeys.services(user?.id) });
      }
    }
    setActiveModal(null);
    setDeletingServiceId(null);
  };

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return services
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          (s.description && s.description.toLowerCase().includes(q))
      )
      .sort((a, b) => {
        switch (sortBy) {
          case "name-asc":
            return a.name.localeCompare(b.name, "id");
          case "price-desc":
            return Number(b.price) - Number(a.price);
          case "price-asc":
            return Number(a.price) - Number(b.price);
          default:
            return b.created_at.localeCompare(a.created_at);
        }
      });
  }, [services, searchQuery, sortBy]);

  useEffect(() => {
    if (loading || loadError || filteredServices.length === 0) return;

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
        const idx = filteredServices.findIndex((s) => s.id === selectedId);
        const nextIdx = idx < 0 ? 0 : Math.min(idx + 1, filteredServices.length - 1);
        setSelectedId(filteredServices[nextIdx].id);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const idx = filteredServices.findIndex((s) => s.id === selectedId);
        const prevIdx = idx <= 0 ? 0 : idx - 1;
        setSelectedId(filteredServices[prevIdx].id);
      } else if (e.key === "Enter" && selectedId) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === "A" || activeTag === "BUTTON") return;
        const targetSrv = filteredServices.find((s) => s.id === selectedId);
        if (targetSrv) {
          e.preventDefault();
          openEditModal(targetSrv);
        }
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
        e.preventDefault();
        setDeletingServiceId(selectedId);
        setActiveModal("modal-delete");
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [loading, loadError, filteredServices, selectedId, activeModal, contextMenu]);

  return (
    <div className="directory-page">
      <div className="hidden md:flex md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Services</h1>
          <p className="text-sm text-gray-400 mt-0.5">Manage the services you offer to clients.</p>
        </div>
        <Button variant="primary" icon="solar:add-bold" onClick={openAddModal}>
          Add Service
        </Button>
      </div>

      <MobileDirectoryToolbar
        kind="service"
        search={searchQuery}
        onSearch={setSearchQuery}
        onAdd={openAddModal}
        sort={sortBy}
        onSort={setSortBy}
        count={filteredServices.length}
      />
      <div className="md:bg-surface md:border md:border-gray-100 md:rounded-xl2 md:shadow-soft md:overflow-hidden">
        {/* Search & Sort Bar */}
        <div className="hidden md:flex items-center justify-between gap-3 p-4 border-b border-gray-100">
          <div className="relative w-full sm:w-72">
            <Icon
              icon="solar:magnifer-linear"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
            <input
              type="text"
              placeholder="Search services..."
              aria-label="Search services"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-gray-50 border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200 placeholder:text-gray-300"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative">
              <Icon
                icon="solar:sort-vertical-linear"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                aria-hidden="true"
              />
              <select
                aria-label="Sort services"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="appearance-none pl-8 pr-3 py-2 rounded-lg border border-gray-200 bg-surface text-xs font-medium text-gray-600 hover:bg-gray-50 cursor-pointer"
              >
                <option value="newest">Sort: Newest</option>
                <option value="name-asc">Sort: Name (A-Z)</option>
                <option value="price-desc">Sort: Price (High-Low)</option>
                <option value="price-asc">Sort: Price (Low-High)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="p-8 text-center">
            <div className="inline-block w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin"></div>
            <p className="text-xs text-gray-400 mt-2">Loading services...</p>
          </div>
        )}

        {/* Error State */}
        {!loading && loadError && (
          <div role="alert" className="p-12 text-center">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-400 flex items-center justify-center mx-auto mb-3">
              <Icon icon="solar:danger-triangle-bold" className="text-2xl" />
            </div>
            <h3 className="font-semibold text-gray-800 text-sm">Could not load services</h3>
            <p className="text-xs text-gray-400 mt-1 max-w-xs mx-auto">{loadError}</p>
            <Button variant="secondary" size="sm" className="mt-4" icon="solar:restart-bold" onClick={() => refetchServices()}>
              Try again
            </Button>
          </div>
        )}

        {/* Empty State */}
        {!loading && !loadError && filteredServices.length === 0 && (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-3 text-gray-400">
              <Icon icon="solar:box-bold-duotone" className="text-2xl" />
            </div>
            <h3 className="font-semibold text-gray-700 text-sm">
              {searchQuery ? "No matching services" : "No services yet"}
            </h3>
            <p className="text-xs text-gray-400 mt-1 max-w-xs mx-auto">
              {searchQuery
                ? "Try a different search keyword."
                : "Add your freelance services or packages to reuse them when creating invoices."}
            </p>
            {!searchQuery && (
              <Button variant="primary" size="sm" className="mt-4 max-md:hidden" icon="solar:add-bold" onClick={openAddModal}>
                Add Service
              </Button>
            )}
          </div>
        )}

        {!loading && !loadError && filteredServices.length > 0 && (
          <ul aria-label="Services" className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:hidden">
            {filteredServices.map((service) => (
              <li key={service.id} className="relative min-w-0 rounded-xl2 border border-gray-100 bg-surface">
                <button type="button" onClick={() => openEditModal(service)} aria-label={`Edit ${service.name}`}
                  className="flex h-full w-full flex-col items-start rounded-xl2 p-4 text-left active:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500">
                  <span className="w-full truncate pr-10 text-sm font-semibold text-gray-900">{service.name}</span>
                  {service.description && (
                    <span className="mt-2 line-clamp-2 text-[13px] leading-5 text-gray-400 [overflow-wrap:anywhere]">{service.description}</span>
                  )}
                  <span className="mt-auto pt-3 text-base font-semibold tabular-nums text-gray-900 [overflow-wrap:anywhere]">
                    Rp {Number(service.price).toLocaleString("id-ID")}
                  </span>
                </button>
                <DirectoryActions name={service.name} onClick={() => setContextMenu({ x: 0, y: 0, mobile: true, service })} />
              </li>
            ))}
          </ul>
        )}

        {/* Desktop table */}
        {!loading && !loadError && filteredServices.length > 0 && (
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm md:text-[13px]">
              <thead className="sticky top-0 z-10 bg-gray-50">
                <tr className="text-left text-gray-400 text-xs border-b border-gray-100">
                  <th className="font-medium px-4 py-2.5">Service</th>
                  <th className="font-medium px-4 py-2.5">Description</th>
                  <th className="font-medium px-4 py-2.5 text-right">Price</th>
                  <th className="font-medium px-3 py-2.5 w-12 text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filteredServices.map((srv) => {
                  const isSelected = selectedId === srv.id;
                  return (
                    <tr
                      key={srv.id}
                      onClick={() => setSelectedId(srv.id)}
                      onDoubleClick={() => openEditModal(srv)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setSelectedId(srv.id);
                        setContextMenu({ x: e.clientX, y: e.clientY, service: srv });
                      }}
                      className={`group transition cursor-pointer ${
                        isSelected ? "bg-brand-50/60" : "hover:bg-gray-50/60"
                      }`}
                    >
                      <td className="px-4 py-3 md:py-2 font-medium text-gray-800 whitespace-nowrap">
                        {srv.name}
                      </td>
                      <td className="px-4 py-3 md:py-2 text-gray-400 max-w-md truncate">
                        {srv.description || "-"}
                      </td>
                      <td className="px-4 py-3 md:py-2 text-right font-medium text-gray-800 whitespace-nowrap">
                        Rp {srv.price.toLocaleString("id-ID")}
                      </td>
                      <td className="px-3 py-3 md:py-2 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            setSelectedId(srv.id);
                            setContextMenu({
                              x: rect.left - 150,
                              y: rect.bottom + 4,
                              service: srv,
                            });
                          }}
                          title="More actions"
                          aria-label={`Actions for ${srv.name}`}
                          className="w-11 h-11 md:w-7 md:h-7 rounded-md hover:bg-gray-100 inline-flex items-center justify-center text-gray-400 hover:text-gray-900 transition-opacity cursor-pointer md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
                        >
                          <Icon icon="solar:menu-dots-bold" className="text-base" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Service Modal */}
      <Modal
        isOpen={activeModal === "modal-service-form"}
        onClose={() => setActiveModal(null)}
        title={editingService ? "Edit Service" : "Add New Service"}
        maxWidth="sm"
      >
        <div className="space-y-3.5">
          <Input
            label="Service Title *"
            placeholder="e.g. Website Development"
            value={serviceForm.title}
            onChange={(e) => setServiceForm({ ...serviceForm, title: e.target.value })}
          />
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Description</label>
            <textarea
              rows={3}
              placeholder="Short scope or deliverables..."
              value={serviceForm.desc}
              onChange={(e) => setServiceForm({ ...serviceForm, desc: e.target.value })}
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200 placeholder:text-gray-300"
            ></textarea>
          </div>
          <Input
            label="Price (Rp) *"
            placeholder="3000000"
            value={serviceForm.price}
            onChange={(e) => setServiceForm({ ...serviceForm, price: e.target.value })}
          />
        </div>
        <div className="flex gap-2.5 mt-5">
          <Button variant="secondary" className="flex-1" onClick={() => setActiveModal(null)}>
            Cancel
          </Button>
          <Button variant="primary" className="flex-1" onClick={handleSaveService}>
            {editingService ? "Update Service" : "Save Service"}
          </Button>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={activeModal === "modal-delete"}
        onClose={() => setActiveModal(null)}
        title="Delete Service"
        maxWidth="sm"
      >
        <div className="text-center py-2">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-3">
            <Icon icon="solar:danger-triangle-bold" className="text-2xl" />
          </div>
          <p className="text-sm text-gray-600">
            Are you sure you want to delete this service? This action cannot be undone.
          </p>
          <div className="flex gap-2.5 mt-5">
            <Button variant="secondary" className="flex-1" onClick={() => setActiveModal(null)}>
              Cancel
            </Button>
            <Button variant="danger" className="flex-1" onClick={handleDeleteService}>
              Delete
            </Button>
          </div>
        </div>
      </Modal>

      <ContextMenu
        mobileTitle={contextMenu?.mobile ? contextMenu.service.name : undefined}
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        isOpen={!!contextMenu}
        onClose={() => setContextMenu(null)}
        items={
          contextMenu
            ? [
                {
                  label: "Edit Service",
                  icon: "solar:pen-2-linear",
                  onClick: () => openEditModal(contextMenu.service),
                },
                {
                  label: "Delete Service",
                  icon: "solar:trash-bin-trash-linear",
                  danger: true,
                  onClick: () => {
                    setDeletingServiceId(contextMenu.service.id);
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
