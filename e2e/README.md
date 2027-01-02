# Writing an e2e test

CI splits the suite across 8 runners (`.github/workflows/e2e.yml`), so a test must not depend on another having run first.

Run one file with `npx playwright test e2e/board.spec.ts --trace off`. Add `E2E_KEEP_BUILD=1` in front to reuse the last build when only the tests or the Worker changed (not `src/`, `public/`, `e2e/fixtures/`, `e2e/sample-jobs.ts` or the build config). Needs Docker (see `setup.ts`).

- Find things the way a person does: `getByRole`, `getByLabel` and visible text.
- Check outcomes, not exact job totals, styling or marketing copy.
- Wait with `expect(...)` or `expect.poll(...)`, never a fixed sleep. Lint flags fixed sleeps.
- Give each test its own visitor address with `visitorIp`, using a file number no other spec uses, so the rate limits don't collide. `uniqueEmail` gives an address nobody has used, and `quietNewsletterPrompt` keeps the popup away.
- Never call a real outside service. The Worker can't (`setup.ts` refuses the request); a page in the browser can, so stub it with `page.route`.
- Prove a new test can fail: break the feature, see the test go red, then undo the break.
