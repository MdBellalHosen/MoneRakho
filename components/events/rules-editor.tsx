"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { MAX_DAYS_BEFORE, MAX_REMINDERS } from "@/lib/config";
import { displayTime } from "@/lib/dates";
import { describeRule } from "@/lib/reminders/rules";
import type { ReminderRuleInput } from "@/lib/schemas";
import { Knot } from "../thread";
import { Button } from "../ui/button";
import { Field, Input, Select } from "../ui/controls";
import { Menu, type MenuItem } from "../ui/menu";

export const QUARTER_HOURS = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);

interface Props {
  rules: ReminderRuleInput[];
  onChange: (rules: ReminderRuleInput[]) => void;
  defaultTime: string;
  /** Hour reminders make sense only for events with a start time */
  timed: boolean;
}

const same = (a: ReminderRuleInput, b: ReminderRuleInput) => JSON.stringify(a) === JSON.stringify(b);

export function RulesEditor({ rules, onChange, defaultTime, timed }: Props) {
  const [custom, setCustom] = useState(false);
  const [days, setDays] = useState("3");
  const [time, setTime] = useState(defaultTime);

  const add = (rule: ReminderRuleInput) => {
    // The same reminder written with or without the default time is still the same reminder.
    const clean = rule.kind === "DAYS" && (!rule.timeOfDay || rule.timeOfDay === defaultTime) ? { kind: rule.kind, daysBefore: rule.daysBefore } : rule;
    if (!rules.some((r) => same(r, clean))) onChange([...rules, clean]);
  };
  const has = (rule: ReminderRuleInput) => rules.some((r) => same(r, rule));

  const presets: { label: string; rule: ReminderRuleInput }[] = [
    { label: "Same day", rule: { kind: "DAYS", daysBefore: 0 } },
    { label: "1 day before", rule: { kind: "DAYS", daysBefore: 1 } },
    { label: "2 days before", rule: { kind: "DAYS", daysBefore: 2 } },
    { label: "1 week before", rule: { kind: "DAYS", daysBefore: 7 } },
  ];
  const items: MenuItem[] = [
    ...presets.map((p) => ({ label: p.label, hint: displayTime(defaultTime), disabled: has(p.rule), onSelect: () => add(p.rule) })),
    {
      label: "1 hour before", hint: timed ? undefined : "Needs a start time",
      disabled: !timed || has({ kind: "MINUTES", minutesBefore: 60 }),
      onSelect: () => add({ kind: "MINUTES", minutesBefore: 60 }),
    },
    { label: "Choose days and time", onSelect: () => setCustom(true) },
  ];

  const count = Number(days);
  const validDays = days !== "" && Number.isInteger(count) && count >= 0 && count <= MAX_DAYS_BEFORE;

  return (
    <div>
      {rules.length > 0 ? (
        <ul className="divide-y divide-line">
          {rules.map((rule) => {
            const text = describeRule(rule, defaultTime);
            return (
              <li key={JSON.stringify(rule)} className="flex min-h-12 items-center gap-2.5">
                <Knot />
                <span className="tabular flex-1 text-base">{text}</span>
                <button
                  type="button"
                  aria-label={`Remove reminder: ${text}`}
                  onClick={() => onChange(rules.filter((r) => r !== rule))}
                  className="-mr-2 inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-text"
                >
                  <X className="size-4.5" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-2 text-base text-muted">No reminder. Your phone will stay silent.</p>
      )}

      {custom ? (
        <div className="mt-2 rounded-2xl bg-bg p-3.5">
          <div className="flex gap-3">
            <Field label="Days before" className="flex-1" error={validDays ? undefined : `0 to ${MAX_DAYS_BEFORE}`}>
              {(p) => <Input {...p} type="number" inputMode="numeric" min={0} max={MAX_DAYS_BEFORE} value={days} onChange={(e) => setDays(e.target.value)} className="bg-surface" />}
            </Field>
            <Field label="Time" className="flex-1">
              {(p) => (
                <Select {...p} value={time} onChange={(e) => setTime(e.target.value)} className="bg-surface">
                  {QUARTER_HOURS.map((t) => <option key={t} value={t}>{displayTime(t)}</option>)}
                </Select>
              )}
            </Field>
          </div>
          <div className="mt-3 flex gap-2">
            <Button
              variant="primary"
              disabled={!validDays}
              onClick={() => {
                add({ kind: "DAYS", daysBefore: count, timeOfDay: time });
                setCustom(false);
              }}
            >
              Add reminder
            </Button>
            <Button variant="plain" onClick={() => setCustom(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        rules.length < MAX_REMINDERS && (
          <Menu
            items={items}
            trigger={
              <Button variant="plain" className="-ml-3 px-3">
                <Plus className="size-5" /> Add reminder
              </Button>
            }
          />
        )
      )}
    </div>
  );
}
