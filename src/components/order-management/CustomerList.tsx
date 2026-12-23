"use client";

import type { ReactNode } from "react";
import { useOpenCustomerDetails } from "./CustomerDetailsLayout";

export type CustomerListRow = {
  key: string;
  name: string;
  amount: string;
  status: string;
  statusClassName?: string;
  description?: string;
};

export type CustomerListEntry = {
  row: CustomerListRow;
  detail: ReactNode;
  searchText?: string;
  /** ISO time used to place the entry among the other customers, newest first. */
  sortTime?: string;
  /** Amount still owed. Entries with a positive amount count as unsettled. */
  unpaidAmount?: number;
};

export function CustomerList({
  rows,
  selectedKey,
  onSelect,
  disabled = false,
}: {
  rows: CustomerListRow[];
  selectedKey?: string;
  onSelect: (key: string) => void;
  disabled?: boolean;
}) {
  const openDetails = useOpenCustomerDetails();
  return (
    <div className="grid min-w-0 gap-3" role="group" aria-label="顧客清單">
      {rows.map((row) => (
        <button
          key={row.key}
          type="button"
          disabled={disabled}
          aria-pressed={selectedKey === row.key}
          aria-label={`查看 ${row.name} 的明細`}
          onClick={() => {
            onSelect(row.key);
            openDetails(row.key);
          }}
          className={`min-w-0 rounded-[8px] border p-4 text-left transition ${selectedKey === row.key ? "border-primary bg-primary-soft/55" : "border-line bg-white hover:border-primary/50"}`}
        >
          <div className="flex min-w-0 items-center justify-between gap-3">
            <strong className="min-w-0 break-words text-[15px] text-dark">
              {row.name}
            </strong>
            <strong className="shrink-0 text-[15px] text-[#B7791F]">
              {row.amount}
            </strong>
          </div>
          <div className="mt-2 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            {row.description && (
              <span className="min-w-0 text-[11px] text-muted [overflow-wrap:anywhere]">
                {row.description}
              </span>
            )}
            <span
              className={`col-start-2 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-bold ${row.statusClassName || "bg-light text-muted"}`}
            >
              {row.status}
            </span>
          </div>
        </button>
      ))}
    </div>
  );
}
