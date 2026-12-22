import clsx from "clsx";
import type { ReactNode } from "react";

/** Standard page: a large title, buttons on the right, and content below. */
export function Page({ title, sub, actions, children, className }: {
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx("mx-auto w-full max-w-5xl px-5 pt-5 pb-8 sm:px-8 sm:pt-8", className)}>
      <header className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-title font-bold">{title}</h1>
          {sub && <p className="text-base text-muted">{sub}</p>}
        </div>
        {actions && <div className="-mr-2 flex shrink-0 items-center">{actions}</div>}
      </header>
      {children}
    </div>
  );
}
