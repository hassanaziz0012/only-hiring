// Page actions and lookups that more than one spec uses. Setup-wide things (addresses, database, fakes) are in env.ts.

import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { sampleJobs } from "./sample-jobs";

export const PASSWORD = "correct horse battery";

export const dialog = (page: Page) => page.getByRole("dialog");
export const headerButton = (page: Page, name: "Sign in" | "Account") =>
  page.getByRole("banner").getByRole("button", { name, exact: true }).filter({ visible: true });

/** Fills in the open account dialog's form and sends it, without waiting for the answer. */
export async function submitCredentials(page: Page, email: string, button: "Create account" | "Sign in", password = PASSWORD) {
  await dialog(page).getByLabel("Email").fill(email);
  await dialog(page).getByLabel("Password").fill(password);
  await dialog(page).getByRole("button", { name: button, exact: true }).click();
}

export type GaEvent = { name: string; params: Record<string, unknown> };

/** Stands in for Google Analytics: records each event the page sends, readable with gaEvents(). */
export async function fakeGtag(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { gtag: (...args: unknown[]) => void; __events: unknown[] };
    w.__events = [];
    w.gtag = (kind: unknown, name: unknown, params: unknown) => {
      if (kind === "event") w.__events.push({ name, params: params ?? {} });
    };
  });
}

export const gaEvents = (page: Page) => page.evaluate(() => (window as unknown as { __events: GaEvent[] }).__events);

/** The sample jobs dated as of now, and a lookup by ID. `T` is the fields the calling spec reads. */
export function sampleLookup<T extends { id: string }>() {
  const sample = sampleJobs(new Date()) as unknown as T[];
  const job = (id: string): T => {
    const found = sample.find((j) => j.id === id);
    if (!found) throw new Error(`No sample job ${id}`);
    return found;
  };
  return { sample, job };
}

type RpcMessage = { result?: unknown; error?: { message: string } };

/** The JSON-RPC answer in a response body, whether it came as plain JSON or as an SSE frame (Streamable HTTP). */
export function rpcMessage(body: string): RpcMessage {
  const frames = body
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim());
  const messages = (frames.length ? frames : [body]).map((text) => JSON.parse(text) as RpcMessage);
  const answer = messages.find((message) => message.result !== undefined || message.error !== undefined);
  if (!answer) throw new Error(`No JSON-RPC result in: ${body.slice(0, 200)}`);
  return answer;
}

/** Does the MCP handshake with the server at /mcp, and returns the headers to send with each later request. */
export async function mcpHandshake(request: APIRequestContext): Promise<Record<string, string>> {
  const headers = { accept: "application/json, text/event-stream", "content-type": "application/json" };
  const init = await request.post("/mcp", {
    headers,
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1.0.0" } },
    },
  });
  expect(init.ok()).toBeTruthy();
  const session = init.headers()["mcp-session-id"];
  const sessionHeaders: Record<string, string> = session ? { ...headers, "mcp-session-id": session } : headers;
  await request.post("/mcp", { headers: sessionHeaders, data: { jsonrpc: "2.0", method: "notifications/initialized" } });
  return sessionHeaders;
}
