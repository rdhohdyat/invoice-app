"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@iconify/react";
import { useAuth } from "@/app/providers/AuthProvider";
import { StatusBadge } from "@/app/components/ui";
import { invoiceStatus } from "@/app/lib/invoiceAccounting";

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

interface PaletteItem {
  id: string;
  group: "Quick Actions" | "Invoices" | "Clients" | "Services";
  label: string;
  subtitle?: string;
  meta?: string;
  status?: string;
  icon: string;
  href: string;
}

const QUICK_ACTIONS: PaletteItem[] = [
  {
    id: "action-new-invoice",
    group: "Quick Actions",
    label: "Create Invoice",
    subtitle: "Create a new invoice",
    meta: "N",
    icon: "solar:add-bold",
    href: "/invoices/create",
  },
  {
    id: "action-dashboard",
    group: "Quick Actions",
    label: "Go to Dashboard",
    subtitle: "Overview & open payments",
    icon: "solar:widget-5-bold-duotone",
    href: "/",
  },
  {
    id: "action-invoices",
    group: "Quick Actions",
    label: "Go to Invoices",
    subtitle: "Manage all invoices",
    icon: "solar:bill-list-bold-duotone",
    href: "/invoices",
  },
  {
    id: "action-clients",
    group: "Quick Actions",
    label: "Go to Clients",
    subtitle: "Manage client directory",
    icon: "solar:users-group-rounded-bold-duotone",
    href: "/clients",
  },
  {
    id: "action-services",
    group: "Quick Actions",
    label: "Go to Services",
    subtitle: "Manage service catalog",
    icon: "solar:box-bold-duotone",
    href: "/services",
  },
  {
    id: "action-settings",
    group: "Quick Actions",
    label: "Go to Settings",
    subtitle: "Profile, business & bank details",
    icon: "solar:settings-bold-duotone",
    href: "/settings",
  },
];

export const CommandPalette: React.FC<CommandPaletteProps> = ({ isOpen, onClose }) => {
  const router = useRouter();
  const { user, supabase } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [remoteResults, setRemoteResults] = useState<PaletteItem[]>([]);

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setRemoteResults([]);
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setRemoteResults([]);
      setIsSearching(false);
      return;
    }

    // Strip characters that break PostgREST .or() syntax
    const safeQuery = trimmed.replace(/[(),]/g, " ").trim();
    if (!safeQuery) {
      setRemoteResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        if (!user) return;

        const [invRes, cliRes, srvRes] = await Promise.all([
          supabase
            .from("invoices")
            .select("*, clients(name, company)")
            .eq("user_id", user.id)
            .is("deleted_at", null)
            .or(`number.ilike.%${safeQuery}%,project_name.ilike.%${safeQuery}%`)
            .limit(5),
          supabase
            .from("clients")
            .select("id, name, company")
            .eq("user_id", user.id)
            .or(`name.ilike.%${safeQuery}%,company.ilike.%${safeQuery}%`)
            .limit(5),
          supabase
            .from("services")
            .select("id, name, price")
            .eq("user_id", user.id)
            .ilike("name", `%${safeQuery}%`)
            .limit(5),
        ]);

        const items: PaletteItem[] = [];

        (invRes.data || []).forEach(inv => {
          const clientLabel = inv.clients?.name || inv.clients?.company || "Unspecified Client";
          items.push({
            id: `inv-${inv.id}`,
            group: "Invoices",
            label: inv.number,
            subtitle: inv.project_name ? `${inv.project_name} · ${clientLabel}` : clientLabel,
            meta: `Rp ${(Number(inv.total) || 0).toLocaleString("id-ID")}`,
            status: invoiceStatus(inv),
            icon: "solar:bill-list-bold-duotone",
            href: `/invoices/${inv.id}`,
          });
        });

        (cliRes.data || []).forEach((cli) => {
          items.push({
            id: `cli-${cli.id}`,
            group: "Clients",
            label: cli.name,
            subtitle: cli.company || undefined,
            icon: "solar:user-bold-duotone",
            href: `/clients/detail?id=${cli.id}`,
          });
        });

        (srvRes.data || []).forEach((srv) => {
          items.push({
            id: `srv-${srv.id}`,
            group: "Services",
            label: srv.name,
            meta: `Rp ${(Number(srv.price) || 0).toLocaleString("id-ID")}`,
            icon: "solar:box-bold-duotone",
            href: "/services",
          });
        });

        setRemoteResults(items);
        setActiveIndex(0);
      } catch (err) {
        console.error("Command palette search error:", err);
      } finally {
        setIsSearching(false);
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [isOpen, query, supabase, user]);

  const filteredActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return QUICK_ACTIONS;
    return QUICK_ACTIONS.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        (a.subtitle && a.subtitle.toLowerCase().includes(q))
    );
  }, [query]);

  const flatItems = useMemo(
    () => [...filteredActions, ...remoteResults],
    [filteredActions, remoteResults]
  );

  useEffect(() => {
    if (activeIndex >= flatItems.length) {
      setActiveIndex(0);
    }
  }, [flatItems.length, activeIndex]);

  const selectItem = (item: PaletteItem) => {
    onClose();
    router.push(item.href);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (flatItems.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = flatItems[activeIndex];
      if (target) selectItem(target);
    }
  };

  if (!isOpen) return null;

  const groups: Array<PaletteItem["group"]> = ["Quick Actions", "Invoices", "Clients", "Services"];

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[12vh] animate-fade-in"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onKeyDown={handleKeyDown}
        className="w-full max-w-lg rounded-xl2 border border-gray-100 bg-surface shadow-card overflow-hidden animate-modal-in"
      >
        {/* Search Input */}
        <div className="flex items-center gap-2.5 border-b border-gray-100 px-3.5 py-2.5">
          <Icon icon="solar:magnifer-linear" className="text-lg text-gray-400 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search invoices, clients, services, or jump to..."
            aria-label="Search invoices, clients, services, or actions"
            className="w-full bg-transparent text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none"
          />
          {isSearching && (
            <Icon icon="solar:spinner-bold" className="animate-spin text-base text-brand-500 shrink-0" />
          )}
          <kbd className="hidden sm:inline-block rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-[10px] font-mono text-gray-400">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-80 overflow-y-auto p-2 space-y-3">
          {flatItems.length === 0 && !isSearching ? (
            <p className="py-8 text-center text-xs text-gray-400">No matching results found.</p>
          ) : (
            groups.map((groupName) => {
              const groupItems = flatItems.filter((it) => it.group === groupName);
              if (groupItems.length === 0) return null;

              return (
                <div key={groupName}>
                  <p className="px-2.5 pb-1 text-[11px] font-medium text-gray-400 select-none">
                    {groupName}
                  </p>
                  <div className="space-y-0.5">
                    {groupItems.map((item) => {
                      const idx = flatItems.indexOf(item);
                      const isActive = idx === activeIndex;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => selectItem(item)}
                          className={`w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors cursor-pointer ${
                            isActive
                              ? "bg-brand-50 text-brand-300"
                              : "text-gray-700 hover:bg-gray-50"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              icon={item.icon}
                              className={`text-base shrink-0 ${isActive ? "text-brand-400" : "text-gray-400"}`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className={`text-xs font-medium truncate ${item.group === "Invoices" ? "font-mono" : ""}`}>
                                {item.label}
                              </p>
                              {item.subtitle && (
                                <p className="text-[11px] text-gray-400 truncate">{item.subtitle}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {item.status && <StatusBadge status={item.status} />}
                            {item.meta && (
                              <span className="text-xs font-mono text-gray-400">{item.meta}</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer hints */}
        <div className="flex items-center justify-between border-t border-gray-100 bg-gray-50/50 px-3.5 py-2 text-[11px] text-gray-400 select-none">
          <span>Use ↑ ↓ to navigate, Enter to open</span>
          <span>Ctrl+K</span>
        </div>
      </div>
    </div>
  );
};
