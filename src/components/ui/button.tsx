"use client";

import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "link";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary: "bg-brand-gradient-pill text-white shadow-sm hover:opacity-95 disabled:opacity-45",
  secondary: "bg-accent-50/70 text-[#833AB4] hover:bg-accent-100/80 disabled:text-zinc-400",
  ghost: "text-zinc-600 hover:bg-accent-50/60 hover:text-[#833AB4] disabled:text-zinc-300",
  danger: "bg-red-50 text-red-700 hover:bg-red-100 disabled:opacity-50",
  link: "text-[#833AB4] hover:text-[#FD1D1D] underline-offset-4 hover:underline px-0 h-auto",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5",
  md: "h-9 px-4 text-[13.5px] gap-2",
  lg: "h-11 px-5 text-[15px] gap-2",
  icon: "h-8 w-8 justify-center",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, className, children, disabled, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        "focus-ring inline-flex shrink-0 select-none items-center rounded-lg font-medium transition-colors disabled:cursor-not-allowed",
        variants[variant],
        variant !== "link" && sizes[size],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
});
