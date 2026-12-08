import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_invites_role" ADD VALUE 'orgAdmin' BEFORE 'teacher';
  ALTER TYPE "public"."enum_learning_contents_status" ADD VALUE 'in review' BEFORE 'published';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "invites" ALTER COLUMN "role" SET DATA TYPE text;
  DROP TYPE "public"."enum_invites_role";
  CREATE TYPE "public"."enum_invites_role" AS ENUM('teacher', 'student');
  ALTER TABLE "invites" ALTER COLUMN "role" SET DATA TYPE "public"."enum_invites_role" USING "role"::"public"."enum_invites_role";
  ALTER TABLE "learning_contents" ALTER COLUMN "status" SET DATA TYPE text;
  ALTER TABLE "learning_contents" ALTER COLUMN "status" SET DEFAULT 'draft'::text;
  DROP TYPE "public"."enum_learning_contents_status";
  CREATE TYPE "public"."enum_learning_contents_status" AS ENUM('draft', 'published');
  ALTER TABLE "learning_contents" ALTER COLUMN "status" SET DEFAULT 'draft'::"public"."enum_learning_contents_status";
  ALTER TABLE "learning_contents" ALTER COLUMN "status" SET DATA TYPE "public"."enum_learning_contents_status" USING "status"::"public"."enum_learning_contents_status";`)
}
