"use client";

import clsx from "clsx";
import { motion } from "motion/react";
import { Switch as RadixSwitch } from "radix-ui";
import { useId, type ComponentProps, type ReactNode } from "react";

const control =
  "w-full min-h-12 rounded-xl border border-line bg-bg px-3.5 text-base text-text transition-colors focus:border-primary focus:outline-none aria-[invalid=true]:border-danger";

export function Field({
  label, error, hint, className, children,
}: {
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  children: (props: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={clsx("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-muted">
        {label}
      </label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": note ? `${id}-note` : undefined })}
      {note && (
        <p id={`${id}-note`} role={error ? "alert" : undefined} className={clsx("mt-1.5 text-sm", error ? "text-danger" : "text-muted")}>
          {note}
        </p>
      )}
    </div>
  );
}

export const Input = ({ className, ...props }: ComponentProps<"input">) => (
  <input className={clsx(control, "appearance-none", className)} {...props} />
);
export const Textarea = ({ className, ...props }: ComponentProps<"textarea">) => (
  <textarea className={clsx(control, "py-3", className)} {...props} />
);
export const Select = ({ className, children, ...props }: ComponentProps<"select">) => (
  <select className={clsx(control, className)} {...props}>
    {children}
  </select>
);

export function SwitchRow({
  label, hint, checked, onChange, disabled,
}: {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 py-1.5">
      <label htmlFor={id} className="min-w-0">
        <span className="block text-base">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </label>
      <RadixSwitch.Root
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        className="relative h-8 w-[3.25rem] shrink-0 rounded-full bg-line transition-colors duration-200 before:absolute before:-inset-2 data-[state=checked]:bg-primary disabled:opacity-50"
      >
        <RadixSwitch.Thumb className="block size-7 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform duration-200 data-[state=checked]:translate-x-[1.375rem]" />
      </RadixSwitch.Root>
    </div>
  );
}

/** A row of choices where exactly one is active. The highlight slides to the new choice. */
export function Segmented<T extends string | number>({
  label, value, options, onChange, className,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className={clsx("flex rounded-xl bg-sunken p-1", className)}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={clsx(
              "relative min-h-10 flex-1 rounded-lg px-2.5 text-sm font-semibold whitespace-nowrap transition-colors",
              active ? "text-text" : "text-muted hover:text-text",
            )}
          >
            {active && (
              <motion.span
                layoutId={id}
                transition={{ type: "spring", stiffness: 500, damping: 40 }}
                className="absolute inset-0 rounded-lg bg-surface shadow-sm"
              />
            )}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function EmptyState({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1 py-6">
      <p className="text-base font-semibold">{title}</p>
      {text && <p className="max-w-prose text-base text-muted">{text}</p>}
      {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <EmptyState title="This could not be loaded" text={error instanceof Error ? error.message : undefined}>
      <button type="button" onClick={onRetry} className="min-h-11 rounded-xl bg-sunken px-4 font-semibold hover:bg-line">
        Try again
      </button>
    </EmptyState>
  );
}
