# Blanket Run
**Smart Winter Donation & Distribution Network** — AWS hackathon project.

Donors list spare blankets and winter clothes. Verified NGOs / shelters post what they need. A scoring engine allocates donations to the most suitable urgent requests, volunteers collect and deliver, and the NGO confirms receipt with a one-time code. Every step updates the dashboards.

## The three user logins (+ one internal admin)
| Role | Who | What they do |
|---|---|---|
| **Donor** | Has blankets / winter clothes | Lists items (type, quantity, condition, pickup area/time, photo); sees which shelter each donation matched and where it is now |
| **NGO** | Shelter or relief group that needs supplies | Posts requirements (urgency, deadline, current stock); runs smart matching; confirms receipt with the handover code |
| **Volunteer** | Collects and delivers | Sees nearby runs, accepts or rejects, confirms pickup and delivery (with proof photo), shows a QR handover code |
| *Admin (extra)* | Platform team | Verifies shelters, monitors donations, shortages, deliveries and volunteers, runs platform-wide smart allocation. Cannot be self-registered |

Authentication details (registration, login, JWT, role-based access, protected routes, profile, session persistence) are in **`docs/AUTHENTICATION.md`**. The tech stack and database schema (Users, Donations, Requirements, Allocations, Deliveries) are in **`docs/DATABASE_SCHEMA.md`**.

## What's inside
- **Smart matching engine** (`backend/src/matching.js`): `Score = 0.4·Distance + 0.3·Quantity + 0.2·Urgency + 0.1·Availability` with hard constraints (item type, accepted condition, unreserved stock, deadline). Plans allocation greedily; the last donor may be partial (85 offered, 80 needed → 5 stay available). Includes a smart urgency score.
- **Winter Need Heatmap**, **Verified Impact Tracking** (QR/code + printable certificate), in-app **notifications** (+ SNS on AWS), privacy rules (volunteers see only areas until they accept).
- **Local demo mode** (no AWS needed) and **AWS mode** (Cognito, API Gateway, Lambda, DynamoDB, S3, SNS) from the same code.
- SAM template that creates all AWS resources. Docs in `docs/`.

## Run locally (2 commands)
Requires Node.js 20+.
```bash
npm i          # installs the root, backend and frontend dependencies
npm run dev    # starts the API on :4000 and the website on :5173
```
Open **http://localhost:5173**. No `.env` files and no AWS account are needed.

On a fresh checkout, the local database starts clean with only the admin account. To load the populated Bengaluru demo scenario, run `npm run reset` from the project root before starting the app. The seeded demo accounts all use password `winter2026`:

| Role | Email |
|---|---|
| Donor | donor@blanketrun.demo (also priya@, aman@, neha@ blanketrun.demo) |
| NGO | ngo@blanketrun.demo (Hope Shelter, verified) · asha@ (verified) · sunrise@ (unverified) |
| Volunteer | volunteer@blanketrun.demo (also mira@, dev@) |
| Admin | admin@blanketrun.demo |

- `npm run reset` restores the demo data (11 sample users, donations, requirements and one finished delivery).

- `npm run reset:clean` **empties everything** except the admin login (`admin@blanketrun.demo` / `winter2026`). Stop the server first, run it, then `npm run dev` again; people then register themselves.

## The 3-minute judge demo
1. **Landing** page shows live impact numbers.
2. **Donor** → My donations → add 12 blankets with a photo.
3. **NGO (Hope Shelter)** → Smart matching → *Hope Shelter needs 100, holds 20 → shortage 80*; four nearby donors offer 85; click **Accept smart plan** (80 reserved, 5 left).
4. **Volunteer** → claim an available run (exact addresses unlock) → Confirm pickup → Mark delivered with a proof photo → shows the QR / code.
5. **NGO** → Deliveries → enter the code → **Verified**; open the **Certificate**.
6. **Admin** → Overview numbers updated, **Need heatmap**, Shelter verification (approve *Sunrise Care Home*), **Run smart allocation**.

## Tests and build
```bash
npm test          # 19 backend tests: matching, auth/JWT, registration, privacy, workflow, locking
npm run build     # production frontend build
```

## Deploy to AWS
Follow `docs/AWS_SETUP.md` (SAM deploy → create Cognito users → Amplify).

## Honest limitations
- Local mode uses a JSON file as its database and its own JWTs; AWS mode uses DynamoDB and Cognito. Both run the same business code.
- The AWS handler currently loads tables with paginated Scans per request. This is acceptable only for a small hackathon demo; replace it with targeted DynamoDB queries and the access-pattern indexes described in `docs/DATABASE_SCHEMA.md` before scaling.
- Distances are straight-line (haversine) between area coordinates, not road routes; Amazon Location Service is not used.
- AI photo classification and demand prediction (advanced features) are not included.
- The AWS path could not be exercised against a real account here: the shared business logic is covered by automated tests, but real AWS integration and concurrent-load behaviour have not been verified. Deploy to a test account early (Day 2).
- Not a production-audited logistics platform: add rate limiting/WAF, monitoring and a privacy review first.
