import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-[#005EFF] text-[#FFFFFF]",
        purpleSoft: "border-[#005EFF]/20 bg-[#EBF3FF] text-[#004AD4]",
        blueSoft: "border-[#005EFF]/20 bg-[#EBF3FF] text-[#004AD4]",
        teal: "border-[#99F6E4] bg-[#ECFDFB] text-[#0F766E]",
        dark: "border-transparent bg-[#07163B] text-[#FFFFFF]",
        secondary: "border-[#DFE6F2] bg-[#EBF0F8] text-[#51607A]",
        outline: "border-[#DFE6F2] bg-[#FFFFFF] text-[#0F1D3A]",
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
