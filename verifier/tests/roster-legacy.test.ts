import { describe, expect, it } from 'vitest';
import { createCtx, cookieFor, getRoster, req, seatOf, warningCodes } from './helpers.js';

const LEGACY = [
  ['legacy-01', 's-1', 'S', 'm-01', '苏念'],
  ['legacy-02', 's-1', 'A', 'm-08', '温以宁'],
  ['legacy-03', 's-2', 'S', 'm-01', '苏念'],
  ['legacy-04', 's-2', 'T', 'm-13', '江既白'],
  ['legacy-05', 's-3', 'S', 'm-01', '苏念'],
  ['legacy-06', 's-3', 'B', 'm-19', '闻野']
] as const;

describe('重唱名册与旧排位保留（R1 + R2）', () => {
  it('匿名访问名册、候选、导出与审计均为 401', async () => {
    const ctx = createCtx();
    try {
      const anon = req(ctx);
      for (const url of [
        '/api/concerts/c-1/roster',
        '/api/concerts/c-1/roster/candidates?songId=s-1&section=S',
        '/api/concerts/c-1/roster/export',
        '/api/concerts/c-1/audit',
        '/api/concerts'
      ]) {
        const res = await anon.get(url);
        expect(res.status, url).toBe(401);
        expect(res.body.error.code, url).toBe('unauthenticated');
      }
    } finally {
      ctx.cleanup();
    }
  });

  it('GET /api/concerts 返回 1 场音乐会且字段齐全', async () => {
    const ctx = createCtx();
    try {
      const cookie = await cookieFor(ctx, 'zhihui');
      const res = await req(ctx, cookie).get('/api/concerts');
      expect(res.status).toBe(200);
      expect(res.body.concerts).toHaveLength(1);
      expect(res.body.concerts[0]).toMatchObject({ id: 'c-1', title: '雾岸之夏 · 合唱与重唱之夜', venue: '雾岸音乐厅' });
      expect(typeof res.body.concerts[0].startsAt).toBe('string');
    } finally {
      ctx.cleanup();
    }
  });

  it('名册结构：3 首曲目按 orderNo、每首 S/A/T/B 四席、声部音域完整', async () => {
    const ctx = createCtx();
    try {
      const cookie = await cookieFor(ctx, 'zhihui');
      const roster = await getRoster(ctx, cookie);
      expect(roster.concert.id).toBe('c-1');
      expect(roster.songs.map((s: { id: string }) => s.id)).toEqual(['s-1', 's-2', 's-3']);
      expect(roster.songs.map((s: { orderNo: number }) => s.orderNo)).toEqual([1, 2, 3]);
      for (const song of roster.songs) {
        expect(song.callStart).toBeTruthy();
        expect(song.callEnd).toBeTruthy();
        expect(Object.keys(song.seats).sort()).toEqual(['A', 'B', 'S', 'T']);
        for (const section of ['S', 'A', 'T', 'B']) {
          expect(song.seats[section].section).toBe(section);
        }
      }
      expect(roster.sectionRanges.S).toMatchObject({ label: '女高音', low: 60, high: 81 });
      expect(roster.sectionRanges.A).toMatchObject({ label: '女低音', low: 55, high: 74 });
      expect(roster.sectionRanges.T).toMatchObject({ label: '男高音', low: 48, high: 69 });
      expect(roster.sectionRanges.B).toMatchObject({ label: '男低音', low: 40, high: 62 });
      const occupied = roster.songs.flatMap((s: any) => Object.values(s.seats)).filter((seat: any) => seat.assignment);
      expect(occupied).toHaveLength(6);
    } finally {
      ctx.cleanup();
    }
  });

  it('6 条旧排位原样保留：id、曲目、声部、团员、来源、createdBy 为空', async () => {
    const ctx = createCtx();
    try {
      const cookie = await cookieFor(ctx, 'zhihui');
      const roster = await getRoster(ctx, cookie);
      const assignments = roster.songs.flatMap((s: any) =>
        Object.values(s.seats).map((seat: any) => seat.assignment).filter(Boolean)
      );
      expect(assignments).toHaveLength(6);
      for (const [id, songId, section, memberId, memberName] of LEGACY) {
        const a = seatOf(roster, songId, section);
        expect(a, `${songId}/${section}`).not.toBeNull();
        expect(a?.id).toBe(id);
        expect(a?.songId).toBe(songId);
        expect(a?.section).toBe(section);
        expect(a?.member.id).toBe(memberId);
        expect(a?.member.name).toBe(memberName);
        expect(a?.source).toBe('legacy');
        expect(a?.createdBy).toBeNull();
        expect(Array.isArray(a?.warnings)).toBe(true);
      }
      expect(seatOf(roster, 's-1', 'T')).toBeNull();
      expect(seatOf(roster, 's-1', 'B')).toBeNull();
      expect(seatOf(roster, 's-2', 'A')).toBeNull();
      expect(seatOf(roster, 's-2', 'B')).toBeNull();
      expect(seatOf(roster, 's-3', 'A')).toBeNull();
      expect(seatOf(roster, 's-3', 'T')).toBeNull();
    } finally {
      ctx.cleanup();
    }
  });

  it('旧口径 warning 由服务端派生：苏念 over_two + time_overlap，温以宁 range_mismatch', async () => {
    const ctx = createCtx();
    try {
      const cookie = await cookieFor(ctx, 'zhihui');
      const roster = await getRoster(ctx, cookie);
      const su1 = seatOf(roster, 's-1', 'S');
      const su2 = seatOf(roster, 's-2', 'S');
      const su3 = seatOf(roster, 's-3', 'S');
      for (const a of [su1, su2, su3]) {
        expect(a?.warnings).toContain('over_two');
        expect(a?.warnings).toContain('time_overlap');
      }
      expect(seatOf(roster, 's-1', 'A')?.warnings).toEqual(['range_mismatch']);
      expect(seatOf(roster, 's-2', 'T')?.warnings).toEqual([]);
      expect(seatOf(roster, 's-3', 'B')?.warnings).toEqual([]);

      const codes = warningCodes(roster);
      expect(codes.filter((c) => c.startsWith('over_two@'))).toHaveLength(3);
      expect(codes.filter((c) => c.startsWith('time_overlap@'))).toHaveLength(3);
      expect(codes.filter((c) => c.startsWith('range_mismatch@'))).toHaveLength(1);
      expect(codes).toContain('range_mismatch@s-1/A:m-08');
      expect(codes).toContain('over_two@s-1/S:m-01');
      expect(codes).toContain('time_overlap@s-3/S:m-01');
      const top = roster.warnings.find((w: any) => w.code === 'range_mismatch');
      expect(top).toEqual({
        code: 'range_mismatch',
        songId: 's-1',
        section: 'A',
        memberId: 'm-08',
        memberName: '温以宁',
        message: expect.any(String)
      });
      const s1s = codes.filter((c) => c.endsWith('@s-1/S:m-01'));
      expect(s1s).toEqual(['over_two@s-1/S:m-01', 'time_overlap@s-1/S:m-01']);
    } finally {
      ctx.cleanup();
    }
  });

  it('端点相接（s-1 10:30 与 s-2 10:30）不算重叠；s-1 与 s-3 相交才算', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      await req(ctx, zhihui).del('/api/concerts/c-1/assignments/legacy-05').expect(200);
      await req(ctx, zhihui).del('/api/concerts/c-1/assignments/legacy-06').expect(200);
      const after = await getRoster(ctx, zhihui);
      expect(seatOf(after, 's-1', 'S')?.warnings).toEqual([]);
      expect(seatOf(after, 's-2', 'S')?.warnings).toEqual([]);
      expect(after.warnings.filter((w: any) => w.code === 'time_overlap')).toHaveLength(0);
      expect(after.warnings.filter((w: any) => w.code === 'over_two')).toHaveLength(0);
    } finally {
      ctx.cleanup();
    }
  });

  it('未知音乐会 404，未知曲目 404，非法声部 400', async () => {
    const ctx = createCtx();
    try {
      const cookie = await cookieFor(ctx, 'zhihui');
      const r = req(ctx, cookie);
      const noConcert = await r.get('/api/concerts/c-404/roster');
      expect(noConcert.status).toBe(404);
      expect(noConcert.body.error.code).toBe('concert_not_found');
      const noSong = await r.get('/api/concerts/c-1/roster/candidates?songId=s-404&section=S');
      expect(noSong.status).toBe(404);
      expect(noSong.body.error.code).toBe('song_not_found');
      const badSection = await r.get('/api/concerts/c-1/roster/candidates?songId=s-1&section=X');
      expect(badSection.status).toBe(400);
      expect(badSection.body.error.code).toBe('invalid_section');
      const unknownRoute = await r.get('/api/concerts/c-1/nope');
      expect(unknownRoute.status).toBe(404);
    } finally {
      ctx.cleanup();
    }
  });
});
