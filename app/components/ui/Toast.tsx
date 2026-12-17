"use client";

import React, { createContext, ReactNode, useCallback, useContext, useMemo } from "react";
import toast, { CheckmarkIcon, ErrorIcon, Toaster } from "react-hot-toast";

export type ToastType = "success" | "error" | "info" | "warning";

interface ToastContextType {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const showToast = useCallback((message: string, type: ToastType = "success") => {
    switch (type) {
      case "success":
        toast.success(message);
        break;
      case "error":
        toast.error(message);
        break;
      case "warning":
        toast(message, { icon: <ErrorIcon primary="#f59e0b" /> });
        break;
      case "info":
        toast(message, { icon: <CheckmarkIcon primary="#3b82f6" /> });
        break;
      default:
        toast(message);
        break;
    }
  }, []);

  const contextValue = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <Toaster
        position="top-right"
        containerClassName="max-md:mt-12"
        toastOptions={{
          duration: 3500,
          style: {
            background: "#141414",
            color: "#f5f5f5",
            border: "1px solid #262626",
            borderRadius: "0.5rem",
            fontSize: "0.875rem",
          },
        }}
      />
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

export { toast };
