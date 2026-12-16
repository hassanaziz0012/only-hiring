<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Shipping a change

To deploy, run `scripts/deploy.sh`, once, instead of the steps by hand. It rebases onto `origin/main`, runs typecheck,
lint and e2e, pushes to `main`, deploys, checks the live site, and saves desktop and mobile screenshots to
`ship-screenshots/<short sha>/`. It prints about five lines, and on failure it names the step, says what already
happened, and shows the end of the log. Show the user the screenshots of the pages you changed.

If you changed a shared component, name the pages it shows on with `--pages /a,/b`. For anything else, such as
skipping a step, a test deploy of a branch, or only screenshots of what's live, see `scripts/deploy.sh --help` before
doing it another way. It needs `data/`, wrangler signed in and Docker, so it runs only on the machine with the
pipeline; elsewhere use `--no-deploy` or `--skip-e2e`.
