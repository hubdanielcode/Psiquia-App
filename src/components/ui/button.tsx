import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-medium transition-[transform,background-color,border-color,color,box-shadow] duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005EFF]/35 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] cursor-pointer [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-[#005EFF] text-[#FFFFFF] shadow-[0_1px_2px_rgba(0,94,255,0.28)] hover:bg-[#004AD4] hover:shadow-[0_6px_18px_-4px_rgba(0,94,255,0.38)]",
        dark: "bg-[#07163B] text-[#FFFFFF] shadow-[var(--shadow-sm)] hover:bg-[#0F2458]",
        teal: "bg-[#0D9488] text-[#FFFFFF] shadow-[0_1px_2px_rgba(13,148,136,0.25)] hover:bg-[#0F766E]",
        destructive:
          "bg-[#C62828] text-[#FFFFFF] hover:bg-[#AD2020]",
        outline:
          "border border-[#DFE6F2] bg-[#FFFFFF] text-[#0F1D3A] shadow-[var(--shadow-sm)] hover:border-[#C2D1E8] hover:bg-[#F5F8FD] dark:border-[#243047] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:border-[#3B5075] dark:hover:bg-[#1A2335]",
        secondary:
          "bg-[#EBF0F8] text-[#0F1D3A] hover:bg-[#DFE6F2] dark:bg-[#1A2335] dark:text-[#F1F5F9] dark:hover:bg-[#243047]",
        ghost:
          "text-[#51607A] hover:bg-[#EBF0F8]/80 hover:text-[#0F1D3A] dark:text-[#94A3B8] dark:hover:bg-[#1A2335] dark:hover:text-[#F1F5F9]",
        purpleGhost:
          "text-[#005EFF] hover:bg-[#EBF3FF] dark:text-[#60A5FA] dark:hover:bg-[#3B82F6]/15",
        blueGhost:
          "text-[#005EFF] hover:bg-[#EBF3FF] dark:text-[#60A5FA] dark:hover:bg-[#3B82F6]/15",
        link: "text-[#005EFF] underline-offset-4 hover:underline dark:text-[#60A5FA]",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8.5 rounded-[10px] px-3 text-xs",
        lg: "h-11 rounded-[12px] px-6 text-sm font-semibold",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
