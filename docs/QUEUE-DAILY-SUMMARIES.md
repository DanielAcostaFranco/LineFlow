# Daily queue summaries

The MongoDB repository maintains `queueDailySummaries`, unique by `(queueId, businessDate)`. Identifiers are strings and timestamps use ISO strings, matching this checkout's existing queue storage. This differs from the proposed Extended JSON `$date` example; changing timestamp types requires a coordinated migration.

Each document stores organization/queue references, local business date/timezone, draft/finalized state, served count, valid timed count, total service seconds, whole-day average seconds, maximum waiting count and its first timestamp, opening estimate/source date, and creation/update/finalization timestamps. No customer names or IDs are copied into summaries.

## Collection rules

- A visit belongs to the business date it joined, including when it finishes after midnight. Old days remain draft while their visits are waiting/called.
- Completed visits count as served. Only positive finite `completedAt - serviceStartedAt` durations contribute to the average. Legacy untimed completions count as served but not timed.
- Peak waiting excludes called/serving customers. It is reconstructed from arrival and first departure-from-waiting timestamps; equal-time events are simultaneous. Carryover at midnight counts. Missing historical departure timestamps cannot be reconstructed accurately.
- Finalize past days when all visits resolve; a closed queue or closed admission can finalize today's summary once no visits remain. This does not change the existing backend's permanent-close semantics.
- Reconciliation occurs on entry/queue writes and estimate/summary reads. There is no midnight scheduler; a subsequent request finalizes eligible previous days.
- Every queue's entry mutation and summary reconciliation share a MongoDB transaction. A queue-document write serializes concurrent snapshots. Summary totals are rebuilt from entries, so repeated completion requests cannot increment counts twice.
- Transactions require a replica set or Atlas. Startup creates the unique daily index. No database migration or deployment has been run by this change.

## Estimates

At the first reconciliation of a business date, use the previous finalized day's actual average if it has at least three valid services. If that day is absent or insufficient, use the most recent earlier qualifying day; otherwise use the queue's configured `averageServiceMinutes`. There is no hardcoded 20-minute next-day value.

Freeze `openingEstimateSeconds` and `estimateSourceDate` for that date. Until three valid services from today's visits complete, use this opening estimate. Thereafter use the latest twenty valid completions from today's visits. The whole-day summary retains every valid service, not just twenty.

## API

- `POST /api/entries/:entryId/start`: assigned verified host/admin starts the service timer; retry preserves the original timestamp. Call next alone does not start timing.
- `GET /api/queues/:queueId/daily-summaries`: assigned verified host/admin reads the summary documents.
- Queue list/detail responses expose the calculated `averageServiceMinutes` for customer/host estimates.

The real `/host/dashboard` and `/host/queues/[id]` pages now use these APIs. Host controls record start/completion timestamps and reload saved data after every action and every 15 seconds. The demo remains separately backed by sessionStorage. No metrics charts are added.

The "Close admission" control and its `POST /api/queues/:queueId/close-admission` endpoint were removed; hosts use Pause to stop new joins. Queues that were already closed for today still behave as before (an admin can reopen them; they start normally the next day). The admin permanent-close endpoint remains separate. Automatic scheduled cutoff is still only in the demo; production queue records do not yet contain business closing hours.

## Operational limits

For this MVP, reconciliation scans all retained visits for the queue. Keep source entries until an archival strategy is implemented; rebuilding after deletion would lose historical totals. Before large-scale use, replace the full scan with bounded day reconciliation and explicit retention/backfill handling. No charts or metrics UI are included.

Run `npm test`, `npm run check`, and `npm run build`. MongoDB transaction tests require a dedicated replica-set test URI via `MONGODB_TEST_URI`; they create and remove a disposable database. Never point test credentials at a database where that cleanup is inappropriate.
