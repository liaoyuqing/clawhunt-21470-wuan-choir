import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { vi } from 'vitest';
import request, { type Test } from 'supertest';
import type { Express } from 'express';
import { ensureSchema, openDatabase, type Db } from '../server/db.js';
import { createApp } from '../server/app.js';
import { seedDatabase } from '../seed/seed.js';
import { DEMO_PASSWORD } from '../seed/data.js';

// 每个用例都会建真实 SQLite 文件并做多次 scrypt 登录；放宽单测超时，避免机器抖动误报。
vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

export const DEMO_PASS = DEMO_PASSWORD;

export interface Ctx {
  db: Db;
  app: Express;
  dir: string;
  dbFile: string;
  restart: () => void;
  cleanup: () => void;
}

function openApp(dbFile: string, seed: boolean): { db: Db; app: Express } {
  const db = openDatabase(dbFile);
  ensureSchema(db);
  if (seed) seedDatabase(db);
  return { db, app: createApp(db) };
}

export function createCtx(): Ctx {
  const dir = mkdtempSync(path.join(tmpdir(), 'wuan-verify-'));
  const dbFile = path.join(dir, 'verify.db');
  let opened = openApp(dbFile, true);
  const ctx: Ctx = {
    db: opened.db,
    app: opened.app,
    dir,
    dbFile,
    restart() {
      opened.db.close();
      opened = openApp(dbFile, false);
      ctx.db = opened.db;
      ctx.app = opened.app;
    },
    cleanup() {
      try {
        opened.db.close();
      } catch {
        // 已关闭
      }
      rmSync(dir, { recursive: true, force: true });
    }
  };
  return ctx;
}

export async function cookieFor(ctx: Ctx, username: string): Promise<string> {
  const pass = DEMO_PASS;
  const res = await request(ctx.app).post('/api/auth/login').send({ username, password: pass });
  if (res.status !== 200) throw new Error(`登录失败 ${username}: HTTP ${res.status}`);
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const found = (raw ?? []).map((c) => c.split(';')[0]).find((c) => c.startsWith('wuan_session='));
  if (!found) throw new Error(`登录响应没有会话 Cookie: ${username}`);
  return found;
}

export function req(ctx: Ctx, cookie?: string) {
  const base = request(ctx.app);
  function withCookie(t: Test): Test {
    return cookie ? t.set('Cookie', cookie) : t;
  }
  return {
    get: (url: string): Test => withCookie(base.get(url)),
    post: (url: string, body?: unknown): Test => withCookie(base.post(url).send((body ?? {}) as object)),
    del: (url: string): Test => withCookie(base.delete(url))
  };
}

export function addAssignment(
  ctx: Ctx,
  cookie: string,
  body: { songId: string; section: string; memberId: string },
  key: string
): Test {
  return request(ctx.app)
    .post('/api/concerts/c-1/assignments')
    .set('Cookie', cookie)
    .set('Idempotency-Key', key)
    .send(body);
}

export interface SeatAssignment {
  id: string;
  songId: string;
  section: string;
  member: { id: string; name: string; part: string; rangeLow: number; rangeHigh: number };
  source: string;
  createdAt: string;
  createdBy: string | null;
  warnings: string[];
}

export async function getRoster(ctx: Ctx, cookie: string): Promise<any> {
  const res = await request(ctx.app).get('/api/concerts/c-1/roster').set('Cookie', cookie);
  if (res.status !== 200) throw new Error(`名册请求失败: HTTP ${res.status}`);
  return res.body;
}

export function seatOf(roster: any, songId: string, section: string): SeatAssignment | null {
  const song = roster.songs.find((s: { id: string }) => s.id === songId);
  if (!song) return null;
  return song.seats[section]?.assignment ?? null;
}

export function warningCodes(roster: any): string[] {
  return (roster.warnings as Array<{ code: string; songId: string; section: string; memberId: string }>).map(
    (w) => `${w.code}@${w.songId}/${w.section}:${w.memberId}`
  );
}
