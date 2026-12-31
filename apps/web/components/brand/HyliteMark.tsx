import { useId } from "react";

/** The Hylite H on indigo (light themes) and its periwinkle on dark. */
export const hyliteMarkColor = { light: "#3928C8", dark: "#A9A3FF" } as const;
/** The H's blade path, in a 210 x 142 box (the owner's logo). */
const hPath =
  "M0 120 L52 28 L94 12 L72 49 L145 46 L130 40 L148 10 L190 0 L132 103 L88 122 L112 78 L35 78 L55 86 L42 106 Z";

/**
 * The Hylite H as inline SVG. [color] fills it; [gradientTo] makes it a
 * gradient from [color] (top left) to that colour. Decorative unless [title]
 * is given.
 */
export function HyliteMark({
  color = hyliteMarkColor.light,
  gradientTo,
  size = 40,
  title,
  className,
}: {
  color?: string;
  gradientTo?: string;
  /** Width in px; the height keeps the logo's 210 x 142 shape. */
  size?: number;
  title?: string;
  className?: string;
}) {
  const gradientId = useId();
  return (
    <svg
      className={className}
      viewBox="0 0 210 142"
      width={size}
      height={Math.round((size * 142) / 210)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {gradientTo && (
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={color} />
            <stop offset="1" stopColor={gradientTo} />
          </linearGradient>
        </defs>
      )}
      <path fill={gradientTo ? `url(#${gradientId})` : color} transform="translate(10 10)" d={hPath} />
    </svg>
  );
}

/**
 * The "HYLITE" wordmark image. Both variants are rendered and CSS (site.css,
 * .wordmark-ink / .wordmark-white) shows the ink one on light themes and the
 * white one on dark, following the saved choice or the system. [tone] pins one
 * variant (for dark panels). The hidden image is display:none, so only one is
 * announced.
 */
export function HyliteWordmark({
  height = 22,
  tone,
  alt = "Hylite",
  className = "",
}: {
  height?: number;
  tone?: "white" | "ink";
  alt?: string;
  className?: string;
}) {
  const width = Math.round((height * 750) / 132);
  const img = (variant: "ink" | "white") => (
    <img
      className={`wordmark-img wordmark-${variant}${tone ? " wordmark-pinned" : ""} ${className}`.trim()}
      src={`/hylite-wordmark-${variant}.png`}
      alt={alt}
      width={width}
      height={height}
    />
  );
  if (tone) return img(tone);
  return (
    <>
      {img("ink")}
      {img("white")}
    </>
  );
}
