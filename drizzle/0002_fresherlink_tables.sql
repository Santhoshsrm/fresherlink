DROP TABLE IF EXISTS entries;
--> statement-breakpoint
DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, pass_hash TEXT NOT NULL, salt TEXT NOT NULL, headline TEXT NOT NULL DEFAULT '', college TEXT NOT NULL DEFAULT '', degree TEXT NOT NULL DEFAULT '', grad_year INTEGER NOT NULL DEFAULT 2026, city TEXT NOT NULL DEFAULT '', skills TEXT NOT NULL DEFAULT '', about TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'final_year', exp_years INTEGER NOT NULL DEFAULT 0, open_to_work INTEGER NOT NULL DEFAULT 1, github TEXT NOT NULL DEFAULT '', portfolio TEXT NOT NULL DEFAULT '', resume_url TEXT NOT NULL DEFAULT '', checklist TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, token TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'post', body TEXT NOT NULL, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE comments (id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL, user_id INTEGER NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE likes (id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL, user_id INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE connections (id INTEGER PRIMARY KEY AUTOINCREMENT, requester_id INTEGER NOT NULL, addressee_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, poster_id INTEGER NOT NULL, title TEXT NOT NULL, company TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'job', city TEXT NOT NULL DEFAULT '', work_mode TEXT NOT NULL DEFAULT 'On-site', salary TEXT NOT NULL DEFAULT '', skills TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', apply_url TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE applications (id INTEGER PRIMARY KEY AUTOINCREMENT, job_id INTEGER NOT NULL, user_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'applied', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE saved_jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, job_id INTEGER NOT NULL, user_id INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id INTEGER NOT NULL, receiver_id INTEGER NOT NULL, body TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, text TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'info', read INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE endorsements (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, endorser_id INTEGER NOT NULL, skill TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE projects (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
