"use client";

import React, { useEffect, useRef } from "react";
import { Icon } from "@iconify/react";

export interface ContextMenuItem {
  label: string;
  icon?: string;
  danger?: boolean;
  onClick: () => void;
}

export interface ContextMenuProps {
  mobileTitle?: string;
  x: number;
  y: number;
  isOpen: boolean;
  onClose: () => void;
  items: ContextMenuItem[];
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  mobileTitle,
  x,
  y,
  isOpen,
  onClose,
  items,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (mobileTitle !== undefined) {
      sheet.current?.showModal();
      return;
    }

    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };

    const handleScrollOrResize = () => onClose();

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [isOpen, onClose, mobileTitle]);

  if (!isOpen || items.length === 0) return null;

  if (mobileTitle !== undefined) {
    return (
      <dialog
        ref={sheet}
        aria-label={`Actions for ${mobileTitle}`}
        onClose={onClose}
        onClick={e => {
          if (e.currentTarget === e.target) e.currentTarget.close();
        }}
        className="directory-actions fixed inset-x-0 bottom-0 top-auto mx-auto mb-0 w-full max-w-lg max-h-[95dvh] overflow-y-auto overscroll-contain rounded-t-2xl bg-surface text-gray-800 backdrop:bg-black/60"
      >
        <div className="px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mb-2 flex items-center justify-between gap-3 border-b border-gray-100 pb-2">
            <h2 className="text-sm font-semibold [overflow-wrap:anywhere]">{mobileTitle}</h2>
            <button type="button" aria-label="Close actions" onClick={() => sheet.current?.close()}
              className="-mr-1.5 grid size-11 shrink-0 place-items-center rounded-lg active:bg-gray-100">
              <Icon icon="solar:close-bold" className="text-lg" aria-hidden />
            </button>
          </div>
          {items.map(item => (
            <button key={item.label} type="button" onClick={() => {
              sheet.current?.close();
              item.onClick();
            }}
              className={`flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-sm font-medium active:bg-gray-100 ${item.danger ? "text-red-400" : "text-gray-800"}`}>
              {item.icon && (
                <span className="grid size-5 shrink-0 place-items-center" aria-hidden>
                  <Icon icon={item.icon} className="text-lg" />
                </span>
              )}
              {item.label}
            </button>
          ))}
        </div>
      </dialog>
    );
  }

  const menuWidth = 196;
  const menuHeight = items.length * 36 + 10;
  const clampedX =
    typeof window !== "undefined" ? Math.min(x, Math.max(8, window.innerWidth - menuWidth - 8)) : x;
  const clampedY =
    typeof window !== "undefined" ? Math.min(y, Math.max(8, window.innerHeight - menuHeight - 8)) : y;

  return (
    <div
      ref={menuRef}
      role="menu"
      style={{ left: clampedX, top: clampedY }}
      className="fixed z-50 min-w-[180px] rounded-lg border border-gray-100 bg-surface p-1 shadow-card select-none animate-fade-in"
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            item.onClick();
          }}
          className={`w-full flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
            item.danger
              ? "text-red-400 hover:bg-red-50"
              : "text-gray-700 hover:bg-gray-50 hover:text-gray-900"
          }`}
        >
          {item.icon && <Icon icon={item.icon} className="text-sm shrink-0" aria-hidden="true" />}
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
};
