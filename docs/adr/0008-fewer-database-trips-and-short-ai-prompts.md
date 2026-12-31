# Fewer Database Trips, Signed Undo, and Short AI Prompts

This amends ADR 0001, 0002, and 0007. The accounting rules in ADR 0005 are unchanged.

## Context

- Opening the home page made 7 API calls and 31 trips to D1 for the dashboard alone. On Cloudflare each trip crosses the network, so the number of trips mattered more than the queries themselves.
- Balance changes were spread over several statements. Two requests at the same moment could both succeed and count money twice.
- **Batalkan** trusted the deleted rows that the browser sent back, so an edited request could bring back something else than what was deleted.
- The voice prompt was long, listed every id, and started with a slow model.

## Decision

1. **Raw D1 batches in API code.** Routes read with `readAll` and write with `writeAll` from `src/lib/d1.ts`: one trip to read, one to write. A batch succeeds or fails as a whole. `assertUnchanged` at the start of a batch makes it fail when another request changed the rows first (409, retried once where that is safe). Prisma v7 still owns the schema, the migrations, the Better Auth adapter, and the seed script.
2. **Signed undo.** Deleting returns `undoSnapshot[0].undoToken`, the deleted rows signed with HMAC and valid for 10 minutes. Restoring accepts only that token.
3. **Short prompt with names.** The model sees wallet, category, and friend names instead of ids. The server matches the names back to the user's own data, so the model can never point at someone else's.
4. **Fast model first, with backup.** `GEMINI_MODELS` is tried in order. The next model joins when the previous one fails or takes longer than 3 seconds (6 for receipts), and the first valid answer wins. When all fail, the local parser in `src/lib/voice/fallback.ts` takes over.
5. **One dashboard request.** `GET /api/dashboard` carries everything the home page shows.

## Results

Measured locally with the same data, December 2026.

| | Before | After |
|---|---|---|
| Dashboard | 31 trips, 96 ms | 1 trip, 12 ms |
| Transactions | 12 trips, 38 ms | 1 trip, 11 ms |
| Record an expense | 65 ms | 9 ms |
| Voice, median answer | 0.9 to 3.6 s | 0.7 s |
| Voice, correct answers | 56 of 57 | 53 of 55 |
| Local parser, correct answers | 41 of 57 | 52 of 57 |

Accuracy is about the same as before; the gain is speed. Two of the 57 sentences got no answer from the model in the last run and are not counted.

Measure again after changing a prompt or model. This uses real quota:

```bash
bun scripts/voice-eval/run.ts                         # local parser only
bun scripts/voice-eval/run.ts gemini-3.1-flash-lite   # one or more models
```

## Considered Options

- **Keep Prisma in the routes**: it reads nicely, but it sends its queries one by one and adds to the Worker's start time.
- **Drizzle**: a second schema next to Prisma's for little gain, since the queries are few and live in `src/lib`.
- **Keep deleted rows in the database for undo**: every query would have to skip them, for a button that lives for seconds.

## Consequences

- Column names in SQL are not checked by TypeScript. Unit tests run every query against a real SQLite database, so add a test with each new query.
- Installed Android versions use the same API. `e2e/android.spec.ts` repeats their exact requests. Keep it passing.
