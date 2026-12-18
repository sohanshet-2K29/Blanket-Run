# AWS setup (beginner-friendly)

Build and demo everything in **local mode first** (`README.md`). Move to AWS once the app works. The SAM template creates *everything* for you: Cognito, API Gateway, Lambda, six DynamoDB tables, a private S3 photo bucket and an SNS topic.

## 1. Install tools
Node.js 20+, AWS CLI v2, AWS SAM CLI. Check with `node -v`, `aws --version`, `sam --version`.

## 2. Configure the AWS CLI
```bash
aws configure          # access key, secret, region e.g. ap-south-1
```
Never put these keys in the frontend or commit them.

## 3. Deploy the backend
```bash
cd backend && npm install && cd ../infrastructure
sam build
sam deploy --guided    # stack name: blanket-run; AllowedOrigin: * for now
```
Copy the outputs: `ApiUrl`, `UserPoolId`, `UserPoolClientId`, `NotificationTopicArn`.

## 4. Create users
Users **register themselves** on the website's *Register* page (role: Donor, NGO or Volunteer). Cognito emails a confirmation code, which the page asks for. The DynamoDB profile row is created automatically on first sign-in. Shelters start **unverified** until an admin approves them.

The admin cannot self-register. Redeploy with your email so it is allowed to hold the role, then register with role *Admin*... or, simpler, create the admin from the CLI:
```bash
sam deploy --parameter-overrides AdminEmails=you@example.com AllowedOrigin='*'
POOL=<UserPoolId>
aws cognito-idp admin-create-user --user-pool-id $POOL --username you@example.com \
  --user-attributes Name=email,Value=you@example.com Name=email_verified,Value=true Name=name,Value="Admin" \
    Name=custom:role,Value=ADMIN Name=custom:area,Value=Indiranagar --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username you@example.com --password 'ChangeMe-12345' --permanent
```
Only emails listed in `AdminEmails` are ever given the ADMIN role, whatever the token claims.

## 5. Frontend
Create `frontend/.env`:
```env
VITE_APP_MODE=aws
VITE_API_BASE_URL=<ApiUrl>
VITE_AWS_REGION=ap-south-1
VITE_COGNITO_USER_POOL_ID=<UserPoolId>
VITE_COGNITO_CLIENT_ID=<UserPoolClientId>
```
These IDs are public configuration. Never add AWS secret keys here.

## 6. Host with Amplify
Amplify Console -> Host web app -> connect your GitHub repo -> app root `frontend`, build `npm ci && npm run build`, output `dist`. Add the same `VITE_*` variables. Then redeploy the stack with `AllowedOrigin` set to your Amplify URL (this tightens API and S3 CORS).

## 7. SNS notifications (optional but nice for the demo)
Every in-app notification is also published to the SNS topic. Subscribe your email so judges can see it live:
```bash
aws sns subscribe --topic-arn <NotificationTopicArn> --protocol email --notification-endpoint you@example.com
```
Confirm the email. In-app notifications work without this.

## 8. Verify
Donor lists blankets with a photo -> shelter (verified by admin) posts a requirement -> NGO clicks *Run smart match* -> volunteer accepts and advances pickup / delivered -> NGO enters the volunteer's code -> numbers update on the Admin dashboard.

## Troubleshooting
- **401** - the API verifies the Cognito *ID token*; sign out and in again, and check pool and client IDs.
- **403 "no valid role"** - registration did not set `custom:role`, or ADMIN was claimed by an email not in `AdminEmails`.
- **409** - stock or task changed under you (the optimistic-lock check worked). Refresh and retry.
- Logs: CloudWatch -> `/aws/lambda/<stack>-ApiFunction-...`.
- **Scale note:** each request loads the tables with paginated Scans. That is fine for a hackathon-sized dataset (thousands of rows); before real use add query indexes per user and move matching to a candidate query by area.
- Delete everything afterwards with `sam delete` (empty the S3 bucket first) to avoid charges.
