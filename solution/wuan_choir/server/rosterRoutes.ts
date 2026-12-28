import crypto from 'node:crypto';
import type express from 'express';
import type { Response } from 'express';
import type { Db } from './db.js';
import { requireAuth, type AuthUser } from './auth.js';
import {
  SECTION_CODES,
  RosterHttpError,
  buildCandidates,
  buildRoster,
  findIdempotencyRecord,
  hashAssignmentRequest,
  insertAuditLog,
  insertIdempotencyRecord,
  isSectionCode,
  loadAuditEntries,
  loadConcerts,
  loadMembers,
  loadSongs,
  rangeCovers,
  rangeMismatchMessage,
  rosterCsv,
  timeRangesOverlap,
  loadConcert,
  type SectionCode
} from './roster.js';

interface BusinessFailure {
  status: number;
  code: string;
  message: string;
}

function sendError(res: Response, status: number, code: string, message: string, extra?: Record<string, unknown>): void {
  res.status(status).json({ error: { code, message }, ...(extra ?? {}) });
}

function isUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /UNIQUE constraint failed/i.test(message);
}

/** 事务内重查：席位、同曲目重复、音域、人数与时间（旧数据同样参与占用计数）。 */
function checkAssignable(
  db: Db,
  concertId: string,
  songId: string,
  section: SectionCode,
  memberId: string
): BusinessFailure | null {
  const concert = loadConcert(db, concertId);
  if (!concert) return { status: 404, code: 'concert_not_found', message: '音乐会不存在' };
  const songs = loadSongs(db, concertId);
  const song = songs.find((s) => s.id === songId);
  if (!song) return { status: 404, code: 'song_not_found', message: '曲目不存在或不属于该音乐会' };
  const member = loadMembers(db).find((m) => m.id === memberId);
  if (!member) return { status: 404, code: 'member_not_found', message: '团员不存在' };

  const seat = db.prepare('SELECT id FROM assignments WHERE song_id = ? AND section = ?').get(songId, section);
  if (seat) return { status: 409, code: 'seat_taken', message: '该重唱席已有人，请刷新名册后重试' };

  const sameSong = db.prepare('SELECT id FROM assignments WHERE song_id = ? AND member_id = ?').get(songId, memberId);
  if (sameSong) return { status: 409, code: 'already_assigned', message: '该团员已在本曲目占有一个席位' };

  const ranges = db.prepare('SELECT low, high, label FROM section_ranges WHERE part = ?').get(section) as unknown as
    | { low: number; high: number; label: string }
    | undefined;
  if (!ranges || !rangeCovers(member, ranges)) {
    const label = ranges?.label ?? section;
    const low = ranges?.low ?? 0;
    const high = ranges?.high ?? 0;
    return { status: 422, code: 'range_mismatch', message: rangeMismatchMessage(member, section, { label, low, high }) };
  }

  const ownSongRows = db
    .prepare(
      'SELECT DISTINCT a.song_id AS songId FROM assignments a JOIN songs s ON s.id = a.song_id ' +
        'WHERE s.concert_id = ? AND a.member_id = ?'
    )
    .all(concertId, memberId) as unknown as Array<{ songId: string }>;
  const otherSongIds = ownSongRows.map((r) => r.songId).filter((id) => id !== songId);
  if (otherSongIds.length >= 2) {
    return {
      status: 409,
      code: 'over_two',
      message: `该团员本场已排 ${otherSongIds.length} 首，再加本曲目将超过每人 2 首上限`
    };
  }

  const songById = new Map(songs.map((s) => [s.id, s]));
  for (const otherId of otherSongIds) {
    const other = songById.get(otherId);
    if (!other) continue;
    if (timeRangesOverlap(song.callStart, song.callEnd, other.callStart, other.callEnd)) {
      return {
        status: 409,
        code: 'time_overlap',
        message: `与已排曲目《${other.title}》的排练时间重叠`
      };
    }
  }
  return null;
}

export function registerRosterRoutes(app: express.Express, db: Db): void {
  app.get('/api/concerts', requireAuth, (_req, res) => {
    res.json({ concerts: loadConcerts(db) });
  });

  app.get('/api/concerts/:id/roster', requireAuth, (req, res) => {
    const roster = buildRoster(db, req.params.id);
    if (!roster) {
      sendError(res, 404, 'concert_not_found', '音乐会不存在');
      return;
    }
    res.json(roster);
  });

  app.get('/api/concerts/:id/roster/candidates', requireAuth, (req, res) => {
    const songId = typeof req.query.songId === 'string' ? req.query.songId : '';
    const sectionRaw = typeof req.query.section === 'string' ? req.query.section : '';
    if (!isSectionCode(sectionRaw)) {
      sendError(res, 400, 'invalid_section', 'section 必须是 S、A、T、B 之一');
      return;
    }
    if (!songId) {
      sendError(res, 404, 'song_not_found', '曲目不存在或不属于该音乐会');
      return;
    }
    try {
      res.json(buildCandidates(db, req.params.id, songId, sectionRaw));
    } catch (error) {
      if (error instanceof RosterHttpError) {
        sendError(res, error.status, error.code, error.message);
        return;
      }
      throw error;
    }
  });

  app.get('/api/concerts/:id/roster/export', requireAuth, (req, res) => {
    const roster = buildRoster(db, req.params.id);
    if (!roster) {
      sendError(res, 404, 'concert_not_found', '音乐会不存在');
      return;
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="roster.csv"');
    res.send(rosterCsv(roster));
  });

  app.post('/api/concerts/:id/assignments', requireAuth, (req, res) => {
    const user = res.locals.user as AuthUser;
    const concertId = req.params.id;

    // 1) 角色：团员只读；指挥与声部长可写。
    if (user.role !== 'conductor' && user.role !== 'section_lead') {
      sendError(res, 403, 'forbidden_role', '当前角色不能修改重唱名册');
      return;
    }

    const headerValue = req.headers['idempotency-key'];
    const key = Array.isArray(headerValue) ? headerValue[0] : headerValue;
    if (typeof key !== 'string' || key.trim().length === 0 || key.length > 128) {
      sendError(res, 400, 'idempotency_key_required', '需要提供非空的 Idempotency-Key 请求头（不超过 128 个字符）');
      return;
    }

    const body = (req.body ?? {}) as { songId?: unknown; section?: unknown; memberId?: unknown };
    if (
      typeof body.songId !== 'string' ||
      typeof body.section !== 'string' ||
      typeof body.memberId !== 'string' ||
      !isSectionCode(body.section)
    ) {
      sendError(res, 400, 'invalid_body', '请求体需要 songId、section、memberId 三个字段，且 section 为 S/A/T/B');
      return;
    }
    const section = body.section;
    const songId = body.songId;
    const memberId = body.memberId;

    if (user.role === 'section_lead' && user.section !== section) {
      sendError(res, 403, 'forbidden_section', '声部长只能修改本声部的重唱席');
      return;
    }

    const requestHash = hashAssignmentRequest({ songId, section, memberId });
    let inTransaction = false;

    const replay = (record: { statusCode: number; responseBody: string }): void => {
      res.status(record.statusCode);
      res.setHeader('Idempotency-Replayed', 'true');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.send(record.responseBody);
    };

    const begin = (): void => {
      db.exec('BEGIN IMMEDIATE');
      inTransaction = true;
    };
    const commit = (): void => {
      db.exec('COMMIT');
      inTransaction = false;
    };
    const rollback = (): void => {
      if (inTransaction) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // 事务可能已被 SQLite 自动回滚。
        }
        inTransaction = false;
      }
    };

    try {
      begin();
      const existing = findIdempotencyRecord(db, user.id, key);
      if (existing) {
        commit();
        if (existing.requestHash !== requestHash) {
          const roster = buildRoster(db, concertId);
          sendError(res, 409, 'idempotency_key_conflict', '该 Idempotency-Key 已用于不同的请求内容', { roster });
          return;
        }
        replay(existing);
        return;
      }

      const failure = checkAssignable(db, concertId, songId, section, memberId);
      if (failure) {
        const payload: Record<string, unknown> = {
          error: { code: failure.code, message: failure.message }
        };
        if (failure.status === 409 || failure.status === 422) {
          payload.roster = buildRoster(db, concertId);
        }
        insertIdempotencyRecord(db, user.id, key, requestHash, failure.status, payload);
        commit();
        res.status(failure.status).json(payload);
        return;
      }

      const assignmentId = `as-${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      db.prepare(
        'INSERT INTO assignments (id, song_id, section, member_id, source, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(assignmentId, songId, section, memberId, 'new', now, user.id);

      const member = loadMembers(db).find((m) => m.id === memberId);
      const song = loadSongs(db, concertId).find((s) => s.id === songId);
      insertAuditLog(db, {
        action: 'add',
        songId,
        section,
        memberId,
        memberName: member?.name ?? null,
        actorId: user.id,
        actorName: user.displayName,
        detail: JSON.stringify({ assignmentId, source: 'new', songTitle: song?.title ?? null })
      });

      const roster = buildRoster(db, concertId);
      const assignment = roster?.songs.find((s) => s.id === songId)?.seats[section].assignment ?? null;
      const payload = { assignment, roster };
      insertIdempotencyRecord(db, user.id, key, requestHash, 201, payload);
      commit();
      res.status(201).json(payload);
      return;
    } catch (error) {
      rollback();
      if (isUniqueViolation(error)) {
        // 唯一约束兜底：并发下另一事务先提交，重新判因并返回带最新名册的 409。
        try {
          begin();
          const existing = findIdempotencyRecord(db, user.id, key);
          if (existing) {
            commit();
            if (existing.requestHash !== requestHash) {
              sendError(res, 409, 'idempotency_key_conflict', '该 Idempotency-Key 已用于不同的请求内容', {
                roster: buildRoster(db, concertId)
              });
              return;
            }
            replay(existing);
            return;
          }
          const failure = checkAssignable(db, concertId, songId, section, memberId) ?? {
            status: 409,
            code: 'seat_taken',
            message: '该重唱席已有人，请刷新名册后重试'
          };
          const payload = {
            error: { code: failure.code, message: failure.message },
            roster: buildRoster(db, concertId)
          };
          insertIdempotencyRecord(db, user.id, key, requestHash, failure.status, payload);
          commit();
          res.status(failure.status).json(payload);
          return;
        } catch (inner) {
          rollback();
          console.error('[wuan-choir] constraint fallback failed', inner);
        }
      }
      console.error('[wuan-choir] add assignment failed', error);
      sendError(res, 500, 'internal_error', '服务内部错误');
    }
  });

  app.delete('/api/concerts/:id/assignments/:assignmentId', requireAuth, (req, res) => {
    const user = res.locals.user as AuthUser;
    const concertId = req.params.id;
    const assignmentId = req.params.assignmentId;

    if (user.role !== 'conductor' && user.role !== 'section_lead') {
      sendError(res, 403, 'forbidden_role', '当前角色不能修改重唱名册');
      return;
    }

    let inTransaction = false;
    try {
      db.exec('BEGIN IMMEDIATE');
      inTransaction = true;
      const row = db
        .prepare(
          'SELECT a.id AS id, a.song_id AS songId, a.section AS section, a.member_id AS memberId, a.source AS source, ' +
            'm.name AS memberName FROM assignments a JOIN songs s ON s.id = a.song_id JOIN members m ON m.id = a.member_id ' +
            'WHERE a.id = ? AND s.concert_id = ?'
        )
        .get(assignmentId, concertId) as unknown as
        | { id: string; songId: string; section: SectionCode; memberId: string; source: string; memberName: string }
        | undefined;
      if (!row) {
        db.exec('COMMIT');
        inTransaction = false;
        sendError(res, 404, 'assignment_not_found', '排位不存在');
        return;
      }
      if (user.role === 'section_lead' && user.section !== row.section) {
        db.exec('COMMIT');
        inTransaction = false;
        sendError(res, 403, 'forbidden_section', '声部长只能移除本声部的排位');
        return;
      }
      // 旧口径排位与带 warning 的排位都可以显式移除，warning 不构成阻断。
      db.prepare('DELETE FROM assignments WHERE id = ?').run(row.id);
      insertAuditLog(db, {
        action: 'remove',
        songId: row.songId,
        section: row.section,
        memberId: row.memberId,
        memberName: row.memberName,
        actorId: user.id,
        actorName: user.displayName,
        detail: JSON.stringify({ assignmentId: row.id, source: row.source })
      });
      const roster = buildRoster(db, concertId);
      db.exec('COMMIT');
      inTransaction = false;
      res.json({
        removed: {
          id: row.id,
          songId: row.songId,
          section: row.section,
          memberId: row.memberId,
          source: row.source
        },
        roster
      });
      return;
    } catch (error) {
      if (inTransaction) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // 忽略回滚失败
        }
      }
      console.error('[wuan-choir] remove assignment failed', error);
      sendError(res, 500, 'internal_error', '服务内部错误');
    }
  });

  app.get('/api/concerts/:id/audit', requireAuth, (req, res) => {
    const user = res.locals.user as AuthUser;
    if (user.role !== 'conductor') {
      sendError(res, 403, 'forbidden_role', '只有指挥可以查看审计日志');
      return;
    }
    const concert = loadConcert(db, req.params.id);
    if (!concert) {
      sendError(res, 404, 'concert_not_found', '音乐会不存在');
      return;
    }
    res.json({ entries: loadAuditEntries(db, req.params.id) });
  });
}

export { SECTION_CODES };
