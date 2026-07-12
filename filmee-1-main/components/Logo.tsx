import React from "react";

interface LogoProps {
  size?: string;
  className?: string;
  compact?: boolean;
  showTagline?: boolean;
  monochrome?: boolean;
}

/**
 * The shared Filmee brand lockup.
 *
 * Keep the mark inline instead of loading the public asset so it inherits the
 * caller's dimensions immediately and can support the existing monochrome
 * treatment without a second network request.
 */
export function Logo({
  size = "h-9",
  className = "",
  compact = false,
  showTagline = false,
  monochrome = false,
}: LogoProps) {
  const id = React.useId().replace(/:/g, "");
  const rearGradientId = `filmee-rear-${id}`;
  const frontGradientId = `filmee-front-${id}`;
  const overlapGradientId = `filmee-overlap-${id}`;
  const rearClipId = `filmee-rear-clip-${id}`;
  const shadowId = `filmee-shadow-${id}`;

  return (
    <div
      className={`inline-flex select-none items-center gap-2 ${className}`}
      role="img"
      aria-label="Filmee"
    >
      <svg
        className={`${size} w-auto shrink-0 overflow-visible`}
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id={rearGradientId} x1="20" y1="5" x2="43" y2="30" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFFFF" />
            <stop offset="0.58" stopColor="#FCFAFF" />
            <stop offset="1" stopColor="#EEEAF7" />
          </linearGradient>
          <linearGradient id={frontGradientId} x1="4" y1="18" x2="33" y2="45" gradientUnits="userSpaceOnUse">
            <stop stopColor="#B9A4FF" />
            <stop offset="0.5" stopColor="#9D82F1" />
            <stop offset="1" stopColor="#8065DE" />
          </linearGradient>
          <linearGradient id={overlapGradientId} x1="18" y1="18" x2="31" y2="31" gradientUnits="userSpaceOnUse">
            <stop stopColor="#E8DFFF" />
            <stop offset="0.55" stopColor="#D8CAFA" />
            <stop offset="1" stopColor="#C6B5F3" />
          </linearGradient>
          <clipPath id={rearClipId}>
            <rect x="17" y="3" width="28" height="28" rx="7" />
          </clipPath>
          <filter id={shadowId} x="-20%" y="-20%" width="140%" height="150%" colorInterpolationFilters="sRGB">
            <feDropShadow dx="0" dy="1.25" stdDeviation="1.6" floodColor="#4D35A8" floodOpacity="0.3" />
          </filter>
        </defs>

        <g filter={`url(#${shadowId})`}>
          <rect
            x="17"
            y="3"
            width="28"
            height="28"
            rx="7"
            fill={monochrome ? "currentColor" : `url(#${rearGradientId})`}
            fillOpacity={monochrome ? 0.92 : 1}
            stroke={monochrome ? "currentColor" : "#A694D8"}
            strokeOpacity={monochrome ? 0.34 : 0.42}
            strokeWidth="0.75"
          />
          <rect
            x="3"
            y="17"
            width="28"
            height="28"
            rx="7"
            fill={monochrome ? "currentColor" : `url(#${frontGradientId})`}
            fillOpacity={monochrome ? 0.58 : 1}
            stroke={monochrome ? "currentColor" : "#6E56C9"}
            strokeOpacity={monochrome ? 0.48 : 0.34}
            strokeWidth="0.75"
          />
          <g clipPath={`url(#${rearClipId})`}>
            <rect
              x="3"
              y="17"
              width="28"
              height="28"
              rx="7"
              fill={monochrome ? "currentColor" : `url(#${overlapGradientId})`}
              fillOpacity={monochrome ? 0.76 : 0.94}
            />
          </g>
        </g>
      </svg>

      {!compact && (
        <span className="flex min-w-0 flex-col text-left leading-none">
          <span
            className="-mr-[0.16em] bg-clip-text text-[1.22em] font-extrabold tracking-[0.16em] text-transparent"
            style={{
              backgroundImage:
                "linear-gradient(135deg, #ffffff 0%, #f5f1ff 34%, #d6c9ff 61%, #a58df5 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextStroke: "0.2px rgba(84, 61, 160, 0.5)",
              textShadow:
                "0 1px 7px rgba(145, 118, 238, 0.48), 0 0 16px rgba(155, 130, 247, 0.22)",
            }}
          >
            FILMEE
          </span>
          {showTagline && (
            <span className="mt-1.5 text-[0.5em] font-semibold uppercase tracking-[0.2em] text-current opacity-60">
              Social cinema
            </span>
          )}
        </span>
      )}
    </div>
  );
}
