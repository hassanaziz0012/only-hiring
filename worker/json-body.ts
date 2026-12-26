/**
 * The JSON object a request carries, or the response that refuses it: `if (body instanceof Response) return body`.
 *
 * Only application/json is taken. Another site's page can make its visitors' browsers POST text here without asking,
 * but not that type, so it can't file reports or start signups from their addresses.
 */
export async function jsonBody(request: Request): Promise<Record<string, unknown> | Response> {
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return Response.json({ error: "Send JSON (Content-Type: application/json)" }, { status: 415 });
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || body === null || Array.isArray(body)) return Response.json({ error: "Invalid JSON" }, { status: 400 });
  return body as Record<string, unknown>;
}
