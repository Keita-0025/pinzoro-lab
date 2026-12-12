-- create "users" table
CREATE TABLE "users" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "auth_provider" text NOT NULL DEFAULT 'supabase',
  "auth_subject" text NOT NULL,
  "display_name" text NOT NULL,
  "friend_code" text NOT NULL,
  "avatar_url" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "users_auth_subject_key" UNIQUE ("auth_subject"),
  CONSTRAINT "users_friend_code_key" UNIQUE ("friend_code")
);
-- create "friendships" table
CREATE TABLE "friendships" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "requester_id" uuid NOT NULL,
  "addressee_id" uuid NOT NULL,
  "status" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "friendships_unique_pair" UNIQUE ("requester_id", "addressee_id"),
  CONSTRAINT "friendships_addressee_id_fkey" FOREIGN KEY ("addressee_id") REFERENCES "users" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "friendships_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "users" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "friendships_no_self" CHECK (requester_id <> addressee_id),
  CONSTRAINT "friendships_status_check" CHECK (status = ANY (ARRAY['pending'::text, 'accepted'::text]))
);
-- create index "idx_friendships_addressee" to table: "friendships"
CREATE INDEX "idx_friendships_addressee" ON "friendships" ("addressee_id");
-- create index "idx_friendships_canonical_pair" to table: "friendships"
CREATE UNIQUE INDEX "idx_friendships_canonical_pair" ON "friendships" ((LEAST(requester_id, addressee_id)), (GREATEST(requester_id, addressee_id)));
-- create index "idx_friendships_requester" to table: "friendships"
CREATE INDEX "idx_friendships_requester" ON "friendships" ("requester_id");
-- create "sessions" table
CREATE TABLE "sessions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "mode" text NOT NULL,
  "status" text NOT NULL,
  "invite_code" text NULL,
  "host_user_id" uuid NOT NULL,
  "settings_json" jsonb NOT NULL DEFAULT '{}',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "ended_at" timestamptz NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sessions_invite_code_key" UNIQUE ("invite_code"),
  CONSTRAINT "sessions_host_user_id_fkey" FOREIGN KEY ("host_user_id") REFERENCES "users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sessions_mode_check" CHECK (mode = ANY (ARRAY['local'::text, 'online'::text])),
  CONSTRAINT "sessions_status_check" CHECK (status = ANY (ARRAY['waiting'::text, 'playing'::text, 'finished'::text]))
);
-- create index "idx_sessions_host" to table: "sessions"
CREATE INDEX "idx_sessions_host" ON "sessions" ("host_user_id");
-- create "session_participants" table
CREATE TABLE "session_participants" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "session_id" uuid NOT NULL,
  "user_id" uuid NULL,
  "display_name" text NOT NULL,
  "seat_order" integer NOT NULL,
  "initial_chips" integer NOT NULL DEFAULT 0,
  "added_chips" integer NOT NULL DEFAULT 0,
  "current_chips" integer NOT NULL DEFAULT 0,
  PRIMARY KEY ("id"),
  CONSTRAINT "session_participants_unique_seat" UNIQUE ("session_id", "seat_order"),
  CONSTRAINT "session_participants_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "session_participants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "session_participants_added_chips_check" CHECK (added_chips >= 0),
  CONSTRAINT "session_participants_initial_chips_check" CHECK (initial_chips >= 0),
  CONSTRAINT "session_participants_seat_order_check" CHECK (seat_order >= 0)
);
-- create index "idx_session_participants_session" to table: "session_participants"
CREATE INDEX "idx_session_participants_session" ON "session_participants" ("session_id");
-- create index "idx_session_participants_user" to table: "session_participants"
CREATE INDEX "idx_session_participants_user" ON "session_participants" ("user_id");
-- create "session_rounds" table
CREATE TABLE "session_rounds" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "session_id" uuid NOT NULL,
  "game_type" text NOT NULL,
  "cycle_no" integer NOT NULL,
  "round_no" integer NOT NULL,
  "parent_participant_id" uuid NOT NULL,
  "result_json" jsonb NOT NULL DEFAULT '{}',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "session_rounds_unique_no" UNIQUE ("session_id", "round_no"),
  CONSTRAINT "session_rounds_parent_participant_id_fkey" FOREIGN KEY ("parent_participant_id") REFERENCES "session_participants" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "session_rounds_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "session_rounds_cycle_no_check" CHECK (cycle_no >= 1),
  CONSTRAINT "session_rounds_round_no_check" CHECK (round_no >= 1)
);
-- create index "idx_session_rounds_session" to table: "session_rounds"
CREATE INDEX "idx_session_rounds_session" ON "session_rounds" ("session_id", "round_no");
