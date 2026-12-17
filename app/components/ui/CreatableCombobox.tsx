"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Icon } from "@iconify/react";

export interface ComboboxOption {
  id: string;
  label: string;
  sublabel?: string;
}

export interface CreatableComboboxProps {
  value: string;
  options: ComboboxOption[];
  onChange: (value: string, selectedOption?: ComboboxOption) => void;
  placeholder?: string;
  allowCreateHint?: boolean;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}

export const CreatableCombobox: React.FC<CreatableComboboxProps> = ({
  value,
  options,
  onChange,
  placeholder = "Type or select...",
  allowCreateHint = false,
  emptyMessage = "No matching options",
  disabled = false,
  className = "",
  "aria-label": ariaLabel,
}) => {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const filteredOptions = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(q))
    );
  }, [options, value]);

  const trimmedValue = value.trim();
  const hasExactMatch = useMemo(
    () => options.some((opt) => opt.label.toLowerCase() === trimmedValue.toLowerCase()),
    [options, trimmedValue]
  );
  const showCreateRow = allowCreateHint && trimmedValue.length > 0 && !hasExactMatch;
  const totalItems = filteredOptions.length + (showCreateRow ? 1 : 0);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  const handleSelectOption = (opt: ComboboxOption) => {
    onChange(opt.label, opt);
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const handleSelectCreate = () => {
    onChange(trimmedValue, undefined);
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextValue = e.target.value;
    const exact = options.find((opt) => opt.label.toLowerCase() === nextValue.trim().toLowerCase());
    onChange(nextValue, exact);
    setIsOpen(true);
    setActiveIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(totalItems > 0 ? 0 : -1);
      } else if (totalItems > 0) {
        setActiveIndex((prev) => (prev + 1) % totalItems);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(totalItems > 0 ? totalItems - 1 : -1);
      } else if (totalItems > 0) {
        setActiveIndex((prev) => (prev <= 0 ? totalItems - 1 : prev - 1));
      }
    } else if (e.key === "Enter" && isOpen && activeIndex >= 0) {
      e.preventDefault();
      if (activeIndex < filteredOptions.length) {
        handleSelectOption(filteredOptions[activeIndex]);
      } else if (showCreateRow) {
        handleSelectCreate();
      }
    } else if (e.key === "Escape" && isOpen) {
      e.preventDefault();
      setIsOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative">
        <input
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          disabled={disabled}
          value={value}
          placeholder={placeholder}
          onFocus={() => {
            if (!disabled) setIsOpen(true);
          }}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          className="w-full pl-3 pr-8 py-2 rounded-lg border border-gray-200 text-sm bg-surface text-gray-900 placeholder:text-gray-300 focus:outline-none focus:ring-2 focus:ring-brand-200 disabled:bg-gray-50 disabled:text-gray-400"
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label="Toggle options"
          onClick={() => setIsOpen((prev) => !prev)}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-700 cursor-pointer disabled:cursor-default"
        >
          <Icon
            icon={isOpen ? "solar:alt-arrow-up-linear" : "solar:alt-arrow-down-linear"}
            className="text-sm"
            aria-hidden="true"
          />
        </button>
      </div>

      {isOpen && !disabled && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-lg border border-gray-200 bg-surface shadow-card z-50 py-1 text-sm"
        >
          {filteredOptions.map((opt, idx) => {
            const isHighlighted = idx === activeIndex;
            return (
              <li
                key={opt.id}
                role="option"
                aria-selected={opt.label.toLowerCase() === trimmedValue.toLowerCase()}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelectOption(opt);
                }}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`px-3 py-2 cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                  isHighlighted ? "bg-gray-100 text-gray-900" : "text-gray-700 hover:bg-gray-50"
                }`}
              >
                <span className="truncate font-medium">{opt.label}</span>
                {opt.sublabel && (
                  <span className="text-xs text-gray-400 shrink-0 tabular-nums">{opt.sublabel}</span>
                )}
              </li>
            );
          })}

          {showCreateRow && (
            <li
              role="option"
              aria-selected={false}
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelectCreate();
              }}
              onMouseEnter={() => setActiveIndex(filteredOptions.length)}
              className={`px-3 py-2 cursor-pointer flex items-center gap-2 text-brand-400 border-t border-gray-100 ${
                activeIndex === filteredOptions.length ? "bg-gray-100" : "hover:bg-gray-50"
              }`}
            >
              <Icon icon="solar:add-bold" className="text-base shrink-0" aria-hidden="true" />
              <span className="truncate">
                Tambah client baru &ldquo;{trimmedValue}&rdquo;
              </span>
            </li>
          )}

          {totalItems === 0 && (
            <li className="px-3 py-2 text-xs text-gray-400 select-none">{emptyMessage}</li>
          )}
        </ul>
      )}
    </div>
  );
};
