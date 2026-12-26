"use client";

import { useId, useState } from "react";
import { closeAccountDialog, openAccountDialog } from "@/lib/account-dialog";
import { authClient } from "@/lib/auth-client";
import { CloseButton } from "../CloseButton";
import { useFocusWhenShown } from "../focus";
import { credentialsError, OFFLINE } from "./messages";

/** The account dialog's "Forgot your password?" view: asks for the address, and has the reset link emailed to it. */
export function ForgotPassword() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const sentRef = useFocusWhenShown<HTMLParagraphElement>(sentTo !== null);
  const id = useId();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setPending(true);
    setError(null);
    try {
      const { error } = await authClient.requestPasswordReset({ email });
      if (error) setError(credentialsError(error) ?? "Couldn't send the link. Try again.");
      else setSentTo(email);
    } catch {
      setError(OFFLINE);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <h2 id="account-title" tabIndex={-1} className="text-lead font-bold tracking-tight outline-none">
          Forgot your password?
        </h2>
        <CloseButton onClose={closeAccountDialog} />
      </div>
      {sentTo ? (
        // The same whether or not there's an account, so the form can't be used to find out.
        <p ref={sentRef} tabIndex={-1} role="status" className="mt-2 outline-none">
          If there&apos;s an account for <span className="font-bold break-words">{sentTo}</span>, a link to choose a new
          password is on its way. It works for an hour.
        </p>
      ) : (
        <>
          <p className="mt-2">Enter your account&apos;s email address, and we&apos;ll send you a link to choose a new one.</p>
          <form className="mt-6 space-y-4" onSubmit={submit}>
            <label className="block" htmlFor={id}>
              <span className="font-bold">Email</span>
              <input
                id={id}
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
                spellCheck={false}
                className="field mt-1.5 min-h-12 px-3"
              />
            </label>
            <p role="alert" className={error ? "bg-pink p-3 text-pink-ink" : "sr-only"}>
              {error}
            </p>
            <button type="submit" className="btn w-full" disabled={pending}>
              {pending ? "One moment…" : "Send the link"}
            </button>
          </form>
        </>
      )}
      <p className="mt-5 text-body">
        <button type="button" className="link font-bold" onClick={() => openAccountDialog("signin")}>
          Back to sign in
        </button>
      </p>
    </>
  );
}
