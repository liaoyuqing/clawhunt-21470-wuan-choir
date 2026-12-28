import crypto from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Db } from './db.js';
import { SESSION_COOKIE, SESSION_TTL_MS } from './config.js';

export type Role = 'conductor' | 'section_lead' | 'member';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  section: string | null;
  memberId: string | null;
}

export function hashPassword(password: string, username: string): string {
  const derived = crypto.scryptSync(password, `wuan-choir:${username}`, 32, { N: 4096, r: 8, p: 1 }).toString('hex');
  return `scrypt:${derived}`;
}

export function verifyPassword(password: string, stored: string, username: string): boolean {
  const expected = hashPassword(password, username);
  const a = Buffer.from(stored, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

export function createSession(db: Db, userId: string): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expiresAt);
  return { token, expiresAt };
}

export function destroySession(db: Db, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

interface SessionUserRow {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  section: string | null;
  memberId: string | null;
  expiresAt: string;
}

export function getSessionUser(db: Db, req: Request): AuthUser | null {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) return null;
  const row = db
    .prepare(
      'SELECT u.id AS id, u.username AS username, u.display_name AS displayName, u.role AS role, ' +
        'u.section AS section, u.member_id AS memberId, s.expires_at AS expiresAt ' +
        'FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?'
    )
    .get(token) as unknown as SessionUserRow | undefined;
  if (!row) return null;
  if (row.expiresAt <= new Date().toISOString()) {
    destroySession(db, token);
    return null;
  }
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    role: row.role,
    section: row.section,
    memberId: row.memberId
  };
}

export function attachUser(db: Db): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = getSessionUser(db, req);
    if (user) res.locals.user = user;
    next();
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!res.locals.user) {
    res.status(401).json({ error: { code: 'unauthenticated', message: '请先登录' } });
    return;
  }
  next();
}
