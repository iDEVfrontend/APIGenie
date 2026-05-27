# AI-Powered API QA & Security Validation Platform

## Lean Project Plan

---

# 1. Project Overview

## Project Name

AI-Powered API QA & Security Validation Platform

## Product Direction

Build a light, fast, effective web application for API quality assurance and security validation.

The platform should help users quickly:

- Create API testing projects
- Paste or import API requests
- Run useful functional and security checks
- Detect common API weaknesses
- Generate clear findings and remediation guidance
- Export simple reports

The MVP should feel like a fast API QA/security workbench, not a heavy enterprise scanner.

---

# 2. MVP Principles

## Primary Priorities

1. Speed
2. Lightweight implementation
3. Practical security coverage
4. Efficient workflows
5. Clear reporting

## Product Rules

- Keep the first version small and useful.
- Prefer direct execution over background complexity.
- Prefer deterministic validation before AI interpretation.
- Use AI to assist, not control execution.
- Avoid unnecessary infrastructure until the product needs it.
- Optimize for a user testing one or a few endpoints quickly.
- Avoid hardcoded validation behavior. Use configuration, policies, rule registries, payload libraries, and user/project overrides.

## What the MVP Should Avoid

- Microservices
- Separate API gateway service
- Redis/BullMQ queues
- Prometheus/Grafana
- Heavy dashboards
- Complex scheduled scans
- Team collaboration features
- Jira/Slack integrations
- Broad unrestricted scanning
- Full enterprise workflow management

---

# 3. Configuration-Driven Implementation

The implementation must avoid hardcoding business rules, security assumptions, payloads, status codes, field names, request limits, and environment behavior directly into validators or controllers.

## Configuration Sources

The backend should resolve runtime behavior from layered configuration:

1. System defaults
2. Environment defaults
3. Project settings
4. Endpoint settings
5. User-approved overrides
6. AI-suggested values after backend validation

Higher-priority configuration should override lower-priority configuration where safe.

## What Must Be Configurable

- Expected success statuses
- Expected authentication failure statuses
- Expected authorization failure statuses
- Allowed protocols
- Allowed target domains
- Request timeout
- Maximum requests per run
- Rate-limit burst size
- Destructive method policy
- Allowed HTTP methods for mutation tests
- Sensitive field names and patterns
- Tenant/user/account identifier patterns
- Payload libraries
- Security header expectations
- Severity mapping
- Report sections
- Environment labels and safety rules

## Rule And Payload Registries

Validators should read from registries instead of embedding fixed values:

```text
config/
  validation-policies/
  safety-policies/
  field-classifiers/
  payload-libraries/
  severity-rules/
  report-templates/
```

Examples in this plan, such as `tenantCode`, `401`, `403`, `200`, `201`, or specific payload names, are illustrative. They should seed default configuration, not become fixed implementation logic.

## Validator Design Rule

Each validator should receive:

- Scenario model
- Effective project policy
- Endpoint-specific overrides
- Payload library subset
- Safety constraints

Validators should not decide global limits, allowed targets, destructive-test permission, or final expected statuses by themselves.

---

# 4. Core Objectives

## Functional Goals

- Parse cURL requests
- Allow manual request creation/editing
- Execute API requests from the backend
- Validate status codes
- Validate response structure
- Detect missing required fields
- Test missing headers
- Test invalid request bodies
- Test wrong HTTP methods
- Show response time and response status
- Generate lightweight reports

## Security Goals

- Detect broken authentication patterns
- Detect authorization and tenant isolation weaknesses
- Detect possible IDOR issues
- Detect sensitive data exposure
- Detect verbose internal errors
- Detect common injection risks
- Detect missing or weak rate limiting with controlled request limits

## AI Goals

- Suggest dynamic test data based on each scenario
- Explain detected issues clearly
- Recommend practical fixes
- Classify severity
- Generate summaries for reports
- Help infer response schemas

AI should improve clarity and speed, but the backend should remain responsible for safe execution.

---

# 5. Recommended Lean Tech Stack

# Frontend

## Framework

- Next.js (React)

## Styling

- Tailwind CSS

## UI Components

- ShadCN UI where useful

## State Management

- Start with React state or Zustand
- Avoid Redux unless state complexity grows

## API Request Editor

- Start with a lightweight textarea/code editor
- Add Monaco Editor later only if needed

## Charts

- Keep charts minimal in the MVP
- Use simple summary cards and tables first

---

# Backend

## Preferred Framework

- NestJS (Node.js)

## Database

- PostgreSQL

## ORM

- Prisma

## Authentication

- JWT authentication

## API Execution

- Axios or native fetch

## Queue

- No queue in MVP
- Add Redis/BullMQ later only if test runs become long-running or concurrent execution becomes a bottleneck

---

# AI Integration

## Provider

- OpenAI API

## MVP AI Capabilities

- Dynamic test data suggestions
- Sanitized finding analysis
- Severity explanation
- Remediation guidance
- Executive summary generation

## AI Boundary

AI does not execute requests. AI suggests, explains, and summarizes. The backend validates and controls what actually runs.

---

# Infrastructure

## MVP Hosting

- Frontend: Vercel
- Backend: Railway, Render, or a simple VPS
- Database: managed PostgreSQL

## CI/CD

- GitHub Actions for build/test/deploy

## Monitoring

- Start with application logs and Sentry
- Add Prometheus/Grafana only when operational complexity justifies it

---

# 6. Lean Architecture

## Layer 1 - Frontend

Responsibilities:

- User authentication
- Project creation
- Request input/editing
- Test execution controls
- Findings dashboard
- Report export

## Layer 2 - Backend API

Responsibilities:

- Validate user input
- Authenticate requests
- Parse cURL
- Execute controlled API tests
- Redact secrets before AI calls
- Save projects, endpoints, test runs, and findings

## Layer 3 - Testing Engine

Responsibilities:

- Run deterministic functional checks
- Generate safe request variations
- Run focused security checks
- Capture response status, headers, body, and timing
- Produce evidence-based findings

## Layer 4 - AI Assistant

Responsibilities:

- Suggest scenario-specific test data
- Analyze sanitized findings
- Explain impact
- Recommend fixes
- Generate report summaries

## Layer 5 - Storage

Responsibilities:

- Store projects
- Store endpoints
- Store test runs
- Store findings
- Store generated reports

---

# 7. MVP User Flow

## Step 1 - Sign In

User signs in with JWT-based authentication.

## Step 2 - Create Project

User provides:

- Project name
- Description
- Environment
- Base URL

## Step 3 - Add Endpoint

MVP input methods:

- Paste cURL request
- Manual request creation

Postman import should move to Phase 2.

## Step 4 - Parse Request

Extract:

- Method
- URL
- Headers
- Query parameters
- Body
- Authorization type

## Step 5 - Classify Parameters

Detect sensitive or security-relevant parameters such as:

- tenantCode
- mvnoId
- mvneId
- userId
- accountId
- customerId
- walletId
- role
- permission

Classification can use deterministic naming rules first, with AI assistance where useful.

## Step 6 - Generate Test Scenarios

Generate focused tests:

- Happy path request
- Missing auth
- Invalid auth
- Missing required headers
- Invalid body fields
- Wrong method
- Tenant tampering
- IDOR field tampering
- Basic injection payloads
- Sensitive data exposure checks

## Step 7 - AI Dynamic Test Data

AI can suggest scenario-specific values, for example:

- Alternate tenant codes
- Modified user/account identifiers
- Invalid enum values
- Boundary values
- Malformed emails
- Invalid UUIDs
- Injection payloads

The backend must review, filter, and approve the generated test data before use.

## Step 7A - AI-Assisted Scenario Defaults

AI can also suggest useful defaults for the test scenario, including:

- Expected success status, for example 200 or 201 when project policy allows those defaults
- Expected auth failure status, based on configured authentication policy
- Expected forbidden status, based on configured authorization policy
- Fields that appear to represent tenant, user, account, wallet, role, or permission identifiers
- Recommended test depth for the scenario
- Recommended maximum request count for the run
- Whether destructive tests should remain disabled

These AI suggestions should improve speed and reduce manual setup, but they are not final authority.

Ownership rules:

| Item | Best Owner | Rule |
| ---- | ---------- | ---- |
| Expected success status | AI suggestion + backend inference + user override | AI may suggest likely success codes based on method and context. |
| Expected auth failure status | Configured backend default + AI suggestion | Backend should use the effective project policy where no override exists. |
| Expected forbidden status | Configured backend default + AI suggestion | Backend should use the effective project policy where no override exists. |
| Environment | User or project configuration | AI must not decide whether a target is staging, QA, or production. |
| Tenant/user/account fields | AI suggestion + backend validation | AI can classify fields, but backend should verify with deterministic rules. |
| Destructive tests allowed | User/system policy | AI must not enable destructive tests. |
| Max requests per run | Backend policy + user setting | AI can recommend, but backend must enforce the actual limit. |

The backend should store both the AI-suggested defaults and the final applied defaults so the report can show what was inferred, what was overridden, and what safety limits were enforced.

## Step 8 - Execute Tests

Run tests directly from the backend with guardrails:

- Per-run request limit
- Timeout per request
- No destructive methods by default
- No unrestricted scanning
- No high-volume rate-limit tests unless approved

## Step 9 - Analyze Results

The backend creates evidence-based findings first.

AI then receives sanitized context to:

- Explain the issue
- Classify severity
- Recommend fixes
- Summarize risk

## Step 10 - Export Report

MVP report formats:

- Markdown
- HTML
- JSON

PDF can move to Phase 2 unless required early.

---

# 8. MVP Validation Flow After cURL Submission

Once the user provides a cURL request, the backend should run the following validation flow.

## Step 1 - cURL Parsing Validation

The system checks whether the cURL is valid and extracts:

- HTTP method
- URL
- Headers
- Query parameters
- Request body
- Authorization details
- Content type

If parsing fails, the system should stop and return a clear error before any request is executed.

## Step 2 - Target Safety Validation

Before sending requests, the backend checks:

- Is the URL valid?
- Is the protocol allowed?
- Is the target domain allowed for this project?
- Is the environment marked as QA, staging, production, or another configured label?
- Are destructive methods like DELETE, PATCH, or risky POST mutations allowed?
- Is the request count within the configured limit?
- Is the request timeout within the configured limit?

Unsafe requests should be blocked or require explicit user approval depending on project policy.

## Step 3 - Secret Detection And Redaction

The system detects sensitive values such as:

- Bearer tokens
- API keys
- Passwords
- Client secrets
- Session cookies
- Authorization headers

These values must be protected in logs, reports, database records, and AI prompts.

## Step 4 - Scenario Modeling

The backend converts the parsed request into a structured scenario model:

- Endpoint type
- Auth type
- HTTP method
- URL path
- Query parameters
- Body fields
- Header fields
- Expected status behavior
- Risk category
- Safety constraints

This model drives validator selection and test generation.

## Step 5 - Parameter Classification

The system identifies important fields such as:

- Tenant fields: tenantCode, tenantId, mvnoId, mvneId
- User fields: userId, customerId
- Account/resource fields: accountId, walletId, orderId, transactionId
- Auth fields: Authorization, x-api-key
- Financial fields: amount, balance, price
- Role fields: role, permission, scope

Classification should use deterministic naming and value-pattern rules first, then AI assistance where useful.

## Step 6 - AI-Assisted Scenario Defaults

AI may suggest:

- Expected success status, for example 200 or 201 when project policy allows those defaults
- Expected auth failure status, based on configured authentication policy
- Expected forbidden status, based on configured authorization policy
- Tenant/user/account/role/permission field classifications
- Recommended test depth
- Recommended maximum request count
- Whether destructive tests should remain disabled

The backend must validate these suggestions against deterministic rules and safety policy before applying them.

## Step 7 - Baseline Request Validation

The system sends the original request and checks:

- Did the endpoint respond?
- Was the status code expected?
- Was the response time acceptable?
- Was the response body valid?
- Were required headers present?
- Was the response content type expected?

The baseline result becomes the reference point for later negative and security tests.

## Step 8 - Response Structure Validation

The system checks the response body for:

- Valid JSON where JSON is expected
- Expected object or array structure
- Required fields
- Unexpected missing fields
- Wrong data types
- Null values in important fields
- Error response consistency

## Step 9 - Authentication Validation

The system creates safe auth variations:

- Missing token
- Invalid token
- Empty token
- Malformed bearer token
- Missing API key

Expected secure result:

- The configured authentication failure response.

## Step 10 - Authorization Validation

The system checks whether authenticated users can access things they should not.

Examples:

- Role tampering
- Permission tampering
- Scope tampering
- Access escalation indicators

Expected secure result:

- The configured authorization failure response or another safe denial response.

## Step 11 - Tenant Isolation Validation

For multi-tenant APIs, the system mutates fields such as:

- tenantCode
- tenantId
- mvnoId
- mvneId

Expected secure result:

- The API should reject cross-tenant access.

## Step 12 - IDOR Validation

The system mutates ownership/resource identifiers such as:

- userId
- customerId
- accountId
- walletId
- orderId
- transactionId

Expected secure result:

- The API should not return another user or resource owner's data.

## Step 13 - Input Validation

The system tests invalid input cases:

- Missing required body fields
- Null values
- Empty strings
- Wrong data types
- Overlong strings
- Invalid numbers
- Negative numbers
- Invalid dates
- Invalid UUIDs
- Invalid enum values

Expected secure result:

- The configured validation error response or another safe validation error.

## Step 14 - HTTP Method Validation

The system tries inappropriate methods where safe, such as:

- GET instead of POST
- POST instead of GET
- PUT or PATCH only if allowed by safety policy

Expected secure result:

- The configured method rejection response or another safe rejection.

## Step 15 - Basic Injection Validation

The system injects controlled payloads into safe fields:

- SQL-like payloads
- XSS-like payloads
- Command injection indicators
- Path traversal indicators

Expected secure result:

- No execution
- No unsafe reflected script
- No database errors
- No stack traces
- No internal system details

## Step 16 - Sensitive Data Exposure Validation

The system scans responses for exposed sensitive data:

- Tokens
- Passwords
- API keys
- Secrets
- Internal IDs
- Stack traces
- Excessive user/customer/account data
- Unmasked financial or personal data

## Step 17 - Error Handling Validation

The system checks whether errors expose internal details:

- Stack traces
- Database errors
- Framework errors
- Internal service names
- Debug messages
- File paths
- SQL errors

## Step 18 - Security Header Validation

The system checks response headers where applicable:

- Content-Security-Policy
- X-Content-Type-Options
- Strict-Transport-Security
- Cache-Control
- CORS headers
- Missing or unsafe Access-Control-Allow-Origin

## Step 19 - Rate Limit Validation

The system sends a small controlled burst of requests.

It checks for:

- Configured throttling status, commonly 429 Too Many Requests
- Rate-limit headers
- Throttling behavior
- No visible throttling

This must stay lightweight in the MVP.

## Step 20 - Finding Generation

The backend turns failed validations into findings with:

- Issue name
- Severity
- Evidence
- Impact
- Recommendation
- Affected endpoint
- Test scenario
- Response code
- Response time

## Step 21 - Report Generation

The MVP report includes:

- Endpoint tested
- Tests run
- Passed/failed summary
- Security findings
- Functional findings
- Evidence
- Severity
- Recommendations

Supported MVP export formats:

- Markdown
- HTML
- JSON

## Summary Flow

```text
Parse cURL
-> Validate target safety
-> Redact secrets
-> Build scenario model
-> Classify parameters
-> Apply AI-assisted defaults where safe
-> Run baseline request
-> Run functional validations
-> Run auth/security validations
-> Run controlled negative tests
-> Generate findings
-> Export report
```

---

# 9. MVP Functional Testing

## Checks

- Status code validation
- Response body existence
- Response shape validation
- Required field validation
- Invalid body validation
- Missing header validation
- Wrong method validation
- Error response consistency

## Output

Each check should produce:

- Pass/fail status
- Evidence
- Response code
- Response time
- Short explanation

---

# 10. MVP Security Testing

## Authentication Checks

- Missing token
- Invalid token
- Expired-looking token
- Missing API key

## Authorization Checks

- Tenant tampering
- Role or permission tampering
- Resource ownership validation
- Access escalation indicators

## IDOR Checks

Modify fields such as:

- userId
- tenantCode
- mvnoId
- accountId
- customerId
- walletId

Expected secure behavior:

- Configured authentication failure, authorization failure, or safe not-found response

## Injection Checks

Use a small controlled payload set:

- SQL-like payloads
- XSS-like payloads
- Command injection indicators
- Path traversal indicators

The goal is quick signal, not aggressive exploitation.

## Data Protection Checks

Validate:

- HTTPS usage
- Token exposure
- Password/key exposure
- Stack traces
- Internal service errors
- Database error messages
- Excessive sensitive fields in response

## Rate Limiting Checks

MVP rate-limit test should be conservative:

- Send a small controlled burst
- Detect 429 or throttling headers
- Avoid high-volume traffic

---

# 11. Safe AI Design

## Critical Rule

Never send raw secrets to AI.

Always redact:

- Bearer tokens
- Passwords
- API keys
- Client secrets
- Session cookies
- Authorization headers
- Personally sensitive data where possible

## AI Can

- Provide dynamic test data for each scenario
- Suggest expected success, auth failure, and forbidden statuses
- Suggest tenant, user, account, role, and permission field classifications
- Recommend test depth and request-count limits
- Analyze sanitized requests and responses
- Explain findings
- Recommend fixes
- Classify severity
- Generate report summaries

## AI Must Not

- Execute API requests
- Run destructive tests automatically
- Attack production systems
- Perform unrestricted scans
- Receive raw secrets
- Override backend safety rules
- Decide the environment
- Enable destructive testing
- Set the final maximum request count

## Safe AI Flow

1. User submits a request and project context.
2. Backend parses the request and builds the initial scenario model.
3. Backend redacts secrets and sensitive values.
4. Backend asks AI for scenario defaults and dynamic test data using sanitized context.
5. AI returns suggested statuses, field classifications, test data, and test-depth recommendations.
6. Backend applies deterministic validation and safety policy to the AI suggestions.
7. Backend executes only allowed tests.
8. Backend creates evidence-based findings.
9. Backend sends sanitized findings to AI for explanation and remediation guidance.
10. Backend stores AI output alongside original evidence and applied safety decisions.

## AI Suggestions vs Final Authority

AI suggestions should be treated as draft configuration.

Final authority belongs to:

- Backend safety policy for limits, timeouts, allowed methods, and target restrictions
- User/project configuration for environment and destructive-test permission
- Deterministic validators for evidence and finding creation
- User overrides where the AI or backend inference is wrong

Example:

```json
{
  "aiSuggested": {
    "expectedSuccessStatus": [200, 201],
    "expectedAuthFailureStatus": [401],
    "expectedForbiddenStatus": [403],
    "recommendedMaxRequests": "policy_recommended_limit",
    "destructiveTestsAllowed": false,
    "detectedFields": [
      {
        "name": "tenantCode",
        "category": "tenant_identifier",
        "confidence": "high"
      },
      {
        "name": "accountId",
        "category": "resource_owner_identifier",
        "confidence": "high"
      }
    ]
  },
  "backendApplied": {
    "expectedSuccessStatus": [200, 201],
    "expectedAuthFailureStatus": [401],
    "expectedForbiddenStatus": [403],
    "maxRequestsApplied": "effective_policy_limit",
    "destructiveTestsAllowed": false,
    "environment": "qa",
    "reason": "Backend MVP safety policy capped max requests using the effective project limit."
  }
}
```

This JSON is illustrative. The implementation should treat these values as data resolved from policy, project configuration, user override, and validated AI suggestion, not as constants embedded in code.

---

# 12. Severity Classification

# Critical

Examples:

- Broken authentication
- Cross-tenant access
- IDOR
- Privilege escalation
- Sensitive data exposure

# Major

Examples:

- Missing rate limiting
- Weak validation
- Verbose internal errors
- Missing important security headers

# Minor

Examples:

- Inconsistent error responses
- Missing metadata validation
- Weak response conventions
- Non-sensitive logging gaps

---

# 13. AI Prompt Strategy

## Input to AI

Provide only sanitized data:

- Sanitized request summary
- Sanitized response summary
- Status code
- Response time
- Detected anomalies
- Deterministic finding evidence
- Test scenario name
- HTTP method
- Parameter names and sanitized value shapes
- User/project environment label, if already configured
- Backend safety constraints

## Expected AI Output

The structure below is illustrative and should be represented as a configurable response schema.

```json
{
  "issue": "Broken Tenant Isolation",
  "severity": "Critical",
  "impact": "Unauthorized cross-tenant data access may be possible.",
  "recommendation": "Validate tenant identifiers against authenticated user claims on the server.",
  "explanation": "The modified tenantCode returned data instead of being rejected.",
  "confidence": "High"
}
```

## Scenario Defaults Output

The status codes and field names below are examples only. Runtime values should come from the effective policy and validated inference.

```json
{
  "expectedSuccessStatus": [200, 201],
  "expectedAuthFailureStatus": [401],
  "expectedForbiddenStatus": [403],
  "detectedFields": [
    {
      "name": "tenantCode",
      "category": "tenant_identifier",
      "confidence": "high"
    },
    {
      "name": "accountId",
      "category": "resource_owner_identifier",
      "confidence": "high"
    }
  ],
  "recommendedMaxRequests": "policy_recommended_limit",
  "destructiveTestRecommendation": "disabled",
  "reasoning": "The request includes tenant and account identifiers, so tenant isolation and ownership checks should be prioritized."
}
```

## Dynamic Test Data Output

```json
{
  "scenario": "Tenant tampering",
  "targetField": "tenantCode",
  "originalValue": "TENANT_A",
  "generatedValue": "TENANT_B",
  "expectedStatusPolicy": "configured_authorization_failure_status",
  "riskLevel": "high",
  "requiresApproval": false
}
```

---

# 14. MVP Scope

# Phase 1 - Lean MVP

- JWT authentication
- Project management
- cURL parsing
- Manual endpoint creation
- Direct backend test execution
- Functional checks
- Focused security checks
- AI dynamic test data suggestions
- AI finding explanation and remediation
- Markdown, HTML, and JSON reports

# Phase 2 - Workflow Expansion

- Postman collection import
- Multi-endpoint workflows
- PDF reports
- Regression testing
- Scheduled scans
- Queue-based execution if needed
- Richer charts and trend views

# Phase 3 - Platform Expansion

- CI/CD integration
- Jira integration
- Slack integration
- Team collaboration
- API monitoring
- OpenAPI/Swagger ingestion
- GraphQL testing
- WebSocket testing

---

# 15. Recommended Repository Structure

The frontend and backend must live in separate top-level directories. Each application should be independently runnable, testable, buildable, and deployable.

```bash
APIGenie/
  backend/
  frontend/
  docs/
  .gitignore
  README.md
```

Avoid mixing backend and frontend source code in one shared `src/` directory.

## Backend Structure

Recommended backend stack:

- NestJS
- Prisma
- PostgreSQL
- JWT authentication
- Configuration-driven validation engine

```bash
backend/
  prisma/
    schema.prisma
    migrations/
    seed.ts
  src/
    main.ts
    app.module.ts
    common/
      decorators/
      filters/
      guards/
      interceptors/
      pipes/
      types/
      utils/
    config/
      app.config.ts
      database.config.ts
      validation.config.ts
      safety-policy.config.ts
    database/
      prisma.module.ts
      prisma.service.ts
    modules/
      auth/
        dto/
        strategies/
        auth.controller.ts
        auth.module.ts
        auth.service.ts
      users/
        dto/
        users.controller.ts
        users.module.ts
        users.service.ts
      projects/
        dto/
        projects.controller.ts
        projects.module.ts
        projects.service.ts
      endpoints/
        dto/
        endpoints.controller.ts
        endpoints.module.ts
        endpoints.service.ts
      testing/
        dto/
        engine/
        execution/
        findings/
        payloads/
        policies/
        scenario/
        validators/
        testing.controller.ts
        testing.module.ts
        testing.service.ts
      ai/
        dto/
        ai.module.ts
        ai.service.ts
        redaction.service.ts
      reports/
        dto/
        templates/
        reports.controller.ts
        reports.module.ts
        reports.service.ts
  test/
    unit/
    integration/
    e2e/
  .env.example
  nest-cli.json
  package.json
  tsconfig.json
```

Backend design rules:

- Keep domain modules under `src/modules/`.
- Keep reusable framework concerns under `src/common/`.
- Keep Prisma isolated in `src/database/`.
- Keep validation policies, payload libraries, and safety rules under the testing module or config layer.
- Do not place business logic in controllers.
- Do not hardcode status codes, payloads, limits, or field names inside validators.
- Add `queues/` later only if background execution becomes necessary.

## Frontend Structure

Recommended frontend stack:

- Next.js App Router
- Tailwind CSS
- ShadCN UI where useful
- React state first, Zustand only when shared client state becomes necessary

```bash
frontend/
  public/
  src/
    app/
      layout.tsx
      page.tsx
      auth/
      dashboard/
      projects/
      endpoints/
      test-runs/
      reports/
    components/
      ui/
      layout/
      forms/
      feedback/
      data-display/
    features/
      auth/
      projects/
      endpoints/
      testing/
      findings/
      reports/
    hooks/
    lib/
      api-client.ts
      auth.ts
      constants.ts
      formatters.ts
      validators.ts
    services/
      auth.service.ts
      projects.service.ts
      endpoints.service.ts
      testing.service.ts
      reports.service.ts
    store/
    styles/
      globals.css
    types/
  .env.example
  next.config.ts
  package.json
  tailwind.config.ts
  tsconfig.json
```

Frontend design rules:

- Keep route files under `src/app/`.
- Keep reusable UI primitives under `src/components/`.
- Keep business-specific UI and state under `src/features/`.
- Keep backend API calls inside `src/services/` or a typed API client.
- Keep shared frontend types under `src/types/`.
- Avoid placing API logic directly inside page components.
- Keep the MVP interface fast: paste cURL, run checks, review findings, export report.

## Root-Level Coordination

The root should only contain shared project material:

```bash
APIGenie/
  docs/
    AI_API_QA_Security_Platform_Project_Plan.md
    api-contracts.md
    setup.md
  backend/
  frontend/
  README.md
```

If a monorepo tool is introduced later, it should not weaken the separation between backend and frontend ownership.

---

# 16. Database Design

# Projects Table

| Field       | Type      |
| ----------- | --------- |
| id          | UUID      |
| name        | String    |
| description | Text      |
| environment | String    |
| baseUrl     | Text      |
| status      | String    |
| createdBy   | UUID      |
| createdAt   | Timestamp |
| closedAt    | Timestamp |

# Endpoints Table

| Field     | Type   |
| --------- | ------ |
| id        | UUID   |
| projectId | UUID   |
| method    | String |
| url       | Text   |
| curlRaw   | Text   |
| headers   | JSON   |
| body      | JSON   |
| authType  | String |

# TestRuns Table

| Field        | Type      |
| ------------ | --------- |
| id           | UUID      |
| endpointId   | UUID      |
| status       | String    |
| totalTests   | Integer   |
| passedTests  | Integer   |
| failedTests  | Integer   |
| durationMs   | Integer   |
| executedAt   | Timestamp |

# TestResults Table

| Field        | Type      |
| ------------ | --------- |
| id           | UUID      |
| testRunId    | UUID      |
| testType     | String    |
| scenario     | String    |
| status       | String    |
| responseCode | Integer   |
| responseTime | Integer   |
| evidence     | Text      |

# Findings Table

| Field          | Type   |
| -------------- | ------ |
| id             | UUID   |
| testRunId      | UUID   |
| issue          | Text   |
| severity       | String |
| evidence       | Text   |
| impact         | Text   |
| recommendation | Text   |
| aiSummary      | Text   |

# Reports Table

| Field       | Type      |
| ----------- | --------- |
| id          | UUID      |
| projectId   | UUID      |
| format      | String    |
| content     | Text      |
| generatedAt | Timestamp |

# ValidationPolicies Table

| Field     | Type      |
| --------- | --------- |
| id        | UUID      |
| projectId | UUID      |
| name      | String    |
| scope     | String    |
| rules     | JSON      |
| isActive  | Boolean   |
| createdAt | Timestamp |
| updatedAt | Timestamp |

# PayloadLibraries Table

| Field     | Type      |
| --------- | --------- |
| id        | UUID      |
| name      | String    |
| category  | String    |
| payloads  | JSON      |
| version   | String    |
| isActive  | Boolean   |
| updatedAt | Timestamp |

---

# 17. API Execution Lifecycle

1. User submits request.
2. Parser extracts request components.
3. Backend classifies parameters.
4. Backend generates deterministic test cases.
5. AI suggests scenario defaults and optional dynamic test data.
6. Backend validates AI suggestions against deterministic rules and safety policy.
7. Backend resolves effective policy for status expectations, field classifications, payload selection, and request limits.
8. Backend executes allowed tests directly.
9. Backend creates evidence-based findings.
10. AI explains sanitized findings.
11. Results are saved.
12. Report is generated.

---

# 18. Example Finding Output

| Field          | Example                                       |
| -------------- | --------------------------------------------- |
| Issue          | Broken Tenant Isolation                       |
| Severity       | Critical                                      |
| Evidence       | Modified tenantCode still returned valid data |
| Impact         | Unauthorized cross-tenant data access         |
| Recommendation | Validate tenantCode against JWT claims        |

---

# 19. Recommended Security Standards

Use:

- OWASP API Security Top 10
- JWT Security Best Practices
- REST API Standards
- RBAC Principles
- Multi-Tenant Security Principles

---

# 20. Future Enhancements

## Advanced Features

- AI chat assistant
- Real-time API monitoring
- Controlled API attack simulation
- AI-generated regression suites
- Compliance scanning
- OpenAPI/Swagger ingestion
- GraphQL testing
- WebSocket testing
- Team workspaces and roles

---

# 21. Final Recommendation

Focus first on:

1. Fast request parsing
2. Fast test execution
3. Accurate deterministic findings
4. Safe AI-assisted explanation
5. Clean, lightweight reporting

Do not overcomplicate the MVP.

The first version should prove the core value quickly:

- Paste a request
- Run focused checks
- See useful findings
- Get clear remediation
- Export a report

The key differentiator remains:

- AI-powered reasoning
- Dynamic scenario-aware test data
- Multi-tenant security testing
- QA-focused workflows
- Human-readable remediation reporting
