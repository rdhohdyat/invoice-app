import { Icon } from "@iconify/react";
import { Input } from "@/app/components/ui";

interface ToolbarProps {
  kind: "client" | "service";
  search: string;
  onSearch: (value: string) => void;
  onAdd: () => void;
  sort: string;
  onSort: (value: string) => void;
  filter?: string;
  onFilter?: (value: string) => void;
  count: number;
}

function Picker({ label, value, options, onChange, filter = false }: {
  label: string;
  value: string;
  options: Record<string, string>;
  onChange: (value: string) => void;
  filter?: boolean;
}) {
  return (
    <label className="relative flex min-h-11 items-center gap-2 rounded-lg text-xs font-medium text-gray-600 has-focus-visible:ring-2 has-focus-visible:ring-brand-500">
      <Icon icon={filter ? "solar:filter-linear" : "solar:sort-vertical-linear"} className="text-lg" aria-hidden />
      <span className={filter && value !== "all" ? "text-brand-300" : ""}>{options[value]}</span>
      <Icon icon="solar:alt-arrow-down-linear" className="text-sm" aria-hidden />
      <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}
        className="absolute inset-0 size-full cursor-pointer opacity-0">
        {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>
  );
}

export function MobileDirectoryToolbar({ kind, search, onSearch, onAdd, sort, onSort, filter, onFilter, count }: ToolbarProps) {
  return (
    <div className="mb-2 space-y-1 md:hidden">
      <div className="flex items-center gap-2">
        <Input
          type="search"
          icon="solar:magnifer-linear"
          aria-label={`Search ${kind}s`}
          placeholder={`Search ${kind}s...`}
          value={search}
          onChange={e => onSearch(e.target.value)}
          className="max-md:h-11 max-md:bg-surface max-md:text-base max-md:border-gray-100 max-md:placeholder:text-gray-400"
        />
        <button type="button" onClick={onAdd} aria-label={`New ${kind}`}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg bg-brand-500 px-3 text-[13px] font-semibold text-neutral-950 active:bg-brand-400">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M8 2v12M2 8h12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
          <span>New<span className="max-[23rem]:hidden"> {kind}</span></span>
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        {onFilter && filter ? (
          <Picker label="Filter clients" filter value={filter} onChange={onFilter}
            options={{ all: "All clients", "has-email": "With email", "has-phone": "With phone", "no-contact": "No contact" }} />
        ) : (
          <span className="text-xs text-gray-400">{count} {kind}{count !== 1 && "s"}</span>
        )}
        <Picker label={`Sort ${kind}s`} value={sort} onChange={onSort}
          options={kind === "client"
            ? { newest: "Newest first", oldest: "Oldest first", "name-asc": "Name A–Z", "name-desc": "Name Z–A" }
            : { newest: "Newest first", "name-asc": "Name A–Z", "price-desc": "Highest price", "price-asc": "Lowest price" }} />
      </div>
    </div>
  );
}

export function DirectoryActions({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Actions for ${name}`} aria-haspopup="dialog"
      className="absolute top-1.5 right-2 grid size-11 place-items-center rounded-lg text-gray-500 active:bg-gray-100 focus-visible:ring-2 focus-visible:ring-brand-500">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <circle cx="4" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="16" cy="10" r="1.6" />
      </svg>
    </button>
  );
}
