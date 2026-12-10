import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_past_papers_session" AS ENUM('may-june', 'oct-nov', 'feb-march');
  CREATE TYPE "public"."enum_past_papers_type" AS ENUM('qp', 'ms');
  CREATE TYPE "public"."enum_past_papers_status" AS ENUM('draft', 'published');
  CREATE TABLE "past_papers" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"title" varchar NOT NULL,
  	"slug" varchar NOT NULL,
  	"subject_id" uuid NOT NULL,
  	"year" numeric NOT NULL,
  	"session" "enum_past_papers_session" NOT NULL,
  	"type" "enum_past_papers_type" NOT NULL,
  	"paper_number" numeric NOT NULL,
  	"variant" numeric,
  	"filename" varchar NOT NULL,
  	"paper_key" varchar NOT NULL,
  	"source_url" varchar NOT NULL,
  	"paired_paper_id" uuid,
  	"pages" numeric,
  	"char_count" numeric,
  	"low_text" boolean DEFAULT false,
  	"extracted_text" varchar,
  	"status" "enum_past_papers_status" DEFAULT 'draft' NOT NULL,
  	"is_active" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "past_papers_id" uuid;
  ALTER TABLE "past_papers" ADD CONSTRAINT "past_papers_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "past_papers" ADD CONSTRAINT "past_papers_paired_paper_id_past_papers_id_fk" FOREIGN KEY ("paired_paper_id") REFERENCES "public"."past_papers"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "past_papers_slug_idx" ON "past_papers" USING btree ("slug");
  CREATE INDEX "past_papers_subject_idx" ON "past_papers" USING btree ("subject_id");
  CREATE INDEX "past_papers_year_idx" ON "past_papers" USING btree ("year");
  CREATE INDEX "past_papers_session_idx" ON "past_papers" USING btree ("session");
  CREATE INDEX "past_papers_type_idx" ON "past_papers" USING btree ("type");
  CREATE UNIQUE INDEX "past_papers_filename_idx" ON "past_papers" USING btree ("filename");
  CREATE UNIQUE INDEX "past_papers_paper_key_idx" ON "past_papers" USING btree ("paper_key");
  CREATE INDEX "past_papers_paired_paper_idx" ON "past_papers" USING btree ("paired_paper_id");
  CREATE INDEX "past_papers_updated_at_idx" ON "past_papers" USING btree ("updated_at");
  CREATE INDEX "past_papers_created_at_idx" ON "past_papers" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_past_papers_fk" FOREIGN KEY ("past_papers_id") REFERENCES "public"."past_papers"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_past_papers_id_idx" ON "payload_locked_documents_rels" USING btree ("past_papers_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "past_papers" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "past_papers" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_past_papers_fk";
  
  DROP INDEX "payload_locked_documents_rels_past_papers_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "past_papers_id";
  DROP TYPE "public"."enum_past_papers_session";
  DROP TYPE "public"."enum_past_papers_type";
  DROP TYPE "public"."enum_past_papers_status";`)
}
