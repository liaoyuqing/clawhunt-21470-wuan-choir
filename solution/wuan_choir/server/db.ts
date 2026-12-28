import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DB_FILE } from './config.js';

// Node 22 的 node:sqlite 尚未进入 Vite 的内置模块名单；通过 createRequire 加载，
// 让 tsx、Vitest 与服务端运行时都能拿到同一个原生模块。
const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

export type Db = InstanceType<typeof DatabaseSync>;

const BASE_SCHEMA = `
CREATE TABLE IF NOT EXISTS section_ranges (
  part TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  low INTEGER NOT NULL,
  high INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  part TEXT NOT NULL,
  range_low INTEGER NOT NULL,
  range_high INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS concerts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  venue TEXT NOT NULL,
  starts_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS songs (
  id TEXT PRIMARY KEY,
  concert_id TEXT NOT NULL REFERENCES concerts(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  order_no INTEGER NOT NULL,
  call_start TEXT NOT NULL,
  call_end TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rehearsals (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  location TEXT NOT NULL,
  section TEXT,
  song_id TEXT
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL,
  section TEXT,
  member_id TEXT,
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS assignments (
  id TEXT PRIMARY KEY,
  song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  section TEXT NOT NULL CHECK (section IN ('S','A','T','B')),
  member_id TEXT NOT NULL REFERENCES members(id),
  source TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL,
  created_by TEXT,
  UNIQUE (song_id, section),
  UNIQUE (song_id, member_id)
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  song_id TEXT,
  section TEXT,
  member_id TEXT,
  member_name TEXT,
  actor_id TEXT,
  actor_name TEXT,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS idempotency_keys (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  response_body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);
`;

export function openDatabase(file: string = DB_FILE): Db {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  return db;
}

export function ensureSchema(db: Db): void {
  db.exec(BASE_SCHEMA);
}

export function dropSchema(db: Db): void {
  db.exec(`
    DROP TABLE IF EXISTS idempotency_keys;
    DROP TABLE IF EXISTS audit_logs;
    DROP TABLE IF EXISTS assignments;
    DROP TABLE IF EXISTS sessions;
    DROP TABLE IF EXISTS users;
    DROP TABLE IF EXISTS rehearsals;
    DROP TABLE IF EXISTS songs;
    DROP TABLE IF EXISTS concerts;
    DROP TABLE IF EXISTS members;
    DROP TABLE IF EXISTS section_ranges;
  `);
}