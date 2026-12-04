# Host service timing and simple cutoff

Branch: `feature/host-service-timing-simple-cutoff`.

## Agreed behavior

- Hosts operate assigned queues; queue creation remains an admin responsibility.
- Start admits customers, Pause suspends new joins, Close ends admission for the day.
- Pause, manual close and automatic cutoff preserve everyone already in line and at the counter.
- Call next reserves an available slot. Start serving records the timestamp only when the customer arrives. Complete records the end; skipped entries never count toward the average.
- Use the latest 20 completed service durations from the same queue. Until three valid samples exist, display the admin-provided initial estimate. Round only for display.
- Freeze daily cutoff when the queue starts: business closing timestamp minus that starting average. A pause/resume or a changed average never moves today's cutoff. Starting the next business day uses the latest average.
- Stop joins at the exact cutoff. Existing services may continue past business closing. No workload-aware admission calculation is implemented.

## Frontend implementation

The implemented views are `/demo/host` and `/demo/host/queues/[id]`; real host routes remain integration placeholders. Timing and queue transitions are stored in this browser tab's sessionStorage, surviving reload and demo sign-in. Closing the tab clears this mock storage; it is not shared between users or devices. Demo timers use the browser clock and are not authoritative.

Sample admin configuration is 5:00 pm closing in America/Boise with a 20-minute initial estimate. CAMPUS has one service slot; ADVISE demonstrates two slots. Already-open fixture queues simulate a previously started day. Initially closed queues freeze the day's cutoff when Start is pressed. On a new business date admission stays closed until Start is pressed.

The customer mock reads the same saved queue state when looking up or joining a queue. The join operation rechecks status/cutoff after its simulated request delay. A host snapshot is created when the assigned queue is first loaded; this is a prototype, not an always-running admission scheduler.

Host capacity editing is retained. The average-service-time input and host queue creation UI were removed. The average and cutoff are read-only.

## Backend handoff

Do not map the new Close UI directly to the existing destructive close endpoint: its behavior must preserve active tickets. Define a separate admission state or change the endpoint contract explicitly.

The backend team must provide and enforce:

- Role-scoped assigned queues and admin-owned hours, timezone, initial estimate and active service slots.
- Separate called/serving transitions with server-generated serviceStartedAt and serviceEndedAt; atomic/idempotent actions and concurrency control.
- Completed-service history (latest 20 per queue), initial-estimate threshold and persisted daily cutoff snapshot.
- Daily rollover, business timezone/DST handling and server-side admission checks on every join, even with no host browser open.
- Refresh/reconnect data for timers and queue state; persistence across devices. Browser clock and sessionStorage must not enforce production rules.
- Explicit treatment of staff availability changes and service interruptions. Neither changes the agreed simple cutoff for the day.

## Verification

`npm test` covers sample threshold/window, invalid durations, duplicate starts/completions, skip exclusion, separate service slots, fixed cutoff, pause/resume, manual close, next-day reset, business timezone and DST.

`npm run test:ui` covers desktop/mobile host views, timer refresh recovery, preserved waiting tickets after close, service after admission closes, exact cutoff and customer rejection after cutoff. Existing frontend journey and accessibility checks remain in the suite.
