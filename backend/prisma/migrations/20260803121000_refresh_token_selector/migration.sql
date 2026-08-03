-- Selector enables indexed token lookup; the secret remains bcrypt-hashed.
ALTER TABLE "refresh_tokens" ADD COLUMN "selector" TEXT;
UPDATE "refresh_tokens" SET "selector" = "id"::TEXT WHERE "selector" IS NULL;
ALTER TABLE "refresh_tokens" ALTER COLUMN "selector" SET NOT NULL;
CREATE UNIQUE INDEX "refresh_tokens_selector_key" ON "refresh_tokens"("selector");
