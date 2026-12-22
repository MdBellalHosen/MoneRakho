"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import { Dialog } from "radix-ui";
import type { ReactNode } from "react";
import { useMediaQuery } from "@/lib/client/hooks";
import { IconButton } from "./button";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Buttons that stay visible while the content scrolls */
  footer?: ReactNode;
  /** Hides the title for people who can see, when the content already shows it */
  titleHidden?: boolean;
}

/** A bottom sheet that can be dragged down on phones, and a dialog on larger screens. */
export function Sheet({ open, onClose, title, children, footer, titleHidden }: SheetProps) {
  const wide = useMediaQuery("(min-width: 640px)");
  const drag = useDragControls();

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-40 bg-scrim"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              />
            </Dialog.Overlay>
            <div className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
              <Dialog.Content asChild forceMount aria-describedby={undefined} onOpenAutoFocus={(e) => !wide && e.preventDefault()}>
                <motion.div
                  className="pointer-events-auto flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-surface shadow-2xl outline-none sm:max-h-[86dvh] sm:max-w-lg sm:rounded-3xl"
                  initial={wide ? { opacity: 0, scale: 0.96, y: 12 } : { y: "100%" }}
                  animate={wide ? { opacity: 1, scale: 1, y: 0 } : { y: 0 }}
                  exit={wide ? { opacity: 0, scale: 0.97, y: 8 } : { y: "100%" }}
                  transition={wide ? { duration: 0.18, ease: "easeOut" } : { type: "spring", stiffness: 420, damping: 40 }}
                  drag={wide ? false : "y"}
                  dragControls={drag}
                  dragListener={false}
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0, bottom: 0.7 }}
                  onDragEnd={(_, info) => {
                    if (info.offset.y > 110 || info.velocity.y > 600) onClose();
                  }}
                >
                  <header
                    className="flex shrink-0 touch-none flex-col px-5 pt-2.5 sm:touch-auto sm:pt-4"
                    onPointerDown={(e) => !wide && drag.start(e)}
                  >
                    <span aria-hidden className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-line sm:hidden" />
                    <div className="flex min-h-11 items-center justify-between gap-3">
                      <Dialog.Title className={titleHidden ? "sr-only" : "text-section font-semibold"}>{title}</Dialog.Title>
                      <IconButton
                        label="Close"
                        className="-mr-2 ml-auto"
                        onClick={onClose}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <X className="size-5" />
                      </IconButton>
                    </div>
                  </header>
                  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-5">{children}</div>
                  {footer && <footer className="shrink-0 border-t border-line px-5 pt-3 pb-safe sm:pb-4">{footer}</footer>}
                  {!footer && <div className="pb-safe sm:hidden" />}
                </motion.div>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
