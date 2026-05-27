# APIGenie Validation Policy Screen Guide

The Validation Policy screen defines how APIGenie should judge an API request. Use it to make validation accurate for a project or a specific request without hardcoding endpoint-specific behavior.

Do not paste real long-lived secrets into examples, docs, tickets, or screenshots. Use placeholders in documentation and only provide real values inside the local app when needed for authorized testing.

## Scope

**What it means:** Controls whether the policy applies to every request in the selected project or only the currently selected request.

**What to provide:**

- `Project default`: use for shared rules across the project.
- `Current request`: use when one endpoint has different expected behavior.

**Example:**

```text
Current request
```

Use request-level policy for login, registration, payment, profile update, or other endpoints that behave differently from normal protected APIs.

## Timeout ms

**What it means:** Maximum time APIGenie waits for each request before treating it as a timeout.

**What to provide:** A number in milliseconds.

**Example:**

```text
5000
```

Use a higher value for slow staging environments, for example `10000`. Do not use very high values unless needed, because it slows validation runs.

## Success Statuses

**What it means:** HTTP statuses considered valid for the original baseline request.

**What to provide:** Comma-separated status codes.

**Example:**

```text
200,201,202,204
```

For a registration request endpoint, `200` or `201` may be expected. For a delete endpoint, `204` may be expected.

## Auth Failure Statuses

**What it means:** HTTP statuses expected when credentials are missing, expired, malformed, or invalid.

**What to provide:** Comma-separated status codes.

**Example:**

```text
401
```

For public login or registration endpoints that do not require bearer auth, this may be less important because auth checks should be skipped when the endpoint is identified as public.

## Forbidden Statuses

**What it means:** HTTP statuses expected when the user is authenticated but not allowed to access a tenant, account, role, or resource.

**What to provide:** Comma-separated status codes.

**Example:**

```text
403,404
```

Some APIs return `404` instead of `403` to avoid revealing that a resource exists.

## Validation Statuses

**What it means:** HTTP statuses expected when request input is invalid.

**What to provide:** Comma-separated status codes.

**Example:**

```text
400,422
```

Use `422` if the API commonly returns unprocessable entity for invalid business input.

## Max Requests Per Run

**What it means:** Upper limit on how many validation requests APIGenie can send in one run.

**What to provide:** A safe number.

**Example:**

```text
24
```

Keep this low for MVP usage and production-like environments.

## Latency Threshold ms

**What it means:** Response time threshold used to flag slow baseline responses.

**What to provide:** A number in milliseconds.

**Example:**

```text
3000
```

If the baseline response takes longer than this, APIGenie may report a performance finding.

## Rate-Limit Probe Count

**What it means:** Number of lightweight repeated requests APIGenie sends for rate-limit visibility.

**What to provide:** A small number.

**Example:**

```text
3
```

For the MVP, keep this small. A timeout during this probe should be treated as inconclusive availability/performance evidence, not automatic rate-limit failure.

## Allow Destructive Methods

**What it means:** Allows APIGenie to run tests involving destructive methods or risky mutations.

**What to provide:** Checked or unchecked.

**Example:**

```text
Unchecked
```

Leave unchecked unless the environment and endpoint are explicitly safe for destructive testing.

## Allowed Domains

**What it means:** Restricts validation to approved target domains.

**What to provide:** Comma-separated domain names.

**Example:**

```text
api.qa.example.com, staging-api.example.com
```

Leave empty only when you intentionally want project defaults to allow any valid target domain. For stronger safety, configure this field.

## Auth/Session Setup

Use this section when protected endpoints need a fresh token or session before validation.

### Enabled

**What it means:** Turns auth setup on or off.

**Example:**

```text
Enabled
```

Enable only for protected endpoints where APIGenie should obtain a fresh token before testing.

### Token JSON Path

**What it means:** Path in the auth setup response where APIGenie should read the token.

**Example:**

```text
data.accessToken
```

Other common examples:

```text
accessToken
auth.token
data.token
```

### Target Header

**What it means:** Header APIGenie should place the token into for the tested request.

**Example:**

```text
Authorization
```

### Header Prefix

**What it means:** Prefix added before the token.

**Example:**

```text
Bearer 
```

Keep the trailing space for bearer tokens.

### Auth Setup cURL

**What it means:** A login/session request APIGenie can run to obtain a fresh token.

**Example:**

```bash
curl -X POST "https://api.qa.example.com/auth/login" \
  -H "Content-Type: application/json" \
  -H "apikey: {{API_KEY}}" \
  --data-raw '{"email":"qa-user@example.com","password":"{{PASSWORD}}"}'
```

Use only authorized test credentials. Prefer QA/staging accounts.

## Realistic Alternate Values JSON

**What it means:** Provides realistic alternate tenant, user, account, role, or resource values for IDOR and authorization tests.

**What to provide:** JSON object where each key is a field name and each value is an array of allowed alternate test values.

**Example:**

```json
{
  "tenantCode": ["tenant1db", "tenant2db"],
  "mvnoId": [1, 2],
  "accountId": ["acct_test_001", "acct_test_002"],
  "userId": ["user_test_001", "user_test_002"],
  "role": ["USER", "ADMIN"]
}
```

APIGenie uses these values instead of random placeholders, reducing false positives and making authorization tests more realistic.

## Header Recovery Hints JSON

**What it means:** Lets APIGenie retry the baseline when the API clearly says a required runtime header is missing.

**What to provide:** JSON array of recovery hints.

**Example:**

```json
[
  {
    "messagePattern": "operating\\s*system.*invalid|invalid.*operating\\s*system",
    "headerName": "operatingsystem",
    "headerValue": "web"
  }
]
```

This should be used for generic runtime headers that the API explicitly complains about. It should not be used to hide real validation failures.

## Nullable Fields

**What it means:** Fields that are allowed to return `null`.

**What to provide:** Comma-separated field names or paths.

**Example:**

```text
profileUrl,imageUrl,avatarUrl,phoneNumber,registeredPhoneNumber,middleName,description,notes,startDate,endDate,dataStart,dataEnd
```

APIGenie should not raise a finding for these fields being null unless the contract explicitly says they must not be null.

## Required Non-Null Fields

**What it means:** Fields that must not return `null`.

**What to provide:** Comma-separated field names or paths.

**Example:**

```text
data[].id,data[].name,data[].status
```

Only add fields here when the API contract or business requirement says the field is required and non-null.

## Response Contract JSON

**What it means:** A JSON schema-like contract used to derive required non-null fields.

**What to provide:** JSON object describing required fields and nullable fields.

**Example:**

```json
{
  "type": "object",
  "required": ["statusCode", "data"],
  "properties": {
    "statusCode": { "type": "number" },
    "message": { "type": ["string", "null"] },
    "data": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["id", "name", "status"],
        "properties": {
          "id": { "type": "number" },
          "name": { "type": "string" },
          "status": { "type": "boolean" },
          "imageUrl": { "type": ["string", "null"] }
        }
      }
    }
  }
}
```

With this example, APIGenie can flag `data[].id`, `data[].name`, or `data[].status` if they return null. It should not flag `message` or `imageUrl` because null is allowed by contract.

## Conditional Nullable Rules JSON

**What it means:** Allows a field to be null only when another field has a specific value.

**What to provide:** JSON array of conditional rules.

**Example:**

```json
[
  {
    "field": "*.dataStart",
    "allowedWhenAny": [
      { "field": "*.activated", "equals": false },
      { "field": "*.status", "in": ["Pending", "Inactive", "Not Installed", "Not Activated"] }
    ]
  },
  {
    "field": "*.dataEnd",
    "allowedWhenAny": [
      { "field": "*.activated", "equals": false },
      { "field": "*.status", "in": ["Pending", "Inactive", "Not Installed", "Not Activated"] }
    ]
  }
]
```

This keeps null validation business-aware without hardcoding endpoint paths.

## Preview Readiness

**What it means:** Shows whether the selected request can be safely validated with the current policy.

**What to expect:**

- Parsed method and URL
- Endpoint type/profile
- Auth expectation
- Target safety result
- Active policy summary
- Whether baseline validation can be attempted

Use this before running validation when a request keeps failing baseline due to setup, target safety, auth/session, or policy mismatch.

## Recommended Setup Flow

1. Select `Project default` and configure shared statuses, domains, timeout, and request limits.
2. For special endpoints, switch to `Current request` and override only what is different.
3. Add auth/session setup only for protected endpoints that require fresh tokens.
4. Add realistic alternate values for tenant, user, account, and role fields.
5. Add response contract JSON or required non-null fields only when the contract is known.
6. Use Preview Readiness.
7. Run validation.
8. Review findings and adjust policy only when evidence shows the policy is wrong.

