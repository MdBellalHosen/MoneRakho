import clsx from "clsx";
import type { ComponentProps } from "react";

type Variant = "primary" | "soft" | "plain" | "danger";

export const buttonClass = (variant: Variant = "soft", extra?: string) =>
  clsx(
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition-[background-color,opacity,transform] duration-150 select-none active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100",
    {
      primary: "bg-primary text-on-primary hover:opacity-90",
      soft: "bg-sunken text-text hover:bg-line",
      plain: "text-primary hover:bg-sunken",
      danger: "bg-sunken text-danger hover:bg-line",
    }[variant],
    extra,
  );

export function Button({ variant, className, type = "button", ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type={type} className={buttonClass(variant, className)} {...props} />;
}

export function IconButton({ label, className, type = "button", ...props }: ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={clsx(
        "relative inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-sunken hover:text-text active:bg-line disabled:opacity-40",
        className,
      )}
      {...props}
    />
  );
}
