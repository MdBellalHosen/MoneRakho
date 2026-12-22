"use client";

import { useState } from "react";
import { Sheet } from "../ui/sheet";
import { EventDetail } from "./event-detail";

export function EventSheet({ target, onClose }: { target: { id: string; date: string } | null; onClose: () => void }) {
  const [shown, setShown] = useState(target);
  if (target && target !== shown) setShown(target);
  return (
    <Sheet open={target !== null} onClose={onClose} title="Event" titleHidden>
      {shown && <EventDetail key={`${shown.id}-${shown.date}`} id={shown.id} date={shown.date} onGone={onClose} />}
    </Sheet>
  );
}
