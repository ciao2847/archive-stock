"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useBackAction } from "@/components/navigation/BackNavigation";
import { CloseButton } from "./CloseButton";
import { ErrorMessage } from "./ErrorMessage";
import { Spinner } from "./Spinner";
import styles from "../../../styles/components/ui/TypedDeleteDialog.module.scss";

export function TypedDeleteDialog({
  title,
  children,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  title: string;
  children: ReactNode;
  busy: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirmation, setConfirmation] = useState("");
  useBackAction({
    priority: 100,
    disabled: busy,
    hideButton: true,
    onBack: onClose,
  });
  useEffect(() => {
    dialog.current?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="typed-delete-title"
      aria-busy={busy}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className={styles.header}>
        <h2 id="typed-delete-title">{title}</h2>
        <CloseButton
          aria-label="關閉刪除確認"
          disabled={busy}
          onClick={onClose}
          size={20}
        />
      </div>
      <div className={styles.body}>
        {children}
        <label className={styles.confirmation}>
          請輸入「刪除」確認
          <input
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            disabled={busy}
            autoComplete="off"
            maxLength={10}
            placeholder="刪除"
          />
        </label>
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </div>
      <div className={styles.footer}>
        <button
          type="button"
          className="outline"
          disabled={busy}
          onClick={onClose}
        >
          取消
        </button>
        <button
          type="button"
          className={styles.danger}
          disabled={busy || confirmation.trim() !== "刪除"}
          onClick={() => {
            if (busy || confirmation.trim() !== "刪除") return;
            setConfirmation("");
            onConfirm();
          }}
        >
          {busy && <Spinner size={16} />}
          {busy ? "刪除中…" : "永久刪除"}
        </button>
      </div>
    </dialog>
  );
}
