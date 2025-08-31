CREATE TABLE IF NOT EXISTS "identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"platform" varchar(50) NOT NULL,
	"platform_user_id" varchar(255) NOT NULL,
	"platform_username" varchar(255),
	"is_active" boolean DEFAULT true,
	"metadata" text,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" varchar(255) NOT NULL,
	"sender_id" varchar(255) NOT NULL,
	"content" text NOT NULL,
	"vonage_message_id" varchar(255),
	"direction" varchar(10) NOT NULL,
	"status" varchar(20) DEFAULT 'sent',
	"platform" varchar(50) DEFAULT 'sms',
	"timestamp" timestamp with time zone DEFAULT now(),
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth0_user_id" varchar(255),
	"email" varchar(255),
	"phone_number" varchar(20),
	"first_name" varchar(100),
	"last_name" varchar(100),
	"oauth_provider" varchar(50),
	"oauth_access_token" text,
	"oauth_refresh_token" text,
	"oauth_token_expiry" timestamp with time zone,
	"last_login_date" timestamp with time zone DEFAULT now(),
	"created_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "users_auth0_user_id_unique" UNIQUE("auth0_user_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "webhook_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" varchar(50) NOT NULL,
	"payload" text NOT NULL,
	"headers" text,
	"status_code" varchar(10),
	"processing_time" varchar(20),
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "identities" ADD CONSTRAINT "identities_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_identities_user_id" ON "identities" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_identities_platform" ON "identities" USING btree ("platform");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_identities_platform_user_id" ON "identities" USING btree ("platform_user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_identities_platform_user_unique" ON "identities" USING btree ("platform","platform_user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_messages_conversation_id" ON "messages" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_messages_sender_id" ON "messages" USING btree ("sender_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_messages_timestamp" ON "messages" USING btree ("timestamp");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_messages_vonage_id" ON "messages" USING btree ("vonage_message_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_users_phone_number" ON "users" USING btree ("phone_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_users_auth0_user_id" ON "users" USING btree ("auth0_user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_webhook_logs_type" ON "webhook_logs" USING btree ("type");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_webhook_logs_created_at" ON "webhook_logs" USING btree ("created_at");