import React from "react";

interface LogoProps {
  size?: string;
  className?: string;
  compact?: boolean;
  showTagline?: boolean;
  monochrome?: boolean;
}

export function Logo({
  size = "h-9",
  className = "",
  compact = false,
  showTagline = false,
  monochrome = false,
}: LogoProps) {
  const id = React.useId().replace(/:/g, "");
  const maskId = `filmee-mask-${id}`;
  const gradientId = `filmee-gradient-${id}`;

  return (
    <div className={`inline-flex select-none items-center gap-2.5 ${className}`} role="img" aria-label="Filmee">
      <svg className={`${size} w-auto shrink-0`} viewBox="0 0 40 40" fill="none" aria-hidden="true" focusable="false">
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="3" y="3" width="34" height="34">
            <rect x="3" y="3" width="34" height="34" rx="10" fill="white" />
            <path d="M13 10.5H29V15H18V19.5H27V24H18V30H13V10.5Z" fill="black" />
          </mask>
          <linearGradient id={gradientId} x1="27" y1="5" x2="35" y2="14" gradientUnits="userSpaceOnUse">
            <stop stopColor="#7C6CFF" />
            <stop offset="1" stopColor="#35D7E8" />
          </linearGradient>
        </defs>

        <rect x="3" y="3" width="34" height="34" rx="10" fill="currentColor" mask={`url(#${maskId})`} />
        <path
          d="M28.5 3H31C34.314 3 37 5.686 37 9V11.5L28.5 3Z"
          fill={monochrome ? "currentColor" : `url(#${gradientId})`}
        />
      </svg>

      {!compact && (
        <span className="flex min-w-0 flex-col text-left leading-none">
          <span className="-mr-[0.22em] text-[0.9em] font-semibold tracking-[0.22em] text-current">
            FILMEE
          </span>
          {showTagline && (
            <span className="mt-1.5 text-[0.42em] font-semibold uppercase tracking-[0.21em] text-current opacity-55">
              Social cinema
            </span>
          )}
        </span>
      )}
    </div>
  );
}
