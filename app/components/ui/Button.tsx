import React, { ButtonHTMLAttributes } from "react";
import { Icon } from "@iconify/react";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "ghost" | "dark";
  size?: "sm" | "md" | "lg";
  icon?: string;
  isLoading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = "primary",
  size = "md",
  icon,
  isLoading,
  className = "",
  disabled,
  ...props
}) => {
  const baseStyles =
    "inline-flex items-center justify-center font-medium rounded-lg select-none transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 disabled:cursor-not-allowed";

  // primary is the one accent: reserve it for the main action on a screen.
  const variantStyles = {
    primary: "bg-brand-500 text-neutral-950 font-semibold hover:bg-brand-400 active:bg-brand-300",
    secondary: "bg-surface border border-gray-200 text-gray-700 hover:bg-gray-50",
    danger: "bg-red-600 text-white hover:bg-red-700",
    ghost: "text-gray-500 hover:bg-gray-100 hover:text-gray-700",
    dark: "bg-white text-neutral-950 hover:bg-gray-200",
  };

  const sizeStyles = {
    sm: "px-2.5 py-1 text-xs gap-1.5",
    md: "px-3 py-2 md:py-1.5 text-[13px] gap-1.5",
    lg: "px-4 py-2.5 text-sm gap-2",
  };

  const iconSize = size === "lg" ? "text-lg" : "text-base";

  return (
    <button
      className={`${baseStyles} ${variantStyles[variant]} ${sizeStyles[size]} ${className}`}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <Icon icon="solar:spinner-linear" className={`animate-spin ${iconSize}`} />
      ) : (
        icon && <Icon icon={icon} className={iconSize} />
      )}
      {children}
    </button>
  );
};
