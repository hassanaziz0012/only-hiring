// The page an emailed confirm or leave link opens: one sentence and one button that POSTs the link's token back.
// Mail scanners open every link in an email to check it, so opening one must change nothing; pressing the button does
// the thing. Self-contained (no scripts, styles or images to load) and in the emails' colours.

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The page for `request`, whose token has been checked already. The form posts to the same path with the same token.
 * Never cached or indexed, and sends no referrer: the address holds the token.
 */
export function buttonPage(request: Request, { title, text, button }: { title: string; text: string; button: string }): Response {
  const url = new URL(request.url);
  const action = `${url.pathname}?token=${encodeURIComponent(url.searchParams.get("token") ?? "")}`;
  const html = `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>
body{margin:0;padding:24px;background:#f8f8f8;color:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5}
main{max-width:560px;margin:0 auto}
h1{margin:0 0 16px;font-size:20px}
p{margin:0 0 24px}
button{font:inherit;font-weight:700;background:#1f6b3a;color:#ffffff;border:0;padding:12px 20px;cursor:pointer}
button:focus-visible{outline:3px solid #0a0a0a;outline-offset:2px}
</style>
</head>
<body>
<main>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(text)}</p>
<form method="post" action="${escapeHtml(action)}">
<button type="submit">${escapeHtml(button)}</button>
</form>
</main>
</body>
</html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    },
  });
}
