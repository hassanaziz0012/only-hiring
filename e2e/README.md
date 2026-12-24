# Writing an e2e test

Run one file with `npx playwright test e2e/board.spec.ts --trace off`. Add `E2E_KEEP_BUILD=1` in front to reuse the last build when nothing in `src/` or `e2e/fixtures/` changed. Needs Docker (see `setup.ts`).

- Find things the way a person does: `getByRole`, `getByLabel` and visible text.
- Check outcomes, not exact job totals, styling or marketing copy.
- Wait with `expect(...)` or `expect.poll(...)`, never a fixed sleep. Lint flags fixed sleeps.
- Give each test its own visitor address with `visitorIp`, using a file number no other spec uses, so the rate limits don't collide. `uniqueEmail` makes accounts, and `quietNewsletterPrompt` keeps the popup away.
- Never call a real outside service.
- Prove a new test can fail: break the feature, see the test go red, then undo the break.
