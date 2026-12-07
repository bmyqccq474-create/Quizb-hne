PRAGMA foreign_keys=ON;
CREATE TABLE admins (id TEXT PRIMARY KEY, display_name TEXT NOT NULL);
INSERT INTO admins VALUES ('host','Spielleitung');
CREATE TABLE question_pool (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
INSERT INTO question_pool VALUES (1,'Zentraler Fragenpool');
CREATE TABLE categories (name TEXT PRIMARY KEY);
CREATE TABLE questions (
 id TEXT PRIMARY KEY, pool_id INTEGER NOT NULL DEFAULT 1 REFERENCES question_pool(id),
 text TEXT NOT NULL, category TEXT NOT NULL REFERENCES categories(name), difficulty INTEGER NOT NULL CHECK(difficulty BETWEEN 1 AND 4),
 points INTEGER NOT NULL CHECK(points BETWEEN 1 AND 10000), explanation TEXT NOT NULL DEFAULT '',
 correct INTEGER NOT NULL CHECK(correct BETWEEN 0 AND 3), archived INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX questions_category ON questions(category,difficulty,points);
CREATE TABLE answer_options (question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
 position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 3), text TEXT NOT NULL, PRIMARY KEY(question_id,position));
CREATE TABLE quizzes (id TEXT PRIMARY KEY, title TEXT NOT NULL, settings TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0);
CREATE TABLE quiz_questions (quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
 position INTEGER NOT NULL, question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
 PRIMARY KEY(quiz_id,position), UNIQUE(quiz_id,question_id));
CREATE INDEX quiz_questions_question ON quiz_questions(question_id);
CREATE TABLE game_rooms (code TEXT PRIMARY KEY, quiz_id TEXT REFERENCES quizzes(id) ON DELETE SET NULL,
 title TEXT NOT NULL, deck TEXT NOT NULL, settings TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX game_rooms_date ON game_rooms(created_at DESC);
CREATE TABLE game_state (room TEXT PRIMARY KEY REFERENCES game_rooms(code), data TEXT NOT NULL);
CREATE TABLE players (id TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES game_rooms(code), name TEXT NOT NULL, spectator INTEGER NOT NULL);
CREATE TABLE teams (id TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES game_rooms(code), name TEXT NOT NULL, color TEXT NOT NULL, emoji TEXT NOT NULL);
CREATE TABLE team_members (player_id TEXT PRIMARY KEY REFERENCES players(id), team_id TEXT NOT NULL REFERENCES teams(id));
CREATE TABLE answers (run TEXT NOT NULL, round INTEGER NOT NULL, actor TEXT NOT NULL, player_id TEXT NOT NULL REFERENCES players(id),
 choice INTEGER NOT NULL, answered_at INTEGER NOT NULL, PRIMARY KEY(run,round,actor));
CREATE TABLE jokers (run TEXT NOT NULL, actor TEXT NOT NULL, type TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('verfügbar','aktiv','verwendet')), PRIMARY KEY(run,actor,type));
CREATE TABLE joker_events (id TEXT PRIMARY KEY,run TEXT NOT NULL,round INTEGER NOT NULL,actor TEXT NOT NULL,type TEXT NOT NULL,action TEXT NOT NULL,at INTEGER NOT NULL);
CREATE INDEX joker_run ON joker_events(run,at);
CREATE TABLE score_events (id TEXT PRIMARY KEY,run TEXT NOT NULL,round INTEGER NOT NULL,actor TEXT NOT NULL,delta INTEGER NOT NULL,reason TEXT NOT NULL,admin TEXT NOT NULL REFERENCES admins(id),at INTEGER NOT NULL);
CREATE INDEX score_run ON score_events(run,at);
CREATE TABLE game_results (run TEXT PRIMARY KEY,room TEXT NOT NULL REFERENCES game_rooms(code),title TEXT NOT NULL,ended_at INTEGER NOT NULL,standings TEXT NOT NULL,deck TEXT NOT NULL);
CREATE INDEX results_room ON game_results(room,ended_at DESC);
CREATE TABLE commands (room TEXT NOT NULL,run TEXT NOT NULL,id TEXT NOT NULL,PRIMARY KEY(room,run,id));
