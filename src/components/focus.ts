"use client";

import { useEffect, useRef } from "react";

/**
 * A ref for a message that replaces the form someone just sent. It gets the focus when `shown` turns true, so a
 * keyboard doesn't start over at the top of the page and a screen reader reads the message. Give it tabIndex={-1}.
 * Not when it's there from the start: that's a message drawn again, not a new one.
 */
export function useFocusWhenShown<T extends HTMLElement>(shown: boolean) {
  const ref = useRef<T>(null);
  const before = useRef(shown);
  useEffect(() => {
    if (shown && !before.current) ref.current?.focus();
    before.current = shown;
  }, [shown]);
  return ref;
}

/** Marks the field openModal() puts the cursor in. React's autoFocus runs before the dialog opens, which undoes it. */
export const autofocusField = { "data-autofocus": true };

/** showModal(), then the cursor in the dialog's autofocusField, if it has one. */
export function openModal(dialog: HTMLDialogElement) {
  dialog.showModal();
  dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
}
