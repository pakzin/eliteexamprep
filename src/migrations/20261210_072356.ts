import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "questions" ADD COLUMN "past_paper_id" uuid;
  ALTER TABLE "questions" ADD COLUMN "importance_score" numeric;
  ALTER TABLE "questions" ADD COLUMN "is_important" boolean DEFAULT false;
  ALTER TABLE "questions" ADD COLUMN "times_seen" numeric DEFAULT 0;
  ALTER TABLE "questions" ADD COLUMN "years_seen" numeric DEFAULT 0;
  ALTER TABLE "questions" ADD CONSTRAINT "questions_past_paper_id_past_papers_id_fk" FOREIGN KEY ("past_paper_id") REFERENCES "public"."past_papers"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "questions_past_paper_idx" ON "questions" USING btree ("past_paper_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "questions" DROP CONSTRAINT "questions_past_paper_id_past_papers_id_fk";
  
  DROP INDEX "questions_past_paper_idx";
  ALTER TABLE "questions" DROP COLUMN "past_paper_id";
  ALTER TABLE "questions" DROP COLUMN "importance_score";
  ALTER TABLE "questions" DROP COLUMN "is_important";
  ALTER TABLE "questions" DROP COLUMN "times_seen";
  ALTER TABLE "questions" DROP COLUMN "years_seen";`)
}
