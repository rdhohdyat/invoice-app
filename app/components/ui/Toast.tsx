"use client";

import React, { createContext, useContext, useState, ReactNode } from "react";
import { Icon } from "@iconify/react";

export type ToastType = "success" | "error" | "info" | "warning";

export interface ToastMessage {
  id: string;
  type: ToastType;
  message: string;
  isExiting?: boolean;
}

interface ToastContextType {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = (message: string, type: ToastType = "success") => {
    const id = String(Date.now() + Math.random());
    setToasts((prev) => [...prev, { id, type, message, isExiting: false }]);

    // Trigger slide out animation after 3.25 seconds
    setTimeout(() => {
      setToasts((prev) =>
        prev.map((t) => (t.id === id ? { ...t, isExiting: true } : t))
      );
    }, 3250);

    // Completely remove toast after 3.5 seconds
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  };

  const removeToast = (id: string) => {
    setToasts((prev) =>
      prev.map((t) => (t.id === id ? { ...t, isExiting: true } : t))
    );
    // Remove from state after the exit animation completes (250ms)
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 250);
  };

  // White text on saturated amber/emerald failed contrast. Toasts now sit on
  // the surface color and the icon carries the type.
  const toastIcons: Record<ToastType, { icon: string; iconClass: string }> = {
    success: { icon: "solar:check-circle-bold", iconClass: "text-emerald-600 dark:text-emerald-400" },
    error: { icon: "solar:danger-triangle-bold", iconClass: "text-red-600 dark:text-red-400" },
    warning: { icon: "solar:bell-bold", iconClass: "text-amber-600 dark:text-amber-400" },
    info: { icon: "solar:info-circle-bold", iconClass: "text-blue-600 dark:text-blue-400" },
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {/* Floating Toast Notification Container */}
      <div className="fixed top-6 left-1/2 -translate-x-1/2 md:left-auto md:right-6 md:translate-x-0 z-[99999] flex flex-col gap-2.5 max-w-[calc(100vw-2rem)] md:max-w-sm w-full pointer-events-none">
        {toasts.map((t) => {
          const style = toastIcons[t.type];
          return (
            <div
              key={t.id}
              role={t.type === "error" ? "alert" : "status"}
              className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-gray-200 bg-surface text-gray-800 shadow-card ${
                t.isExiting ? "animate-toast-out" : "animate-toast-in"
              }`}
            >
              <div className="flex items-center gap-2.5 text-sm font-medium">
                <Icon icon={style.icon} className={`text-xl shrink-0 ${style.iconClass}`} />
                <span>{t.message}</span>
              </div>
              <button
                onClick={() => removeToast(t.id)}
                aria-label="Dismiss notification"
                className="text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
              >
                <Icon icon="solar:close-circle-linear" className="text-lg" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
};
