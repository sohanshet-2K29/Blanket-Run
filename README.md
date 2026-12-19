# ❄️ Blanket Run
### Smart Winter Donation & Distribution Network

**Connecting donors, shelters, and volunteers to ensure winter essentials reach the people who need them most.**

[Live Demo](https://blanket-run-gray.vercel.app/) · [GitHub Repository](https://github.com/sohanshet-2K29/Blanket-Run)

---

## 🌍 About the Project

Every winter, shelters and NGOs face shortages of blankets and warm clothing, while potential donors often struggle to identify where their contributions are needed most.

**Blanket Run** is an AWS-powered winter donation and distribution platform that brings donors, shelters, and volunteers together through a unified coordination system.

The platform uses intelligent donation matching, real-time inventory management, and volunteer delivery coordination to make winter relief more efficient, transparent, and accessible.

Instead of disconnected donation drives, Blanket Run creates a coordinated network where donations can be tracked from collection to successful delivery.

---

## 📸 Screenshots

### Landing Page
![Landing Page](docs/screenshots/landing.png)

### Donor Dashboard
![Donor Dashboard](docs/screenshots/donor.png)

### Shelter Dashboard
![Shelter Dashboard](docs/screenshots/shelter.png)

### Smart Donation Matching
![Smart Matching](docs/screenshots/matching.png)

### Volunteer Dashboard
![Volunteer Dashboard](docs/screenshots/volunteer.png)

### Admin Dashboard
![Admin Dashboard](docs/screenshots/admin.png)

### Winter Need Heatmap
![Need Heatmap](docs/screenshots/heatmap.png)

---

## 🚨 The Problem

Winter relief operations often face several coordination challenges:

- Donations are concentrated in certain locations while other areas experience shortages.
- Shelters struggle to communicate their requirements effectively.
- Donors lack visibility into where their contributions are needed.
- Manual allocation can result in inefficient distribution.
- Volunteers lack a centralized system for discovering and managing delivery tasks.
- Limited tracking makes it difficult to verify whether donations reach their intended destinations.

## 💡 Our Solution

Blanket Run addresses these challenges through a centralized winter-relief coordination platform.

| Stakeholder | What They Can Do |
|---|---|
| Donors | Register donations, manage available stock, and track allocations. |
| NGOs / Shelters | Publish requirements, manage inventory, and verify deliveries. |
| Volunteers | Discover delivery tasks, accept assignments, and track deliveries. |
| Administrators | Verify NGOs, monitor platform activity, and manage allocations. |

Every stage of the donation lifecycle is connected, providing visibility from donation registration to final handover.

---

## ✨ Key Features

### 1. Multi-Role Authentication
Four distinct user roles with role-based access control.

- AWS Cognito authentication.
- Protected backend API endpoints.
- Separate dashboards and permissions for each role.
- Admin privileges controlled through an email allowlist.

### 2. Intelligent Donation Matching

The matching engine evaluates available donations against shelter requirements using a weighted scoring model.

**Matching score:**

`Score = 0.4 × Distance + 0.3 × Quantity + 0.2 × Urgency + 0.1 × Availability`

The allocation engine considers:

- Item type compatibility.
- Accepted item condition.
- Available and unreserved stock.
- Requirement deadlines.
- Donation availability windows.
- Geographical proximity.

It also supports partial allocations to avoid reserving more stock than a shelter actually needs.

**Example:**

A shelter requires 100 blankets but already has 20.

| Metric | Quantity |
|---|---:|
| Total requirement | 100 |
| Existing inventory | 20 |
| Actual shortage | 80 |
| Available donations | 85 |
| Allocated quantity | 80 |
| Remaining available stock | 5 |

### 3. Real-Time Inventory Management

- Tracks available and reserved donation quantities.
- Updates inventory when allocations are created.
- Prevents over-allocation using conditional DynamoDB transactions.
- Supports concurrent allocation attempts through optimistic locking.

### 4. Volunteer Delivery Coordination

- Volunteers can discover available delivery tasks.
- Volunteers can accept delivery assignments.
- Pickup and delivery statuses are tracked.
- Proof photographs can be uploaded.
- Shelters verify successful handovers using a one-time confirmation code.

### 5. Verified Impact Tracking

- Donation and delivery statistics.
- Dashboard activity insights.
- Winter-need heatmap.
- QR/code-based handover verification.
- Printable impact certificates.

### 6. Notification System

- In-app notifications for important platform activities.
- AWS SNS integration for notification publishing.

### 7. Privacy and Access Control

- Role-based authorization.
- Protected API operations.
- Sensitive delivery information restricted to assigned volunteers.
- Private S3 photo storage with temporary signed URLs.
- Admin access restricted through an email allowlist.

---

## ☁️ AWS Architecture

Blanket Run uses AWS serverless infrastructure to support authentication, application logic, data storage, image uploads, and notifications.

```text
                 React + Vite Frontend
                          |
                          |
                  Amazon API Gateway
                          |
                          |
                     AWS Lambda
                          |
              +-----------+-----------+
              |           |           |
              v           v           v
          DynamoDB        S3          SNS
          Platform      Private    Notifications
            Data        Photos
              
                          |
                          v
                    Amazon Cognito
                    Authentication
```

### AWS Services Used

| AWS Service | Purpose |
|---|---|
| Amazon Cognito | User authentication and identity management. |
| Amazon API Gateway | Exposes backend HTTP API endpoints. |
| AWS Lambda | Executes backend business logic. |
| Amazon DynamoDB | Stores users, donations, requirements, allocations, deliveries, and notifications. |
| Amazon S3 | Stores uploaded photographs privately. |
| Amazon SNS | Supports notification publishing. |
| AWS SAM | Infrastructure provisioning and deployment. |
| AWS CloudFormation | Manages infrastructure resources. |

The frontend authenticates users through Cognito and sends authenticated requests to API Gateway. Lambda validates tokens, executes business logic, and interacts with the required AWS services.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, JavaScript |
| Backend | Node.js, AWS Lambda |
| Authentication | Amazon Cognito |
| API | Amazon API Gateway |
| Database | Amazon DynamoDB |
| Image Storage | Amazon S3 |
| Notifications | Amazon SNS |
| Infrastructure | AWS SAM, CloudFormation |
| Deployment | AWS, Vercel |

---

## 🎬 Complete Demo Workflow

**Scenario: Hope Shelter requires 100 blankets but currently has only 20.**

1. **Donor:** Registers and lists available blankets.
2. **NGO / Shelter:** Publishes a requirement for 100 blankets.
3. **Admin:** Verifies the shelter account.
4. **Smart Matching:** Identifies available donations and calculates the actual shortage of 80 blankets.
5. **Allocation:** Reserves suitable donation stock.
6. **Volunteer:** Discovers and accepts an available delivery task.
7. **Pickup:** Volunteer confirms collection and uploads proof.
8. **Delivery:** Volunteer marks the task as delivered.
9. **Verification:** Shelter confirms successful handover using the one-time code.
10. **Impact Tracking:** Platform dashboards and delivery statistics are updated.

This demonstrates the complete donation-to-delivery lifecycle through a single platform.

---

## 🚀 Getting Started

Blanket Run supports two operating modes.

- **Local Demo Mode:** Uses the local JSON database and seeded demo accounts.
- **AWS Mode:** Uses deployed AWS infrastructure, Cognito authentication, and DynamoDB.

### Prerequisites

- Node.js 20+
- npm
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/sohanshet-2K29/Blanket-Run.git

cd Blanket-Run
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Start the Application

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

These credentials are exclusively for Local Demo Mode and are not AWS Cognito accounts.

To restore the populated Bengaluru demo scenario:

```bash
npm run reset
```

To reset the database while retaining only the local demo admin:

```bash
npm run reset:clean
```

---

## ⚙️ AWS Deployment

Blanket Run uses AWS SAM to provision and deploy its cloud infrastructure.

The deployment provisions:

- Cognito User Pool and App Client.
- API Gateway HTTP API.
- AWS Lambda backend.
- DynamoDB tables.
- Private S3 photo bucket.
- SNS notification topic.

### Frontend Environment Configuration

For AWS mode, configure the following variables in `frontend/.env`:

```env
VITE_APP_MODE=aws
VITE_API_BASE_URL=YOUR_API_GATEWAY_URL
VITE_AWS_REGION=ap-south-1
VITE_COGNITO_USER_POOL_ID=YOUR_USER_POOL_ID
VITE_COGNITO_CLIENT_ID=YOUR_COGNITO_CLIENT_ID
```

Never commit `.env` files, passwords, or AWS credentials to GitHub.

For complete infrastructure setup and deployment instructions, refer to:

**[AWS Setup Guide](docs/AWS_SETUP.md)**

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
│   ├── screenshots/
│   ├── AWS_SETUP.md
│   ├── AUTHENTICATION.md
│   └── DATABASE_SCHEMA.md
│
├── package.json
├── README.md
└── .gitignore
```

---

## 🔮 Future Improvements

Blanket Run is a hackathon project with opportunities for further development.

Potential improvements include:

- Replace full DynamoDB table scans with optimized queries and indexes.
- Introduce AWS WAF, rate limiting, and more comprehensive monitoring.
- Improve geographical matching using actual road distances and travel times.
- Add AI-powered donation image classification.
- Introduce demand forecasting to predict future shelter requirements.
- Expand notification channels and delivery analytics.
- Extend the platform to support multiple cities and larger NGO networks.

The current matching engine uses geographical coordinates and straight-line distance rather than road-route calculations.

---

## 👥 Team

Built with ❤️ for **Winter Hacks**.

Our goal is simple:

### Make every donation count. Make every delivery matter.

**Live Demo:** https://blanket-run-gray.vercel.app/

**GitHub Repository:** https://github.com/sohanshet-2K29/Blanket-Run