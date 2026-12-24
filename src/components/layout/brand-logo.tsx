import Link from "next/link";
import { cn } from "@/lib/utils/cn";

interface BrandLogoProps {
  href?: string;
  size?: "sm" | "md" | "lg";
  variant?: "symbol" | "app-icon";
  theme?: "light" | "dark";
  showWordmark?: boolean;
  className?: string;
}

export function PsiquiaSymbolSvg({
  size = 34,
  variant = "symbol",
  theme = "light",
  className,
}: {
  size?: number;
  variant?: "symbol" | "app-icon";
  theme?: "light" | "dark";
  className?: string;
}) {
  if (variant === "app-icon") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={className}
      >
        <defs>
          <linearGradient
            id="psiquia-app-icon-grad"
            x1="8"
            y1="92"
            x2="92"
            y2="8"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#0044FF" />
            <stop offset="100%" stopColor="#0096FF" />
          </linearGradient>
        </defs>
        <rect width="100" height="100" rx="24" fill="url(#psiquia-app-icon-grad)" />
        <circle cx="50" cy="25.5" r="7.5" fill="#FFFFFF" />
        <path
          d="M27.5 39V49.5C27.5 61.9264 37.5736 72 50 72C62.4264 72 72.5 61.9264 72.5 49.5V39"
          stroke="#FFFFFF"
          strokeWidth="10.2"
          strokeLinecap="round"
        />
        <path
          d="M50 45.5V81.5"
          stroke="#FFFFFF"
          strokeWidth="10.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  const dotColor = theme === "dark" ? "#FFFFFF" : "#001B5E";
  const psiColor = theme === "dark" ? "#60A5FA" : "#005EFF";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <circle cx="50" cy="20.5" r="9.5" fill={dotColor} />
      <path
        d="M21.5 36.5V49.5C21.5 65.2401 34.2599 78 50 78C65.7401 78 78.5 65.2401 78.5 49.5V36.5"
        stroke={psiColor}
        strokeWidth="13"
        strokeLinecap="round"
      />
      <path
        d="M50 44.5V89.5"
        stroke={psiColor}
        strokeWidth="13"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BrandLogo({
  href = "/",
  size = "md",
  variant = "symbol",
  theme = "light",
  showWordmark = true,
  className,
}: BrandLogoProps) {
  const iconSize = size === "sm" ? 28 : size === "lg" ? 40 : 34;
  const textSize = size === "sm" ? "text-[19px]" : size === "lg" ? "text-[26px]" : "text-[22px]";

  const content = (
    <>
      <span
        className="flex shrink-0 items-center justify-center transition-transform duration-150 group-hover:scale-105"
        style={{
          width: iconSize,
          height: iconSize,
        }}
      >
        <PsiquiaSymbolSvg
          size={iconSize}
          variant={variant}
          theme={theme}
          className="h-full w-full"
        />
      </span>

      {showWordmark && (
        <span
          className={cn(
            "font-extrabold leading-none tracking-[-0.035em] whitespace-nowrap",
            theme === "dark" ? "text-white" : "text-[#001B5E]",
            textSize,
          )}
        >
          Psiquia
        </span>
      )}
    </>
  );

  if (!href) {
    return (
      <span className={cn("inline-flex items-center gap-2.5 group shrink-0", className)}>
        {content}
      </span>
    );
  }

  return (
    <Link
      href={href}
      aria-label="Psiquia — Página inicial"
      className={cn("inline-flex items-center gap-2.5 group shrink-0 focus:outline-none", className)}
    >
      {content}
    </Link>
  );
}
