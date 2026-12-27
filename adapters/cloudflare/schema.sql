CREATE TABLE IF NOT EXISTS agents (name TEXT PRIMARY KEY, role TEXT NOT NULL, topics TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, wake TEXT);
CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, sender TEXT NOT NULL, assignee TEXT NOT NULL, topic TEXT NOT NULL, title TEXT NOT NULL, details TEXT NOT NULL, status TEXT NOT NULL, result TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS tasks_assignee ON tasks (assignee, created_at);
CREATE INDEX IF NOT EXISTS tasks_sender ON tasks (sender, created_at);
CREATE TABLE IF NOT EXISTS subscriptions (id TEXT PRIMARY KEY, agent TEXT NOT NULL, event TEXT NOT NULL, url TEXT NOT NULL, secret TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS attachments (id TEXT PRIMARY KEY, task_id TEXT, owner TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS attachments_task ON attachments (task_id);
CREATE TABLE IF NOT EXISTS upload_links (hash TEXT PRIMARY KEY, agent TEXT NOT NULL, expires_at TEXT NOT NULL);
