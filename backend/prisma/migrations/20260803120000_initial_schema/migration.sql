CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE "users" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "email" TEXT NOT NULL, "password_hash" TEXT NOT NULL,
  "full_name" TEXT, "role" TEXT NOT NULL DEFAULT 'user', "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

CREATE TABLE "refresh_tokens" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "user_id" UUID NOT NULL,
  "token_hash" TEXT NOT NULL, "user_agent" TEXT, "ip_address" TEXT, "expires_at" TIMESTAMP(3) NOT NULL,
  "revoked_at" TIMESTAMP(3), "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");
CREATE INDEX "refresh_tokens_token_hash_idx" ON "refresh_tokens"("token_hash");

CREATE TABLE "projects" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "name" TEXT NOT NULL, "description" TEXT, "environment" TEXT NOT NULL,
  "base_url" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'active', "created_by" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL, "closed_at" TIMESTAMP(3),
  CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "projects_created_by_idx" ON "projects"("created_by");

CREATE TABLE "endpoints" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "project_id" UUID NOT NULL, "name" TEXT, "method" TEXT NOT NULL, "url" TEXT NOT NULL,
  "curl_raw" TEXT, "headers" JSONB NOT NULL DEFAULT '{}', "query_params" JSONB NOT NULL DEFAULT '{}', "body" JSONB,
  "auth_type" TEXT, "content_type" TEXT, "scenario_model" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "endpoints_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "endpoints_project_id_idx" ON "endpoints"("project_id");

CREATE TABLE "validation_policies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "project_id" UUID, "endpoint_id" UUID, "name" TEXT NOT NULL,
  "scope" TEXT NOT NULL DEFAULT 'project', "rules" JSONB NOT NULL DEFAULT '{}', "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "validation_policies_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "validation_policies_project_id_idx" ON "validation_policies"("project_id");
CREATE INDEX "validation_policies_endpoint_id_idx" ON "validation_policies"("endpoint_id");

CREATE TABLE "payload_libraries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "name" TEXT NOT NULL, "category" TEXT NOT NULL,
  "payloads" JSONB NOT NULL DEFAULT '[]', "version" TEXT NOT NULL DEFAULT '1.0.0', "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "payload_libraries_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "payload_libraries_category_idx" ON "payload_libraries"("category");

CREATE TABLE "test_runs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "endpoint_id" UUID NOT NULL, "status" TEXT NOT NULL DEFAULT 'pending',
  "total_tests" INTEGER NOT NULL DEFAULT 0, "passed_tests" INTEGER NOT NULL DEFAULT 0, "failed_tests" INTEGER NOT NULL DEFAULT 0,
  "duration_ms" INTEGER, "effective_policy" JSONB, "ai_suggestions" JSONB, "started_at" TIMESTAMP(3), "executed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "test_runs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "test_runs_endpoint_id_idx" ON "test_runs"("endpoint_id");

CREATE TABLE "test_results" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "test_run_id" UUID NOT NULL, "test_type" TEXT NOT NULL, "scenario" TEXT NOT NULL,
  "status" TEXT NOT NULL, "response_code" INTEGER, "response_time" INTEGER, "evidence" TEXT, "request_snapshot" JSONB, "response_snapshot" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "test_results_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "test_results_test_run_id_idx" ON "test_results"("test_run_id");

CREATE TABLE "findings" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "test_run_id" UUID NOT NULL, "test_result_id" UUID, "issue" TEXT NOT NULL,
  "severity" TEXT NOT NULL, "evidence" TEXT, "impact" TEXT, "recommendation" TEXT, "details" JSONB, "ai_summary" TEXT,
  "affected_endpoint" TEXT, "scenario" TEXT, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "findings_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "findings_test_run_id_idx" ON "findings"("test_run_id");
CREATE INDEX "findings_severity_idx" ON "findings"("severity");

CREATE TABLE "reports" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "project_id" UUID NOT NULL, "test_run_id" UUID, "format" TEXT NOT NULL,
  "content" TEXT NOT NULL, "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "reports_project_id_idx" ON "reports"("project_id");

ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects" ADD CONSTRAINT "projects_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "endpoints" ADD CONSTRAINT "endpoints_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "validation_policies" ADD CONSTRAINT "validation_policies_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "validation_policies" ADD CONSTRAINT "validation_policies_endpoint_id_fkey" FOREIGN KEY ("endpoint_id") REFERENCES "endpoints"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "test_runs" ADD CONSTRAINT "test_runs_endpoint_id_fkey" FOREIGN KEY ("endpoint_id") REFERENCES "endpoints"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_test_run_id_fkey" FOREIGN KEY ("test_run_id") REFERENCES "test_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "findings" ADD CONSTRAINT "findings_test_run_id_fkey" FOREIGN KEY ("test_run_id") REFERENCES "test_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "findings" ADD CONSTRAINT "findings_test_result_id_fkey" FOREIGN KEY ("test_result_id") REFERENCES "test_results"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_test_run_id_fkey" FOREIGN KEY ("test_run_id") REFERENCES "test_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
