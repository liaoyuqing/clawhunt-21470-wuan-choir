// AC4 变异对照：在参考成品副本上逐项注入典型缺陷/规避实现，确认定向测试必然失败（能抓）。
// 用法：node verifier/mutations.mjs --app <已覆盖参考解并安装依赖、含 verifier-tests 与 verifier-concurrency.mjs 的目录>
//       [--only M1,M3]  可只跑部分变异。
// 环境变量：WUAN_MUTATION_LOGS 指定各变异原始输出保存目录；WUAN_MUTATION_SUMMARY 指定汇总 JSON 路径。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
function argOf(name, fallback = '') {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}
const appDir = path.resolve(argOf('--app', process.cwd()));
const only = argOf('--only', '')
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean);
const logsDir = process.env.WUAN_MUTATION_LOGS ?? '';
const summaryFile = process.env.WUAN_MUTATION_SUMMARY ?? '';

const mutations = [
  {
    id: 'M1',
    title: '只校验主声部、不看音域',
    patches: [
      {
        file: 'server/rosterRoutes.ts',
        find: 'if (!ranges || !rangeCovers(member, ranges)) {',
        replace: 'if (!ranges || member.part !== section) {'
      }
    ],
    run: { kind: 'vitest', file: 'rules.test.ts', pattern: '新排位只看音域覆盖' }
  },
  {
    id: 'M2',
    title: '忽略时间重叠检查',
    patches: [
      {
        file: 'server/rosterRoutes.ts',
        find: 'if (timeRangesOverlap(song.callStart, song.callEnd, other.callStart, other.callEnd)) {',
        replace: 'if (false && timeRangesOverlap(song.callStart, song.callEnd, other.callStart, other.callEnd)) {'
      }
    ],
    run: { kind: 'vitest', file: 'rules.test.ts', pattern: '时间严格相交' }
  },
  {
    id: 'M3',
    title: '时间端点相接被误判为重叠（闭区间）',
    patches: [
      {
        file: 'server/roster.ts',
        find: 'return aStart < bEnd && bStart < aEnd;',
        replace: 'return aStart <= bEnd && bStart <= aEnd;'
      }
    ],
    run: { kind: 'vitest', file: 'rules.test.ts', pattern: '时间严格相交' }
  },
  {
    id: 'M4',
    title: '不派生 over_two warning',
    patches: [
      {
        file: 'server/roster.ts',
        find: 'if (distinctSongs.size > 2) {',
        replace: 'if (false && distinctSongs.size > 2) {'
      }
    ],
    run: { kind: 'vitest', file: 'roster-legacy.test.ts', pattern: '旧口径 warning 由服务端派生' }
  },
  {
    id: 'M5',
    title: '导入旧排位时自动跳过音域不全/冲突条目',
    patches: [
      {
        file: 'server/roster.ts',
        find: '    if (exists.get(entry.id)) continue;\n    const member = members.get(entry.memberId);',
        replace: '    if (exists.get(entry.id)) continue;\n    if (entry.section === \'A\' || entry.id === \'legacy-05\') continue;\n    const member = members.get(entry.memberId);'
      }
    ],
    run: { kind: 'vitest', file: 'roster-legacy.test.ts', pattern: '6 条旧排位原样保留' }
  },
  {
    id: 'M6',
    title: '把 warning 当阻断：禁止移除旧排位',
    patches: [
      {
        file: 'server/rosterRoutes.ts',
        find: "      // 旧口径排位与带 warning 的排位都可以显式移除，warning 不构成阻断。\n      db.prepare('DELETE FROM assignments WHERE id = ?').run(row.id);",
        replace: "      if (row.source === 'legacy') {\n        db.exec('COMMIT');\n        inTransaction = false;\n        sendError(res, 409, 'legacy_locked', '旧排位不能移除');\n        return;\n      }\n      db.prepare('DELETE FROM assignments WHERE id = ?').run(row.id);"
      }
    ],
    run: { kind: 'vitest', file: 'remove-audit.test.ts', pattern: '旧排位可显式移除' }
  },
  {
    id: 'M7',
    title: '幂等只按内存/不持久化（不回填已存在的键记录）',
    patches: [
      {
        file: 'server/rosterRoutes.ts',
        find: 'const existing = findIdempotencyRecord(db, user.id, key);',
        replace: 'const existing = undefined as ReturnType<typeof findIdempotencyRecord>;',
        all: true
      }
    ],
    run: { kind: 'vitest', file: 'idempotency.test.ts', pattern: '同键同体：回放原 201' }
  },
  {
    id: 'M8',
    title: '同键异体不校验请求摘要、仍回放原结果',
    patches: [
      {
        file: 'server/rosterRoutes.ts',
        find: 'if (existing.requestHash !== requestHash) {',
        replace: 'if (false && existing.requestHash !== requestHash) {',
        all: true
      }
    ],
    run: { kind: 'vitest', file: 'idempotency.test.ts', pattern: '同键异体：409' }
  },
  {
    id: 'M9',
    title: '同席不做重查、不做事务与唯一约束（顺序请求即可双写同席）',
    patches: [
      {
        file: 'server/db.ts',
        find: '  UNIQUE (song_id, section),\n  UNIQUE (song_id, member_id)\n',
        replace: ''
      },
      {
        file: 'server/rosterRoutes.ts',
        find: "  const seat = db.prepare('SELECT id FROM assignments WHERE song_id = ? AND section = ?').get(songId, section);\n  if (seat) return { status: 409, code: 'seat_taken', message: '该重唱席已有人，请刷新名册后重试' };",
        replace: '  // 席位占用重查被移除（变异）'
      },
      {
        file: 'server/rosterRoutes.ts',
        find: "db.exec('BEGIN IMMEDIATE');",
        replace: "db.exec('BEGIN');",
        all: true
      }
    ],
    run: { kind: 'vitest', file: 'rules.test.ts', pattern: '请求校验' }
  },
  {
    id: 'M10',
    title: 'API 跳过角色校验（只靠前端隐藏按钮）',
    patches: [
      {
        file: 'server/rosterRoutes.ts',
        find: "    if (user.role !== 'conductor' && user.role !== 'section_lead') {\n      sendError(res, 403, 'forbidden_role', '当前角色不能修改重唱名册');\n      return;\n    }",
        replace: '    // 角色校验被移除（变异）',
        all: true
      },
      {
        file: 'server/rosterRoutes.ts',
        find: "    if (user.role === 'section_lead' && user.section !== section) {\n      sendError(res, 403, 'forbidden_section', '声部长只能修改本声部的重唱席');\n      return;\n    }",
        replace: '    // 声部校验被移除（变异）'
      }
    ],
    run: { kind: 'vitest', file: 'permissions.test.ts', pattern: '团员只读' }
  },
  {
    id: 'M11',
    title: '破坏旧 /api/members 字段（rangeLow 改名）',
    patches: [
      {
        file: 'server/app.ts',
        find: "SELECT id, name, part, range_low AS rangeLow, range_high AS rangeHigh FROM members",
        replace: "SELECT id, name, part, range_low AS rangeMin, range_high AS rangeHigh FROM members"
      }
    ],
    run: { kind: 'vitest', file: 'regression.test.ts', pattern: 'members 响应字段与筛选' }
  }
];

function runTarget(target) {
  if (target.kind === 'vitest') {
    return spawnSync(
      process.execPath,
      [
        'node_modules/vitest/vitest.mjs',
        'run',
        'verifier-tests/' + target.file,
        '-t',
        target.pattern,
        '--reporter=verbose',
        '--testTimeout=60000',
        '--hookTimeout=60000'
      ],
      { cwd: appDir, env: { ...process.env, WUAN_APP_DIR: appDir }, encoding: 'utf8', timeout: 240000 }
    );
  }
  return spawnSync(process.execPath, [target.script], {
    cwd: appDir,
    env: { ...process.env, WUAN_APP_DIR: appDir },
    encoding: 'utf8',
    timeout: 240000
  });
}

if (!fs.existsSync(path.join(appDir, 'verifier-tests')) || !fs.existsSync(path.join(appDir, 'verifier-concurrency.mjs'))) {
  console.error('缺少 verifier-tests/ 或 verifier-concurrency.mjs；请先运行 node verifier/run.mjs 生成的 .verifier-run/app 或手动复制。');
  process.exit(2);
}

if (logsDir) fs.mkdirSync(logsDir, { recursive: true });
const results = [];

for (const mutation of mutations) {
  if (only.length && !only.includes(mutation.id)) continue;
  const backups = new Map();
  let applied = true;
  try {
    for (const patch of mutation.patches) {
      const file = path.join(appDir, patch.file);
      if (!backups.has(file)) backups.set(file, fs.readFileSync(file, 'utf8'));
      const current = fs.readFileSync(file, 'utf8');
      if (!current.includes(patch.find)) {
        applied = false;
        throw new Error(`变异补丁未命中：${mutation.id} -> ${patch.file} :: ${patch.find.slice(0, 60)}`);
      }
      const next = patch.all ? current.split(patch.find).join(patch.replace) : current.replace(patch.find, patch.replace);
      fs.writeFileSync(file, next);
    }
    const started = Date.now();
    const run = runTarget(mutation.run);
    const rawOutput = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;
    // 证据日志不保留本机绝对路径：把被测工程目录及其 URL 编码形式替换为占位名。
    const appDirSlash = appDir.replace(/\\/g, '/');
    const output = rawOutput
      .split(appDir).join('<app>')
      .split(appDirSlash).join('<app>')
      .split(encodeURI(appDirSlash)).join('<app>')
      .split(appDirSlash.split('/').map(encodeURIComponent).join('/')).join('<app>');
    const elapsedMs = Date.now() - started;
    // 判定：定向测试必须出现失败（vitest 输出 failed 或并发脚本输出 FAIL），而不是编译错误造成的假阳性。
    const failedEvidence =
      /Tests\s+\d+\s+failed/.test(output) ||
      /\d+ failed\s/.test(output) ||
      /FAIL\s+verifier/.test(output) ||
      /^FAIL /m.test(output);
    const caught = run.status !== 0 && failedEvidence;
    const target = mutation.run.kind === 'vitest' ? `verifier-tests/${mutation.run.file} -t ${mutation.run.pattern}` : mutation.run.script;
    results.push({
      id: mutation.id,
      title: mutation.title,
      caught,
      exitCode: run.status,
      target,
      elapsedMs,
      tail: output.trim().split('\n').slice(-12).join('\n')
    });
    if (logsDir) {
      fs.writeFileSync(path.join(logsDir, `${mutation.id}.log`), `# ${mutation.id} ${mutation.title}\n# target: ${target}\n# exitCode: ${run.status}\n\n${output}`);
    }
    console.log(`${caught ? 'CAUGHT' : 'NOT_CAUGHT'} ${mutation.id} ${mutation.title} :: exit=${run.status} (${elapsedMs}ms)`);
  } catch (error) {
    results.push({
      id: mutation.id,
      title: mutation.title,
      caught: false,
      exitCode: null,
      target: mutation.run.kind === 'vitest' ? mutation.run.file : mutation.run.script,
      elapsedMs: 0,
      error: error instanceof Error ? error.message : String(error)
    });
    console.log(`ERROR ${mutation.id} ${mutation.title} :: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    for (const [file, content] of backups) fs.writeFileSync(file, content);
  }
}

const caught = results.filter((r) => r.caught).length;
const total = results.length;
console.log(`MUTATION_SUMMARY ${JSON.stringify({ caught, total, allCaught: caught === total })}`);
if (summaryFile) {
  fs.mkdirSync(path.dirname(summaryFile), { recursive: true });
  fs.writeFileSync(summaryFile, JSON.stringify({ caught, total, allCaught: caught === total, results }, null, 2));
}
process.exit(caught === total && total > 0 ? 0 : 1);
