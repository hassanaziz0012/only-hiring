"use client";

import { useSyncExternalStore } from "react";
import { openAccountDialog } from "@/lib/account-dialog";
import { signedInHint, useAccountSession } from "@/lib/session";

const noSubscribe = () => () => {};

/** "Sign in", or "Account" once signed in. */
export function AccountNav({
  className = "link tap",
  onOpen,
}: {
  className?: string;
  /** Runs before the dialog opens, such as to close the mobile menu. */
  onOpen?: () => void;
}) {
  const { data: session, isPending, failed } = useAccountSession();
  // False during server render and hydration, so the first client render matches the HTML.
  // The label shows straight away from this guess instead of waiting about half a second for the session request, which
  // painted the header late and held back Speed Index on every page.
  const hint = useSyncExternalStore(noSubscribe, signedInHint, () => false);
  const signedIn = isPending || failed ? hint : Boolean(session);

  return (
    <button
      type="button"
      className={className}
      aria-haspopup="dialog"
      onClick={() => {
        onOpen?.();
        openAccountDialog(signedIn ? "account" : "signin");
      }}
    >
      {signedIn ? "Account" : "Sign in"}
    </button>
  );
}
