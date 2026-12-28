import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { Db } from './db.js';
import { DIST_DIR, SESSION_COOKIE, SESSION_TTL_MS } from './config.js';
import {
  attachUser,
  createSession,
  destroySession,
  parseCookies,
  requireAuth,
  verifyPassword,
  type AuthUser
} from './auth.js';

export interface MemberDto {
  id: string;
  name: string;
  part: string;
  rangeLow: number;
  rangeHigh: number;
}

export interface ScheduleDto {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  section: string | null;
  songId: string | null;
}

const PARTS = ['S', 'A', 'T', 'B'];

function textParam(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  const lines = [header.join(',')];
  for (const row of rows) lines.push(row.map(csvEscape).join(','));
  return lines.join('\n') + '\n';
}

export function queryMembers(db: Db, partRaw: string, q: string): MemberDto[] {
  const part = partRaw.toUpperCase();
  const where: string[] = [];
  const params: string[] = [];
  if (PARTS.includes(part)) {
    where.push('part = ?');
    params.push(part);
  }
  if (q) {
    where.push('name LIKE ?');
    params.push(`%${q}%`);
  }
  const sql =
    'SELECT id, name, part, range_low AS rangeLow, range_high AS rangeHigh FROM members' +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') +
    ' ORDER BY id';
  return db.prepare(sql).all(...params) as unknown as MemberDto[];
}

export function querySchedule(db: Db, sectionRaw: string, from: string, to: string): ScheduleDto[] {
  const section = sectionRaw.toUpperCase();
  const where: string[] = [];
  const params: string[] = [];
  if (PARTS.includes(section)) {
    where.push('(section IS NULL OR section = ?)');
    params.push(section);
  }
  if (from) {
    where.push('starts_at >= ?');
    params.push(from);
  }
  if (to) {
    where.push('starts_at <= ?');
    params.push(to);
  }
  const sql =
    'SELECT id, title, starts_at AS startsAt, ends_at AS endsAt, location, section, song_id AS songId FROM rehearsals' +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') +
    ' ORDER BY starts_at, id';
  return db.prepare(sql).all(...params) as unknown as ScheduleDto[];
}

interface UserLoginRow {
  id: string;
  username: string;
  displayName: string;
  role: AuthUser['role'];
  section: string | null;
  memberId: string | null;
  passwordHash: string;
}

export function createApp(db: Db): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use(attachUser(db));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'wuan-choir' });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { username?: unknown; password?: unknown };
    if (typeof body.username !== 'string' || typeof body.password !== 'string') {
      res.status(400).json({ error: { code: 'invalid_body', message: '需要用户名与密码' } });
      return;
    }
    const row = db
      .prepare(
        'SELECT id, username, display_name AS displayName, role, section, member_id AS memberId, password_hash AS passwordHash ' +
          'FROM users WHERE username = ?'
      )
      .get(body.username) as unknown as UserLoginRow | undefined;
    if (!row || !verifyPassword(body.password, row.passwordHash, row.username)) {
      res.status(401).json({ error: { code: 'invalid_credentials', message: '用户名或密码不正确' } });
      return;
    }
    const session = createSession(db, row.id);
    const maxAge = Math.floor(SESSION_TTL_MS / 1000);
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE}=${session.token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`
    );
    res.json({
      user: {
        id: row.id,
        username: row.username,
        displayName: row.displayName,
        role: row.role,
        section: row.section,
        memberId: row.memberId
      }
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) destroySession(db, token);
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (_req: Request, res: Response) => {
    res.json({ user: res.locals.user });
  });

  app.get('/api/members', requireAuth, (req: Request, res: Response) => {
    const part = textParam(req.query.part).toUpperCase();
    const q = textParam(req.query.q);
    const members = queryMembers(db, part, q);
    res.json({ members, total: members.length, filters: { part: part || null, q: q || null } });
  });

  app.get('/api/schedule', requireAuth, (req: Request, res: Response) => {
    const section = textParam(req.query.section).toUpperCase();
    const from = textParam(req.query.from);
    const to = textParam(req.query.to);
    const rehearsals = querySchedule(db, section, from, to);
    res.json({
      rehearsals,
      total: rehearsals.length,
      filters: { section: section || null, from: from || null, to: to || null }
    });
  });

  app.get('/api/export/members.csv', requireAuth, (req: Request, res: Response) => {
    const part = textParam(req.query.part).toUpperCase();
    const q = textParam(req.query.q);
    const members = queryMembers(db, part, q);
    const csv = toCsv(
      ['id', 'name', 'part', 'rangeLow', 'rangeHigh'],
      members.map((m) => [m.id, m.name, m.part, m.rangeLow, m.rangeHigh])
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="members.csv"');
    res.send(csv);
  });

  app.get('/api/export/schedule.csv', requireAuth, (req: Request, res: Response) => {
    const section = textParam(req.query.section).toUpperCase();
    const from = textParam(req.query.from);
    const to = textParam(req.query.to);
    const rehearsals = querySchedule(db, section, from, to);
    const csv = toCsv(
      ['id', 'title', 'startsAt', 'endsAt', 'location', 'section', 'songId'],
      rehearsals.map((r) => [r.id, r.title, r.startsAt, r.endsAt, r.location, r.section, r.songId])
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="schedule.csv"');
    res.send(csv);
  });

  // 生产/页面测试模式：存在前端构建产物时由同一 Express 托管 SPA。
  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method === 'GET' && !req.path.startsWith('/api')) {
        res.sendFile(path.join(DIST_DIR, 'index.html'));
        return;
      }
      next();
    });
  }

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: { code: 'not_found', message: '接口不存在' } });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const known = err as { type?: string; status?: number } | null;
    if (known && (known.type === 'entity.parse.failed' || known.status === 400)) {
      res.status(400).json({ error: { code: 'invalid_json', message: '请求体不合法' } });
      return;
    }
    console.error('[wuan-choir] unexpected error', err);
    res.status(500).json({ error: { code: 'internal_error', message: '服务内部错误' } });
  });

  return app;
}
