import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTestContext } from './helpers.js';

describe('团员名单（旧接口）', () => {
  it('返回 24 名团员与既有字段', async () => {
    const ctx = await createTestContext();
    try {
      const res = await ctx.agent.get('/api/members').expect(200);
      expect(res.body.total).toBe(24);
      expect(res.body.members).toHaveLength(24);
      expect(res.body.members[0]).toEqual({
        id: expect.any(String),
        name: expect.any(String),
        part: expect.any(String),
        rangeLow: expect.any(Number),
        rangeHigh: expect.any(Number)
      });
      expect(res.body.filters).toEqual({ part: null, q: null });
    } finally {
      ctx.cleanup();
    }
  });

  it('按声部与姓名筛选', async () => {
    const ctx = await createTestContext();
    try {
      const byPart = await ctx.agent.get('/api/members?part=S').expect(200);
      expect(byPart.body.total).toBe(6);
      expect(byPart.body.members.every((m: { part: string }) => m.part === 'S')).toBe(true);
      const byName = await ctx.agent.get('/api/members?q=%E7%9F%A5').expect(200);
      expect(byName.body.total).toBe(3);
      const names = byName.body.members.map((m: { name: string }) => m.name).sort();
      expect(names).toEqual(['宋知遥', '方知有', '沈知微'].sort());
      const combined = await ctx.agent.get('/api/members?part=T&q=%E5%91%A8').expect(200);
      expect(combined.body.members.map((m: { name: string }) => m.name)).toEqual(['周屿']);
    } finally {
      ctx.cleanup();
    }
  });

  it('导出团员 CSV 并沿用筛选', async () => {
    const ctx = await createTestContext();
    try {
      const all = await ctx.agent.get('/api/export/members.csv').expect(200);
      expect(all.headers['content-type']).toContain('text/csv');
      const lines = all.text.trim().split('\n');
      expect(lines[0]).toBe('id,name,part,rangeLow,rangeHigh');
      expect(lines).toHaveLength(25);
      const alto = await ctx.agent.get('/api/export/members.csv?part=A').expect(200);
      const altoLines = alto.text.trim().split('\n');
      expect(altoLines).toHaveLength(7);
      expect(altoLines.every((line, index) => index === 0 || line.split(',')[2] === 'A')).toBe(true);
    } finally {
      ctx.cleanup();
    }
  });

  it('未登录不能读取名单或导出', async () => {
    const ctx = await createTestContext('');
    try {
      await request(ctx.app).get('/api/members').expect(401);
      await request(ctx.app).get('/api/export/members.csv').expect(401);
    } finally {
      ctx.cleanup();
    }
  });
});
