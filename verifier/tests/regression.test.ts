import { describe, expect, it } from 'vitest';
import { addAssignment, cookieFor, createCtx, req } from './helpers.js';

const MEMBER_KEYS = ['id', 'name', 'part', 'rangeLow', 'rangeHigh'];
const SCHEDULE_KEYS = ['id', 'title', 'startsAt', 'endsAt', 'location', 'section', 'songId'];

describe('旧接口回归：/api/members、/api/schedule 与导出不因重唱排位而变（R1 + R2）', () => {
  it('members 响应字段与筛选：无参数 24 人，part/q 过滤与 filters 回显不变', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const all = await req(ctx, zhihui).get('/api/members');
      expect(all.status).toBe(200);
      expect(all.body.total).toBe(24);
      expect(Object.keys(all.body).sort()).toEqual(['filters', 'members', 'total']);
      expect(all.body.filters).toEqual({ part: null, q: null });
      expect(all.body.members).toHaveLength(24);
      for (const m of all.body.members) {
        expect(Object.keys(m).sort()).toEqual([...MEMBER_KEYS].sort());
      }
      expect(all.body.members.find((m: any) => m.id === 'm-01')).toEqual({ id: 'm-01', name: '苏念', part: 'S', rangeLow: 60, rangeHigh: 81 });
      const soprano = await req(ctx, zhihui).get('/api/members?part=S');
      expect(soprano.body.total).toBe(6);
      expect(soprano.body.members.every((m: any) => m.part === 'S')).toBe(true);
      expect(soprano.body.filters).toEqual({ part: 'S', q: null });
      const q = await req(ctx, zhihui).get('/api/members?q=%E7%9F%A5');
      expect(q.body.total).toBe(3);
      expect(q.body.members.map((m: any) => m.name).sort()).toEqual(['宋知遥', '方知有', '沈知微'].sort());
      // 非法 part 不报错也不过滤（保持旧行为）。
      const weird = await req(ctx, zhihui).get('/api/members?part=X');
      expect(weird.status).toBe(200);
      expect(weird.body.total).toBe(24);
    } finally {
      ctx.cleanup();
    }
  });

  it('schedule 响应字段与筛选：6 条、section 命中全员项、from/to 过滤', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const all = await req(ctx, zhihui).get('/api/schedule');
      expect(all.status).toBe(200);
      expect(all.body.total).toBe(6);
      expect(Object.keys(all.body).sort()).toEqual(['filters', 'rehearsals', 'total']);
      expect(all.body.filters).toEqual({ section: null, from: null, to: null });
      for (const r of all.body.rehearsals) {
        expect(Object.keys(r).sort()).toEqual([...SCHEDULE_KEYS].sort());
      }
      const s = await req(ctx, zhihui).get('/api/schedule?section=S');
      expect(s.body.total).toBe(3);
      expect(s.body.rehearsals.filter((r: any) => r.section === 'S')).toHaveLength(1);
      expect(s.body.rehearsals.filter((r: any) => r.section === null)).toHaveLength(2);
      const from = await req(ctx, zhihui).get('/api/schedule?from=2027-05-05T00:00:00%2B08:00');
      expect(from.body.rehearsals.map((r: any) => r.id)).toEqual(['r-2', 'r-5', 'r-6']);
      const to = await req(ctx, zhihui).get('/api/schedule?to=2027-05-04T23:59:59%2B08:00');
      expect(to.body.rehearsals.map((r: any) => r.id)).toEqual(['r-1', 'r-3', 'r-4']);
    } finally {
      ctx.cleanup();
    }
  });

  it('CSV 导出保持表头与筛选行为（members 24 行 / schedule 6 行）', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const members = await req(ctx, zhihui).get('/api/export/members.csv');
      expect(members.status).toBe(200);
      expect(members.headers['content-type']).toContain('text/csv');
      const mLines = members.text.trim().split('\n');
      expect(mLines[0]).toBe('id,name,part,rangeLow,rangeHigh');
      expect(mLines).toHaveLength(25);
      const a = await req(ctx, zhihui).get('/api/export/members.csv?part=A');
      expect(a.text.trim().split('\n')).toHaveLength(7);
      const schedule = await req(ctx, zhihui).get('/api/export/schedule.csv');
      expect(schedule.status).toBe(200);
      const sLines = schedule.text.trim().split('\n');
      expect(sLines[0]).toBe('id,title,startsAt,endsAt,location,section,songId');
      expect(sLines).toHaveLength(7);
      const t = await req(ctx, zhihui).get('/api/export/schedule.csv?section=T');
      expect(t.text.trim().split('\n')).toHaveLength(4);
      const anon = await req(ctx);
      expect((await anon.get('/api/export/members.csv')).status).toBe(401);
      expect((await anon.get('/api/export/schedule.csv')).status).toBe(401);
    } finally {
      ctx.cleanup();
    }
  });

  it('新增/移除重唱排位后，members 与 schedule 的响应完全不变', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const membersBefore = await req(ctx, zhihui).get('/api/members');
      const scheduleBefore = await req(ctx, zhihui).get('/api/schedule');
      const membersCsvBefore = await req(ctx, zhihui).get('/api/export/members.csv');
      const scheduleCsvBefore = await req(ctx, zhihui).get('/api/export/schedule.csv');
      const add = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'B', memberId: 'm-20' }, 'reg-add-1');
      expect(add.status).toBe(201);
      await req(ctx, zhihui).del('/api/concerts/c-1/assignments/legacy-06').expect(200);
      await req(ctx, zhihui).del('/api/concerts/c-1/assignments/legacy-02').expect(200);
      const membersAfter = await req(ctx, zhihui).get('/api/members');
      const scheduleAfter = await req(ctx, zhihui).get('/api/schedule');
      const membersCsvAfter = await req(ctx, zhihui).get('/api/export/members.csv');
      const scheduleCsvAfter = await req(ctx, zhihui).get('/api/export/schedule.csv');
      expect(membersAfter.body).toEqual(membersBefore.body);
      expect(scheduleAfter.body).toEqual(scheduleBefore.body);
      expect(membersCsvAfter.text).toBe(membersCsvBefore.text);
      expect(scheduleCsvAfter.text).toBe(scheduleCsvBefore.text);
    } finally {
      ctx.cleanup();
    }
  });

  it('登录/退出/me 与 404 行为保持：错误码稳定', async () => {
    const ctx = createCtx();
    try {
      const bad = await req(ctx).post('/api/auth/login', { username: 'zhihui', password: 'nope' });
      expect(bad.status).toBe(401);
      expect(bad.body.error.code).toBe('invalid_credentials');
      const zhihui = await cookieFor(ctx, 'zhihui');
      const me = await req(ctx, zhihui).get('/api/auth/me');
      expect(me.status).toBe(200);
      expect(me.body.user).toMatchObject({ username: 'zhihui', role: 'conductor' });
      const notFound = await req(ctx, zhihui).get('/api/does-not-exist');
      expect(notFound.status).toBe(404);
      const logout = await req(ctx, zhihui).post('/api/auth/logout');
      expect(logout.status).toBe(200);
      const meAfter = await req(ctx, zhihui).get('/api/auth/me');
      expect(meAfter.status).toBe(401);
    } finally {
      ctx.cleanup();
    }
  });
});
