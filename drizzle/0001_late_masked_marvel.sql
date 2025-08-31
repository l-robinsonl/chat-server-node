ALTER TABLE "identities" ADD COLUMN "email" varchar(255);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_identities_email" ON "identities" USING btree ("email");