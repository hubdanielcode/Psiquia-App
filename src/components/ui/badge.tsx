import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-[#7A00AA] text-[#FFFFFF]",
        purpleSoft: "border-[#7A00AA]/20 bg-[#7A00AA]/10 text-[#7A00AA]",
        dark: "border-transparent bg-[#282828] text-[#FFFFFF]",
        secondary: "border-[#E5E5E5] bg-[#E5E5E5]/60 text-[#282828]",
        outline: "border-[#E5E5E5] bg-[#FFFFFF] text-[#282828]",
        success: "border-emerald-200 bg-emerald-50 text-emerald-700",
        warning: "border-amber-200 bg-amber-50 text-amber-800",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
