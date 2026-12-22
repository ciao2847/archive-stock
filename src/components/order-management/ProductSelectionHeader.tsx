import { ImageIcon, PackagePlus, ScanText, Trash2 } from "lucide-react";

type Props = {
  title: string;
  heading?: "h2" | "h3";
  count: number;
  onImageBatch?: () => void;
  onTextBatch?: () => void;
  batchDisabled: boolean;
  onClear?: () => void;
  clearDisabled?: boolean;
  onCreate: () => void;
  createLabel: string;
  createHint?: string;
};

export function ProductSelectionHeader({
  title,
  heading: Heading = "h3",
  count,
  onImageBatch,
  onTextBatch,
  batchDisabled,
  onClear,
  clearDisabled,
  onCreate,
  createLabel,
  createHint,
}: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 pb-3 md:pb-4">
      <div className="flex flex-wrap items-center gap-2">
        <Heading className="mb-0 text-[18px] font-bold text-dark">
          {title}
        </Heading>
        <span className="rounded-[8px] bg-primary-soft px-3 py-1 text-[12px] font-bold text-primary">
          已選 {count} 項
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {onImageBatch && (
          <button
            type="button"
            className="outline text-[13px]"
            onClick={onImageBatch}
            disabled={batchDisabled}
          >
            <ImageIcon size={16} />
            整圖多款上架
          </button>
        )}
        {onTextBatch && (
          <button
            type="button"
            className="outline text-[13px]"
            onClick={onTextBatch}
            disabled={batchDisabled}
          >
            <ScanText size={16} />
            文字批量上架
          </button>
        )}
        <button
          type="button"
          className="outline text-[13px]"
          onClick={onCreate}
          disabled={batchDisabled}
        >
          <PackagePlus size={16} className="text-primary" />
          <span>
            {createLabel}
            {createHint && (
              <span className="hidden sm:inline">{createHint}</span>
            )}
          </span>
        </button>
        {count > 0 && onClear && (
          <button
            type="button"
            className="outline text-[13px] text-danger hover:border-danger hover:bg-danger-soft"
            onClick={onClear}
            disabled={clearDisabled}
          >
            <Trash2 size={15} />
            清空已選商品
          </button>
        )}
      </div>
    </div>
  );
}
