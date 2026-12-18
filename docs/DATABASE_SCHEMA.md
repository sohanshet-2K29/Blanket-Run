# Database design (DynamoDB, pay-per-request)

## Entity relationships
```
Users
  |
  |--- Donor
  |         |
  |         '-- Donations
  |
  |--- Shelter
  |         |
  |         '-- Requirements
  |
  '--- Volunteer
            |
            '-- Deliveries

Donations + Requirements
          |
          v
     Allocations      (the matching decision: how much of which donation goes to which requirement)
          |
          v
      Deliveries      (the physical run: volunteer, pickup, drop-off, proof, confirmation)
```
Reading it: a Donor owns many Donations; a Shelter owns many Requirements; the smart-matching engine joins one Donation with one Requirement as an **Allocation**; each Allocation becomes a **Delivery** carried out by a Volunteer.

## Entities
| Entity (table) | Key | Important fields | Purpose |
|---|---|---|---|
| **Users** | `userId` | name, email, role, area/address/lat/lng (location), phone, verified (shelters), active | Store user profiles |
| **Donations** | `donationId` | collectionPointId, itemType, quantity, availableQuantity, reservedQuantity, pickedUpQuantity, deliveredQuantity, condition, area/address/lat/lng, availableFrom/Until, photoUrl, status | Store donations |
| **Requirements** | `requirementId` | shelterId, itemType, quantity, currentStock, quantityAllocated, quantityVerified, urgency, acceptableConditions, requiredBy, area/address/lat/lng, shortage, urgencyScore, status | Store shelter requests |
| **Allocations** | `allocationId` | donationId, requirementId, collectionPointId, shelterId, allocatedQuantity, score, distanceKm, status | Track matching and allocation |
| **Deliveries** | `deliveryId` | allocationId, donationId, requirementId, volunteerId, quantity, pickup*/drop* (area, address, lat, lng), status, token, declinedBy, proofPhotoUrl, timestamps | Track deliveries |
| **Notifications** | `notificationId` | userId, title, message, read, createdAt | In-app + SNS alerts (extra) |

Every item also carries a numeric `version` for optimistic locking (below).

## Statuses
- Donation (derived): `AVAILABLE -> RESERVED -> PICKED_UP -> DELIVERED`
- Requirement: `OPEN -> PARTIALLY_FULFILLED -> FULFILLED` (fulfilled when stock + shelter-verified receipts reach `quantity`)
- Allocation: `ALLOCATED -> IN_TRANSIT -> COMPLETED`
- Delivery: `ASSIGNED -> PICKED_UP -> DELIVERED -> VERIFIED` (VERIFIED = the shelter entered the volunteer's handover code)

`shortage = quantity - currentStock - quantityAllocated` (never below 0).

## Concurrency safety
Writes are conditional (`version = :expected`). If two shelters or volunteers race for the same stock or task, the second write fails with HTTP 409 and the user is asked to refresh — stock can never be double-reserved.

## Privacy
- Beneficiary names are never stored.
- Volunteers see only *areas* until they accept a run; the handover token is visible only to the assigned volunteer (and admin).
- A Donor never sees the Shelter's street address and vice-versa.
- Photos live in a private S3 bucket and are served through short-lived signed URLs.

## Scaling path
Add GSIs (`ByCollectionPoint`, `ByShelter`, `ByVolunteer`) and replace the table scans in `aws-handler.js loadDb()` with per-user queries.

> **Naming note.** In the UI and docs this role is called **Donor**. The internal role value is `COLLECTION_POINT` and the foreign key is `collectionPointId`, to match the team lead's schema; they mean the same thing.
