# Architecture

```
React + Vite (Amplify Hosting)
   |  Cognito ID token (role in custom:role)
   v
API Gateway (HTTP API) --> Lambda (src/aws-handler.js)
                              |-- router.js -> domain.js -> matching.js   (same code runs locally)
                              |-- DynamoDB: Users, Donations, Requirements, Allocations, Deliveries, Notifications
                              |-- S3: donation + delivery-proof photos (signed URLs)
                              '-- SNS: notification topic
```

## Why each AWS service is here
| Service | Purpose |
|---|---|
| Cognito | Sign-in and the admin-assigned role |
| API Gateway + Lambda | The API and the matching/allocation engine |
| DynamoDB | All records; optimistic-lock `version` prevents double reservations |
| S3 | Photos, uploaded straight from the browser with a presigned URL |
| SNS | Pushes each notification to subscribers |
| Amplify | Hosts the frontend |

## Smart matching (`backend/src/matching.js`)
`Score = 0.4 D + 0.3 Q + 0.2 U + 0.1 A`, each factor 0..100: **D** distance (100 at the NGO, 0 at 25 km), **Q** share of the shortage the donor can cover, **U** urgency (Critical 100 / High 70 / Normal 40), **A** time slack before the deadline (72 h or more = 100). Hard constraints applied first: item type, NGO-accepted condition, unreserved quantity, donor available before the deadline, shortage still open. The plan walks donors best-first until the shortage is covered; the last donor may be partial (85 offered, 80 needed -> 5 stay available).
**Smart urgency score** (50% urgency, 30% relative shortage, 20% time pressure) orders requirements for admin auto-allocation and the NGO's Matches page.

## Verified impact
Each allocation creates a delivery with a one-time handover code (`BR-XXXX-XXXX`) visible only to the assigned volunteer. After delivery the NGO enters it (or scans the volunteer's QR); only then does the requirement's *received* count and the impact numbers update.
