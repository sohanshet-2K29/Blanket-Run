# ❄️ Blanket Run
### Smart Winter Donation & Distribution Network

**Connecting donors, shelters, and volunteers to make winter relief faster, smarter, and more transparent.**

Blanket Run is an AWS-powered winter donation and distribution platform that connects people with spare blankets and winter clothing to shelters and NGOs that need them.

Instead of relying on disconnected donation drives, Blanket Run uses intelligent matching, real-time inventory management, and volunteer coordination to ensure donations reach the people who need them most.

---

## 🌟 The Problem

During winter, many shelters face shortages of blankets and warm clothing, while potential donors and volunteers often struggle to find where their contributions are needed most.

This leads to:
- Donations being concentrated in some areas while others face shortages.
- Difficulty coordinating donors, NGOs, and volunteers.
- Limited visibility into donation availability and delivery status.
- Manual allocation that can result in inefficient distribution.

## 💡 Our Solution

Blanket Run creates a unified donation and distribution network.

- **Donors** list available blankets and winter clothing.
- **NGOs and shelters** publish their requirements and shortages.
- **Smart Matching Engine** identifies suitable donations and allocates available stock.
- **Volunteers** collect and deliver allocated donations.
- **NGOs** verify successful handovers using a one-time confirmation code.
- **Admins** monitor the platform, verify NGOs, and manage allocations.

Every stage updates the platform dashboards, providing visibility into the complete donation lifecycle.

---

## ✨ Key Features

### 1. Multi-Role Authentication
Four distinct roles with role-based access control:

| Role | Responsibilities |
|---|---|
| Donor | Register donations, manage available stock, track allocations. |
| NGO / Shelter | Publish requirements, manage inventory, match donations, verify deliveries. |
| Volunteer | Discover delivery tasks, accept assignments, update delivery status. |
| Admin | Verify NGOs, monitor platform activity, manage platform-wide allocations. |

Authentication is powered by AWS Cognito in AWS mode.

### 2. Intelligent Donation Matching

Our matching engine evaluates donations against shelter requirements using a weighted scoring model.

**Matching score:**

`Score = 0.4 × Distance + 0.3 × Quantity + 0.2 × Urgency + 0.1 × Availability`

The engine also applies hard constraints:
- Item type compatibility.
- Accepted item condition.
- Available, unreserved stock.
- Requirement deadlines.
- Donation availability windows.

The allocation planner supports partial allocations, ensuring stock isn't unnecessarily reserved.

**Example:**

A shelter requires 100 blankets and already has 20.

- Actual shortage: 80 blankets.
- Available donations: 85 blankets.
- Smart allocation: 80 blankets.
- Remaining available stock: 5 blankets.

### 3. Inventory Management

- Tracks available and reserved donation quantities.
- Updates stock as allocations are created.
- Prevents over-allocation through conditional DynamoDB transactions.
- Supports concurrent allocation attempts with optimistic locking.

### 4. Volunteer Delivery Coordination

- Volunteers can discover available delivery tasks.
- Assigned volunteers can access the necessary pickup and delivery information.
- Pickup and delivery statuses are tracked.
- Proof photos can be uploaded.
- NGOs verify completed handovers using a one-time code.

### 5. Verified Impact Tracking

- Tracks donations and completed deliveries.
- Provides dashboard statistics and activity insights.
- Includes a winter-need heatmap.
- Supports QR/code-based handover verification and printable impact certificates.

### 6. Notifications

- In-app notifications for important platform activities.
- AWS SNS integration for notification publishing.

### 7. Privacy and Access Control

- Role-based authorization.
- Protected API operations.
- Volunteers only receive sensitive delivery information when assigned.
- Private photo storage with temporary signed URLs.
- Admin privileges restricted through an email allowlist.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, JavaScript |
| Backend | Node.js, Express-compatible business logic, AWS Lambda |
| Authentication | Amazon Cognito |
| API | Amazon API Gateway (HTTP API) |
| Database | Amazon DynamoDB |
| Image Storage | Amazon S3 |
| Notifications | Amazon SNS |
| Infrastructure | AWS SAM, AWS CloudFormation |
| Deployment | AWS and Vercel |

### AWS Architecture

```text
              React + Vite Frontend
                       |
                       |
                Amazon API Gateway
                       |
                       |
                 AWS Lambda
                       |
          +------------+------------+
          |            |            |
          v            v            v
      DynamoDB        S3          SNS
      (Platform    (Private     (Notifications)
        Data)       Photos)

          |
          v
    Amazon Cognito
    (Authentication)
```

The frontend authenticates users through Cognito and sends authenticated requests to API Gateway. Lambda validates tokens, executes application logic, and interacts with the AWS services.

AWS SAM manages infrastructure deployment.

---

## 🚀 Getting Started

Blanket Run supports two operating modes:

- **Local Demo Mode:** Runs locally using the JSON database and demo authentication.
- **AWS Mode:** Uses deployed AWS infrastructure, Cognito authentication, and DynamoDB.

### Prerequisites

- Node.js 20+
- npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/sohanshet-2K29/Blanket-Run.git
cd Blanket-Run
```

### 2. Install dependencies

```bash
npm install
```

### 3. Start the application

```bash
npm run dev
```

Open:

`http://localhost:5173`

The local demo runs without requiring an AWS account.

### Local Demo Accounts

All seeded demo accounts use:

**Password:** `winter2026`

| Role | Email |
|---|---|
| Donor | donor@blanketrun.demo |
| NGO | ngo@blanketrun.demo |
| Volunteer | volunteer@blanketrun.demo |
| Admin | admin@blanketrun.demo |

Additional seeded accounts are available in the demo database.

To restore the populated Bengaluru demo scenario:

```bash
npm run reset
```

To reset the database while retaining only the local demo admin:

```bash
npm run reset:clean
```

These credentials are for local demo mode only. They are not AWS Cognito credentials.

---

## ☁️ AWS Deployment

Blanket Run uses AWS SAM to provision its cloud infrastructure.

The deployment provisions:

- Amazon Cognito User Pool and App Client.
- Amazon API Gateway HTTP API.
- AWS Lambda backend.
- DynamoDB tables for users, donations, requirements, allocations, deliveries, and notifications.
- Private Amazon S3 bucket for photos.
- Amazon SNS notification topic.

### AWS Environment Configuration

For AWS mode, configure the frontend environment variables in `frontend/.env`:

```env
VITE_APP_MODE=aws
VITE_API_BASE_URL=YOUR_API_GATEWAY_URL
VITE_AWS_REGION=ap-south-1
VITE_COGNITO_USER_POOL_ID=YOUR_USER_POOL_ID
VITE_COGNITO_CLIENT_ID=YOUR_COGNITO_CLIENT_ID
```

Never commit `.env` files or AWS credentials to GitHub.

For complete infrastructure setup and deployment instructions, refer to:

**[AWS Setup Guide](docs/AWS_SETUP.md)**

---

## 🎬 Demo Workflow

The following scenario demonstrates the complete donation-to-delivery lifecycle.

**Scenario: Hope Shelter needs 100 blankets but currently has only 20.**

1. **Donor:** Registers and lists available blankets.
2. **NGO:** Publishes a requirement for 100 blankets.
3. **Admin:** Verifies the shelter.
4. **Smart Matching:** Identifies available donations and proposes an allocation of 80 blankets.
5. **Volunteer:** Claims an available delivery task.
6. **Pickup:** Volunteer confirms collection and uploads proof.
7. **Delivery:** Volunteer marks the task as delivered.
8. **Verification:** NGO enters the one-time handover code.
9. **Impact Tracking:** Dashboards and delivery statistics update.

This demonstrates how Blanket Run coordinates the entire relief process through a single platform.

---

## 🧪 Testing

Run backend tests:

```bash
npm test
```

Build the production frontend:

```bash
npm run build
```

---

## 📁 Project Structure

```text
Blanket-Run/
│
├── backend/
│   ├── src/
│   │   ├── aws-handler.js
│   │   ├── domain.js
│   │   ├── matching.js
│   │   ├── router.js
│   │   └── diff.js
│   └── data/
│
├── frontend/
│   ├── src/
│   │   ├── api.js
│   │   ├── auth.js
│   │   └── ...
│   └── ...
│
├── infrastructure/
│   └── template.yaml
│
├── docs/
│   ├── AWS_SETUP.md
│   ├── AUTHENTICATION.md
│   └── DATABASE_SCHEMA.md
│
├── package.json
└── README.md
```

---

## ⚠️ Limitations & Future Improvements

Blanket Run is developed as a hackathon project. Some areas can be improved further:

- Replace full DynamoDB table scans with targeted queries and optimized indexes.
- Introduce rate limiting, AWS WAF, and more comprehensive monitoring.
- Improve geographical matching using actual road distances and travel times.
- Introduce AI-powered donation image classification.
- Add demand forecasting to predict future shelter requirements.
- Expand notification channels and delivery analytics.

The current matching engine uses geographical coordinates and straight-line distance rather than road-route calculations.

---

## 🔮 Future Vision

We envision Blanket Run evolving into a scalable winter-relief coordination network that can support multiple cities, NGOs, donation centres, and volunteer communities.

Our goal is simple:

**Make every donation count. Make every delivery matter.**

---

## 👥 Team

Built with ❤️ for Winter Hacks.

**GitHub Repository:**  
https://github.com/sohanshet-2K29/Blanket-Run

---