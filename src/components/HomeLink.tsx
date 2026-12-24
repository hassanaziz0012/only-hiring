"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { resetBoard } from "./board/hooks";

/** A link to the homepage that also clears the board's filters when it's already on it. */
export function HomeLink(props: Omit<ComponentProps<typeof Link>, "href" | "onNavigate">) {
  // onNavigate only runs for a navigation in this tab, so ctrl/cmd-click still opens a new one.
  return <Link {...props} href="/" onNavigate={resetBoard} />;
}
