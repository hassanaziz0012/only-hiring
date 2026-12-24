"use client";

import { useRef } from "react";

/**
 * Handlers for a modal <dialog> that closes when its backdrop is clicked. The press has to start on the backdrop too:
 * selecting text and letting go outside the box also fires a click on the dialog, and lost what had been typed.
 */
export function useBackdropClose(close: () => void) {
  const pressed = useRef(false);
  return {
    onPointerDown: (e: React.PointerEvent<HTMLDialogElement>) => {
      pressed.current = e.target === e.currentTarget;
    },
    onClick: (e: React.MouseEvent<HTMLDialogElement>) => {
      if (pressed.current && e.target === e.currentTarget) close();
      pressed.current = false;
    },
  };
}
