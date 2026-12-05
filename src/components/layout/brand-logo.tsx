import Link from "next/link";
import { CalendarCheck2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  href?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function BrandLogo({
  href = "/",
  size = "md",
  className,
}: BrandLogoProps) {
  const iconBox =
    size === "sm"
      ? "h-8 w-8 rounded-lg"
      : size === "lg"
      ? "h-11 w-11 rounded-xl"
      : "h-9 w-9 rounded-xl";

  const iconSize = size === "sm" ? "h-4 w-4" : size === "lg" ? "h-6 w-6" : "h-5 w-5";
  const textSize =
    size === "sm" ? "text-lg" : size === "lg" ? "text-2xl" : "text-xl";

  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2.5 group focus:outline-none",
        className
      )}
    >
      <span
        className={cn(
          "flex items-center justify-center bg-[#7A00AA] text-[#FFFFFF] shadow-sm transition-transform duration-150 group-hover:scale-[1.03]",
          iconBox
        )}
      >
        <CalendarCheck2 className={iconSize} strokeWidth={2.2} />
      </span>
      <span
        className={cn(
          "font-extrabold tracking-tight text-[#282828]",
          textSize
        )}
      >
        Marca<span className="text-[#7A00AA]">í</span>
      </span>
    </Link>
  );
}
