"use client";

import clsx from "clsx";
import { Check, Plus } from "lucide-react";
import { useState } from "react";
import { COLOR_KEYS, ICON_KEYS, type ColorKey, type IconKey } from "@/lib/categories";
import { messageOf, request } from "@/lib/client/api";
import type { CategoryDto } from "@/lib/types";
import { CATEGORY_ICONS, CategoryIcon, colorVar } from "../category";
import { Button } from "../ui/button";
import { Field, Input } from "../ui/controls";
import { useUi } from "../ui-provider";

export function CategoriesEditor({ categories, onChanged }: { categories: CategoryDto[]; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState<string | null>(null);
  const close = async () => {
    await onChanged();
    setOpen(null);
  };
  return (
    <>
      <ul className="divide-y divide-line">
        {categories.map((c) => (
          <li key={c.id}>
            {open === c.id ? <Editor category={c} onDone={close} onCancel={() => setOpen(null)} /> : (
              <button type="button" onClick={() => setOpen(c.id)} aria-label={`Edit ${c.name}`} className="flex min-h-12 w-full items-center gap-3 rounded-xl text-left hover:bg-sunken">
                <CategoryIcon category={c} /><span className="flex-1 text-base">{c.name}</span><span className="pr-2 text-sm font-semibold text-primary">Edit</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {open === "new" ? <Editor onDone={close} onCancel={() => setOpen(null)} /> : (
        <Button variant="plain" className="mt-1 -ml-3 px-3" onClick={() => setOpen("new")}><Plus className="size-5" /> Add category</Button>
      )}
    </>
  );
}

function Editor({ category, onDone, onCancel }: { category?: CategoryDto; onDone: () => Promise<void>; onCancel: () => void }) {
  const ui = useUi();
  const [name, setName] = useState(category?.name ?? "");
  const [colorKey, setColor] = useState<ColorKey>(category?.colorKey ?? "blue");
  const [icon, setIcon] = useState<IconKey>(category?.icon ?? "star");
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      await onDone();
    } catch (e) {
      ui.toast(messageOf(e), { tone: "error" });
      setBusy(false);
    }
  }
  const url = category ? `/api/categories/${category.id}` : "/api/categories";

  return (
    <form
      className="my-2 space-y-4 rounded-2xl bg-bg p-4"
      onSubmit={(e) => { e.preventDefault(); void run(() => request(url, category ? "PATCH" : "POST", { name, colorKey, icon })); }}
    >
      <Field label="Name">{(p) => <Input {...p} autoFocus maxLength={30} value={name} onChange={(e) => setName(e.target.value)} className="bg-surface" />}</Field>
      <div role="radiogroup" aria-label="Colour" className="-mx-2 flex flex-wrap">
        {COLOR_KEYS.map((key) => (
          <button key={key} type="button" role="radio" aria-checked={key === colorKey} aria-label={key} onClick={() => setColor(key)} className="flex size-11 items-center justify-center">
            <span className="flex size-7 items-center justify-center rounded-full" style={{ background: colorVar(key) }}>{key === colorKey && <Check className="size-4 text-surface" strokeWidth={3} />}</span>
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label="Icon" className="-mx-2 flex flex-wrap">
        {ICON_KEYS.map((key) => {
          const Icon = CATEGORY_ICONS[key];
          return (
            <button key={key} type="button" role="radio" aria-checked={key === icon} aria-label={key} onClick={() => setIcon(key)} className={clsx("flex size-11 items-center justify-center rounded-xl", key === icon ? "bg-surface" : "text-muted")} style={key === icon ? { color: colorVar(colorKey) } : undefined}>
              <Icon className="size-5.5" />
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy || !name.trim()}>Save</Button>
        <Button className="bg-surface" onClick={onCancel}>Cancel</Button>
        {category && <Button variant="danger" className="ml-auto bg-surface" disabled={busy} onClick={() => void run(() => request(url, "DELETE"))}>Delete</Button>}
      </div>
    </form>
  );
}
