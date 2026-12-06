import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-[#7A00AA] text-[#FFFFFF]",
        purpleSoft: "border-[#7A00AA]/20 bg-[#F3E8FA] text-[#7A00AA]",
        teal: "border-[#99F6E4] bg-[#ECFDFB] text-[#0F766E]",
        dark: "border-transparent bg-[#14101F] text-[#FFFFFF]",
        secondary: "border-[#E4E2EE] bg-[#EEEDF5] text-[#5B566E]",
        outline: "border-[#E4E2EE] bg-[#FFFFFF] text-[#1E1B29]",
        success: "border-[#99F6E4] bg-[#ECFDFB] text-[#0F766E]",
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
