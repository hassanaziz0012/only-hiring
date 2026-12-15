"use client";

import { useId, useRef, useState } from "react";

/**
 * Text to repost, shown in full, with a button that copies it. Where the clipboard API is missing or refused (an old
 * browser, a page not served over HTTPS), the button selects the text instead, so a long-press or Ctrl+C still works.
 */
export function CopyText({ text, label, rows }: { text: string; label: string; rows?: number }) {
  const [message, setMessage] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied. Paste it into your channel or group.");
    } catch {
      area.current?.select();
      setMessage("Selected. Copy it with Ctrl+C, or long-press and choose Copy.");
    }
  }

  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <textarea
        id={id}
        ref={area}
        readOnly
        value={text}
        rows={rows ?? Math.min(18, text.split("\n").length)}
        onFocus={(e) => e.currentTarget.select()}
        className="block w-full resize-y bg-ground p-4 font-sans text-small leading-[1.45] whitespace-pre-wrap text-ink outline-2 outline-transparent focus:outline-accent"
      />
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className="btn" onClick={copy}>
          {label}
        </button>
        <p role="status" className="text-small">
          {message}
        </p>
      </div>
    </div>
  );
}
