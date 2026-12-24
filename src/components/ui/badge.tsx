import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils/cn";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-[#005EFF] text-[#FFFFFF]",
        purpleSoft: "border-[#005EFF]/20 bg-[#EBF3FF] text-[#004AD4] dark:border-[#3B82F6]/30 dark:bg-[#3B82F6]/15 dark:text-[#93C5FD]",
        ultraSoft: "border-indigo-500/25 bg-indigo-50 text-indigo-700 dark:border-indigo-400/35 dark:bg-indigo-500/15 dark:text-indigo-300",
        blueSoft: "border-[#005EFF]/20 bg-[#EBF3FF] text-[#004AD4] dark:border-[#3B82F6]/30 dark:bg-[#3B82F6]/15 dark:text-[#93C5FD]",
        teal: "border-[#99F6E4] bg-[#ECFDFB] text-[#0F766E] dark:border-[#2DD4BF]/30 dark:bg-[#14B8A6]/15 dark:text-[#5EEAD4]",
        dark: "border-transparent bg-[#07163B] text-[#FFFFFF] dark:bg-[#1E293B] dark:text-[#F1F5F9]",
        secondary: "border-[#DFE6F2] bg-[#EBF0F8] text-[#51607A] dark:border-[#243047] dark:bg-[#1A2335] dark:text-[#CBD5E1]",
        outline: "border-[#DFE6F2] bg-[#FFFFFF] text-[#0F1D3A] dark:border-[#243047] dark:bg-[#111827] dark:text-[#F1F5F9]",
        success: "border-[#99F6E4] bg-[#ECFDFB] text-[#0F766E] dark:border-[#2DD4BF]/30 dark:bg-[#14B8A6]/15 dark:text-[#5EEAD4]",
        warning: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300",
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
