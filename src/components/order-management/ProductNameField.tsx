import { useState, type KeyboardEvent } from "react";
import { Save } from "lucide-react";

/**
 * Inline product name editor shared by order-management and fanmade cards.
 * A fixed prefix (country + work) is shown but not editable. A suffix (the
 * fanmade craft) is fixed unless `suffixLabel` is given, then it is edited
 * inline after 「｜」 and saved together with the name.
 */
export function ProductNameField({
  label,
  value,
  prefix,
  suffix,
  suffixLabel,
  busy = false,
  required = true,
  error,
  onSave,
}: {
  label: string;
  value: string;
  prefix?: string;
  suffix?: string;
  suffixLabel?: string;
  busy?: boolean;
  required?: boolean;
  error?: string;
  onSave: (name: string, suffix: string) => Promise<unknown>;
}) {
  const suffixValue = suffix ?? "";
  const [draft, setDraft] = useState(value);
  const [suffixDraft, setSuffixDraft] = useState(suffixValue);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState([value, suffixValue]);
  // Follow outside updates (e.g. reload) unless the user is mid-edit.
  if (saved[0] !== value || saved[1] !== suffixValue) {
    setSaved([value, suffixValue]);
    setDraft(value);
    setSuffixDraft(suffixValue);
  }
  const changed =
    draft.trim() !== value.trim() ||
    (Boolean(suffixLabel) && suffixDraft.trim() !== suffixValue.trim());
  const invalid =
    (required && !draft.trim()) ||
    (Boolean(suffixLabel) && !suffixDraft.trim());
  async function save() {
    if (busy || saving || !changed || invalid) return;
    setSaving(true);
    try {
      await onSave(draft.trim(), suffixDraft.trim());
    } finally {
      setSaving(false);
    }
  }
  function onEnter(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void save();
    }
  }
  const affix = "shrink-0 bg-light px-2.5 text-[12px] leading-10 text-muted";
  return (
    <div className="col-span-2 min-w-0 lg:col-span-1">
      <span className="mb-1 block text-[11px] font-bold text-dark">
        商品名稱
      </span>
      <div className="flex h-10 min-w-0 items-center overflow-hidden rounded-[8px] border border-line bg-white focus-within:border-primary">
        {prefix && (
          <span className={`${affix} max-w-[45%] truncate`} title={prefix}>
            {prefix}
          </span>
        )}
        <input
          aria-label={label}
          onKeyDown={onEnter}
          className="h-full min-w-0 flex-1 border-0 bg-transparent px-3 text-[16px] font-medium outline-none lg:text-[13px]"
          disabled={busy || saving}
          maxLength={200}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        {suffixLabel ? (
          <>
            <span className="shrink-0 text-[13px] text-muted">｜</span>
            <input
              aria-label={suffixLabel}
              className="h-full w-[38%] min-w-0 border-0 bg-transparent px-2 text-[16px] font-medium outline-none lg:text-[13px]"
              disabled={busy || saving}
              maxLength={100}
              value={suffixDraft}
              onChange={(e) => setSuffixDraft(e.target.value)}
              onKeyDown={onEnter}
            />
          </>
        ) : (
          suffix && <span className={affix}>｜{suffix}</span>
        )}
      </div>
      {changed && (
        <button
          type="button"
          disabled={busy || saving || invalid}
          className="outline mt-1"
          onClick={() => void save()}
        >
          <Save size={14} />
          {saving ? "儲存中…" : "儲存名稱"}
        </button>
      )}
      {error && (
        <small className="mt-1 block text-[11px] text-danger">{error}</small>
      )}
    </div>
  );
}
