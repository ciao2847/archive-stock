import { useEffect, useRef, useState } from "react";
import { Play, Video } from "lucide-react";
import { Spinner } from "@/components/ui/Spinner";
import { fanmadeMediaUrl } from "@/lib/fanmade/media";
import type { FanmadeProduct } from "@/lib/fanmade/types";
import { validateFanmadeVideo } from "@/lib/fanmade/validation";

/** Preview a converted video. Uploading is done from FanmadeVideoTile. */
export function FanmadeVideoControl({ product }: { product: FanmadeProduct }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const playback =
    product.videoStatus === "ready"
      ? fanmadeMediaUrl("fanmade-video-playback", product.videoPath)
      : undefined;
  const label = product.title + " " + product.craft;
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  if (!playback) return null;
  return (
    <>
      <button
        type="button"
        className="outline text-[12px]"
        onClick={() => setOpen(true)}
      >
        <Play size={14} />
        預覽影片
      </button>
      {open && (
        <dialog
          ref={dialog}
          aria-label={label + "影片預覽"}
          onClose={() => setOpen(false)}
          className="fixed inset-0 m-auto w-[min(92vw,600px)] rounded-xl border border-line bg-white p-4 backdrop:bg-black/50"
        >
          <h3 className="mb-3 font-bold">{label}</h3>
          <video
            className="max-h-[60dvh] w-full rounded-lg bg-black"
            src={playback}
            controls
            playsInline
            preload="metadata"
            aria-label={label + "實拍影片"}
          />
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button
              className="outline"
              type="button"
              onClick={() => dialog.current?.close()}
            >
              關閉預覽
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}

/** Square tile under the card image: click to upload or replace the video. */
export function FanmadeVideoTile({
  product,
  busy,
  uploading,
  onVideo,
  onError,
}: {
  product: FanmadeProduct;
  busy: boolean;
  uploading: boolean;
  onVideo: (file: File) => void;
  onError: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const label = product.title + " " + product.craft;
  const name = product.title + "｜" + product.craft;
  const status = product.videoStatus;
  // The converter stores the first frame next to the video as poster.webp.
  const poster =
    status === "ready" && product.videoPath
      ? fanmadeMediaUrl(
          "fanmade-video-playback",
          product.videoPath.replace(/video\.mp4$/, "poster.webp"),
        )
      : undefined;
  const tone =
    status === "ready"
      ? "border-success/60 bg-success-soft text-success"
      : status === "failed"
        ? "border-danger/60 bg-danger-soft text-danger"
        : status
          ? "border-amber-400 bg-amber-50 text-amber-600"
          : "border-dashed border-line bg-light text-muted hover:border-primary hover:text-primary";
  return (
    <>
      <button
        type="button"
        className={`group relative grid size-12 shrink-0 place-content-center justify-items-center gap-0.5 overflow-hidden rounded-[8px] border p-0 text-[10px] font-semibold leading-none transition md:size-14 lg:size-16 ${tone}`}
        aria-label={`${status ? "更換" : "上傳"} ${name} 的實拍影片`}
        title={status ? "點擊更換實拍影片" : "點擊上傳實拍影片"}
        disabled={busy || uploading}
        onClick={() => input.current?.click()}
      >
        {poster && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className="absolute inset-0 size-full object-cover"
            src={poster}
            alt=""
          />
        )}
        {poster && !uploading && (
          <span
            className="absolute inset-0 grid place-items-center bg-black/25 text-white transition group-hover:bg-black/45"
            aria-hidden="true"
          >
            <Play size={16} />
          </span>
        )}
        {uploading ? (
          <Spinner size={16} />
        ) : poster ? null : (
          <Video size={18} aria-hidden="true" />
        )}
        <span
          aria-hidden="true"
          className={poster && !uploading ? "sr-only" : undefined}
        >
          {uploading
            ? "上傳中"
            : status === "ready"
              ? "已上傳"
              : status === "failed"
                ? "失敗"
                : status === "pending"
                  ? "排隊中"
                  : status === "processing"
                    ? "轉檔中"
                    : "影片"}
        </span>
      </button>
      <input
        ref={input}
        hidden
        type="file"
        aria-label={label + "商品實拍"}
        accept="video/mp4,video/quicktime,video/webm"
        disabled={busy || uploading}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const invalid = validateFanmadeVideo(file);
          if (invalid) onError(invalid);
          else onVideo(file);
        }}
      />
    </>
  );
}
