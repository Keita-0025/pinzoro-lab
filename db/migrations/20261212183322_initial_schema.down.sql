-- reverse: create index "idx_session_rounds_session" to table: "session_rounds"
DROP INDEX "idx_session_rounds_session";
-- reverse: create "session_rounds" table
DROP TABLE "session_rounds";
-- reverse: create index "idx_session_participants_user" to table: "session_participants"
DROP INDEX "idx_session_participants_user";
-- reverse: create index "idx_session_participants_session" to table: "session_participants"
DROP INDEX "idx_session_participants_session";
-- reverse: create "session_participants" table
DROP TABLE "session_participants";
-- reverse: create index "idx_sessions_host" to table: "sessions"
DROP INDEX "idx_sessions_host";
-- reverse: create "sessions" table
DROP TABLE "sessions";
-- reverse: create index "idx_friendships_requester" to table: "friendships"
DROP INDEX "idx_friendships_requester";
-- reverse: create index "idx_friendships_canonical_pair" to table: "friendships"
DROP INDEX "idx_friendships_canonical_pair";
-- reverse: create index "idx_friendships_addressee" to table: "friendships"
DROP INDEX "idx_friendships_addressee";
-- reverse: create "friendships" table
DROP TABLE "friendships";
-- reverse: create "users" table
DROP TABLE "users";
