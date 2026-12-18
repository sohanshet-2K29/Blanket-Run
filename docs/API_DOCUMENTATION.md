# API

Base URL: `http://localhost:4000/api` (local) or the `ApiUrl` stack output (AWS). All routes except `/health` and `/public/stats` need `Authorization: Bearer <token>`. Errors are `{ "message": "..." }` with 400/401/403/404/409.

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | /public/stats | anyone | Landing-page impact numbers |
| POST | /auth/register | local only | `{role,name,email,password,phone,area,address}` -> `{token,user}` (role: COLLECTION_POINT, SHELTER or VOLUNTEER). On AWS the browser registers directly with Cognito |
| POST | /auth/login | local only | `{email,password}` -> `{token,user}` (JWT). On AWS the browser signs in with Cognito and sends the ID token |
| GET / PATCH | /me | any | Current profile / update `{name,phone,area,address}` |
| GET | /allocations | donor, shelter, admin | Allocation records (donation -> requirement) |
| GET/POST | /donations | donor (admin read) | List / create `{itemType,quantity,condition,area,address,availableFrom,availableUntil,photoUrl}` |
| GET/POST | /requirements | shelter (verified) | List / create `{itemType,quantity,currentStock,urgency,requiredBy,acceptableConditions}`; other roles get a privacy-trimmed list |
| PATCH | /requirements/:id/stock | shelter, admin | Update inventory `{currentStock}` |
| GET | /requirements/:id/match-preview | shelter, admin | Smart plan (donors, quantities, score breakdown) without changing anything |
| POST | /requirements/:id/auto-match | shelter, admin | Accept the plan: reserves stock and creates deliveries |
| GET | /matches | donor, shelter, admin | NGO/admin: plan per open need (most urgent first). Donor: best needs for each donation |
| POST | /matches/allocate | shelter, admin | Manual single allocation `{requirementId,donationId,quantity}` |
| GET | /deliveries | all | Role-filtered; volunteers see open runs sorted by distance |
| POST | /deliveries/:id/claim | volunteer | Accept (409 if someone else did) |
| POST | /deliveries/:id/decline | volunteer | Reject (hides it for you only) |
| PATCH | /deliveries/:id/status | volunteer | `{status:"PICKED_UP"}` then `{status:"DELIVERED", proofPhoto}` |
| POST | /deliveries/:id/verify | shelter | `{token}` the volunteer's handover code -> VERIFIED |
| GET | /dashboard/stats | all | Role-specific numbers (admin: platform-wide) |
| GET | /dashboard/activity | all | Recent activity |
| GET | /heatmap | all | Winter Need Heatmap: shortage and supply per area |
| GET / POST | /notifications, /notifications/read | all | In-app notifications |
| GET | /admin/users | admin | All users |
| POST | /admin/ngos/:id/verify | admin | `{verified:true|false}` |
| POST | /admin/auto-allocate | admin | Run the engine on every open need, most urgent first |
| POST | /uploads/presign | AWS only | `{kind:"donation"|"proof",contentType}` -> `{uploadUrl, photoUrl}` then `PUT` the file to `uploadUrl` |
