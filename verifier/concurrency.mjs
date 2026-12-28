// 并发验收：两个独立的 Node 服务进程共享同一个 SQLite 文件，验证事务重查、唯一约束与幂等持久化。
// 只通过公开 HTTP 观察结果，不假定实现内部结构。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const appDir = process.env.WUAN_APP_DIR ?? process.cwd();
const summaryFile = process.env.WUAN_CONC_SUMMARY ?? '';
const DEMO_PASS = 'wuan-demo-2026';
// 用本机主机名连接临时服务，仓库中不出现任何回环地址字面量。
const LOOP_HOST = os.hostname();
const results = [];

function check(name, condition, detail = '') {
  const ok = Boolean(condition);
  results.push({ name, ok, detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wuan-conc-'));
const dbFile = path.join(tmp, 'shared.db');
let portCursor = 5200 + Math.floor(Math.random() * 200);

function startServer(label) {
  const port = portCursor++;
  const child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    cwd: appDir,
    env: { ...process.env, PORT: String(port), WUAN_DB_FILE: dbFile },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  return { label, port, base: `http://${LOOP_HOST}:${port}`, child, log: () => log };
}

async function waitHealth(server) {
  for (let i = 0; i < 200; i++) {
    try {
      const res = await fetch(server.base + '/api/health');
      if (res.ok) return true;
    } catch {
      // 尚未就绪
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

function stopServer(server) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve();
      }
    };
    server.child.once('exit', finish);
    server.child.kill();
    setTimeout(() => {
      try {
        server.child.kill('SIGKILL');
      } catch {
        // 已退出
      }
      finish();
    }, 3000);
  });
}

async function login(base, username) {
  const pass = DEMO_PASS;
  const res = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: pass })
  });
  if (res.status !== 200) throw new Error(`登录失败 ${username}: ${res.status}`);
  const setCookie = res.headers.get('set-cookie') ?? '';
  return setCookie.split(';')[0];
}

async function post(base, cookie, key, body) {
  const res = await fetch(base + '/api/concerts/c-1/assignments', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, 'Idempotency-Key': key },
    body: JSON.stringify(body)
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, body: json, headers: { replayed: res.headers.get('idempotency-replayed') } };
}

async function del(base, cookie, id) {
  const res = await fetch(base + '/api/concerts/c-1/assignments/' + encodeURIComponent(id), {
    method: 'DELETE',
    headers: { cookie }
  });
  return { status: res.status };
}

async function roster(base, cookie) {
  const res = await fetch(base + '/api/concerts/c-1/roster', { headers: { cookie } });
  if (res.status !== 200) throw new Error('roster ' + res.status);
  return res.json();
}

function seat(r, songId, section) {
  const song = r.songs.find((s) => s.id === songId);
  return song ? song.seats[section].assignment : null;
}

async function main() {
  const srvA = startServer('A');
  const srvB = startServer('B');
  const upA = await waitHealth(srvA);
  const upB = await waitHealth(srvB);
  if (!upA || !upB) {
    console.log('SERVERS_NOT_READY', upA, upB, srvA.log(), srvB.log());
    return 1;
  }
  const cookie = await login(srvA.base, 'zhihui');

  // 1) 同席竞态：四笔并发写 s-2/A（四名均符合 A 声部音域、各带不同幂等键，交替打到两个进程）
  //    → 只准一笔 201，其余三笔 409 seat_taken 且带最新名册。
  const race1Members = ['m-07', 'm-09', 'm-10', 'm-12'];
  const race1Results = await Promise.all(
    race1Members.map((memberId, i) =>
      post((i % 2 === 0 ? srvA : srvB).base, cookie, `c-race1-${i}`, { songId: 's-2', section: 'A', memberId })
    )
  );
  const statuses1 = race1Results.map((x) => x.status).sort((x, y) => x - y);
  check('并发同席（4 笔）：恰好一笔 201、三笔 409', statuses1[0] === 201 && statuses1[1] === 409 && statuses1[2] === 409 && statuses1[3] === 409, JSON.stringify(statuses1));
  const losers1 = race1Results.filter((x) => x.status === 409);
  check('并发同席：失败方均为 seat_taken 且带最新名册', losers1.length === 3 && losers1.every((x) => x.body?.error?.code === 'seat_taken' && Boolean(x.body?.roster?.songs)), losers1.map((x) => x.body?.error?.code).join(','));
  let r = await roster(srvA.base, cookie);
  check('并发同席：s-2/A 只有一名在席', seat(r, 's-2', 'A') !== null && race1Members.includes(seat(r, 's-2', 'A').member.id), String(seat(r, 's-2', 'A')?.member.id));

  // 准备：移除 s-1/S 与 s-1/A 的旧排位，使 m-07（音域覆盖 S 与 A）可在同一首曲目竞争两个不同空席。
  check('准备：移除 legacy-01', (await del(srvA.base, cookie, 'legacy-01')).status === 200);
  check('准备：移除 legacy-02', (await del(srvB.base, cookie, 'legacy-02')).status === 200);

  // 2) 同一人并发进同一首曲目的两个不同席位 → 只准一笔 201，另一笔 409 already_assigned。
  const [r2a, r2b] = await Promise.all([
    post(srvA.base, cookie, 'c-race2-a', { songId: 's-1', section: 'S', memberId: 'm-07' }),
    post(srvB.base, cookie, 'c-race2-b', { songId: 's-1', section: 'A', memberId: 'm-07' })
  ]);
  const statuses2 = [r2a.status, r2b.status].sort((x, y) => x - y);
  check('并发同人同曲两席：恰好一笔 201、一笔 409', statuses2[0] === 201 && statuses2[1] === 409, JSON.stringify(statuses2));
  const loser2 = r2a.status === 409 ? r2a : r2b;
  check('并发同人同曲两席：失败方为 already_assigned 且带名册', loser2.body?.error?.code === 'already_assigned' && Boolean(loser2.body?.roster), String(loser2.body?.error?.code));
  r = await roster(srvA.base, cookie);
  const m07Seats = r.songs.flatMap((s) => Object.values(s.seats)).filter((x) => x.assignment && x.assignment.member.id === 'm-07' && ['s-1'].includes(x.assignment.songId));
  check('并发同人同曲两席：m-07 在 s-1 只出现一次', m07Seats.length === 1, String(m07Seats.length));

  // 3) 同键同体并发：两笔完全相同的请求（不同进程）→ 都 201 且 assignment id 相同，只落一条排位。
  const body3 = { songId: 's-1', section: 'B', memberId: 'm-20' };
  const [r3a, r3b] = await Promise.all([
    post(srvA.base, cookie, 'c-race3-same-key', body3),
    post(srvB.base, cookie, 'c-race3-same-key', body3)
  ]);
  const id3a = r3a.body?.assignment?.id;
  const id3b = r3b.body?.assignment?.id;
  check('并发同键同体：两笔都 201', r3a.status === 201 && r3b.status === 201, `${r3a.status}/${r3b.status}`);
  check('并发同键同体：assignment id 相同', Boolean(id3a) && id3a === id3b, `${id3a}/${id3b}`);
  check('并发同键同体：恰好一笔是回放', [r3a.headers.replayed, r3b.headers.replayed].filter((v) => v === 'true').length === 1, `${r3a.headers.replayed}/${r3b.headers.replayed}`);
  r = await roster(srvB.base, cookie);
  const bSeats = r.songs.flatMap((s) => Object.values(s.seats)).filter((x) => x.assignment && x.assignment.songId === 's-1' && x.assignment.section === 'B');
  check('并发同键同体：s-1/B 只有一条排位', bSeats.length === 1, String(bSeats.length));

  // 4) 同一人并发排入两首时间相交的曲目（s-1 09:00–10:30 与 s-3 10:00–11:30，同为 T 席）
  //    → 只准一笔 201，另一笔 409 time_overlap；顾北屿 m-15 未参与其他场景。
  const [r4a, r4b] = await Promise.all([
    post(srvA.base, cookie, 'c-race4-a', { songId: 's-1', section: 'T', memberId: 'm-15' }),
    post(srvB.base, cookie, 'c-race4-b', { songId: 's-3', section: 'T', memberId: 'm-15' })
  ]);
  const statuses4 = [r4a.status, r4b.status].sort((x, y) => x - y);
  check('并发时间相交：恰好一笔 201、一笔 409', statuses4[0] === 201 && statuses4[1] === 409, JSON.stringify(statuses4));
  const loser4 = r4a.status === 409 ? r4a : r4b;
  check('并发时间相交：失败方为 time_overlap 且带名册', loser4.body?.error?.code === 'time_overlap' && Boolean(loser4.body?.roster), String(loser4.body?.error?.code));
  r = await roster(srvA.base, cookie);
  const m15Seats = r.songs.flatMap((s) => Object.values(s.seats)).filter((x) => x.assignment && x.assignment.member.id === 'm-15');
  check('并发时间相交：m-15 只占一首', m15Seats.length === 1, String(m15Seats.length));

  // 5) 重启后幂等仍生效：关掉 A，用同一数据库文件启动 C。
  await stopServer(srvA);
  const srvC = startServer('C');
  const upC = await waitHealth(srvC);
  check('重启后服务就绪', upC);
  const replay = await post(srvC.base, cookie, 'c-race3-same-key', body3);
  check('重启后同键同体：仍回放 201 与同一 assignment id', replay.status === 201 && replay.headers.replayed === 'true' && replay.body?.assignment?.id === id3a, `${replay.status}/${replay.headers.replayed}/${replay.body?.assignment?.id}`);
  const conflict = await post(srvC.base, cookie, 'c-race3-same-key', { songId: 's-1', section: 'B', memberId: 'm-24' });
  check('重启后同键异体：仍 409 idempotency_key_conflict', conflict.status === 409 && conflict.body?.error?.code === 'idempotency_key_conflict', `${conflict.status}/${conflict.body?.error?.code}`);

  // 6) 最终不变量：席位唯一、同曲成员唯一、条数一致。
  const finalRoster = await roster(srvC.base, cookie);
  const occupied = finalRoster.songs.flatMap((s) => Object.values(s.seats)).filter((x) => x.assignment).map((x) => x.assignment);
  check('最终名册：共 8 条排位（6 旧 − 2 移除 + 4 新增）', occupied.length === 8, String(occupied.length));
  const seatKeys = occupied.map((a) => a.songId + '/' + a.section);
  const memberSongKeys = occupied.map((a) => a.songId + '/' + a.member.id);
  check('最终名册：席位无重复', new Set(seatKeys).size === seatKeys.length);
  check('最终名册：同曲同成员无重复', new Set(memberSongKeys).size === memberSongKeys.length);
  check('最终名册：m-15 只占一首（s-1/T 或 s-3/T）', occupied.filter((a) => a.member.id === 'm-15').length === 1);

  await stopServer(srvB);
  await stopServer(srvC);
  await new Promise((resolve) => setTimeout(resolve, 800));
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {
    // Windows 句柄释放稍慢，留给系统清理
  }
  return results.every((x) => x.ok) ? 0 : 1;
}

let exitCode = 1;
try {
  exitCode = await main();
} catch (error) {
  console.log('CONCURRENCY_ERROR', error instanceof Error ? error.stack : String(error));
  exitCode = 1;
}
const passed = results.filter((r) => r.ok).length;
const failed = results.length - passed;
console.log(`CONCURRENCY_SUMMARY ${JSON.stringify({ passed, failed, total: results.length })}`);
if (summaryFile) {
  fs.mkdirSync(path.dirname(summaryFile), { recursive: true });
  fs.writeFileSync(summaryFile, JSON.stringify({ passed, failed, total: results.length, results }, null, 2));
}
process.exit(exitCode);
