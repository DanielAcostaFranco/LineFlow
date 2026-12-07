# LineFlow demo script

A 10–12 minute walkthrough for the final presentation. It follows one real visit: a business sets up a line, a customer joins from their phone, staff serve them, and the customer rates the visit. Each step names the REST endpoint behind it, so the demo covers more than the four required.

## Before the presentation

- [ ] **Where:** use the live app (https://lineflow-rho.vercel.app) or localhost with the `lineflow_dev` database. Never demo on real customer data.
- [ ] **Three people (or windows):**
  - **Admin** signed in on the laptop (projected).
  - **Host** signed in on a second browser or a private window. It can be the same admin if time is short.
  - **Customer:** a phone, signed out (guest), with the volume up.
- [ ] **A demo business** with a logo and a brand color already set (Settings → Business).
- [ ] **A queue for the demo**, for example "Front Desk":
  - Started, with 2 staff serving.
  - "Who can join" set to **Anyone (guest)**, so the phone doesn't need an account.
- [ ] **A second queue with some ratings**, so the ratings page and the admin overview have data.
- [ ] Open DevTools → **Network** on the laptop, filtered by `/api/`, to show the requests live.
- [ ] Rehearse once end to end. Each step should take about a minute.

## 1. The problem (30 s)

Standing in a physical line wastes time and tells you nothing: how long, how many ahead, whether you can step out. LineFlow turns the line into a ticket on your phone.

## 2. The business sets up a line (2 min) · Admin

1. Open **Dashboard** (`/admin`). Point out the organization code, team, queues and the brand color across the app.
   - Endpoint: `GET /api/organization`
2. **+ Create a queue**: name, capacity, staff serving, minutes each, visibility and **who can join**. Mention the options: guest with captcha, account, verified account, or only emails from the business's domain.
   - Endpoint: `POST /api/queues`
3. Show the **edit** icon (floating dialog) and the **play/pause** icon on the queue cards.
   - Endpoints: `PATCH /api/queues/:id`, `POST /api/queues/:id/open`

## 3. The customer joins from their phone (2 min) · Customer

1. On the host's queue view (**Manage queue**), show the **QR code** (and **Print QR** for a counter sign).
2. Scan it with the phone. Point out:
   - The page wears the **business's logo and color**, with "Powered by LineFlow" at the bottom.
   - Waiting count and estimated wait.
3. Join as a guest: name and captcha. The ticket shows the **place in line** and the wait, and updates on its own.
   - Endpoints: `GET /api/queues/:id`, `POST /api/queues/:id/join`
4. Back on the laptop, the host view **chimes** and the new ticket appears in "Waiting".

## 4. Staff serve the line (2 min) · Host

1. **Call next**. On the phone: sound, vibration (Android), the card turns the brand color and says **"It's your turn"**.
   - Endpoint: `POST /api/queues/:id/next`
2. **Start serving**. The phone changes to **"You're being served"**, and the service timer starts.
   - Endpoint: `POST /api/entries/:id/start`
3. **Complete**. The phone says "You've been served. Thanks for coming today!"
   - Endpoint: `POST /api/entries/:id/complete`
4. Mention:
   - **Remove** (no-show or skipped).
   - **Pause** (people keep their place) and **Close admission** (no new people for the rest of the day).
   - The **estimated service time**, which is learned from real services.

## 5. Feedback (1.5 min) · Customer → Admin

1. On the phone, rate **4 stars** with a short comment.
   - Endpoint: `POST /api/entries/:id/rating`
2. On the host view, the **Customer ratings** card shows it. Then open **See all ratings**: average, a bar per star, and filters for **period**, **stars** and **with comments**.
3. On the admin **Dashboard → Ratings**: every queue side by side (last 7 days and all time).

## 6. Under the hood (1.5 min)

- **SvelteKit** pages and REST API in one codebase, deployed on **Vercel**.
- **MongoDB Atlas** keeps everything. Joining, ticket numbers, calling next and one rating per visit are **atomic**, so two people can't take the last spot.
- **Better Auth** handles accounts, Google sign-in and email verification. **Cloudflare Turnstile** stops bots from joining as guests.
- **Permissions are checked on the server** for every request (admin, host, customer, guest), not just hidden in the UI.
- More than 200 automated tests, plus type checking on every change. Work goes through pull requests to `dev`, and `dev` is released to `production`.

## 7. Wrap up (30 s)

Customers wait wherever they like and get called on their phone. Staff get a simple live dashboard. Businesses get their own branded line and real feedback.

## If something goes wrong

- **The phone has no sound:** iPhone needs one tap on the page first ("Turn on sound alerts"). The visual change still works.
- **The captcha fails:** join with an account instead, or use a queue set to "Account".
- **No internet on the phone:** show the customer view in a second browser window on the laptop.
- **The ticket doesn't update:** it refreshes every 5 seconds, and reloading the page always shows the current state.
