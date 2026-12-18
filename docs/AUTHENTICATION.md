# 1. Authentication & User Management

**Owner: Person 1 — Authentication**

## Tech stack
| Technology | Purpose | Where in this project |
|---|---|---|
| AWS Cognito | User registration, login and authentication (AWS mode) | `infrastructure/template.yaml` (UserPool, UserPoolClient) |
| React | Login and registration interfaces | `frontend/src/App.jsx` (`Login`, `Register`, `Guard`), `pages.jsx` (`Profile`) |
| `amazon-cognito-identity-js` | Cognito integration with React | `frontend/src/auth.js` |
| Node.js | Backend authentication middleware | `backend/local-server.js` (local mode), `backend/src/aws-handler.js` `authenticate()` (AWS mode) |
| AWS Lambda | Executes authenticated backend operations | `backend/src/aws-handler.js` |
| API Gateway | Exposes backend endpoints | `infrastructure/template.yaml` (`BlanketRunApi`) |
| JWT | Verifies user identity and authorization | AWS: Cognito ID token verified with `aws-jwt-verify`. Local: HS256 JWT in `backend/src/auth.js` |

> **Two modes, one app.** `npm run dev` runs *local mode*: the Node backend issues and verifies its own JWTs (scrypt-hashed passwords), so the team can build without an AWS account. Setting `VITE_APP_MODE=aws` switches the same screens to Cognito + API Gateway + Lambda (`docs/AWS_SETUP.md`).

## Three user roles
| Role (code value) | Who | Can do |
|---|---|---|
| **Donor** (`COLLECTION_POINT`) | Anyone holding blankets / winter clothes | List donations, see matches, track deliveries, see open requests |
| **NGO** (`SHELTER`) | Shelter owner / relief group that needs supplies | Post requirements (after admin verification), run smart matching, confirm receipt |
| **Volunteer** (`VOLUNTEER`) | Person who collects and delivers | See nearby runs, accept/reject, confirm pickup and delivery |

A fourth, internal role `ADMIN` (verifies shelters, monitors the platform) exists as an extra. It can **never** be self-registered.

## Tasks and where each is implemented
| Task | Status | Implementation |
|---|---|---|
| Registration and login | Done | `/register`, `/login` pages. Local: `POST /api/auth/register`, `POST /api/auth/login`. AWS: Cognito `signUp` + email confirmation code + `authenticateUser` |
| Logout | Done | Sidebar *Sign out* clears the saved session (`logoutCognito()` also signs out of Cognito) |
| JWT verification | Done | Local: signature (HMAC-SHA256) + expiry checked on every request (`verifyToken`). AWS: `CognitoJwtVerifier` (issuer, client, signature, expiry) |
| Role-based access control | Done | `requireRole()` checks in `backend/src/domain.js` on every operation; roles come from the stored profile, never from the request body |
| Protected frontend routes | Done | `/app/*` requires a session; `<Guard roles=[...]>` redirects wrong roles to their own dashboard; `/login` and `/register` redirect signed-in users |
| Backend authorization | Done | Same role checks run server-side, so hiding a menu item is never the only protection. Covered by tests in `backend/test/domain.test.js` |
| User profile management | Done | `/app/profile` page, `GET/PATCH /api/me` (name, phone, area, address; role, email and verification cannot be changed) |
| Session persistence | Done | JWT + profile kept in `localStorage`; expired local tokens are dropped on load; in AWS mode a 401 triggers a silent Cognito token refresh and retry |

## Security details worth knowing
- Passwords are never stored in plain text (scrypt with a random salt locally; Cognito on AWS). Password hashes are stripped from every API response.
- Login is rate-limited locally (5 failures / 15 minutes per email).
- Role on AWS: `custom:role` is read **once**, at first sign-in, to create the DynamoDB profile; after that the stored role is the source of truth. `ADMIN` is honoured only for emails listed in the `AdminEmails` stack parameter.
- Shelters start **unverified** and cannot post requirements until an admin approves them (fraud prevention).

## Expected outcome
Three different types of users (Donor, NGO, Volunteer) can register, log in and access their respective dashboards.

Try it: `npm run dev` → http://localhost:5173/register. Seeded demo logins (password `winter2026`): `donor@blanketrun.demo`, `ngo@blanketrun.demo`, `volunteer@blanketrun.demo`, and `admin@blanketrun.demo`.
