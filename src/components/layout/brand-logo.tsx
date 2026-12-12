import Link from "next/link";
import Image from "next/image";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  href?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function BrandLogo({ href = "/", size = "md", className }: BrandLogoProps) {
  const iconSize = size === "sm" ? 28 : size === "lg" ? 42 : 34;

  const textSize = size === "sm" ? "text-lg" : size === "lg" ? "text-2xl" : "text-xl";

  return (
    <Link
      href={href}
      className={cn("inline-flex items-center gap-2.5 group shrink-0 focus:outline-none", className)}
    >
      {/* Símbolo original psiquia */}
      <span
        className="flex shrink-0 items-center justify-center"
        style={{
          width: iconSize,
          height: iconSize,
        }}
      >
        <Image
          src="/agenda-logo.png"
          alt="Símbolo psiquia"
          width={iconSize}
          height={iconSize}
          priority
          className="w-full h-full object-contain transition-transform duration-150 group-hover:scale-105"
        />
      </span>

      {/* Nome psiquia */}
      <span className={cn("font-extrabold tracking-tight text-[#7A00AA] whitespace-nowrap", textSize)}>Psiquia</span>
    </Link>
  );
}
