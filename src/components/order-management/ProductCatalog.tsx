import type { ComponentProps, ReactNode } from "react";
import { SearchField } from "@/components/ui/SearchField";

type Props = {
  header: ReactNode;
  intro?: ReactNode;
  search: ComponentProps<typeof SearchField>;
  filters: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
};

export function ProductCatalog({
  header,
  intro,
  search,
  filters,
  children,
  footer,
}: Props) {
  return (
    <section className="min-w-0 rounded-[8px] border border-line bg-white p-4 shadow-sm md:p-6">
      {header}
      {intro}
      <div className="mt-4 grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-3">
        <SearchField className="w-full" {...search} />
        {filters}
      </div>
      <div className="mt-4 max-h-[440px] space-y-2 overflow-y-auto pr-1">
        {children}
      </div>
      {footer}
    </section>
  );
}

export function ProductCatalogRow({
  selected,
  children,
  style,
  expandable,
}: {
  selected: boolean;
  children: ReactNode;
  style?: ComponentProps<"div">["style"];
  expandable?: boolean;
}) {
  return (
    <div
      style={style}
      className={`min-w-0 rounded-[8px] border transition ${
        expandable
          ? "overflow-hidden"
          : "flex items-center justify-between gap-3 px-3.5 py-2.5"
      } ${
        selected
          ? "border-primary/50 bg-primary-soft/40"
          : "border-line bg-white hover:border-primary/60"
      }`}
    >
      {children}
    </div>
  );
}

export type CatalogScope = "all" | "unselected" | "selected";
export function CatalogScopeFilter({
  value,
  onChange,
}: {
  value: CatalogScope;
  onChange: (value: CatalogScope) => void;
}) {
  return (
    <div className="flex h-11 min-w-0 items-center gap-1 overflow-hidden rounded-[8px] border border-line p-1">
      {(
        [
          ["all", "全部"],
          ["unselected", "未加入"],
          ["selected", "已選入"],
        ] as const
      ).map(([scope, label]) => (
        <button
          type="button"
          key={scope}
          aria-pressed={value === scope}
          className={`h-9 min-w-0 flex-1 rounded-[8px] px-2.5 text-[12px] font-medium transition sm:flex-none ${value === scope ? "bg-primary text-white" : "text-muted hover:bg-light"}`}
          onClick={() => onChange(scope)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
