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
  x: number;
  y: number;
  isOpen: boolean;
  onClose: () => void;
  items: ContextMenuItem[];
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  x,
  y,
  isOpen,
  onClose,
  items,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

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
  }, [isOpen, onClose]);

  if (!isOpen || items.length === 0) return null;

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
