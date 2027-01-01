CREATE TABLE "club_auth_attempts" (
	"ip_hash" text PRIMARY KEY NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"window_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	CONSTRAINT "club_auth_attempts_failed_non_negative" CHECK ("club_auth_attempts"."failed_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "club_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"display_name" text NOT NULL,
	"google_sub" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "club_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"date" text NOT NULL,
	"start_time" text DEFAULT '19:00' NOT NULL,
	"end_time" text DEFAULT '21:00' NOT NULL,
	"venue_name" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"signup_cutoff_at" timestamp with time zone,
	"max_players" integer,
	"extra_court_for_remainder" boolean DEFAULT false NOT NULL,
	"cost_per_court_cents" integer DEFAULT 0 NOT NULL,
	"extra_cost_cents" integer DEFAULT 0 NOT NULL,
	"extra_cost_note" text DEFAULT '' NOT NULL,
	"rounding_mode" text DEFAULT 'exact' NOT NULL,
	"allow_guests" boolean DEFAULT true NOT NULL,
	"max_guests_per_member" integer DEFAULT 2 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "club_sessions_max_players_positive" CHECK ("club_sessions"."max_players" IS NULL OR "club_sessions"."max_players" > 0),
	CONSTRAINT "club_sessions_cost_non_negative" CHECK ("club_sessions"."cost_per_court_cents" >= 0),
	CONSTRAINT "club_sessions_extra_cost_non_negative" CHECK ("club_sessions"."extra_cost_cents" >= 0),
	CONSTRAINT "club_sessions_max_guests_non_negative" CHECK ("club_sessions"."max_guests_per_member" >= 0)
);
--> statement-breakpoint
CREATE TABLE "club_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"default_venue_name" text DEFAULT '' NOT NULL,
	"default_cost_per_court_cents" integer DEFAULT 0 NOT NULL,
	"default_start_time" text DEFAULT '19:00' NOT NULL,
	"default_end_time" text DEFAULT '21:00' NOT NULL,
	"default_currency" text DEFAULT 'EUR' NOT NULL,
	"default_rounding_mode" text DEFAULT 'exact' NOT NULL,
	"default_allow_guests" boolean DEFAULT true NOT NULL,
	"default_max_guests_per_member" integer DEFAULT 2 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "club_settings_singleton_check" CHECK ("club_settings"."id" = 1),
	CONSTRAINT "club_settings_cost_non_negative" CHECK ("club_settings"."default_cost_per_court_cents" >= 0),
	CONSTRAINT "club_settings_max_guests_non_negative" CHECK ("club_settings"."default_max_guests_per_member" >= 0)
);
--> statement-breakpoint
CREATE TABLE "club_signups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"member_id" uuid,
	"display_name" text NOT NULL,
	"guest_count" integer DEFAULT 0 NOT NULL,
	"shares_override" double precision,
	"state" text DEFAULT 'confirmed' NOT NULL,
	"is_organizer" boolean DEFAULT false NOT NULL,
	"paid" boolean DEFAULT false NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "club_signups_guest_count_non_negative" CHECK ("club_signups"."guest_count" >= 0),
	CONSTRAINT "club_signups_shares_override_positive" CHECK ("club_signups"."shares_override" IS NULL OR "club_signups"."shares_override" > 0)
);
--> statement-breakpoint
ALTER TABLE "club_signups" ADD CONSTRAINT "club_signups_session_id_club_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."club_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_signups" ADD CONSTRAINT "club_signups_member_id_club_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."club_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "club_members_email_unique_idx" ON "club_members" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "club_members_google_sub_unique_idx" ON "club_members" USING btree ("google_sub") WHERE "club_members"."google_sub" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "club_sessions_date_idx" ON "club_sessions" USING btree ("date");--> statement-breakpoint
CREATE INDEX "club_sessions_status_idx" ON "club_sessions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "club_signups_session_created_idx" ON "club_signups" USING btree ("session_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "club_signups_session_member_unique_idx" ON "club_signups" USING btree ("session_id","member_id") WHERE "club_signups"."member_id" IS NOT NULL;