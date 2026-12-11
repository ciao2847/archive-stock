import type { ReactNode } from "react";

export type PaymentDisplayRecord = {
  key: string;
  amount: string;
  transferredAt: string;
  lastFive?: string;
  note?: string;
  actions?: ReactNode;
};

export function PaymentHistory({
  records,
  simple = false,
}: {
  records: PaymentDisplayRecord[];
  simple?: boolean;
}) {
  if (!records.length) return null;
  if (simple) {
    return (
      <div className="min-w-0 divide-y divide-line text-[13px]">
        {records.map((record) => (
          <div
            key={record.key}
            className="min-w-0 break-words py-2 first:pt-0 last:pb-0"
          >
            <strong>{record.amount}</strong>
            <p className="mb-0 mt-1">{record.transferredAt}</p>
            <p className="mb-0 mt-1">末五碼：{record.lastFive || "未提供"}</p>
            {record.actions && (
              <div className="mt-2 flex flex-wrap gap-2">{record.actions}</div>
            )}
          </div>
        ))}
      </div>
    );
  }
  return (
    <details className="text-[12px] text-muted">
      <summary className="cursor-pointer font-semibold">
        匯款紀錄（{records.length}）
      </summary>
      <div className="mt-2 divide-y divide-line">
        {records.map((record) => (
          <div key={record.key} className="py-2">
            <div className="flex flex-wrap justify-between gap-2">
              <strong className="text-dark">{record.amount}</strong>
              <span>{record.transferredAt}</span>
            </div>
            {record.lastFive && (
              <p className="mb-0 mt-1">末五碼：{record.lastFive}</p>
            )}
            {record.note && (
              <p className="mb-0 mt-1 whitespace-pre-wrap break-words">
                {record.note}
              </p>
            )}
          </div>
        ))}
      </div>
    </details>
  );
}
