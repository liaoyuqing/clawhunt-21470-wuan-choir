#!/usr/bin/env node
// 交付包机械自检：在仓库根执行 node tools/check-package.mjs。
// 检查四部分（task / workspace / solution / verifier）+ 6 条旧排位 + 来源与证据目录；退出码 0 表示结构齐全。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const lines = [];
const ok = (label, extra = '') => lines.push(`[OK] ${label}${extra ? ' :: ' + extra : ''}`);
const bad = (label, extra = '') => { problems.push(`${label}${extra ? ' :: ' + extra : ''}`); lines.push(`[FAIL] ${label}${extra ? ' :: ' + extra : ''}`); };
const p = (...parts) => path.join(root, ...parts);
function mustExist(label, rel, opts = {}) {
  const full = p(rel);
  if (!fs.existsSync(full)) { bad(`${label} 缺失`, rel); return false; }
  if (opts.dir && !fs.statSync(full).isDirectory()) { bad(`${label} 不是目录`, rel); return false; }
  if (!opts.dir && fs.statSync(full).size === 0) { bad(`${label} 为空`, rel); return false; }
  ok(label, rel);
  return true;
}
function read(rel) {
  return fs.readFileSync(p(rel), 'utf8');
}
function readJson(rel) {
  try {
    return JSON.parse(read(rel));
  } catch {
    return null;
  }
}

// ---------- 1. task/：三轮原文、取代关系、契约、AC ----------
for (const rel of [
  'task/README.md',
  'task/r1-original.md',
  'task/r2-original.md',
  'task/r3-original.md',
  'task/changes-summary.md',
  'task/contract.md',
  'task/acceptance-criteria.md'
]) {
  mustExist('task 文档', rel);
}
const contract = read('task/contract.md');
for (const needle of ['Idempotency-Key', 'range_mismatch', 'over_two', 'time_overlap', 'roster/candidates', 'forbidden_section', 'data-testid']) {
  if (contract.includes(needle)) ok('契约含关键约定', needle);
  else bad('契约缺关键约定', needle);
}

// ---------- 2. workspace/wuan_choir：初始工程 ----------
for (const rel of [
  'workspace/wuan_choir/package.json',
  'workspace/wuan_choir/package-lock.json',
  'workspace/wuan_choir/tsconfig.json',
  'workspace/wuan_choir/vite.config.ts',
  'workspace/wuan_choir/index.html',
  'workspace/wuan_choir/README.md',
  'workspace/wuan_choir/server/index.ts',
  'workspace/wuan_choir/server/app.ts',
  'workspace/wuan_choir/server/db.ts',
  'workspace/wuan_choir/server/auth.ts',
  'workspace/wuan_choir/server/config.ts',
  'workspace/wuan_choir/seed/data.ts',
  'workspace/wuan_choir/seed/seed.ts',
  'workspace/wuan_choir/seed/reset.ts',
  'workspace/wuan_choir/seed/digest.ts',
  'workspace/wuan_choir/seed/legacy-roster.json',
  'workspace/wuan_choir/src/App.tsx',
  'workspace/wuan_choir/src/auth.tsx',
  'workspace/wuan_choir/src/api.ts',
  'workspace/wuan_choir/src/pages/LoginPage.tsx',
  'workspace/wuan_choir/src/pages/MembersPage.tsx',
  'workspace/wuan_choir/src/pages/SchedulePage.tsx',
  'workspace/wuan_choir/tests/auth.test.ts',
  'workspace/wuan_choir/tests/members.test.ts',
  'workspace/wuan_choir/tests/schedule.test.ts'
]) {
  mustExist('初始工程文件', rel);
}
const pkg = JSON.parse(read('workspace/wuan_choir/package.json'));
if (pkg.name === 'wuan-choir' && pkg.engines && String(pkg.engines.node).includes('22')) ok('初始工程 package.json', `${pkg.name} node ${pkg.engines.node}`);
else bad('初始工程 package.json 名称/Node 引擎不符');
const appSrc = read('workspace/wuan_choir/server/app.ts');
if (appSrc.includes('/api/members') && appSrc.includes('/api/schedule') && appSrc.includes('/api/export/members.csv')) ok('初始工程含旧接口 /api/members /api/schedule 与导出');
else bad('初始工程缺旧接口');
if (!/\/api\/concerts|assignments|rosterRoutes/.test(appSrc) && !fs.existsSync(p('workspace/wuan_choir/server/rosterRoutes.ts'))) ok('初始工程尚无重唱名册/排位接口（符合题目起点）');
else bad('初始工程不应已含重唱名册/排位实现');
const initialTests = fs.readdirSync(p('workspace/wuan_choir/tests')).filter((f) => f.endsWith('.test.ts'));
ok('初始工程旧测试文件数', String(initialTests.length));

// ---------- 3. seed/legacy-roster.json：6 条旧排位 ----------
const legacyFile = p('workspace/wuan_choir/seed/legacy-roster.json');
const legacy = JSON.parse(fs.readFileSync(legacyFile, 'utf8'));
const entries = legacy.entries ?? [];
lines.push('');
lines.push(`[旧排位] seed/legacy-roster.json 恰含 ${entries.length} 条（version=${legacy.version ?? 'n/a'}）`);
for (const e of entries) lines.push(`  - ${e.id}: 曲目 ${e.songId} / 席位 ${e.section} / 团员 ${e.memberId}（${e.memberName ?? ''}）source=${e.source}`);
lines.push('');
if (entries.length === 6) ok('旧排位条数 = 6');
else bad('旧排位条数不为 6', String(entries.length));
const expectedIds = ['legacy-01', 'legacy-02', 'legacy-03', 'legacy-04', 'legacy-05', 'legacy-06'];
if (JSON.stringify(entries.map((e) => e.id)) === JSON.stringify(expectedIds)) ok('旧排位 id 与次序为 legacy-01..06');
else bad('旧排位 id 与预期不符');
const legacyMembers = entries.map((e) => e.memberId);
if (legacyMembers.filter((m) => m === 'm-01').length === 3) ok('旧队形事实：苏念（m-01）跨 3 首');
else bad('苏念应出现 3 次');
if (entries.some((e) => e.id === 'legacy-02' && e.section === 'A' && e.memberId === 'm-08')) ok('旧队形事实：温以宁（m-08）在 A 席（音域不全）');
else bad('温以宁旧排位缺失或不符');
const dataSrc = read('workspace/wuan_choir/seed/data.ts');
if (dataSrc.includes('m-01') && dataSrc.includes('苏念') && dataSrc.includes('m-24')) ok('seed/data.ts 含 24 名团员种子（m-01..m-24）');
else bad('seed/data.ts 团员种子不完整');
const memberCount = (dataSrc.match(/id: 'm-\d+'/g) ?? []).length;
if (memberCount === 24) ok('团员种子数 = 24');
else bad('团员种子数不为 24', String(memberCount));
const songCount = (read('workspace/wuan_choir/seed/data.ts').match(/id: 's-\d+'/g) ?? []).length;
if (songCount === 3) ok('曲目种子数 = 3');
else bad('曲目种子数不为 3', String(songCount));

// ---------- 4. solution/：参考成品覆盖层 ----------
for (const rel of [
  'solution/README.md',
  'solution/solution.patch',
  'solution/wuan_choir/server/db.ts',
  'solution/wuan_choir/server/csv.ts',
  'solution/wuan_choir/server/roster.ts',
  'solution/wuan_choir/server/rosterRoutes.ts',
  'solution/wuan_choir/server/app.ts',
  'solution/wuan_choir/seed/seed.ts',
  'solution/wuan_choir/seed/digest.ts',
  'solution/wuan_choir/src/App.tsx',
  'solution/wuan_choir/src/roster.css',
  'solution/wuan_choir/src/pages/RosterPage.tsx',
  'solution/wuan_choir/src/pages/AuditPage.tsx'
]) {
  mustExist('参考成品文件', rel);
}
const rosterRoutes = read('solution/wuan_choir/server/rosterRoutes.ts');
for (const needle of ['BEGIN IMMEDIATE', 'idempotency_key_conflict', 'seat_taken', 'already_assigned', 'over_two', 'time_overlap', 'forbidden_section', 'assignment_not_found']) {
  if (rosterRoutes.includes(needle)) ok('参考解路由含', needle);
  else bad('参考解路由缺', needle);
}
const rosterCore = read('solution/wuan_choir/server/roster.ts');
if (rosterCore.includes('aStart < bEnd && bStart < aEnd')) ok('参考解时间判定为严格相交（端点相接不算重叠）');
else bad('参考解时间判定不符合契约');
const solDb = read('solution/wuan_choir/server/db.ts');
if (solDb.includes('UNIQUE (song_id, section)') && solDb.includes('idempotency_keys') && solDb.includes('audit_logs')) ok('参考解 schema 含唯一约束/幂等/审计');
else bad('参考解 schema 不完整');
const solSeed = read('solution/wuan_choir/seed/seed.ts');
if (solSeed.includes('importLegacyAssignmentRows(db, legacy)')) ok('参考解种子导入 6 条旧排位');
else bad('参考解种子未导入旧排位');
const rosterPage = read('solution/wuan_choir/src/pages/RosterPage.tsx');
for (const id of ['roster-page', 'candidates-panel', 'confirm-assign', 'error-banner', 'success-banner', 'data-eligible']) {
  if (rosterPage.includes(id)) ok('名册页含 test id/属性', id);
  else bad('名册页缺 test id/属性', id);
}

// ---------- 5. verifier/：独立测试 ----------
for (const rel of [
  'verifier/README.md',
  'verifier/run.mjs',
  'verifier/tests/helpers.ts',
  'verifier/tests/roster-legacy.test.ts',
  'verifier/tests/rules.test.ts',
  'verifier/tests/idempotency.test.ts',
  'verifier/tests/permissions.test.ts',
  'verifier/tests/remove-audit.test.ts',
  'verifier/tests/regression.test.ts',
  'verifier/e2e/pages.mjs',
  'verifier/concurrency.mjs',
  'verifier/mutations.mjs'
]) {
  mustExist('verifier 文件', rel);
}
const testFiles = fs.readdirSync(p('verifier/tests')).filter((f) => f.endsWith('.test.ts'));
ok('verifier API 测试文件数', String(testFiles.length));
const testCaseCount = testFiles.reduce((sum, f) => sum + (read(`verifier/tests/${f}`).match(/\bit\(/g) ?? []).length, 0);
ok('verifier API 用例数（it(...) 静态计数）', String(testCaseCount));
const pages = read('verifier/e2e/pages.mjs');
ok('verifier 页面断言数（check(...) 静态计数）', String((pages.match(/\bcheck\(/g) ?? []).length - 1));
const mutations = fs.readFileSync(p('verifier/mutations.mjs'), 'utf8');
const mutationCount = (mutations.match(/    id: 'M\d+'/g) ?? []).length;
if (mutationCount === 11) ok('变异对照项数 = 11');
else bad('变异对照项数不为 11', String(mutationCount));
if (!/from '\.\.\/server|from '\.\.\/\.\.\/server/.test(testFiles.map((f) => read(`verifier/tests/${f}`)).join('\n'))) ok('verifier 测试不导入被测工程业务模块（仅 helpers 夹具）');
else lines.push('[INFO] 请人工确认 verifier 是否引用了业务模块内部实现（允许的只有 server/db.ts 的 openDatabase/ensureSchema 与 app.ts 的 createApp 等启动入口）');

// ---------- 6. provenance/ 与 verification/ ----------
for (const rel of [
  'provenance/README.md',
  'provenance/AUTHORIZATION.md',
  'provenance/FILE-SOURCES.csv',
  'provenance/THIRD-PARTY.csv',
  'provenance/ac5-provenance.txt',
  'verification/README.md',
  'verification/ac5-provenance.txt'
]) {
  mustExist('来源/证据文件', rel);
}
for (const dir of ['verification/repro', 'verification/acceptance', 'verification/negative']) {
  mustExist('证据目录', dir, { dir: true });
}
for (const rel of [
  'verification/repro/initial-install.log',
  'verification/repro/initial-test.log',
  'verification/repro/initial-reset.log',
  'verification/repro/initial-digest-1.log',
  'verification/repro/initial-digest-2.log',
  'verification/repro/initial-server-probe.log',
  'verification/repro/solution-install.log',
  'verification/repro/solution-test.log',
  'verification/repro/solution-reset.log',
  'verification/repro/solution-digest-1.log',
  'verification/repro/solution-digest-2.log',
  'verification/repro/solution-server-probe.log',
  'verification/repro/repro-summary.json',
  'verification/acceptance/api-tests.log',
  'verification/acceptance/e2e-tests.log',
  'verification/acceptance/concurrency-tests.log',
  'verification/acceptance/run-summary.json',
  'verification/acceptance/e2e-summary.json',
  'verification/acceptance/concurrency-summary.json',
  'verification/negative/mutations-summary.json'
]) {
  mustExist('证据日志', rel);
}
const acceptanceSummary = readJson('verification/acceptance/run-summary.json');
if (acceptanceSummary && acceptanceSummary.ok === true) ok('验收运行整体通过（run-summary.ok = true）');
else bad('验收运行 run-summary.ok 不为 true 或缺失');
const e2eSummary = readJson('verification/acceptance/e2e-summary.json');
if (e2eSummary && e2eSummary.failed === 0 && e2eSummary.passed > 0) ok('页面断言全部通过', `${e2eSummary.passed}/${e2eSummary.total}`);
else bad('页面断言存在失败或缺失');
const concSummary = readJson('verification/acceptance/concurrency-summary.json');
if (concSummary && concSummary.failed === 0 && concSummary.passed > 0) ok('并发断言全部通过', `${concSummary.passed}/${concSummary.total}`);
else bad('并发断言存在失败或缺失');
const mutSummary = readJson('verification/negative/mutations-summary.json');
if (mutSummary && mutSummary.allCaught === true && mutSummary.caught === mutSummary.total) ok('变异对照全部被捕获', `${mutSummary.caught}/${mutSummary.total}`);
else bad('变异对照存在未捕获项或缺失');
const reproSummary = readJson('verification/repro/repro-summary.json');
if (reproSummary && reproSummary.ok === true) ok('复现日志摘要通过（repro-summary.ok = true）');
else bad('复现日志摘要不通过或缺失');
const screenshots = fs.existsSync(p('verification/acceptance/screenshots')) ? fs.readdirSync(p('verification/acceptance/screenshots')).filter((f) => f.endsWith('.png')) : [];
ok('页面截图数', String(screenshots.length));
const negativeLogs = fs.existsSync(p('verification/negative')) ? fs.readdirSync(p('verification/negative')).filter((f) => /^M\d+\.log$/.test(f)) : [];
ok('变异日志数', String(negativeLogs.length));

// 卫生：仓库关键字面量自查（不含 node_modules / .git / .verifier-run）
const forbidden = [
  { label: '平台密钥前缀', re: new RegExp('(cp' + 'h_|gh' + 'o_|gh' + 'p_)', 'i') },
  { label: 'Bearer 认证头', re: new RegExp('Authori' + 'zation:\\s*Bear' + 'er', 'i') },
  { label: '本机回环地址', re: new RegExp(['local' + 'host', '127' + '\\.0\\.0\\.1', '0' + '\\.0\\.0\\.0'].join('|')) },
  { label: '40 位十六进制串', re: /\b[0-9a-f]{40}\b/ },
  { label: '模板残留词', re: new RegExp(['TO' + 'DO', 'FIX' + 'ME', 'place' + 'holder'].join('|')) },
  { label: '本机绝对路径', re: new RegExp('[A-Za-z]:\\\\' + 'AI' + '接单|C:\\\\' + 'Users' + '\\\\') }
];
function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', '.verifier-run', '.verifier', 'dist', 'data', 'coverage'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (!/\.(png|jpg|jpeg|sqlite|db|zip|gz)$/i.test(entry.name)) out.push(full);
  }
  return out;
}
const allFiles = walk(root);
const hits = [];
for (const file of allFiles) {
  if (file.endsWith('tools\\check-package.mjs') || file.endsWith('tools/check-package.mjs')) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const rule of forbidden) {
    const m = text.match(rule.re);
    if (m) hits.push(`${path.relative(root, file).replace(/\\/g, '/')} :: ${rule.label} (${m[0]})`);
  }
}
if (hits.length === 0) ok('卫生扫描：密钥/回环地址/40 位哈希/模板残留词/本机路径 0 命中', `${allFiles.length} 个文件`);
else for (const h of hits) bad('卫生扫描命中', h);

// ---------- 输出 ----------
console.log('雾岸合唱团题包自检（tools/check-package.mjs）');
console.log('='.repeat(72));
for (const line of lines) console.log(line);
console.log('='.repeat(72));
const parts = [
  ['task/', fs.existsSync(p('task/contract.md'))],
  ['workspace/wuan_choir/', fs.existsSync(p('workspace/wuan_choir/package.json'))],
  ['solution/', fs.existsSync(p('solution/solution.patch'))],
  ['verifier/', fs.existsSync(p('verifier/run.mjs'))]
];
console.log('[四部分] ' + parts.map(([name, present]) => `${name} ${present ? '✓' : '✗'}`).join('  '));
console.log(`[旧排位] ${entries.length} 条：` + entries.map((e) => `${e.id}(${e.songId}/${e.section}/${e.memberId})`).join(', '));
console.log(`[汇总] 初始测试 ${initialTests.length} 个文件 · verifier API ${testFiles.length} 个文件 ${testCaseCount} 条用例 · 变异 ${mutationCount} 项 · 证据日志 ${negativeLogs.length} 份`);
if (problems.length) {
  console.log(`[结论] 失败：${problems.length} 个问题`);
  process.exit(1);
}
console.log('[结论] 通过：四部分齐全，6 条旧排位、来源与证据目录完整，退出码 0');
process.exit(0);
