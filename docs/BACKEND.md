# LineFlow backend: roles, organizations and queues

All data lives in MongoDB. Every endpoint returns JSON; errors look like
`{ "error": { "code": "QUEUE_FULL", "message": "..." } }`. Endpoints require a signed-in user
(`401 UNAUTHENTICATED`) except the guest-friendly ones marked **guest** below.

## Roles

| Role       | Who                                   | Can do |
|------------|---------------------------------------|--------|
| `admin`    | Organization admin (one org per person) | Everything a host can do on **every** queue in the org, plus create/close queues, assign hosts, manage members and invitations. |
| `host`     | Staff member (one org per person)     | On **assigned** queues only: start/stop, edit capacity / service slots / avg minutes, call next, complete, remove (no-show or skipped). Cannot create or close queues. |
| `customer` | Everyone else                         | Join/leave queues, see their own ticket. |
| guest      | Visitor without an account (cookie)   | Join/leave queues of organizations that allow guests, see their own ticket. |

The role comes from the active record in `organizationMembers` (the source of truth). `user.role` is a synced copy.
In server code, use `event.locals.membership` (`{ organizationId, role } | null`) and `event.locals.user.role`.

## Login

- Signed-in users who open `/` are sent to their dashboard (via `/home`).
- `/login`, `/signup` and Google sign-in all land on `/home`, which redirects by role:
  admin → `/admin`, host → `/host/dashboard`, customer → `/join`.
- `?redirectTo=/some/path` on `/login` or `/signup` is honoured (same-site paths only).
- `/admin/*` requires an admin; `/host/*` requires a host or admin. Signed-out visitors are redirected to `/login?redirectTo=…`.
- `/admin/+page.server.ts` already loads `organization`, `members`, `invitations` and `queues` for the admin UI.
- The admin operations overview also loads aggregate ticket metrics for its own organization.
  Today's counts use the organization's timezone and the relevant event time (join, call,
  completion, no-show, skip, or leave). Average wait is join-to-call for valid calls today,
  not service duration. Current waits include tickets joined before today. The dashboard
  refreshes on request; it is not a live feed. Capacity usage counts waiting and called
  tickets, and alerts flag 80% capacity or more, waits of 30 minutes or more, and waiting
  queues without assigned hosts. Admins may still operate unassigned queues.
- Average service time uses `queueDailySummaries`: a weighted mean of total service
  seconds divided by timed completions for visits joining on each queue's current
  business date. Untimed visits do not contribute. A missing queue summary makes the
  average unavailable rather than presenting a partial organization-wide result.

## Creating the first admin

Either:
1. **Register a business:** a signed-in user with no organization calls `POST /api/organization`, or
2. **Seed script:** the account must exist first (sign up), then
   `npm run make-admin -- someone@example.com "Student Services" America/Denver`

## Email verification

- **Everyone** who signs up with email/password gets a verification link right away (customers
  too; Google accounts are already verified). If sending fails, sign-up still succeeds.
- Any signed-in, unverified user sees `VerifyEmailBanner` (root layout) with a resend button;
  after clicking the link they land on their dashboard with "Email verified".
- Customers only *need* it when their organization uses `verified_account` (see below).
- Admins and hosts must **verify their email** before any action that changes something
  (create/close/start/stop queues, call next, invite, change settings…) → `403 EMAIL_NOT_VERIFIED`.
  Reading (organization, members, queues) still works so the dashboard can load.
- Registering a business (`POST /api/organization`) re-sends the link only for older unverified
  accounts (`verificationEmailSent`); brand-new accounts already got it at sign-up. Resend with better-auth:
  `POST /api/auth/send-verification-email` `{ email, callbackURL }` (or `authClient.sendVerificationEmail`).
- The link (`/api/auth/verify-email?token=…`) verifies, signs the user in and redirects to `callbackURL`.
- Layout data includes `user.emailVerified` (and `staff.emailVerified` on /admin and /host).
- Google sign-ins are already verified.
- **Email delivery** (`src/lib/server/email.ts`) uses the first configured service:
  1. **SMTP / Gmail** (`SMTP_USER`, `SMTP_PASS` = Gmail app password) — sends to any address,
  2. **Resend** (`RESEND_API_KEY`, `EMAIL_FROM`) — needs a verified domain to send to anyone,
  3. development only: printed in the server terminal.
  Production with none configured refuses to send. If a service refuses in development, the
  link is printed in the terminal too, and the user sees `EMAIL_NOT_DELIVERABLE`. See `.env.example`.

## How customers join (per organization)

`organization.customerAccess` (admin sets it with `PATCH /api/organization`):

| Value | Who can join | Error otherwise |
|---|---|---|
| `guest` (default) | Anyone: signed in, or a guest with `{ name, captchaToken }` | — |
| `account` | Signed-in users only | `401 ACCOUNT_REQUIRED` for guests |
| `verified_account` | Signed-in users with a verified email | `401 ACCOUNT_REQUIRED` / `403 EMAIL_NOT_VERIFIED` |

The public queue view (`GET /api/queues/:id`) returns `queue.customerAccess`, so the join page
knows whether to show the guest form or ask the customer to log in.

### Guests
- Identified by an httpOnly cookie `lf_guest` (30 days) issued on their first join. Only a hash
  of it is stored (`customerId: "guest_…"`). Same browser = same guest; clearing cookies loses the ticket.
- One active ticket per guest per queue, like signed-in customers.
- **Bot protection:** Cloudflare Turnstile captcha on every guest join (server-verified) plus
  10 guest joins per IP every 10 minutes (`429 TOO_MANY_REQUESTS`; in-memory, per server instance).
- Captcha widget: `<Turnstile siteKey={data.turnstileSiteKey} bind:token={captchaToken} />`
  (`src/lib/components/Turnstile.svelte`; the site key comes from the root layout data).
  With no keys configured (development) the widget is hidden and a placeholder token is accepted.
  Captcha errors: `CAPTCHA_REQUIRED`, `CAPTCHA_FAILED` (400), `CAPTCHA_UNAVAILABLE` (503).

## Queue lifecycle

`paused` (= **stopped**) → `open` (= **started**) → `paused` → … → `closed` (admin only, permanent)

- New queues start **stopped**.
- Stopped: nobody new can join; people already in line keep their place; hosts can still call them.
- Closed: every active ticket is closed with `closedReason: "queue_closed"`.

Entry statuses: `waiting` → `called` (→ service started) → `completed`, or removed as `no_show` / `skipped`; also `left` (customer) and `closed`.

## Endpoints

### Organization (staff)
| Method | Path | Who | Body / notes |
|---|---|---|---|
| GET    | `/api/organization` | admin, host | `organization` (incl. `customerAccess`), `emailVerified`; admins also get `members` and `invitations` |
| POST   | `/api/organization` | user without an org | `{ name, timezone?, customerAccess? }`. Caller becomes owner and admin; sends the verification email |
| PATCH  | `/api/organization` | admin | `{ name?, timezone?, customerAccess? }` |
| GET    | `/api/organization/members` | admin | |
| PATCH  | `/api/organization/members/:userId` | admin | `{ role }`. The owner stays admin; there's always at least one admin |
| DELETE | `/api/organization/members/:userId` | admin | Revokes membership, unassigns from all queues, user becomes customer |
| GET    | `/api/organization/invitations` | admin | Pending invitations |
| POST   | `/api/organization/invitations` | admin | `{ email, role }` → `{ invitation, token, acceptPath, emailSent }`. The only way to add someone, account or not: nobody joins until they accept. Emails the link; the token is shown **once**; share `acceptPath` (`/invite/<token>`). Expires in 7 days |
| DELETE | `/api/organization/invitations/:id` | admin | Revoke |
| GET    | `/api/invitations/:token` | signed-in | Preview: `{ organizationName, role, email, emailMatches }` |
| POST   | `/api/invitations/:token` | signed-in, matching email | Accept → joins the org with the invited role |
| GET    | `/api/account/invitations` | signed-in | My pending, unexpired invitations: `{ id, organizationName, role, invitedByName, expiresAt }`. Empty until the email is verified (the emailed link still works) |
| POST   | `/api/account/invitations/:id/accept` | signed-in, verified matching email | Accept → joins the org with the invited role (`409 ALREADY_IN_ORGANIZATION` if already in one) |
| POST   | `/api/account/invitations/:id/decline` | signed-in, verified matching email | Marks it `declined` → 204 |

### Queues
| Method | Path | Who | Body / notes |
|---|---|---|---|
| GET    | `/api/queues` | all, **guest** | Admin: all org queues. Host: assigned queues. Everyone else: public non-closed queues. Each includes `waitingCount`, `calledCount` |
| POST   | `/api/queues` | admin | `{ name, capacity, visibility?, serviceSlots?, averageServiceMinutes?, timezone?, hostIds? }` |
| GET    | `/api/queues/:id` | all, **guest** | Staff: `{ queue, called, waiting[ position ], canAdminister, timing, serverTime }`. `timing` = average minutes per customer from the latest 20 completed services (needs 5; until then the queue's estimate). Others: `{ queue (with customerAccess), waitingCount, calledCount, myEntry }` |
| PATCH  | `/api/queues/:id` | host, admin | Host: `{ capacity?, serviceSlots?, averageServiceMinutes? }`. Admin can also send `{ name?, visibility? }` |
| PUT    | `/api/queues/:id/hosts` | admin | `{ hostIds: string[] }` (replaces the list; must be org members) |
| POST   | `/api/queues/:id/open` | host, admin | Start |
| POST   | `/api/queues/:id/pause` | host, admin | Stop |
| POST   | `/api/queues/:id/close` | admin | Close permanently |
| POST   | `/api/queues/:id/join` | customer, **guest** | Signed in: no body. Guest: `{ name, captchaToken }`. → `{ entry, position }`. Depends on `customerAccess` |
| POST   | `/api/queues/:id/next` | host, admin | Call the next waiting customer (FIFO, limited by `serviceSlots`) |

### Entries (tickets)
| Method | Path | Who | Body / notes |
|---|---|---|---|
| GET    | `/api/entries/:id` | owner (incl. **guest**), or staff of the queue | Includes live `position` |
| DELETE | `/api/entries/:id` | owner (incl. **guest**) | Leave the queue |
| POST   | `/api/entries/:id/serve` | host, admin | Called customer arrived: starts the service timer (`serviceStartedAt`) |
| POST   | `/api/entries/:id/complete` | host, admin | Called → completed |
| POST   | `/api/entries/:id/remove` | host, admin | `{ reason: 'no_show' \| 'skipped' }`, works on waiting or called |
| POST   | `/api/entries/:id/skip` | host, admin | Shortcut for `remove` with `skipped` |

## Collections

`organizations`, `organizationMembers` (unique active membership per user), `invitations` (token stored as SHA-256),
`queues` (`organizationId`, `hostIds`), `queueEntries` (unique active ticket per customer per queue). Indexes are created on startup.

## Tests

- `npm test`: domain tests use in-memory repositories (`src/lib/server/testing/memory-stores.ts`).
- Real MongoDB (uses a throwaway database and cleans it up):
  `MONGODB_TEST_URI="mongodb+srv://..." npx vitest run src/lib/server/mongo-stores.integration.test.ts`

## Screens connected to the API

- `/admin` (Malcolm, #14): team, roles, invitations, queues and host assignment. Each queue links to "Run queue".
- `/host/dashboard`: the host's assigned queues (admins see all), refreshed every 10 s.
- `/host/queues/:id`: call next, start serving (timer), complete, no-show / skip (called or waiting), start / pause,
  close (admins), capacity / slots / estimate, and the measured average. Refreshes every 5 s.
- Not stored yet: a business closing time / daily cutoff (the /demo host screen shows that idea with sample data).

## How customers get to a queue

- **QR / link:** every queue has `/join/:queueId`. The host screen shows the QR, the link (Copy / Share) and a
  printable sign (`/host/queues/:id/print`) with the QR and the business code.
- **Business code:** `/join?code=YVY57W` (or typing it at `/join`) lists the business's open **public** queues.
  `GET /api/organizations/by-code/:code` (no login). Codes skip look-alike characters (0/O, 1/I, 5/S, 2/Z, 8/B).
- **Private queues** are never listed; their link is the access.
- `/join/:queueId` shows waiting count and estimated wait, then joins as a guest (name + captcha) or signed-in
  customer per `customerAccess`. After joining it becomes a live ticket (position, people ahead, estimated wait,
  "It's your turn", Leave) that refreshes every 5 s, and shows how it ended (served, no-show, skipped, left, closed).
- The public queue view (`GET /api/queues/:id`) now includes `organization { name, logo }`, `minutesPerCustomer`
  and `serverTime`.
