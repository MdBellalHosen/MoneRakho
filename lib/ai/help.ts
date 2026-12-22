import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface HelpSection {
  topic: string;
  text: string;
}

let cache: HelpSection[] | undefined;

export function helpSections(): HelpSection[] {
  return (cache ??= readFileSync(join(process.cwd(), "content/help.md"), "utf8")
    .split(/^## /m)
    .slice(1)
    .map((part) => {
      const [topic, ...text] = part.split("\n");
      return { topic: topic.trim(), text: text.join("\n").trim() };
    }));
}

export const helpTopics = () => helpSections().map((s) => s.topic);

export function findHelp(topic: string): HelpSection[] {
  const wanted = topic.toLowerCase().trim();
  const sections = helpSections();
  const exact = sections.filter((s) => s.topic.toLowerCase() === wanted);
  if (exact.length) return exact;

  const words = wanted.split(/\W+/).filter((w) => w.length > 2);
  return sections
    .map((s) => ({
      s,
      score: words.reduce(
        (n, w) => n + (s.topic.toLowerCase().includes(w) ? 3 : 0) + (s.text.toLowerCase().includes(w) ? 1 : 0), 0),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((x) => x.s);
}
