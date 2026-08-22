# Consent & Audit Service

This service acts as the gatekeeper for citizen data in the government interoperability layer. 
It ensures that data is not shared between departments unless valid, unexpired consent exists. Every share attempt (allowed or denied) is strictly audited.

## Tech Stack
- **Node.js + Express** (ES Modules)
- **MongoDB** (Mongoose)
- **Jest + Supertest** (Testing)

## Setup & Run

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure Environment:**
   ```bash
   cp .env.example .env
   # Update MONGO_URI if necessary
   ```

3. **Start the server:**
   ```bash
   npm start
   ```

4. **Run Tests:**
   ```bash
   npm test
   ```

## API Examples

### 1. Create Consent
```bash
curl -X POST http://localhost:4000/consent \
-H "Content-Type: application/json" \
-d '{
  "citizen_id": "C001",
  "from_department": "FIRE",
  "to_department": "WATER",
  "data_types": ["NOC_STATUS"],
  "purpose": "Compliance Verification",
  "expires_at": "2026-12-31T23:59:59Z"
}'
```

### 2. Check Consent (Pre-Data Share)
```bash
curl -X POST http://localhost:4000/consent/check \
-H "Content-Type: application/json" \
-d '{
  "consent_id": "CONS-xxxx-xxxx",
  "citizen_id": "C001",
  "from_department": "FIRE",
  "to_department": "WATER",
  "data_types": ["NOC_STATUS"],
  "purpose": "Compliance Verification"
}'
```

### 3. Revoke Consent
```bash
curl -X POST http://localhost:4000/consent/CONS-xxxx-xxxx/revoke
```

### 4. Fetch Audit Logs
```bash
curl http://localhost:4000/audit?citizen_id=C001
```

## Event Bus Integration
Person 3 is building the actual Event Bus. Currently, events (e.g. `consentGranted`, `consentRevoked`) are passed to a placeholder function in `events/eventIntegration.js` which just logs them. Once the Event Bus is ready, connect the producer logic inside that file.
