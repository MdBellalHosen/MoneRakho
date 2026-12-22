import {
  BookOpen, Briefcase, Cake, CalendarDays, HeartPulse, Home, Plane, Receipt, Star, User, Users, type LucideIcon,
} from "lucide-react";
import type { CSSProperties } from "react";
import type { ColorKey, IconKey } from "@/lib/categories";
import type { CategoryDto } from "@/lib/types";

export const CATEGORY_ICONS: Record<IconKey, LucideIcon> = {
  user: User, users: Users, briefcase: Briefcase, book: BookOpen, heart: HeartPulse,
  receipt: Receipt, cake: Cake, plane: Plane, home: Home, star: Star,
};

export const colorVar = (key?: ColorKey | null) => (key ? `var(--cat-${key})` : "var(--muted)");
/** A quiet tint of the category colour, for bars and blocks in the calendar. */
export const tint = (key?: ColorKey | null): CSSProperties => ({
  background: `color-mix(in srgb, ${colorVar(key)} 14%, var(--surface))`,
  color: colorVar(key),
});

export function CategoryIcon({ category, className = "size-5" }: { category: CategoryDto | null; className?: string }) {
  const Icon = category ? CATEGORY_ICONS[category.icon] : CalendarDays;
  return <Icon aria-hidden className={className} style={{ color: colorVar(category?.colorKey) }} />;
}
