"use client";

import { useEffect, useId, useState } from "react";
import { openAccountDialog } from "@/lib/account-dialog";
import { authClient } from "@/lib/auth-client";
import { useFocusWhenShown } from "../focus";
import { credentialsError, OFFLINE } from "./messages";

type State = "loading" | "editing" | "saving" | "done" | "invalid";

/** The form on /reset-password. The page is a static file, so the link's token (#token=…) is only known in the browser. */
export function ResetPassword() {
  const [token, setToken] = useState("");
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState<string | null>(null);
  const messageRef = useFocusWhenShown<HTMLParagraphElement>(state === "done" || state === "invalid");
  const id = useId();

  useEffect(() => {
    const read = () => {
      const found = new URLSearchParams(window.location.hash.slice(1)).get("token");
      if (found) {
        setToken(found);
        // Out of the address bar, so it isn't kept in the history or passed on with a copied link.
        window.history.replaceState(null, "", window.location.pathname);
      }
      setState(found ? "editing" : "invalid");
    };
    read();
    // Another link from the email, opened in this tab: only the part after # changes, so the page doesn't load again.
    const again = () => window.location.hash && read();
    window.addEventListener("hashchange", again);
    return () => window.removeEventListener("hashchange", again);
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const newPassword = String(new FormData(event.currentTarget).get("password") ?? "");
    setState("saving");
    setError(null);
    try {
      const { error } = await authClient.resetPassword({ newPassword, token });
      if (!error) return setState("done");
      if (error.code === "INVALID_TOKEN" || error.code === "USER_NOT_FOUND") return setState("invalid");
      setError(credentialsError(error) ?? "Couldn't save the password. Try again.");
    } catch {
      setError(OFFLINE);
    }
    setState("editing");
  }

  if (state === "loading") return null;

  if (state === "done" || state === "invalid") {
    return (
      <>
        <p ref={messageRef} tabIndex={-1} role="status" className="mt-8 max-w-[44ch] text-lead outline-none md:mt-10">
          {state === "done"
            ? "Your password is changed, and every device is signed out. Sign in with the new one."
            : "This link doesn't work. It may have been used already, or be more than an hour old."}
        </p>
        <button type="button" className="btn mt-6" onClick={() => openAccountDialog(state === "done" ? "signin" : "forgot")}>
          {state === "done" ? "Sign in" : "Send a new link"}
        </button>
      </>
    );
  }

  return (
    <form className="mt-8 max-w-[26rem] space-y-4 md:mt-10" onSubmit={submit}>
      <label className="block" htmlFor={id}>
        <span className="font-bold">New password</span>
        <span className="text-small text-muted"> (at least 8 characters)</span>
        <input
          id={id}
          name="password"
          type="password"
          required
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          className="field mt-1.5 min-h-12 px-3"
        />
      </label>
      <p role="alert" className={error ? "bg-pink p-3 text-pink-ink" : "sr-only"}>
        {error}
      </p>
      <button type="submit" className="btn w-full" disabled={state === "saving"}>
        {state === "saving" ? "One moment…" : "Save password"}
      </button>
    </form>
  );
}
