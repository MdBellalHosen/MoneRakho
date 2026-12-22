"use client";

import type { ReactNode } from "react";
import { SWRConfig } from "swr";

/** Gives the first answer of these requests to the page, so it does not start empty. */
export function Preloaded({ data, children }: { data: Record<string, unknown>; children: ReactNode }) {
  return <SWRConfig value={(parent) => ({ ...parent, fallback: { ...parent?.fallback, ...data } })}>{children}</SWRConfig>;
}
