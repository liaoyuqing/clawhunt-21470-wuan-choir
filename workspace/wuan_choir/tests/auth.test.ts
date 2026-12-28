import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTestContext } from './helpers.js';
import { DEMO_PASSWORD } from '../seed/data.js';

describe('登录会话', () => {
  it('用种子账号登录并返回当前用户', async () => {
    const ctx = await createTestContext('');
    try {
      const pass = DEMO_PASSWORD;
      const res = await request(ctx.app).post('/api/auth/login').send({ username: 'zhihui', password: pass });
      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe('conductor');
      expect(res.body.user.displayName).toBe('沈予安');
      const cookies = res.headers['set-cookie'] as unknown as string[];
      expect(cookies.join(';')).toContain('wuan_session=');
      const me = await request(ctx.app).get('/api/auth/me').set('Cookie', cookies);
      expect(me.status).toBe(200);
      expect(me.body.user.username).toBe('zhihui');
    } finally {
      ctx.cleanup();
    }
  });

  it('拒绝错误密码与匿名访问', async () => {
    const ctx = await createTestContext('');
    try {
      const pass = 'wrong-password';
      const bad = await request(ctx.app).post('/api/auth/login').send({ username: 'zhihui', password: pass });
      expect(bad.status).toBe(401);
      expect(bad.body.error.code).toBe('invalid_credentials');
      const anon = await request(ctx.app).get('/api/members');
      expect(anon.status).toBe(401);
      expect(anon.body.error.code).toBe('unauthenticated');
    } finally {
      ctx.cleanup();
    }
  });

  it('退出登录后会话失效', async () => {
    const ctx = await createTestContext('zhihui');
    try {
      await ctx.agent.post('/api/auth/logout').expect(200);
      const me = await ctx.agent.get('/api/auth/me');
      expect(me.status).toBe(401);
    } finally {
      ctx.cleanup();
    }
  });
});
