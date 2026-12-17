"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Icon } from "@iconify/react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/app/providers/AuthProvider";
import { useProfile } from "@/app/lib/queries";
import { Button, Modal } from "@/app/components/ui";
import { CommandPalette } from "@/app/components/CommandPalette";

const pageTitles: Record<string, string> = {
  "/": "Dashboard",
  "/clients": "Clients",
  "/clients/detail": "Client Details",
  "/dashboard": "Dashboard",
  "/invoices": "Invoices",
  "/invoices/create": "Create Invoice",
  "/invoices/edit": "Edit Invoice",
  "/services": "Services",
  "/settings": "Settings",
  "/settings/password": "Settings",
};

// Sidebar destinations, grouped by what the user is doing. Invoices come
// first in the work group because billing is the product's main job.
const NAV_GROUPS = [
  { label: "Overview", items: [{ label: "Dashboard", href: "/", icon: "solar:widget-5-bold-duotone" }] },
  {
    label: "Billing",
    items: [
      { label: "Invoices", href: "/invoices", icon: "solar:bill-list-bold-duotone" },
      { label: "Clients", href: "/clients", icon: "solar:users-group-rounded-bold-duotone" },
      { label: "Services", href: "/services", icon: "solar:box-bold-duotone" },
    ],
  },
  { label: "Account", items: [{ label: "Settings", href: "/settings", icon: "solar:settings-bold-duotone" }] },
];

const SHORTCUTS = [
  { keys: ["Ctrl", "K"], desc: "Open Command Palette" },
  { keys: ["Ctrl", "B"], desc: "Collapse / expand sidebar" },
  { keys: ["N"], desc: "Create new invoice" },
  { keys: ["?"], desc: "Show keyboard shortcuts" },
  { keys: ["Esc"], desc: "Close modal or palette" },
];

const SIDEBAR_STORAGE_KEY = "fim.sidebarCollapsed";

function MobileMenuIcon({ close = false }: { close?: boolean }) {
  return (
    <span className="grid size-8 place-items-center rounded-lg bg-gray-50 text-gray-800 transition-colors group-hover:bg-gray-100 group-active:bg-brand-100 group-active:text-brand-300 group-focus-visible:ring-2 group-focus-visible:ring-brand-500">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d={close ? "M5 5l10 10M15 5L5 15" : "M3 5h14M3 10h14M3 15h9"}
          stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

function SidebarLinks({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" || pathname === "/dashboard" : pathname.startsWith(href);

  return NAV_GROUPS.map((group) => (
    <div key={group.label} className={collapsed ? "mb-3" : "mb-4 max-md:[@media(max-height:32rem)]:mb-1"}>
      {!collapsed && (
        <p className="px-2.5 mb-1 text-[11px] font-medium text-gray-400 max-md:[@media(max-height:32rem)]:hidden">
          {group.label}
        </p>
      )}
      <ul className="space-y-0.5 max-md:space-y-1">
        {group.items.map((item) => {
          const active = isActive(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
                aria-label={collapsed ? item.label : undefined}
                aria-current={active ? "page" : undefined}
                className={`relative flex items-center rounded-lg py-2 text-[13px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 max-md:min-h-11 max-md:active:bg-gray-100 ${
                  collapsed ? "justify-center px-0" : "gap-2.5 px-2.5"
                } ${
                  active
                    ? "bg-gray-100 text-gray-900 font-semibold"
                    : "text-gray-600 font-medium hover:bg-gray-50 hover:text-gray-900"
                }`}
              >
                {active && (
                  <span aria-hidden className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-brand-500" />
                )}
                <Icon
                  icon={item.icon}
                  className={`text-lg shrink-0 ${active ? "text-brand-500" : ""}`}
                  aria-hidden="true"
                />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  ));
}

export default function SidebarLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const mobileMenuRef = useRef<HTMLDialogElement>(null);
  const closeMobileMenu = () => mobileMenuRef.current?.close();
  const { user, supabase } = useAuth();
  const queryClient = useQueryClient();
  const { data: profile } = useProfile();

  const isAuthPage = pathname === "/login" || pathname === "/register";
  const displayName = isAuthPage
    ? ""
    : profile?.full_name?.split(" ")[0] || user?.email?.split("@")[0] || "";

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await supabase.auth.signOut();
      queryClient.clear();
      setLogoutModalOpen(false);
      router.push("/login");
      router.refresh();
    } finally {
      setIsLoggingOut(false);
    }
  };

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors in restricted environments
      }
      return next;
    });
  }, []);

  // Load persisted sidebar state
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === "true") {
        setSidebarCollapsed(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // A persistent layout can switch routes or reach desktop width with the menu open.
  useEffect(() => {
    const menu = mobileMenuRef.current;
    if (!menu) return;
    const desktop = window.matchMedia("(min-width: 48rem)");
    const onResize = () => {
      if (desktop.matches) menu.close();
    };
    desktop.addEventListener("change", onResize);
    return () => {
      desktop.removeEventListener("change", onResize);
      menu.close();
    };
  }, [pathname]);

  // Global desktop shortcuts: Ctrl+K, Ctrl+B, N, ?
  useEffect(() => {
    if (isAuthPage) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.key || mobileMenuRef.current?.open) return;
      const key = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && key === "k") {
        e.preventDefault();
        setShortcutsOpen(false);
        setCommandOpen((prev) => !prev);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && key === "b") {
        e.preventDefault();
        toggleSidebar();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditing =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (isEditing || commandOpen || shortcutsOpen) return;

      if (!e.ctrlKey && !e.metaKey && !e.altKey && key === "n") {
        e.preventDefault();
        router.push("/invoices/create");
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === "?") {
        e.preventDefault();
        setShortcutsOpen(true);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isAuthPage, commandOpen, shortcutsOpen, router, toggleSidebar]);

  // If on login or register, render children without sidebar/header layout
  if (isAuthPage) {
    return <>{children}</>;
  }

  const currentTitle =
    pageTitles[pathname] ||
    (pathname.startsWith("/invoices/") ? "Invoice Detail" : "Dashboard");

  return (
    <div className="flex flex-col md:flex-row min-h-screen md:h-screen md:overflow-hidden bg-background text-gray-800 antialiased">
      {/* Sidebar Desktop */}
      <aside
        className={`hidden md:flex md:flex-col shrink-0 bg-surface border-r border-gray-100 md:h-full md:overflow-y-auto py-4 select-none print:hidden transition-[width] duration-150 ${
          sidebarCollapsed ? "w-16 px-2" : "w-60 px-3"
        }`}
      >
        <Link
          href="/"
          title="FIM Dashboard"
          className={`flex items-center mb-6 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
            sidebarCollapsed ? "justify-center px-0" : "gap-2.5 px-2.5"
          }`}
        >
          <img
            src="/fim-icon.png"
            alt="FIM"
            width={28}
            height={28}
            className="w-7 h-7 object-contain shrink-0"
          />
          {!sidebarCollapsed && (
            <div className="leading-tight">
              <p className="font-bold text-sm tracking-tight text-gray-900">FIM</p>
              <p className="text-[11px] text-gray-400">Invoice Manager</p>
            </div>
          )}
        </Link>

        <nav aria-label="Main" className="flex-1">
          <SidebarLinks collapsed={sidebarCollapsed} />
        </nav>

        <div className="space-y-0.5 pt-2 border-t border-gray-100">
          <button
            type="button"
            onClick={toggleSidebar}
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={sidebarCollapsed ? "Expand sidebar (Ctrl+B)" : "Collapse sidebar (Ctrl+B)"}
            className={`flex items-center rounded-lg py-2 text-[13px] font-medium text-gray-500 hover:bg-gray-50 hover:text-gray-900 transition-colors duration-150 w-full cursor-pointer ${
              sidebarCollapsed ? "justify-center px-0" : "gap-2.5 px-2.5 text-left"
            }`}
          >
            <Icon
              icon={sidebarCollapsed ? "solar:sidebar-minimalistic-linear" : "solar:sidebar-code-linear"}
              className="text-lg shrink-0"
              aria-hidden="true"
            />
            {!sidebarCollapsed && <span>Collapse</span>}
          </button>

          <button
            type="button"
            onClick={() => setLogoutModalOpen(true)}
            title={sidebarCollapsed ? "Logout" : undefined}
            aria-label={sidebarCollapsed ? "Logout" : undefined}
            className={`flex items-center rounded-lg py-2 text-[13px] font-medium text-gray-500 hover:bg-red-50 hover:text-red-400 transition-colors duration-150 w-full cursor-pointer ${
              sidebarCollapsed ? "justify-center px-0" : "gap-2.5 px-2.5 text-left"
            }`}
          >
            <Icon icon="solar:logout-3-bold-duotone" className="text-lg shrink-0" aria-hidden="true" />
            {!sidebarCollapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col md:h-full md:overflow-hidden">
        {/* Compact Top Toolbar */}
        <header className="sticky top-0 z-20 h-12 md:h-12 shrink-0 bg-background border-b border-gray-100 px-4 md:px-6 flex items-center justify-between gap-3 select-none print:hidden">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => mobileMenuRef.current?.showModal()}
              aria-label="Open menu"
              title="Menu"
              aria-haspopup="dialog"
              aria-controls="mobile-nav"
              className="group -ml-1.5 grid size-11 shrink-0 place-items-center md:hidden"
            >
              <MobileMenuIcon />
            </button>
            <h2 className="font-semibold text-gray-900 text-sm md:text-base truncate">{currentTitle}</h2>
          </div>

          {/* Command Palette Trigger */}
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label="Open command palette"
            className="hidden md:flex items-center justify-between gap-3 w-64 lg:w-72 h-8 px-2.5 rounded-lg bg-surface border border-gray-200 text-xs text-gray-400 hover:border-gray-300 hover:text-gray-600 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 truncate">
              <Icon icon="solar:magnifer-linear" className="text-sm shrink-0" aria-hidden="true" />
              <span className="truncate">Search or jump to...</span>
            </span>
            <kbd className="rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-[10px] font-mono text-gray-400 shrink-0">
              Ctrl+K
            </kbd>
          </button>

          <div className="flex items-center gap-2">
            <Link
              href="/settings"
              aria-label={`Account settings for ${displayName || "your account"}`}
              className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-gray-50 transition-colors"
            >
              <div className="w-7 h-7 rounded-full bg-brand-100 flex items-center justify-center text-brand-300 text-xs font-semibold">
                {(displayName || "?").charAt(0).toUpperCase()}
              </div>
              <div className="hidden lg:block leading-tight">
                <p className="text-xs font-medium text-gray-800">{displayName || "Account"}</p>
              </div>
            </Link>
          </div>
        </header>

        {/* Mobile Navigation Menu */}
        <dialog
          ref={mobileMenuRef}
          id="mobile-nav"
          aria-label="Menu"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeMobileMenu();
          }}
          className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 text-gray-800 backdrop:bg-black/60 print:hidden"
        >
          <div className="flex h-full w-80 max-w-[calc(100%-3rem)] flex-col bg-surface border-r border-gray-100 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-100 pl-5 pr-2.5 py-3.5 [@media(max-height:32rem)]:py-1">
              <div className="flex items-center gap-3">
                <Image src="/fim-icon.png" alt="" width={32} height={32} unoptimized />
                <div>
                  <p className="text-base font-bold leading-5 text-gray-900">FIM</p>
                  <p className="text-xs text-gray-400">Invoice Manager</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeMobileMenu}
                aria-label="Close menu"
                className="group grid size-11 shrink-0 place-items-center"
              >
                <MobileMenuIcon close />
              </button>
            </div>
            <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 pt-4 [@media(max-height:32rem)]:pt-2">
              <SidebarLinks onNavigate={closeMobileMenu} />
              <div className="mt-auto shrink-0 border-t border-gray-100 py-2 [@media(max-height:32rem)]:py-1">
                <button
                  type="button"
                  onClick={() => {
                    closeMobileMenu();
                    setLogoutModalOpen(true);
                  }}
                  className="w-full flex items-center min-h-11 gap-2.5 px-2.5 rounded-lg text-[13px] font-medium text-gray-500 transition-colors hover:bg-red-50 hover:text-red-400 active:bg-red-50 active:text-red-400 focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <Icon icon="solar:logout-3-bold-duotone" className="text-lg shrink-0" aria-hidden="true" />
                  Logout
                </button>
              </div>
            </nav>
          </div>
        </dialog>

        <main className="p-4 md:p-6 flex-1 md:overflow-y-auto">{children}</main>

        {/* Desktop Status Bar */}
        <footer className="hidden md:flex h-7 shrink-0 items-center justify-between border-t border-gray-100 bg-surface px-4 text-[11px] text-gray-400 select-none print:hidden">
          <span>FIM &middot; {currentTitle}</span>
          <div className="flex items-center gap-3">
            <span>Ctrl+K Search</span>
            <span>Ctrl+B Sidebar</span>
            <span>N New Invoice</span>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="inline-flex items-center justify-center w-5 h-5 rounded border border-gray-200 bg-gray-50 font-mono text-[10px] text-gray-400 hover:text-gray-700 hover:border-gray-300 cursor-pointer"
            >
              ?
            </button>
          </div>
        </footer>
      </div>

      <CommandPalette isOpen={commandOpen} onClose={() => setCommandOpen(false)} />

      <Modal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        title="Keyboard shortcuts"
        maxWidth="sm"
      >
        <div className="space-y-2.5">
          {SHORTCUTS.map((sc) => (
            <div key={sc.desc} className="flex items-center justify-between text-xs">
              <span className="text-gray-600">{sc.desc}</span>
              <div className="flex items-center gap-1">
                {sc.keys.map((k) => (
                  <kbd
                    key={k}
                    className="rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 font-mono text-[11px] text-gray-700"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Modal>

      <Modal
        isOpen={logoutModalOpen}
        onClose={() => {
          if (!isLoggingOut) setLogoutModalOpen(false);
        }}
        title="Confirm Logout"
        maxWidth="sm"
      >
        <div className="text-center py-2">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-400 flex items-center justify-center mx-auto mb-3">
            <Icon icon="solar:logout-3-bold-duotone" className="text-2xl" aria-hidden="true" />
          </div>
          <p className="text-sm text-gray-600">
            Apakah kamu yakin ingin keluar dari akun ini?
          </p>
          <div className="flex gap-2.5 mt-5">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              disabled={isLoggingOut}
              onClick={() => setLogoutModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              className="flex-1"
              isLoading={isLoggingOut}
              onClick={handleLogout}
            >
              Logout
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
