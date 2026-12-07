import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_learning_contents_kind" AS ENUM('lecture', 'notes', 'quiz', 'paper');
  CREATE TYPE "public"."enum_learning_contents_status" AS ENUM('draft', 'published');
  CREATE TABLE "lectures" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"title" varchar NOT NULL,
  	"subject_id" uuid NOT NULL,
  	"sequence" numeric DEFAULT 1 NOT NULL,
  	"description" varchar,
  	"is_active" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "learning_contents" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"slug" varchar NOT NULL,
  	"kind" "enum_learning_contents_kind" NOT NULL,
  	"status" "enum_learning_contents_status" DEFAULT 'draft' NOT NULL,
  	"title" varchar NOT NULL,
  	"subject_id" uuid,
  	"topic_id" uuid,
  	"lecture_id" uuid,
  	"year" numeric,
  	"source_file_id" uuid,
  	"document" jsonb NOT NULL,
  	"published_snapshot" jsonb,
  	"revision" numeric DEFAULT 0 NOT NULL,
  	"published_at" timestamp(3) with time zone,
  	"is_active" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "quiz_attempts" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"user_id" uuid NOT NULL,
  	"content_id" uuid NOT NULL,
  	"client_attempt_id" varchar,
  	"revision" numeric NOT NULL,
  	"title" varchar NOT NULL,
  	"subject" varchar,
  	"score" numeric NOT NULL,
  	"total" numeric NOT NULL,
  	"answers" jsonb,
  	"attempted_at" timestamp(3) with time zone NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "completions" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"user_id" uuid NOT NULL,
  	"content_id" uuid NOT NULL,
  	"revision" numeric NOT NULL,
  	"completed_at" timestamp(3) with time zone NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "lectures_id" uuid;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "learning_contents_id" uuid;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "quiz_attempts_id" uuid;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "completions_id" uuid;
  ALTER TABLE "lectures" ADD CONSTRAINT "lectures_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "learning_contents" ADD CONSTRAINT "learning_contents_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "learning_contents" ADD CONSTRAINT "learning_contents_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "learning_contents" ADD CONSTRAINT "learning_contents_lecture_id_lectures_id_fk" FOREIGN KEY ("lecture_id") REFERENCES "public"."lectures"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "learning_contents" ADD CONSTRAINT "learning_contents_source_file_id_media_id_fk" FOREIGN KEY ("source_file_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_content_id_learning_contents_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."learning_contents"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "completions" ADD CONSTRAINT "completions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "completions" ADD CONSTRAINT "completions_content_id_learning_contents_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."learning_contents"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "lectures_subject_idx" ON "lectures" USING btree ("subject_id");
  CREATE INDEX "lectures_updated_at_idx" ON "lectures" USING btree ("updated_at");
  CREATE INDEX "lectures_created_at_idx" ON "lectures" USING btree ("created_at");
  CREATE UNIQUE INDEX "learning_contents_slug_idx" ON "learning_contents" USING btree ("slug");
  CREATE INDEX "learning_contents_subject_idx" ON "learning_contents" USING btree ("subject_id");
  CREATE INDEX "learning_contents_topic_idx" ON "learning_contents" USING btree ("topic_id");
  CREATE INDEX "learning_contents_lecture_idx" ON "learning_contents" USING btree ("lecture_id");
  CREATE INDEX "learning_contents_source_file_idx" ON "learning_contents" USING btree ("source_file_id");
  CREATE INDEX "learning_contents_updated_at_idx" ON "learning_contents" USING btree ("updated_at");
  CREATE INDEX "learning_contents_created_at_idx" ON "learning_contents" USING btree ("created_at");
  CREATE INDEX "quiz_attempts_user_idx" ON "quiz_attempts" USING btree ("user_id");
  CREATE INDEX "quiz_attempts_content_idx" ON "quiz_attempts" USING btree ("content_id");
  CREATE INDEX "quiz_attempts_updated_at_idx" ON "quiz_attempts" USING btree ("updated_at");
  CREATE INDEX "quiz_attempts_created_at_idx" ON "quiz_attempts" USING btree ("created_at");
  CREATE INDEX "completions_user_idx" ON "completions" USING btree ("user_id");
  CREATE INDEX "completions_content_idx" ON "completions" USING btree ("content_id");
  CREATE INDEX "completions_updated_at_idx" ON "completions" USING btree ("updated_at");
  CREATE INDEX "completions_created_at_idx" ON "completions" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_lectures_fk" FOREIGN KEY ("lectures_id") REFERENCES "public"."lectures"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_learning_contents_fk" FOREIGN KEY ("learning_contents_id") REFERENCES "public"."learning_contents"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_quiz_attempts_fk" FOREIGN KEY ("quiz_attempts_id") REFERENCES "public"."quiz_attempts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_completions_fk" FOREIGN KEY ("completions_id") REFERENCES "public"."completions"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_lectures_id_idx" ON "payload_locked_documents_rels" USING btree ("lectures_id");
  CREATE INDEX "payload_locked_documents_rels_learning_contents_id_idx" ON "payload_locked_documents_rels" USING btree ("learning_contents_id");
  CREATE INDEX "payload_locked_documents_rels_quiz_attempts_id_idx" ON "payload_locked_documents_rels" USING btree ("quiz_attempts_id");
  CREATE INDEX "payload_locked_documents_rels_completions_id_idx" ON "payload_locked_documents_rels" USING btree ("completions_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "lectures" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "learning_contents" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "quiz_attempts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "completions" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "lectures" CASCADE;
  DROP TABLE "learning_contents" CASCADE;
  DROP TABLE "quiz_attempts" CASCADE;
  DROP TABLE "completions" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_lectures_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_learning_contents_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_quiz_attempts_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_completions_fk";
  
  DROP INDEX "payload_locked_documents_rels_lectures_id_idx";
  DROP INDEX "payload_locked_documents_rels_learning_contents_id_idx";
  DROP INDEX "payload_locked_documents_rels_quiz_attempts_id_idx";
  DROP INDEX "payload_locked_documents_rels_completions_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "lectures_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "learning_contents_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "quiz_attempts_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "completions_id";
  DROP TYPE "public"."enum_learning_contents_kind";
  DROP TYPE "public"."enum_learning_contents_status";`)
}
