import { describe, expect, it } from 'vitest';
import { addAssignment, cookieFor, createCtx, getRoster, req, seatOf } from './helpers.js';

describe('排位规则：音域覆盖、人数上限、时间重叠与候选（R2）', () => {
  it('新排位只看音域覆盖：主声部 A 的团员可进 S 席（主声部不是资格条件）', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      await req(ctx, zhihui).del('/api/concerts/c-1/assignments/legacy-01').expect(200);
      const res = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'S', memberId: 'm-07' }, 'r-key-01');
      expect(res.status).toBe(201);
      expect(res.body.assignment.member.id).toBe('m-07');
      expect(res.body.assignment.member.part).toBe('A');
      expect(res.body.assignment.warnings).toEqual([]);
      const roster = await getRoster(ctx, zhihui);
      expect(seatOf(roster, 's-1', 'S')?.member.id).toBe('m-07');
      expect(seatOf(roster, 's-1', 'S')?.warnings).toEqual([]);
    } finally {
      ctx.cleanup();
    }
  });

  it('音域边界：覆盖即合格（含等号），任一端不覆盖即 422', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      // A 声部 55–74：m-11(56–74) 低端不够；m-08 已在别处，用 m-06(60–78) 低端不够；m-10(55–74) 恰好覆盖。
      const lowMiss = await addAssignment(ctx, zhihui, { songId: 's-2', section: 'A', memberId: 'm-11' }, 'r-key-02');
      expect(lowMiss.status).toBe(422);
      expect(lowMiss.body.error.code).toBe('range_mismatch');
      expect(lowMiss.body.roster.songs).toHaveLength(3);
      const lowMissS = await addAssignment(ctx, zhihui, { songId: 's-2', section: 'A', memberId: 'm-06' }, 'r-key-03');
      expect(lowMissS.status).toBe(422);
      expect(lowMissS.body.error.code).toBe('range_mismatch');
      const exact = await addAssignment(ctx, zhihui, { songId: 's-2', section: 'A', memberId: 'm-10' }, 'r-key-04');
      expect(exact.status).toBe(201);
      // 高端不够：m-08 只覆盖到 70（且已在 s-1/A，先移到别处不可行，改用 B 声部验证高端）。
      const bHighMiss = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'B', memberId: 'm-22' }, 'r-key-05');
      expect(bHighMiss.status).toBe(422);
      const bLowMiss = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'B', memberId: 'm-21' }, 'r-key-06');
      expect(bLowMiss.status).toBe(422);
      const bExact = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'B', memberId: 'm-20' }, 'r-key-07');
      expect(bExact.status).toBe(201);
      expect(bExact.body.assignment.member.rangeHigh).toBe(62);
    } finally {
      ctx.cleanup();
    }
  });

  it('同一团员已在本曲目任一席：409 already_assigned（先于音域判断）', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const res = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'T', memberId: 'm-01' }, 'r-key-08');
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('already_assigned');
      expect(res.body.roster.songs).toHaveLength(3);
    } finally {
      ctx.cleanup();
    }
  });

  it('每人每场最多 2 首：第 3 首被 409 over_two 拒绝，候选同步标记', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      await req(ctx, zhihui).del('/api/concerts/c-1/assignments/legacy-01').expect(200);
      await req(ctx, zhihui).del('/api/concerts/c-1/assignments/legacy-02').expect(200);
      // s-1 与 s-2 端点相接：同一人可同时排入（占 2 首）。
      expect((await addAssignment(ctx, zhihui, { songId: 's-1', section: 'S', memberId: 'm-07' }, 'r-key-09')).status).toBe(201);
      expect((await addAssignment(ctx, zhihui, { songId: 's-2', section: 'A', memberId: 'm-07' }, 'r-key-10')).status).toBe(201);
      let roster = await getRoster(ctx, zhihui);
      expect(seatOf(roster, 's-1', 'S')?.warnings).toEqual([]);
      expect(seatOf(roster, 's-2', 'A')?.warnings).toEqual([]);
      // 第 3 首：s-3 与 s-1/s-2 相交，但 over_two 先于时间重叠判断。
      const third = await addAssignment(ctx, zhihui, { songId: 's-3', section: 'A', memberId: 'm-07' }, 'r-key-11');
      expect(third.status).toBe(409);
      expect(third.body.error.code).toBe('over_two');
      expect(third.body.roster.warnings).toBeInstanceOf(Array);
      // 候选：m-07 在 s-3/A 上不可选，reasons 含 over_two。
      const cand = await req(ctx, zhihui).get('/api/concerts/c-1/roster/candidates?songId=s-3&section=A');
      expect(cand.status).toBe(200);
      const m07 = cand.body.candidates.find((c: any) => c.member.id === 'm-07');
      expect(m07.eligible).toBe(false);
      expect(m07.songCount).toBe(2);
      expect(m07.reasons.map((r: any) => r.code)).toContain('over_two');
      roster = await getRoster(ctx, zhihui);
      expect(seatOf(roster, 's-3', 'A')).toBeNull();
    } finally {
      ctx.cleanup();
    }
  });

  it('时间严格相交：409 time_overlap；端点相接不算重叠（201）', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      // 闻野 m-19 已在 s-3/B（10:00–11:30）：s-1/B（09:00–10:30）与 s-2/B（10:30–12:00）都与之相交。
      const overlap1 = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'B', memberId: 'm-19' }, 'r-key-12');
      expect(overlap1.status).toBe(409);
      expect(overlap1.body.error.code).toBe('time_overlap');
      const overlap2 = await addAssignment(ctx, zhihui, { songId: 's-2', section: 'B', memberId: 'm-19' }, 'r-key-13');
      expect(overlap2.status).toBe(409);
      expect(overlap2.body.error.code).toBe('time_overlap');
      // 江既白 m-13 已在 s-2/T（10:30–12:00）：s-1/T（09:00–10:30）端点相接，合法。
      const candBefore = await req(ctx, zhihui).get('/api/concerts/c-1/roster/candidates?songId=s-1&section=T');
      const m13 = candBefore.body.candidates.find((c: any) => c.member.id === 'm-13');
      expect(m13.eligible).toBe(true);
      expect(m13.reasons).toEqual([]);
      const touch = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'T', memberId: 'm-13' }, 'r-key-14');
      expect(touch.status).toBe(201);
      const roster = await getRoster(ctx, zhihui);
      expect(seatOf(roster, 's-1', 'T')?.warnings).toEqual([]);
      expect(seatOf(roster, 's-2', 'T')?.warnings).toEqual([]);
      expect(seatOf(roster, 's-1', 'T')?.member.id).toBe('m-13');
    } finally {
      ctx.cleanup();
    }
  });

  it('候选：24 人全员返回、资格与 reasons 顺序、已占首数与 songIds', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const res = await req(ctx, zhihui).get('/api/concerts/c-1/roster/candidates?songId=s-1&section=T');
      expect(res.status).toBe(200);
      expect(res.body.songId).toBe('s-1');
      expect(res.body.section).toBe('T');
      expect(res.body.range).toMatchObject({ label: '男高音', low: 48, high: 69 });
      expect(res.body.candidates).toHaveLength(24);
      const byId = new Map<string, any>(res.body.candidates.map((c: any) => [c.member.id, c]));
      for (const id of ['m-13', 'm-14', 'm-15']) {
        expect(byId.get(id).eligible, id).toBe(true);
        expect(byId.get(id).reasons).toEqual([]);
      }
      expect(byId.get('m-16').eligible).toBe(false);
      expect(byId.get('m-16').reasons.map((r: any) => r.code)).toEqual(['range_mismatch']);
      // 苏念已在 s-1/S：既有 range_mismatch（T 48–69 需 60<=48 不成立）又有 already_assigned，顺序固定。
      expect(byId.get('m-01').eligible).toBe(false);
      expect(byId.get('m-01').reasons.map((r: any) => r.code)).toEqual([
        'range_mismatch',
        'already_assigned',
        'over_two',
        'time_overlap'
      ]);
      expect(byId.get('m-01').songIds).toEqual(['s-1', 's-2', 's-3']);
      expect(byId.get('m-01').songCount).toBe(3);
      // 候选按 eligible 在前分组。
      const flags = res.body.candidates.map((c: any) => c.eligible);
      const firstIneligible = flags.indexOf(false);
      expect(flags.slice(firstIneligible).every((v: boolean) => v === false)).toBe(true);
      // 候选 B：闻野 m-19 已占 s-3/B 且与 s-1/B 相交，只能因 time_overlap 不可选。
      const candB = await req(ctx, zhihui).get('/api/concerts/c-1/roster/candidates?songId=s-1&section=B');
      const m19 = candB.body.candidates.find((c: any) => c.member.id === 'm-19');
      expect(m19.eligible).toBe(false);
      expect(m19.reasons.map((r: any) => r.code)).toEqual(['time_overlap']);
      // 白露 m-07：主声部 A、音域覆盖 S 声部，在 s-3/A 上合格（跨主声部）。
      const candA = await req(ctx, zhihui).get('/api/concerts/c-1/roster/candidates?songId=s-3&section=A');
      const m07 = candA.body.candidates.find((c: any) => c.member.id === 'm-07');
      expect(m07.eligible).toBe(true);
      expect(m07.member.part).toBe('A');
      // m-11 已放弃：B 声部长 m-08 的高端不足 74？m-08 在 s-1/A；用 m-09 验证合格候选存在。
      const m09 = candA.body.candidates.find((c: any) => c.member.id === 'm-09');
      expect(m09.eligible).toBe(true);
      // 每人上限边界：m-01 已 3 首，候选 s-2/A 的 reasons 含 over_two（非已在本曲目）。
      const candA2 = await req(ctx, zhihui).get('/api/concerts/c-1/roster/candidates?songId=s-2&section=A');
      const m01 = candA2.body.candidates.find((c: any) => c.member.id === 'm-01');
      expect(m01.reasons.map((r: any) => r.code)).toEqual(['range_mismatch', 'already_assigned', 'over_two', 'time_overlap']);
    } finally {
      ctx.cleanup();
    }
  });

  it('请求校验：缺键/空键/超长键 400，字段缺失或非法 400，不存在资源 404，座位占用 409 带最新名册', async () => {
    const ctx = createCtx();
    try {
      const zhihui = await cookieFor(ctx, 'zhihui');
      const body = { songId: 's-1', section: 'T', memberId: 'm-14' };
      const noKey = await req(ctx, zhihui).post('/api/concerts/c-1/assignments', body);
      expect(noKey.status).toBe(400);
      expect(noKey.body.error.code).toBe('idempotency_key_required');
      const blankKey = await req(ctx, zhihui).post('/api/concerts/c-1/assignments', body).set('Idempotency-Key', '   ');
      expect(blankKey.status).toBe(400);
      expect(blankKey.body.error.code).toBe('idempotency_key_required');
      const longKey = await req(ctx, zhihui).post('/api/concerts/c-1/assignments', body).set('Idempotency-Key', 'k'.repeat(129));
      expect(longKey.status).toBe(400);
      expect(longKey.body.error.code).toBe('idempotency_key_required');
      const badBody = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'X', memberId: 'm-14' }, 'r-key-20');
      expect(badBody.status).toBe(400);
      expect(badBody.body.error.code).toBe('invalid_body');
      const missingField = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'T' } as any, 'r-key-21');
      expect(missingField.status).toBe(400);
      expect(missingField.body.error.code).toBe('invalid_body');
      const noConcert = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'T', memberId: 'm-14' }, 'r-key-22');
      // 上面是合法请求，应成功；随后验证未知音乐会/曲目/团员。
      expect(noConcert.status).toBe(201);
      const unknownConcert = await req(ctx, zhihui)
        .post('/api/concerts/c-404/assignments')
        .set('Idempotency-Key', 'r-key-23')
        .send({ songId: 's-1', section: 'T', memberId: 'm-15' });
      expect(unknownConcert.status).toBe(404);
      expect(unknownConcert.body.error.code).toBe('concert_not_found');
      const unknownSong = await addAssignment(ctx, zhihui, { songId: 's-404', section: 'T', memberId: 'm-15' }, 'r-key-24');
      expect(unknownSong.status).toBe(404);
      expect(unknownSong.body.error.code).toBe('song_not_found');
      const unknownMember = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'B', memberId: 'm-404' }, 'r-key-25');
      expect(unknownMember.status).toBe(404);
      expect(unknownMember.body.error.code).toBe('member_not_found');
      const taken = await addAssignment(ctx, zhihui, { songId: 's-1', section: 'S', memberId: 'm-02' }, 'r-key-26');
      expect(taken.status).toBe(409);
      expect(taken.body.error.code).toBe('seat_taken');
      expect(taken.body.roster.songs).toHaveLength(3);
      expect(seatOf(taken.body.roster, 's-1', 'S')?.member.id).toBe('m-01');
    } finally {
      ctx.cleanup();
    }
  });
});
