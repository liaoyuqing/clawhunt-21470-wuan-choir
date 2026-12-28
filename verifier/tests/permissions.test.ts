import { describe, expect, it } from 'vitest';
import { addAssignment, cookieFor, createCtx, getRoster, req, seatOf } from './helpers.js';

describe('权限与角色（R1 + R3）', () => {
  it('未登录写接口全部 401（带键也不放行）', async () => {
    const ctx = createCtx();
    try {
      const anon = req(ctx);
      const add = await anon.post('/api/concerts/c-1/assignments', { songId: 's-1', section: 'T', memberId: 'm-14' }).set('Idempotency-Key', 'anon-1');
      expect(add.status).toBe(401);
      expect(add.body.error.code).toBe('unauthenticated');
      const del = await anon.del('/api/concerts/c-1/assignments/legacy-01');
      expect(del.status).toBe(401);
      const audit = await anon.get('/api/concerts/c-1/audit');
      expect(audit.status).toBe(401);
    } finally {
      ctx.cleanup();
    }
  });

  it('团员只读：读名册/候选/导出 200，POST 与 DELETE 均 403 forbidden_role', async () => {
    const ctx = createCtx();
    try {
      const tuan = await cookieFor(ctx, 'tuan_su');
      expect((await req(ctx, tuan).get('/api/concerts/c-1/roster')).status).toBe(200);
      expect((await req(ctx, tuan).get('/api/concerts/c-1/roster/candidates?songId=s-1&section=T')).status).toBe(200);
      expect((await req(ctx, tuan).get('/api/concerts/c-1/roster/export')).status).toBe(200);
      const add = await addAssignment(ctx, tuan, { songId: 's-1', section: 'T', memberId: 'm-14' }, 'member-1');
      expect(add.status).toBe(403);
      expect(add.body.error.code).toBe('forbidden_role');
      const del = await req(ctx, tuan).del('/api/concerts/c-1/assignments/legacy-01');
      expect(del.status).toBe(403);
      expect(del.body.error.code).toBe('forbidden_role');
      const roster = await getRoster(ctx, tuan);
      expect(seatOf(roster, 's-1', 'T')).toBeNull();
      expect(seatOf(roster, 's-1', 'S')?.id).toBe('legacy-01');
    } finally {
      ctx.cleanup();
    }
  });

  it('声部长只能改本声部：他部 POST/DELETE 403 forbidden_section，本声部可写', async () => {
    const ctx = createCtx();
    try {
      const leadS = await cookieFor(ctx, 'shengbu_s');
      const otherAdd = await addAssignment(ctx, leadS, { songId: 's-2', section: 'A', memberId: 'm-10' }, 'lead-other-1');
      expect(otherAdd.status).toBe(403);
      expect(otherAdd.body.error.code).toBe('forbidden_section');
      const otherDel = await req(ctx, leadS).del('/api/concerts/c-1/assignments/legacy-04');
      expect(otherDel.status).toBe(403);
      expect(otherDel.body.error.code).toBe('forbidden_section');
      // 本声部 S：移除苏念的 s-1/S（旧排位）并给 s-2/S 换人。
      const ownDel = await req(ctx, leadS).del('/api/concerts/c-1/assignments/legacy-01');
      expect(ownDel.status).toBe(200);
      const ownAdd = await addAssignment(ctx, leadS, { songId: 's-1', section: 'S', memberId: 'm-03' }, 'lead-own-1');
      expect(ownAdd.status).toBe(201);
      const roster = await getRoster(ctx, leadS);
      expect(seatOf(roster, 's-1', 'S')?.member.id).toBe('m-03');
      expect(seatOf(roster, 's-2', 'A')).toBeNull();
      expect(seatOf(roster, 's-2', 'T')?.id).toBe('legacy-04');
    } finally {
      ctx.cleanup();
    }
  });

  it('审计仅指挥可读：声部长与团员 403 forbidden_role，指挥 200', async () => {
    const ctx = createCtx();
    try {
      for (const username of ['shengbu_s', 'shengbu_b', 'tuan_su', 'tuan_jiang']) {
        const cookie = await cookieFor(ctx, username);
        const res = await req(ctx, cookie).get('/api/concerts/c-1/audit');
        expect(res.status, username).toBe(403);
        expect(res.body.error.code, username).toBe('forbidden_role');
      }
      const zhihui = await cookieFor(ctx, 'zhihui');
      const ok = await req(ctx, zhihui).get('/api/concerts/c-1/audit');
      expect(ok.status).toBe(200);
      expect(Array.isArray(ok.body.entries)).toBe(true);
    } finally {
      ctx.cleanup();
    }
  });

  it('越权请求不落排位、不写幂等记录：同键换合法声部后可用', async () => {
    const ctx = createCtx();
    try {
      const leadA = await cookieFor(ctx, 'shengbu_a');
      const forbidden = await addAssignment(ctx, leadA, { songId: 's-1', section: 'T', memberId: 'm-14' }, 'lead-key-reuse');
      expect(forbidden.status).toBe(403);
      expect(forbidden.body.error.code).toBe('forbidden_section');
      // 403 不写幂等记录：同一个键改发本声部 A 的合法请求应被当作新请求处理。
      const allowed = await addAssignment(ctx, leadA, { songId: 's-1', section: 'A', memberId: 'm-10' }, 'lead-key-reuse');
      expect(allowed.status).toBe(409);
      expect(allowed.body.error.code).toBe('seat_taken');
      const roster = await getRoster(ctx, leadA);
      expect(seatOf(roster, 's-1', 'T')).toBeNull();
    } finally {
      ctx.cleanup();
    }
  });
});
