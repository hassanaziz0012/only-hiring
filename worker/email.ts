import { escapeHtml } from "./button-page";

/** An email in the site's colours. `paragraphs` (the first is the title) and `small` are HTML. */
export function emailHtml(paragraphs: string[], button: { href: string; label: string } | null, small: string[]): string {
  const p = (html: string) => `<p style="margin:0 0 16px">${html}</p>`;
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f8f8f8;color:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto">
${paragraphs.map((x, i) => (i === 0 ? `<p style="margin:0 0 16px;font-size:20px;font-weight:700">${x}</p>` : p(x))).join("\n")}
${button ? `<p style="margin:8px 0 24px"><a href="${escapeHtml(button.href)}" style="display:inline-block;background:#1f6b3a;color:#ffffff;font-weight:700;text-decoration:none;padding:12px 20px">${escapeHtml(button.label)}</a></p>` : ""}
${small.map((x) => `<p style="margin:0 0 8px;color:#565656;font-size:14px">${x}</p>`).join("\n")}
</div></body></html>`;
}
