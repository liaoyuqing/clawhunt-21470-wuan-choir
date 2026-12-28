// 独立 verifier 一键运行：组装参考成品（初始工程 + solution 覆盖层）→ 安装 → 类型检查 → 构建 →
// API 测试（Vitest + Supertest/真实 SQLite）→ 页面测试（Playwright）→ 并发测试（双进程）→ 可选变异对照。
//
// 用法：
//   node verifier/run.mjs                 # 默认在仓库内 .verifier-run/app 组装并运行 API + 页面 + 并发
//   node verifier/run.mjs --app <dir>     # 对已准备好的工程目录运行（跳过组装与 npm ci）
//   node verifier/run.mjs --mutations     # 追加 AC4 变异对照（会在 app 内临时注入缺陷并恢复）
//   node verifier/run.mjs --logs <dir>    # 把各步骤原始输出与 summary JSON 写入目录（例如仓库 verification/acceptance）
//   node verifier/run.mjs --keep          # 保留 .verifier-run/app
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const args = process.argv.slice(2);
function argOf(name, fallback = '') {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] && !args[index + 1].startsWith('--') ? args[index + 1] : fallback;
}
function hasFlag(name) {
  return args.includes(name);
}
const logsDir = argOf('--logs', '');
const providedApp = argOf('--app', '');
const withMutations = hasFlag('--mutations');
const keep = hasFlag('--keep');
const runRoot = path.join(repoRoot, '.verifier-run');
const appDir = providedApp ? path.resolve(providedApp) : path.join(runRoot, 'app');

if (logsDir) fs.mkdirSync(path.resolve(logsDir), { recursive: true });
const logsRoot = logsDir ? path.resolve(logsDir) : '';
// 负向对照（变异）证据固定落在 verification/negative：logs=<repo>/verification/acceptance 时取同级 negative。
const negativeRoot = logsRoot
  ? path.basename(logsRoot) === 'acceptance'
    ? path.join(path.dirname(logsRoot), 'negative')
    : path.join(logsRoot, 'mutations')
  : '';
const summary = { steps: [], ok: true, appDir: providedApp ? 'provided' : '.verifier-run/app' };

function copyDir(src, dst, skip) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (skip && skip.has(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function runStep(name, command, commandArgs, extraEnv = {}) {
  console.log(`\n=== ${name} ===`);
  const started = Date.now();
  const res = spawnSync(command, commandArgs, {
    cwd: appDir,
    env: { ...process.env, ...extraEnv },
    encoding: 'utf8',
    timeout: 900000,
    shell: process.platform === 'win32' && /\.cmd$/i.test(command),
    maxBuffer: 64 * 1024 * 1024
  });
  const output = `${res.stdout ?? ''}${res.stderr ?? ''}`;
  if (output) process.stdout.write(output.endsWith('\n') ? output : output + '\n');
  if (res.error) console.log(`STEP_ERROR ${name}: ${res.error.message}`);
  const code = res.status ?? 1;
  if (logsRoot) {
    fs.writeFileSync(path.join(logsRoot, `${name}.log`), `# ${name}\n# exit=${code} elapsedMs=${Date.now() - started}\n\n${output}`);
  }
  summary.steps.push({ name, exitCode: code, elapsedMs: Date.now() - started });
  if (code !== 0) summary.ok = false;
  return code;
}

if (!providedApp) {
  // 组装：初始工程 + 参考成品覆盖层
  if (fs.existsSync(appDir)) fs.rmSync(appDir, { recursive: true, force: true });
  const skip = new Set(['node_modules', 'dist', 'data', '.verifier', '.verifier-run', 'coverage']);
  copyDir(path.join(repoRoot, 'workspace', 'wuan_choir'), appDir, skip);
  copyDir(path.join(repoRoot, 'solution', 'wuan_choir'), appDir);
  console.log('assembled app:', appDir);
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  runStep('install', npm, ['ci', '--no-audit', '--no-fund']);
  if (!summary.ok) {
    console.log('RUN_SUMMARY', JSON.stringify(summary));
    process.exit(1);
  }
} else {
  if (!fs.existsSync(path.join(appDir, 'package.json'))) {
    console.error('--app 指向的目录不是可运行工程（缺 package.json）:', appDir);
    process.exit(2);
  }
  if (!fs.existsSync(path.join(appDir, 'node_modules'))) {
    console.error('--app 目录缺 node_modules，请先在该目录执行 npm ci');
    process.exit(2);
  }
}

// 类型检查与构建（页面测试需要 dist；构建失败直接终止）
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
if (runStep('typecheck', npm, ['run', 'typecheck']) !== 0) {
  console.log('RUN_SUMMARY', JSON.stringify(summary));
  process.exit(1);
}
if (runStep('build', npm, ['run', 'build']) !== 0) {
  console.log('RUN_SUMMARY', JSON.stringify(summary));
  process.exit(1);
}

// 把 verifier 文件复制进被测工程（测试用相对路径引用工程模块）
const testsDir = path.join(appDir, 'verifier-tests');
fs.rmSync(testsDir, { recursive: true, force: true });
copyDir(path.join(here, 'tests'), testsDir);
copyDir(path.join(here, 'e2e'), path.join(appDir, 'verifier-e2e'));
fs.copyFileSync(path.join(here, 'concurrency.mjs'), path.join(appDir, 'verifier-concurrency.mjs'));
if (withMutations) fs.copyFileSync(path.join(here, 'mutations.mjs'), path.join(appDir, 'verifier-mutations.mjs'));

const vitest = path.join('node_modules', 'vitest', 'vitest.mjs');
const apiExit = runStep('api-tests', process.execPath, [
  vitest,
  'run',
  'verifier-tests',
  '--reporter=verbose',
  '--testTimeout=60000',
  '--hookTimeout=60000'
]);

const e2eExit = runStep('e2e-tests', process.execPath, ['verifier-e2e/pages.mjs'], {
  WUAN_APP_DIR: appDir,
  WUAN_E2E_SUMMARY: logsRoot ? path.join(logsRoot, 'e2e-summary.json') : '',
  WUAN_E2E_OUT: logsRoot ? path.join(logsRoot, 'screenshots') : ''
});

const concExit = runStep('concurrency-tests', process.execPath, ['verifier-concurrency.mjs'], {
  WUAN_APP_DIR: appDir,
  WUAN_CONC_SUMMARY: logsRoot ? path.join(logsRoot, 'concurrency-summary.json') : ''
});

let mutationExit = null;
if (withMutations) {
  mutationExit = runStep('mutation-tests', process.execPath, [
    'verifier-mutations.mjs',
    '--app',
    appDir,
    '--logs',
    negativeRoot || path.join(runRoot, 'mutation-logs'),
    ...(hasFlag('--only') ? ['--only', argOf('--only')] : [])
  ], {
    WUAN_MUTATION_LOGS: negativeRoot,
    WUAN_MUTATION_SUMMARY: negativeRoot ? path.join(negativeRoot, 'mutations-summary.json') : ''
  });
}

if (!keep && !providedApp) {
  // 保留 .verifier-run/app 以便复查；此处不删除，保持可检查性。
}

summary.api = apiExit;
summary.e2e = e2eExit;
summary.concurrency = concExit;
summary.mutations = mutationExit;
if (logsRoot) fs.writeFileSync(path.join(logsRoot, 'run-summary.json'), JSON.stringify(summary, null, 2));
console.log('RUN_SUMMARY', JSON.stringify(summary));
process.exit(summary.ok ? 0 : 1);
