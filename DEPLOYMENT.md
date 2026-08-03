# Deployment

## Required environment

Set `DATABASE_URL`, a unique `JWT_SECRET` of at least 32 characters, and `CORS_ORIGIN` to a comma-separated list of trusted frontend origins. Do not use wildcard origins because authenticated requests use cookies.

Set `NODE_ENV=production` in deployed environments. Startup fails when the JWT secret is weak/missing or no CORS allowlist is configured.

## Database

The initial PostgreSQL migration is committed under `backend/prisma/migrations`. Deploy it before starting the application:

```sh
cd backend
npm ci
npx prisma migrate deploy
npm run build
```

For local development only, use `npx prisma migrate dev`. Never use `migrate dev` against a shared or production database.

If you already created this database before migrations were introduced, first verify that its schema matches the initial application schema, then baseline it with `npx prisma migrate resolve --applied 20260803120000_initial_schema` before `npx prisma migrate deploy`. This permits the selector migration to run without recreating existing data.

## Browser authentication

The refresh token is delivered only in an HttpOnly, SameSite cookie. The frontend sends credentials with API calls; host frontend and API on compatible HTTPS domains in production.
