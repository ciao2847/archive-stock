"use client";

import { Children, type ComponentProps, type ReactNode } from "react";
import { Link2 } from "lucide-react";
import styles from "../../../styles/components/order-management/OrderLinkHeader.module.scss";

export function OrderLinkHeader({
  title,
  eyebrow,
  selector,
  children,
}: {
  title: string;
  eyebrow: string;
  selector: ReactNode;
  children: ReactNode;
}) {
  const actionCount = Children.toArray(children).length;
  return (
    <div className="grid min-w-0 gap-5 rounded-[8px] border border-line bg-white p-5 md:p-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] xl:items-center">
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-[8px] bg-primary-soft text-primary">
          <Link2 size={19} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <span className="eyebrow">{eyebrow}</span>
          <h2 className="mb-0 mt-0.5 text-[18px] font-bold text-dark">
            {title}
          </h2>
        </div>
      </div>
      <div
        className={`grid w-full min-w-0 grid-cols-2 items-stretch gap-2 ${actionCount > 1 ? "sm:grid-cols-[minmax(0,1fr)_auto_auto]" : actionCount === 1 ? "sm:grid-cols-[minmax(0,1fr)_auto]" : "sm:grid-cols-1"}`}
      >
        {selector}
        {children}
      </div>
    </div>
  );
}

export function OrderLinkSelector({
  className = "",
  ...props
}: ComponentProps<"select">) {
  return (
    <select
      {...props}
      className={`${styles.selector} col-span-2 min-h-11 w-full min-w-0 max-w-full rounded-[8px] border border-line bg-white px-3 text-[14px] font-semibold text-dark disabled:cursor-default disabled:bg-white disabled:text-dark disabled:opacity-100 disabled:[-webkit-text-fill-color:var(--color-dark)] sm:col-span-1 ${className}`}
    />
  );
}

export function OrderLinkAction({
  variant = "outline",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: "primary" | "outline" | "danger" }) {
  return (
    <button
      type="button"
      {...props}
      className={`${variant === "primary" ? "primary" : "outline"} min-h-11 w-full min-w-0 justify-center whitespace-nowrap text-[13px] sm:w-auto ${variant === "danger" ? "text-danger hover:border-danger hover:bg-danger-soft" : ""} ${className}`}
    />
  );
}
