"use client";

import { Spinner } from "@/components/ui/Spinner";
import { useId } from "react";
import styles from "../../../styles/components/order-management/AvailabilitySwitch.module.scss";

export function AvailabilitySwitch({
  label,
  enabled,
  busy,
  disabled = false,
  enabledText,
  disabledText = "已暫停",
  description,
  compact = false,
  inline = false,
  hideLabel = false,
  onToggle,
}: {
  label: string;
  enabled: boolean;
  busy: boolean;
  disabled?: boolean;
  enabledText: string;
  disabledText?: string;
  description?: string;
  compact?: boolean;
  inline?: boolean;
  hideLabel?: boolean;
  onToggle: () => void;
}) {
  const descriptionId = useId();
  const labelText = <span className={styles.label}>{label}</span>;
  return (
    <div
      className={
        inline ? styles.inline : compact ? styles.compact : styles.boxed
      }
    >
      {compact && !hideLabel && labelText}
      <div className={styles.row}>
        {!compact && !hideLabel && labelText}
        <button
          type="button"
          role="switch"
          aria-label={label}
          aria-checked={enabled}
          aria-describedby={description ? descriptionId : undefined}
          aria-busy={busy}
          disabled={busy || disabled}
          onClick={onToggle}
          className={styles.switch}
        >
          <span className={`${styles.track} ${enabled ? styles.enabled : ""}`}>
            <span className={styles.thumb}>
              {busy && <Spinner size={13} className="text-primary" />}
            </span>
          </span>
        </button>
        <span
          role="status"
          className={`${styles.status} ${enabled ? styles.activeStatus : ""}`}
        >
          {busy ? "儲存中…" : enabled ? enabledText : disabledText}
        </span>
      </div>
      {description && (
        <p id={descriptionId} className={styles.description}>
          {description}
        </p>
      )}
    </div>
  );
}
