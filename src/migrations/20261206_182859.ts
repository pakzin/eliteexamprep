import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_questions_command_word" AS ENUM('calculate', 'show that', 'find', 'prove', 'sketch', 'explain', 'hence');
  CREATE TYPE "public"."enum_practice_sessions_mode" AS ENUM('practice', 'timed', 'review');
  CREATE TYPE "public"."enum_practice_sessions_status" AS ENUM('active', 'completed', 'abandoned');
  CREATE TYPE "public"."enum_review_items_last_result" AS ENUM('correct', 'wrong');
  CREATE TYPE "public"."enum_assignments_type" AS ENUM('topicPractice', 'quiz', 'studyItem');
  CREATE TYPE "public"."enum_assignments_status" AS ENUM('active', 'closed');
  CREATE TYPE "public"."enum_audit_logs_actor_role" AS ENUM('superAdmin', 'orgAdmin', 'teacher', 'student');
  CREATE TYPE "public"."enum_ai_requests_type" AS ENUM('hint', 'explainMistake');
  CREATE TABLE "questions_skills" (
  	"_order" integer NOT NULL,
  	"_parent_id" uuid NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"skill" varchar NOT NULL
  );
  
  CREATE TABLE "practice_sessions" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"student_id" uuid NOT NULL,
  	"organization_id" uuid NOT NULL,
  	"subject_id" uuid NOT NULL,
  	"mode" "enum_practice_sessions_mode" DEFAULT 'practice' NOT NULL,
  	"question_ids" jsonb NOT NULL,
  	"current_index" numeric DEFAULT 0 NOT NULL,
  	"status" "enum_practice_sessions_status" DEFAULT 'active' NOT NULL,
  	"started_at" timestamp(3) with time zone NOT NULL,
  	"completed_at" timestamp(3) with time zone,
  	"time_limit_seconds" numeric,
  	"score" numeric DEFAULT 0 NOT NULL,
  	"max_score" numeric DEFAULT 0 NOT NULL,
  	"assignment_id" uuid,
  	"answers" jsonb,
  	"mastery_before" jsonb,
  	"mastery_after" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "practice_sessions_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"topics_id" uuid
  );
  
  CREATE TABLE "review_items" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"student_id" uuid NOT NULL,
  	"question_id" uuid NOT NULL,
  	"due_at" timestamp(3) with time zone NOT NULL,
  	"interval_step" numeric DEFAULT 0 NOT NULL,
  	"last_result" "enum_review_items_last_result" DEFAULT 'wrong' NOT NULL,
  	"last_reviewed_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "assignments" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"organization_id" uuid NOT NULL,
  	"class_id" uuid NOT NULL,
  	"created_by_id" uuid NOT NULL,
  	"title" varchar NOT NULL,
  	"type" "enum_assignments_type" DEFAULT 'topicPractice' NOT NULL,
  	"quiz_id" uuid,
  	"study_item_id" uuid,
  	"question_count" numeric DEFAULT 10 NOT NULL,
  	"due_at" timestamp(3) with time zone NOT NULL,
  	"status" "enum_assignments_status" DEFAULT 'active' NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "assignments_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"topics_id" uuid
  );
  
  CREATE TABLE "audit_logs" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"actor_id" uuid,
  	"actor_role" "enum_audit_logs_actor_role",
  	"organization_id" uuid,
  	"action" varchar NOT NULL,
  	"target_type" varchar NOT NULL,
  	"target_id" varchar NOT NULL,
  	"before" jsonb,
  	"after" jsonb,
  	"ip" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "rate_limits" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"key" varchar NOT NULL,
  	"window_start" timestamp(3) with time zone NOT NULL,
  	"count" numeric DEFAULT 0 NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "ai_requests" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"student_id" uuid NOT NULL,
  	"question_id" uuid NOT NULL,
  	"type" "enum_ai_requests_type" NOT NULL,
  	"tokens" numeric DEFAULT 0 NOT NULL,
  	"latency_ms" numeric DEFAULT 0 NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "questions" ADD COLUMN "command_word" "enum_questions_command_word";
  ALTER TABLE "questions" ADD COLUMN "estimated_minutes" numeric;
  ALTER TABLE "questions" ADD COLUMN "parts" jsonb;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "practice_sessions_id" uuid;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "review_items_id" uuid;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "assignments_id" uuid;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "audit_logs_id" uuid;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "rate_limits_id" uuid;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "ai_requests_id" uuid;
  ALTER TABLE "questions_skills" ADD CONSTRAINT "questions_skills_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_assignment_id_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."assignments"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "practice_sessions_rels" ADD CONSTRAINT "practice_sessions_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."practice_sessions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "practice_sessions_rels" ADD CONSTRAINT "practice_sessions_rels_topics_fk" FOREIGN KEY ("topics_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "review_items" ADD CONSTRAINT "review_items_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_items" ADD CONSTRAINT "review_items_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "assignments" ADD CONSTRAINT "assignments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "assignments" ADD CONSTRAINT "assignments_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "assignments" ADD CONSTRAINT "assignments_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "assignments" ADD CONSTRAINT "assignments_quiz_id_learning_contents_id_fk" FOREIGN KEY ("quiz_id") REFERENCES "public"."learning_contents"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "assignments" ADD CONSTRAINT "assignments_study_item_id_learning_contents_id_fk" FOREIGN KEY ("study_item_id") REFERENCES "public"."learning_contents"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "assignments_rels" ADD CONSTRAINT "assignments_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."assignments"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "assignments_rels" ADD CONSTRAINT "assignments_rels_topics_fk" FOREIGN KEY ("topics_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "questions_skills_order_idx" ON "questions_skills" USING btree ("_order");
  CREATE INDEX "questions_skills_parent_id_idx" ON "questions_skills" USING btree ("_parent_id");
  CREATE INDEX "practice_sessions_student_idx" ON "practice_sessions" USING btree ("student_id");
  CREATE INDEX "practice_sessions_organization_idx" ON "practice_sessions" USING btree ("organization_id");
  CREATE INDEX "practice_sessions_subject_idx" ON "practice_sessions" USING btree ("subject_id");
  CREATE INDEX "practice_sessions_assignment_idx" ON "practice_sessions" USING btree ("assignment_id");
  CREATE INDEX "practice_sessions_updated_at_idx" ON "practice_sessions" USING btree ("updated_at");
  CREATE INDEX "practice_sessions_created_at_idx" ON "practice_sessions" USING btree ("created_at");
  CREATE INDEX "practice_sessions_rels_order_idx" ON "practice_sessions_rels" USING btree ("order");
  CREATE INDEX "practice_sessions_rels_parent_idx" ON "practice_sessions_rels" USING btree ("parent_id");
  CREATE INDEX "practice_sessions_rels_path_idx" ON "practice_sessions_rels" USING btree ("path");
  CREATE INDEX "practice_sessions_rels_topics_id_idx" ON "practice_sessions_rels" USING btree ("topics_id");
  CREATE INDEX "review_items_student_idx" ON "review_items" USING btree ("student_id");
  CREATE INDEX "review_items_question_idx" ON "review_items" USING btree ("question_id");
  CREATE INDEX "review_items_updated_at_idx" ON "review_items" USING btree ("updated_at");
  CREATE INDEX "review_items_created_at_idx" ON "review_items" USING btree ("created_at");
  CREATE INDEX "assignments_organization_idx" ON "assignments" USING btree ("organization_id");
  CREATE INDEX "assignments_class_idx" ON "assignments" USING btree ("class_id");
  CREATE INDEX "assignments_created_by_idx" ON "assignments" USING btree ("created_by_id");
  CREATE INDEX "assignments_quiz_idx" ON "assignments" USING btree ("quiz_id");
  CREATE INDEX "assignments_study_item_idx" ON "assignments" USING btree ("study_item_id");
  CREATE INDEX "assignments_updated_at_idx" ON "assignments" USING btree ("updated_at");
  CREATE INDEX "assignments_created_at_idx" ON "assignments" USING btree ("created_at");
  CREATE INDEX "assignments_rels_order_idx" ON "assignments_rels" USING btree ("order");
  CREATE INDEX "assignments_rels_parent_idx" ON "assignments_rels" USING btree ("parent_id");
  CREATE INDEX "assignments_rels_path_idx" ON "assignments_rels" USING btree ("path");
  CREATE INDEX "assignments_rels_topics_id_idx" ON "assignments_rels" USING btree ("topics_id");
  CREATE INDEX "audit_logs_actor_idx" ON "audit_logs" USING btree ("actor_id");
  CREATE INDEX "audit_logs_organization_idx" ON "audit_logs" USING btree ("organization_id");
  CREATE INDEX "audit_logs_updated_at_idx" ON "audit_logs" USING btree ("updated_at");
  CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs" USING btree ("created_at");
  CREATE UNIQUE INDEX "rate_limits_key_idx" ON "rate_limits" USING btree ("key");
  CREATE INDEX "rate_limits_updated_at_idx" ON "rate_limits" USING btree ("updated_at");
  CREATE INDEX "rate_limits_created_at_idx" ON "rate_limits" USING btree ("created_at");
  CREATE INDEX "ai_requests_student_idx" ON "ai_requests" USING btree ("student_id");
  CREATE INDEX "ai_requests_question_idx" ON "ai_requests" USING btree ("question_id");
  CREATE INDEX "ai_requests_updated_at_idx" ON "ai_requests" USING btree ("updated_at");
  CREATE INDEX "ai_requests_created_at_idx" ON "ai_requests" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_practice_sessions_fk" FOREIGN KEY ("practice_sessions_id") REFERENCES "public"."practice_sessions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_review_items_fk" FOREIGN KEY ("review_items_id") REFERENCES "public"."review_items"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_assignments_fk" FOREIGN KEY ("assignments_id") REFERENCES "public"."assignments"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_audit_logs_fk" FOREIGN KEY ("audit_logs_id") REFERENCES "public"."audit_logs"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_rate_limits_fk" FOREIGN KEY ("rate_limits_id") REFERENCES "public"."rate_limits"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_ai_requests_fk" FOREIGN KEY ("ai_requests_id") REFERENCES "public"."ai_requests"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_practice_sessions_id_idx" ON "payload_locked_documents_rels" USING btree ("practice_sessions_id");
  CREATE INDEX "payload_locked_documents_rels_review_items_id_idx" ON "payload_locked_documents_rels" USING btree ("review_items_id");
  CREATE INDEX "payload_locked_documents_rels_assignments_id_idx" ON "payload_locked_documents_rels" USING btree ("assignments_id");
  CREATE INDEX "payload_locked_documents_rels_audit_logs_id_idx" ON "payload_locked_documents_rels" USING btree ("audit_logs_id");
  CREATE INDEX "payload_locked_documents_rels_rate_limits_id_idx" ON "payload_locked_documents_rels" USING btree ("rate_limits_id");
  CREATE INDEX "payload_locked_documents_rels_ai_requests_id_idx" ON "payload_locked_documents_rels" USING btree ("ai_requests_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "questions_skills" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "practice_sessions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "practice_sessions_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "review_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "assignments" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "assignments_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "audit_logs" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "rate_limits" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "ai_requests" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "questions_skills" CASCADE;
  DROP TABLE "practice_sessions" CASCADE;
  DROP TABLE "practice_sessions_rels" CASCADE;
  DROP TABLE "review_items" CASCADE;
  DROP TABLE "assignments" CASCADE;
  DROP TABLE "assignments_rels" CASCADE;
  DROP TABLE "audit_logs" CASCADE;
  DROP TABLE "rate_limits" CASCADE;
  DROP TABLE "ai_requests" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_practice_sessions_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_review_items_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_assignments_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_audit_logs_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_rate_limits_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_ai_requests_fk";
  
  DROP INDEX "payload_locked_documents_rels_practice_sessions_id_idx";
  DROP INDEX "payload_locked_documents_rels_review_items_id_idx";
  DROP INDEX "payload_locked_documents_rels_assignments_id_idx";
  DROP INDEX "payload_locked_documents_rels_audit_logs_id_idx";
  DROP INDEX "payload_locked_documents_rels_rate_limits_id_idx";
  DROP INDEX "payload_locked_documents_rels_ai_requests_id_idx";
  ALTER TABLE "questions" DROP COLUMN "command_word";
  ALTER TABLE "questions" DROP COLUMN "estimated_minutes";
  ALTER TABLE "questions" DROP COLUMN "parts";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "practice_sessions_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "review_items_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "assignments_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "audit_logs_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "rate_limits_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "ai_requests_id";
  DROP TYPE "public"."enum_questions_command_word";
  DROP TYPE "public"."enum_practice_sessions_mode";
  DROP TYPE "public"."enum_practice_sessions_status";
  DROP TYPE "public"."enum_review_items_last_result";
  DROP TYPE "public"."enum_assignments_type";
  DROP TYPE "public"."enum_assignments_status";
  DROP TYPE "public"."enum_audit_logs_actor_role";
  DROP TYPE "public"."enum_ai_requests_type";`)
}
