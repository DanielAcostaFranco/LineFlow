# LineFlow

**Less waiting. More living.** LineFlow is a digital line for offices, help desks and service counters. Customers join from their phone (QR code, link or organization code), wait wherever they like, and get an alert when it's their turn. Staff run the line from a live dashboard, and admins manage their team, their queues and their brand.

- **Live app:** https://lineflow-rho.vercel.app
- **Stack:** SvelteKit (Svelte 5) · TypeScript · Tailwind CSS · MongoDB Atlas · Better Auth · Vercel
- **Demo script:** [docs/DEMO.md](docs/DEMO.md)

## Features

### Customers
- Join a line by **scanning its QR code**, opening its link, or typing the business's **organization code** at `/join`.
- Join **as a guest** (name + captcha) or with an account, depending on what the business allows. A queue can also require a **verified email** or an email from the business's **own domain** (for example `@byui.edu`).
- See a **live ticket**: place in line, people ahead and estimated wait. It refreshes on its own.
- **Alerts** when they're next and when it's their turn: sound (iPhone and Android), vibration and a system notification (Android). The screen stays on while they wait.
- After being served, **rate the visit** from 1 to 5 stars with an optional comment.
- Leave the line at any time, or switch accounts from the join page.

### Hosts (staff)
- See only the queues they're assigned to.
- **Start, pause** and **close admission** for the day.
- **Call next** (FIFO), **start serving**, **complete**, or remove someone as a **no-show / skipped**.
- Several staff can serve at once ("Staff serving"). The estimated service time comes from real service times (the previous day, or today's after 3 services).
- A chime plays when someone new joins.
- Share the line with a QR code, a link or a printable sign.

### Admins
- Create, edit and delete queues. Choose **who can join** (anyone, account, verified account, organization email domain) and whether the queue is public or link-only.
- Manage the team: invite or add hosts and admins, change roles, transfer ownership, leave the organization.
- **Branding:** business name, logo (any shape) and brand color. Customers see the company's look on the join page ("Powered by LineFlow"), and staff see the whole app in that color.
- **Customer ratings:** an overview of every queue (last 7 days and all time) and a ratings page per queue with filters by period, stars and comments.

## Roles

| Role | Who | Where they land |
| --- | --- | --- |
| `admin` | Manages one organization | `/admin` |
| `host` | Staff assigned to some of its queues | `/host/dashboard` |
| `customer` | Anyone with an account | `/join` |
| guest | No account (a cookie keeps their ticket) | the queue's join page |

The role comes from the person's active organization membership. Every permission is checked on the server; hiding a button is never the only protection. More detail in [docs/BACKEND.md](docs/BACKEND.md).

## Getting started

1. Install **Node.js 22.17+** and run `npm ci`.
2. Copy `.env.example` to `.env` and fill it in (`.env` is ignored by Git; never commit it):
   - `MONGODB_URI`, `MONGODB_DB`: your MongoDB Atlas connection and database name. Use a separate database for development (we use `lineflow_dev`).
   - `BETTER_AUTH_SECRET`: a random secret of 32+ characters, for example from `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
   - `BETTER_AUTH_URL`: the app's origin, such as `http://localhost:5173`.
   - Optional: `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (Google sign-in), SMTP or Resend (verification emails; in development the link is printed in the terminal), and `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` (guest captcha; skipped in development when empty).
3. Run `npm run dev` and open the URL Vite prints.
4. Create your first business: sign up, then go to **For business** (`/signup/business`). Or, for an existing account:

   ```bash
   npm run make-admin -- you@example.com "Student Services" America/Denver
   ```

### Google sign-in
Create a **Web application** OAuth client in Google Cloud and register the redirect URI `<origin>/api/auth/callback/google` (for example `http://localhost:5173/api/auth/callback/google`). Set both Google variables and make sure `BETTER_AUTH_URL` matches the browser's origin. New Google users are customers. An existing email/password user links Google from **Settings → Connect Google**; accounts are never linked automatically.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm test` | Unit and domain tests (Vitest) |
| `npm run check` | Type check (svelte-check) |
| `npm run build` | Production build |
| `npm run test:ui` | Browser tests (Playwright) |
| `npm run make-admin` | Make an existing account the admin of a new organization |

## Project structure

```
src/
  routes/            Pages (join, host, admin, account…) and the REST API under routes/api
  lib/server/        Domain logic (queue-domain.ts, organization-domain.ts), MongoDB stores, auth, email
  lib/client/        Browser helpers (API calls, alerts and sounds, image resizing)
  lib/components/    Shared Svelte components
  lib/brand.ts       Brand color rules (contrast check and theme variables)
docs/                Backend notes, service timing, daily summaries, demo script
scripts/             make-admin, Vercel environment helper
```

The domain functions take their stores as arguments, so the tests run them against in-memory stores and production runs them against MongoDB. Queue operations that must not race (joining, ticket numbers, calling next, one rating per visit) use atomic updates or transactions.

## REST API

All responses are JSON. Errors look like `{ "error": { "code": "QUEUE_FULL", "message": "…" } }`.

**Queues**

| Method | Endpoint | Who | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/queues` | anyone | Admin: all org queues · host: assigned queues · others: public open queues |
| `POST` | `/api/queues` | admin | Create a queue |
| `GET` | `/api/queues/:id` | anyone | Staff: queue with called and waiting lists · others: summary and their own ticket |
| `PATCH` | `/api/queues/:id` | host, admin | Update settings (admins also: name, visibility, who can join) |
| `DELETE` | `/api/queues/:id` | admin | Delete the queue and its history |
| `POST` | `/api/queues/:id/open` · `/pause` | host | Start or pause the line |
| `POST` | `/api/queues/:id/close-admission` | host | Stop new joins for the rest of the day |
| `POST` | `/api/queues/:id/close` | admin | Close the queue for good |
| `PUT` | `/api/queues/:id/hosts` | admin | Assign hosts |
| `GET` | `/api/queues/:id/daily-summaries` | host | Daily service summaries |
| `POST` | `/api/queues/:id/join` | customer, guest | Join the line |
| `POST` | `/api/queues/:id/next` | host | Call the next customer (FIFO) |

**Tickets (entries)**

| Method | Endpoint | Who | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/entries/:id` | owner, staff | A ticket with its live position |
| `DELETE` | `/api/entries/:id` | owner | Leave the line |
| `POST` | `/api/entries/:id/start` | host | Start serving a called customer |
| `POST` | `/api/entries/:id/complete` | host | Mark as served |
| `POST` | `/api/entries/:id/remove` | host | Remove as `no_show` or `skipped` |
| `POST` | `/api/entries/:id/rating` | owner | Rate a finished visit once (1–5 stars, optional comment) |

**Organization**

| Method | Endpoint | Who | Purpose |
| --- | --- | --- | --- |
| `GET` · `POST` · `PATCH` | `/api/organization` | staff | Read, register, or update name / logo / color / access |
| `GET` | `/api/organization/members` | admin | List hosts and admins |
| `PATCH` · `DELETE` | `/api/organization/members/:userId` | admin | Change a role or remove someone |
| `GET` · `POST` | `/api/organization/invitations` | admin | Invite by email (with or without an account; they join only after accepting) |
| `DELETE` | `/api/organization/invitations/:id` | admin | Revoke an invitation |
| `GET` · `POST` | `/api/invitations/:token` | invitee | See or accept an invitation |
| `GET` | `/api/account/invitations` | signed-in | My pending invitations (verified email) |
| `POST` | `/api/account/invitations/:id/accept` · `/decline` | invitee | Accept or decline one from Settings |
| `POST` | `/api/organization/transfer-ownership` | owner | Make another admin the owner |
| `POST` | `/api/organization/leave` | host, admin | Leave the organization |
| `GET` | `/api/organizations/by-code/:code` | anyone | A business and its open queues, by organization code |

Authentication (email/password, Google, email verification) is handled by Better Auth under `/api/auth/*`.

## Deployment

Vercel deploys the `production` branch to https://lineflow-rho.vercel.app. Every pull request and the `dev` branch get a preview deployment, which is behind Vercel's login. Changes go to `dev` first through a pull request, and `dev` is merged into `production` for releases.

Environment variables live in Vercel (see `scripts/vercel-env.sh`). Previews use the `lineflow_dev` database; production uses `lineflow`. MongoDB transactions (used by the daily summaries) need Atlas or another replica set.

## Documentation

- [docs/BACKEND.md](docs/BACKEND.md): roles, organizations, invitations and the queue rules
- [docs/HOST-TIMING.md](docs/HOST-TIMING.md) and [docs/QUEUE-DAILY-SUMMARIES.md](docs/QUEUE-DAILY-SUMMARIES.md): how service time is measured and estimated
- [docs/DEMO.md](docs/DEMO.md): the presentation walkthrough
- [PLAN.md](PLAN.md): the original project blueprint
