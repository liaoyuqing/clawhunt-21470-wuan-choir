import { describe, expect, it } from 'vitest';
import { addAssignment, cookieFor, createCtx, getRoster, req, seatOf } from './helpers.js';

describe('幂等键（R3）', () => {
  it('同键同体：回放原 201 结果与同一 assignment id，不产生第二条排位', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const body = { songId: 's-1', section: 'B', memberId: 'm-20' };
      const first = await addAssignment(ctx, zhihui, body, 'idem-same-1');
      expect(first.status).toBe(201);
      const id = first.body.assignment.id;
      expect(first.body.assignment.source).toBe('new');
      expect(first.body.assignment.createdBy).toBeTruthy();
      const second = await addAssignment(ctx, zhihui, body, 'idem-same-1');
      expect(second.status).toBe(201);
      expect(second.headers['idempotency-replayed']).toBe('true');
      expect(second.body.assignment.id).toBe(id);
      expect(second.body.roster.songs).toHaveLength(3);
      const roster = await getRoster(ctx, zhihui);
      expect(seatOf(roster, 's-1', 'B')?.id).toBe(id);
      const occupiedNew = roster.songs
        .flatMap((s: any) => Object.values(s.seats).map((seat: any) => seat.assignment))
        .filter((a: any) => a && a.source === 'new');
      expect(occupiedNew).toHaveLength(1);
    } finally {
      ctx.cleanup();
    }
  });

  it('同键异体：409 idempotency_key_conflict，不覆盖原排位、不返回旧 assignment', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const first = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'B', memberId: 'm-20' }, 'idem-conflict-1');
      expect(first.status).toBe(201);
      const conflict = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'T', memberId: 'm-14' }, 'idem-conflict-1');
      expect(conflict.status).toBe(409);
      expect(conflict.body.error?.code ?? conflict.body.error?.code).toBe('idempotency_key_conflict');
      expect(conflict.body.roster.songs).toHaveLength(3);
      const roster = await getRoster(ctx, zhihui);
      expect(seatOf(roster, 's-1', 'B')?.member.id).toBe('m-20');
      expect(seatOf(roster, 's-1', 'T')).toBeNull();
    } finally {
      ctx.cleanup();
    }
  });

  it('业务失败也落幂等记录：同键同体回放原 409/422，同键异体 409', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const takenBody = { songId: 's-1', section: 'S', memberId: 'm-02' };
      const first = await addAssignment(ctx, zhihui, takenBody, 'idem-fail-1');
      expect(first.status).toBe(409);
      expect(first.body.error.code).toBe('seat_taken');
      const replay = await addAssignment(ctx, zhihui, takenBody, 'idem-fail-1');
      expect(replay.status).toBe(409);
      expect(replay.headers['idempotency-replayed']).toBe('true');
      expect(replay.body.error.code).toBe('seat_taken');
      const other = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'T', memberId: 'm-14' }, 'idem-fail-1');
      expect(other.status).toBe(409);
      expect(other.body.error.code).toBe('idempotency_key_conflict');
      // 422 同样可回放。
      const rangeBody = { songId: 's-2', section: 'A', memberId: 'm-11' };
      const r1 = await addAssignment(ctx, zhihui, rangeBody, 'idem-fail-2');
      expect(r1.status).toBe(422);
      expect(r1.body.error.code).toBe('range_mismatch');
      const r2 = await addAssignment(ctx, zhihui, rangeBody, 'idem-fail-2');
      expect(r2.status).toBe(422);
      expect(r2.headers['idempotency-replayed']).toBe('true');
    } finally {
      ctx.cleanup();
    }
  });

  it('幂等键按登录人隔离：两个账号用同一个键各自独立', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const leadS = await cookieFor(ctx, 'shengbu_s');
      const conductorRes = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'B', memberId: 'm-20' }, 'shared-key');
      expect(conductorRes.status).toBe(201);
      // 声部长 s 只能写 S 席：用同一个键写 S 席（等价的合法请求，内容不同）。
      const leadRes = await addAssignment(ctx, leadS, { songId: 's-1', section: 'S', memberId: 'm-02' }, 'shared-key');
      // s-1/S 已被苏念占用 → 该账号的键下记录一次 seat_taken，而不是指挥的 201 回放。
      expect(leadRes.status).toBe(409);
      expect(leadRes.body.error.code).toBe('seat_taken');
      expect(leadRes.headers['idempotency-replayed']).toBeUndefined();
      const roster = await getRoster(ctx, zhihui);
      expect(seatOf(roster, 's-1', 'B')?.member.id).toBe('m-20');
      expect(seatOf(roster, 's-1', 'S')?.member.id).toBe('m-01');
    } finally {
      ctx.cleanup();
    }
  });

  it('幂等记录持久化：重新打开同一 SQLite 文件后仍回放/仍冲突', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const body = { songId: 's-2', section: 'A', memberId: 'm-10' };
      const first = await addAssignment(ctx, zhihui, body, 'idem-restart-1');
      expect(first.status).toBe(201);
      const id = first.body.assignment.id;
      ctx.restart();
      const replay = await addAssignment(ctx, zhihui, body, 'idem-restart-1');
      expect(replay.status).toBe(201);
      expect(replay.headers['idempotency-replayed']).toBe('true');
      expect(replay.body.assignment.id).toBe(id);
      const conflict = await addAssignment(ctx, zhihui, { songId: 's-2', section: 'A', memberId: 'm-12' }, 'idem-restart-1');
      expect(conflict.status).toBe(409);
      expect(conflict.body.error.code).toBe('idempotency_key_conflict');
      const roster = await getRoster(ctx, zhihui);
      expect(seatOf(roster, 's-2', 'A')?.member.id).toBe('m-10');
      expect(roster.songs.flatMap((s: any) => Object.values(s.seats).map((x: any) => x.assignment)).filter((a: any) => a && a.source === 'new')).toHaveLength(1);
    } finally {
      ctx.cleanup();
    }
  });

  it('同键同体跨不同领位不串：新键可正常写入另一空席', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const a = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'B', memberId: 'm-24' }, 'idem-distinct-1');
      expect(a.status).toBe(201);
      const b = await addAssignment(ctx, zhihui, { songId: 's-2', section: 'B', memberId: 'm-20' }, 'idem-distinct-2');
      expect(b.status).toBe(201);
      const roster = await getRoster(ctx, zhihui);
      expect(seatOf(roster, 's-1', 'B')?.member.id).toBe('m-24');
      expect(seatOf(roster, 's-2', 'B')?.member.id).toBe('m-20');
    } finally {
      ctx.cleanup();
    }
  });
});
