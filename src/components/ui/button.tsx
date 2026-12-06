import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-medium transition-[transform,background-color,border-color,color,box-shadow] duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7A00AA]/35 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] cursor-pointer [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-[#7A00AA] text-[#FFFFFF] shadow-[0_1px_2px_rgba(122,0,170,0.28)] hover:bg-[#65008E] hover:shadow-[0_6px_18px_-4px_rgba(122,0,170,0.38)]",
        dark: "bg-[#14101F] text-[#FFFFFF] shadow-[var(--shadow-sm)] hover:bg-[#221B33]",
        teal: "bg-[#0D9488] text-[#FFFFFF] shadow-[0_1px_2px_rgba(13,148,136,0.25)] hover:bg-[#0F766E]",
        destructive:
          "bg-[#C62828] text-[#FFFFFF] hover:bg-[#AD2020]",
        outline:
          "border border-[#E4E2EE] bg-[#FFFFFF] text-[#1E1B29] shadow-[var(--shadow-sm)] hover:border-[#CFCBDD] hover:bg-[#F6F5FA]",
        secondary:
          "bg-[#EEEDF5] text-[#1E1B29] hover:bg-[#E4E2EE]",
        ghost:
          "text-[#5B566E] hover:bg-[#EEEDF5]/80 hover:text-[#1E1B29]",
        purpleGhost:
          "text-[#7A00AA] hover:bg-[#F3E8FA]",
        link: "text-[#7A00AA] underline-offset-4 hover:underline",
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
