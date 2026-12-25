import * as React from "react";
import { cn } from "@/lib/utils/cn";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, onChange, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#282828] placeholder:text-[#282828]/45 transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:outline-none focus-visible:border-[#005EFF] focus-visible:ring-2 focus-visible:ring-[#005EFF]/20 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
        onChange={
          onChange &&
          ((event) => {
            const input = event.target;
            const typed = input.value;
            const caret = input.selectionStart;
            onChange(event);
            if (caret === null || caret === typed.length) return;
            // A máscara pode reescrever o valor, e o navegador joga o cursor para o final.
            requestAnimationFrame(() => {
              if (input.value === typed || document.activeElement !== input) return;
              const next = Math.max(0, caret - Math.max(0, typed.length - input.value.length));
              input.setSelectionRange(next, next);
            });
          })
        }
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
