import { describe, expect, it } from 'vitest';
import { createTestContext } from './helpers.js';

describe('排练日程（旧接口）', () => {
  it('返回 6 个排练时段与既有字段', async () => {
    const ctx = await createTestContext();
    try {
      const res = await ctx.agent.get('/api/schedule').expect(200);
      expect(res.body.total).toBe(6);
      expect(res.body.rehearsals).toHaveLength(6);
      expect(res.body.rehearsals[0]).toEqual({
        id: expect.any(String),
        title: expect.any(String),
        startsAt: expect.any(String),
        endsAt: expect.any(String),
        location: expect.any(String),
        songId: null,
        section: null
      });
      const scoped = res.body.rehearsals.filter((r: { section: string | null }) => r.section !== null);
      expect(scoped).toHaveLength(4);
      expect(scoped.every((r: { section: string }) => ['S', 'A', 'T', 'B'].includes(r.section))).toBe(true);
    } finally {
      ctx.cleanup();
    }
  });

  it('按声部与时间筛选', async () => {
    const ctx = await createTestContext();
    try {
      const section = await ctx.agent.get('/api/schedule?section=S').expect(200);
      expect(section.body.total).toBe(3);
      expect(section.body.rehearsals.filter((r: { section: string | null }) => r.section === 'S')).toHaveLength(1);
      const from = await ctx.agent.get('/api/schedule?from=2027-05-05T00:00:00%2B08:00').expect(200);
      expect(from.body.total).toBe(3);
      expect(from.body.rehearsals.map((r: { id: string }) => r.id)).toEqual(['r-2', 'r-5', 'r-6']);
      const to = await ctx.agent.get('/api/schedule?to=2027-05-04T23:59:59%2B08:00').expect(200);
      expect(to.body.rehearsals.map((r: { id: string }) => r.id)).toEqual(['r-1', 'r-3', 'r-4']);
    } finally {
      ctx.cleanup();
    }
  });

  it('导出日程 CSV', async () => {
    const ctx = await createTestContext();
    try {
      const all = await ctx.agent.get('/api/export/schedule.csv').expect(200);
      expect(all.headers['content-type']).toContain('text/csv');
      const lines = all.text.trim().split('\n');
      expect(lines[0]).toBe('id,title,startsAt,endsAt,location,section,songId');
      expect(lines).toHaveLength(7);
      const section = await ctx.agent.get('/api/export/schedule.csv?section=T').expect(200);
      expect(section.text.trim().split('\n')).toHaveLength(4);
    } finally {
      ctx.cleanup();
    }
  });
});
