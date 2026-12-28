import { describe, expect, it } from 'vitest';
import { addAssignment, cookieFor, createCtx, getRoster, req, seatOf } from './helpers.js';

describe('显式移除、warning 非阻断与审计（R2 + R3）', () => {
  it('旧排位可显式移除（warning 不阻断），移除后席位空缺且 warning 重算', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      // legacy-06（闻野 s-3/B）无 warning；legacy-01（苏念 s-1/S）带 over_two + time_overlap；两者都必须可删。
      const del6 = await req(ctx, zhihui).del('/api/concerts/c-1/assignments/legacy-06');
      expect(del6.status).toBe(200);
      expect(del6.body.removed).toEqual({ id: 'legacy-06', songId: 's-3', section: 'B', memberId: 'm-19', source: 'legacy' });
      expect(seatOf(del6.body.roster, 's-3', 'B')).toBeNull();
      const del1 = await req(ctx, zhihui).del('/api/concerts/c-1/assignments/legacy-01');
      expect(del1.status).toBe(200);
      expect(del1.body.removed.memberId).toBe('m-01');
      // 苏念还剩 s-2、s-3 两首：over_two 消失，s-2 与 s-3 相交的 time_overlap 仍在。
      expect(seatOf(del1.body.roster, 's-1', 'S')).toBeNull();
      expect(seatOf(del1.body.roster, 's-2', 'S')?.warnings).toEqual(['time_overlap']);
      expect(seatOf(del1.body.roster, 's-3', 'S')?.warnings).toEqual(['time_overlap']);
      const ranges = del1.body.roster.warnings.filter((w: any) => w.code === 'range_mismatch');
      expect(ranges).toHaveLength(1);
      // 温以宁的 range_mismatch 也可删。
      const del2 = await req(ctx, zhihui).del('/api/concerts/c-1/assignments/legacy-02');
      expect(del2.status).toBe(200);
      expect(del2.body.roster.warnings.filter((w: any) => w.code === 'range_mismatch')).toHaveLength(0);
      expect(seatOf(del2.body.roster, 's-1', 'A')).toBeNull();
      const roster = await getRoster(ctx, zhihui);
      const remaining = roster.songs.flatMap((s: any) => Object.values(s.seats).map((x: any) => x.assignment)).filter(Boolean);
      expect(remaining).toHaveLength(3);
      expect(remaining.every((a: any) => a.source === 'legacy')).toBe(true);
    } finally {
      ctx.cleanup();
    }
  });

  it('更换须显式移除再新增：旧席移除后可合法换人，新席 source=new 无 warning', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      await req(ctx, zhihui).del('/api/concerts/c-1/assignments/legacy-02').expect(200);
      const res = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'A', memberId: 'm-10' }, 'replace-legacy-1');
      expect(res.status).toBe(201);
      expect(res.body.assignment.source).toBe('new');
      expect(res.body.assignment.member.id).toBe('m-10');
      expect(res.body.assignment.warnings).toEqual([]);
      const roster = await getRoster(ctx, zhihui);
      expect(seatOf(roster, 's-1', 'A')?.member.id).toBe('m-10');
      expect(roster.warnings.filter((w: any) => w.code === 'range_mismatch')).toHaveLength(0);
    } finally {
      ctx.cleanup();
    }
  });

  it('新增后可显式移除；重复删除或未知 id 404 assignment_not_found', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const added = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'T', memberId: 'm-14' }, 'remove-new-1');
      expect(added.status).toBe(201);
      const id = added.body.assignment.id;
      const del = await req(ctx, zhihui).del(`/api/concerts/c-1/assignments/${id}`);
      expect(del.status).toBe(200);
      expect(del.body.removed).toMatchObject({ id, songId: 's-1', section: 'T', memberId: 'm-14', source: 'new' });
      expect(seatOf(del.body.roster, 's-1', 'T')).toBeNull();
      const again = await req(ctx, zhihui).del(`/api/concerts/c-1/assignments/${id}`);
      expect(again.status).toBe(404);
      expect(again.body.error.code).toBe('assignment_not_found');
      const unknown = await req(ctx, zhihui).del('/api/concerts/c-1/assignments/no-such-id');
      expect(unknown.status).toBe(404);
      expect(unknown.body.error.code).toBe('assignment_not_found');
    } finally {
      ctx.cleanup();
    }
  });

  it('审计：6 条 legacy_import、add 与 remove 均留痕，含被移除人与操作者', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const leadA = await cookieFor(ctx, 'shengbu_a');
      const added = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'B', memberId: 'm-20' }, 'audit-add-1');
      expect(added.status).toBe(201);
      const assignmentId = added.body.assignment.id;
      const removed = await req(ctx, leadA).del('/api/concerts/c-1/assignments/legacy-02');
      expect(removed.status).toBe(200);
      await req(ctx, zhihui).del(`/api/concerts/c-1/assignments/${assignmentId}`).expect(200);
      const audit = await req(ctx, zhihui).get('/api/concerts/c-1/audit');
      expect(audit.status).toBe(200);
      const entries = audit.body.entries;
      expect(entries.length).toBe(9);
      expect(entries.filter((e: any) => e.action === 'legacy_import')).toHaveLength(6);
      expect(entries.filter((e: any) => e.action === 'add')).toHaveLength(1);
      expect(entries.filter((e: any) => e.action === 'remove')).toHaveLength(2);
      // id 升序。
      const ids = entries.map((e: any) => e.id);
      expect(ids).toEqual([...ids].sort((a, b) => a - b));
      for (const e of entries) {
        expect(e).toMatchObject({
          id: expect.any(Number),
          action: expect.any(String),
          songId: expect.any(String),
          section: expect.any(String),
          memberId: expect.any(String),
          memberName: expect.any(String),
          actorId: expect.any(String),
          actorName: expect.any(String),
          createdAt: expect.any(String)
        });
      }
      const imports = entries.filter((e: any) => e.action === 'legacy_import');
      expect(imports.map((e: any) => e.memberId).sort()).toEqual(['m-01', 'm-01', 'm-01', 'm-08', 'm-13', 'm-19']);
      expect(imports.every((e: any) => e.actorId === 'system' && e.actorName === '旧系统导出')).toBe(true);
      const leadRemove = entries.find((e: any) => e.action === 'remove' && e.memberId === 'm-08');
      expect(leadRemove.actorId).toBe('u-3');
      expect(leadRemove.actorName).toBe('柏舟');
      expect(leadRemove.songId).toBe('s-1');
      expect(leadRemove.section).toBe('A');
      expect(String(leadRemove.detail)).toContain('legacy');
      const addEntry = entries.find((e: any) => e.action === 'add');
      expect(addEntry.memberId).toBe('m-20');
      expect(addEntry.memberName).toBe('方远');
      expect(addEntry.actorId).toBe('u-1');
      expect(addEntry.actorName).toBe('沈予安');
      const newRemove = entries.find((e: any) => e.action === 'remove' && e.memberId === 'm-20');
      expect(String(newRemove.detail)).toContain('new');
      // 审计持久化：重新打开数据库后仍在。
      ctx.restart();
      const audit2 = await req(ctx, zhihui).get('/api/concerts/c-1/audit');
      expect(audit2.status).toBe(200);
      expect(audit2.body.entries).toHaveLength(9);
    } finally {
      ctx.cleanup();
    }
  });
});
