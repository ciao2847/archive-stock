import { useRef, type ReactNode } from "react";
import { ImageIcon, ImagePlus } from "lucide-react";
import { Spinner } from "@/components/ui/Spinner";
import { IMAGE_UPLOAD } from "@/constants";
export function OrderProductCard({
  enabled,
  image,
  name,
  metadata,
  summary,
  actions,
  children,
  onImage,
  imageBusy = false,
  media,
}: {
  enabled: boolean;
  image?: string;
  name: string;
  metadata: string;
  summary: ReactNode;
  actions: ReactNode;
  children: ReactNode;
  /** When set, the thumbnail becomes a button that uploads or replaces it. */
  onImage?: (file: File) => void;
  imageBusy?: boolean;
  /** Extra tile shown under the image, e.g. the fanmade video upload. */
  media?: ReactNode;
}) {
  const imageInput = useRef<HTMLInputElement>(null);
  const thumbnail = image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="size-12 shrink-0 rounded-[8px] border border-line bg-light object-cover md:size-14 lg:size-16"
      src={image}
      alt=""
    />
  ) : (
    <span className="grid size-12 shrink-0 place-items-center rounded-[8px] border border-line bg-light text-muted md:size-14 lg:size-16">
      <ImageIcon size={22} aria-hidden="true" />
    </span>
  );
  return (
    <div
      role="group"
      aria-label={name}
      className={`relative rounded-[8px] border p-3 shadow-sm transition md:p-4 ${
        enabled
          ? "border-primary/40 bg-white hover:border-primary"
          : "border-line bg-light/60"
      }`}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 lg:flex lg:items-center lg:justify-between lg:gap-4">
        {/* Product Master Info */}
        <div className="flex min-w-0 items-center gap-2.5 lg:w-1/3 lg:gap-3">
          <div className="flex shrink-0 flex-col gap-1.5">
            {onImage ? (
              <>
                <button
                  type="button"
                  className="group relative shrink-0 rounded-[8px] p-0 disabled:cursor-wait"
                  aria-label={`${image ? "更換" : "上傳"} ${name} 的商品圖片`}
                  title={image ? "點擊更換圖片" : "點擊上傳圖片"}
                  disabled={imageBusy}
                  onClick={() => imageInput.current?.click()}
                >
                  {thumbnail}
                  <span
                    className={`absolute inset-0 grid place-items-center rounded-[8px] text-white transition ${
                      image ? "bg-black/45" : "bg-primary/70"
                    } ${
                      imageBusy || !image
                        ? "opacity-100"
                        : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                    }`}
                    aria-hidden="true"
                  >
                    {imageBusy ? (
                      <Spinner size={18} />
                    ) : (
                      <ImagePlus size={18} />
                    )}
                  </span>
                </button>
                <input
                  ref={imageInput}
                  hidden
                  type="file"
                  accept={IMAGE_UPLOAD.acceptedTypes.join(",")}
                  aria-label={name + "商品圖片"}
                  disabled={imageBusy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) onImage(file);
                  }}
                />
              </>
            ) : (
              thumbnail
            )}
            {media}
          </div>
          <div className="min-w-0 flex-1">
            <span className="block truncate text-[11px] font-semibold text-muted">
              {metadata}
            </span>
            <h4
              className="mb-0 truncate text-[14px] font-bold text-dark"
              title={name}
            >
              {name}
            </h4>
            {summary}
          </div>
        </div>

        {/* Actions stay beside the product summary on narrow screens. */}
        <div className="flex shrink-0 items-center gap-1.5 lg:order-3 lg:gap-2">
          {actions}
        </div>

        {/* Claim Specific Form Fields */}
        <div className="col-span-2 grid min-w-0 grid-cols-2 gap-2.5 lg:order-2 lg:w-1/2 lg:flex-1 lg:grid-cols-3 lg:gap-3">
          {children}
        </div>
      </div>
    </div>
  );
}
