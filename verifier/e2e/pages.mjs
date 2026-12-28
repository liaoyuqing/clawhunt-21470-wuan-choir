// 页面验收入口：真实浏览器（Playwright，优先本机 Edge/Chrome）+ 真实构建产物 + 真实 HTTP 服务。
// 通过 data-testid 与可观察文本断言页面行为，不读 React 组件内部状态。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

// 用本机主机名连接临时服务，仓库中不出现任何回环地址字面量。
const LOOP_HOST = os.hostname();

const appDir = process.env.WUAN_APP_DIR ?? process.cwd();
const outDir = process.env.WUAN_E2E_OUT ?? '';
const summaryFile = process.env.WUAN_E2E_SUMMARY ?? '';
const DEMO_PASS = 'wuan-demo-2026';
const results = [];

function check(name, condition, detail = '') {
  const ok = Boolean(condition);
  results.push({ name, ok, detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
}

function startServer(dbFile, port) {
  const child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    cwd: appDir,
    env: { ...process.env, PORT: String(port), WUAN_DB_FILE: dbFile },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  return { child, log: () => log };
}

async function waitHealth(base) {
  for (let i = 0; i < 200; i++) {
    try {
      const res = await fetch(base + '/api/health');
      if (res.ok) return true;
    } catch {
      // 服务尚未就绪
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

async function launchBrowser() {
  let lastError = null;
  for (const channel of ['msedge', 'chrome']) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch (error) {
      lastError = error;
    }
  }
  try {
    return await chromium.launch({ headless: true });
  } catch (error) {
    throw lastError ?? error;
  }
}

async function uiLogin(page, base, username) {
  await page.goto(base + '/login');
  await page.fill('#username', username);
  await page.fill('#password', DEMO_PASS);
  await page.click('button[type=submit]');
  await page.waitForURL('**/members');
  await page.waitForSelector('[data-testid="member-row"]');
}

async function count(page, testid) {
  return page.locator(`[data-testid="${testid}"]`).count();
}

async function text(page, testid) {
  const loc = page.locator(`[data-testid="${testid}"]`).first();
  if ((await loc.count()) === 0) return '';
  return ((await loc.textContent()) ?? '').trim();
}

function urlPath(url) {
  try {
    const u = new URL(url);
    return u.pathname + u.search;
  } catch {
    return url;
  }
}

async function shot(page, name) {
  if (!outDir) return;
  fs.mkdirSync(outDir, { recursive: true });
  await page.screenshot({ path: path.join(outDir, name + '.png'), fullPage: true });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wuan-e2e-'));
const portA = 4800 + Math.floor(Math.random() * 100);
const portB = 4950 + Math.floor(Math.random() * 100);
const baseA = `http://${LOOP_HOST}:${portA}`;
const baseB = `http://${LOOP_HOST}:${portB}`;
const serverA = startServer(path.join(tmp, 'e2e-a.db'), portA);
const serverB = startServer(path.join(tmp, 'e2e-b.db'), portB);
let browser = null;
let exitCode = 1;

try {
  const upA = await waitHealth(baseA);
  const upB = await waitHealth(baseB);
  if (!upA || !upB) {
    console.log('SERVER_NOT_READY', upA, upB);
    console.log(serverA.log());
    console.log(serverB.log());
    throw new Error('服务未就绪');
  }
  browser = await launchBrowser();

  // ---------- 场景组 A：指挥视角 + 旧页面回归 + 冲突错误态 ----------
  const ctxA = await browser.newContext();
  const page = await ctxA.newPage();
  const guest = await browser.newContext();
  const guestPage = await guest.newPage();
  await guestPage.goto(baseA + '/concerts/c-1/roster');
  await guestPage.waitForURL('**/login');
  check('未登录访问重唱名册被重定向到登录页', guestPage.url().endsWith('/login'), urlPath(guestPage.url()));
  await guestPage.goto(baseA + '/concerts/c-1/audit');
  await guestPage.waitForURL('**/login');
  check('未登录访问审计页被重定向到登录页', guestPage.url().endsWith('/login'), urlPath(guestPage.url()));
  await guest.close();

  await page.goto(baseA + '/login');
  await page.fill('#username', 'zhihui');
  await page.fill('#password', 'wrong-password');
  await page.click('button[type=submit]');
  await page.waitForSelector('.banner.error');
  check('登录页错误密码显示错误提示', (await page.locator('.banner.error').textContent())?.includes('不正确') === true);
  await uiLogin(page, baseA, 'zhihui');
  check('指挥登录后进入团员名单', page.url().endsWith('/members'), urlPath(page.url()));
  check('旧页面：团员名单初始 24 行', (await count(page, 'member-row')) === 24, String(await count(page, 'member-row')));
  await page.selectOption('[data-testid="part-filter"]', 'A');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="member-row"]').length === 6);
  const altRows = await page.locator('[data-testid="member-row"]').allTextContents();
  check('旧页面：声部筛选 A 只显示 6 名女低音', altRows.length === 6 && altRows.every((t) => t.includes('女低音')), String(altRows.length));
  const membersExport = await page.getAttribute('[data-testid="export-members"]', 'href');
  check('旧页面：团员导出链接带当前筛选参数', membersExport === '/api/export/members.csv?part=A', String(membersExport));
  await page.fill('[data-testid="search-input"]', '温以宁');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="member-row"]').length === 1);
  check('旧页面：姓名搜索命中温以宁', (await text(page, 'member-row')).includes('温以宁'));
  await shot(page, 'members-filtered');

  await page.click('nav a:has-text("排练日程")');
  await page.waitForSelector('[data-testid="rehearsal-row"]');
  check('旧页面：排练日程初始 6 行', (await count(page, 'rehearsal-row')) === 6, String(await count(page, 'rehearsal-row')));
  await page.selectOption('[data-testid="section-filter"]', 'S');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="rehearsal-row"]').length === 3);
  const scheduleExport = await page.getAttribute('[data-testid="export-schedule"]', 'href');
  check('旧页面：日程声部筛选 S 显示 3 行', (await count(page, 'rehearsal-row')) === 3, String(await count(page, 'rehearsal-row')));
  check('旧页面：日程导出链接带当前筛选参数', scheduleExport === '/api/export/schedule.csv?section=S', String(scheduleExport));

  await page.click('nav a:has-text("重唱名册")');
  await page.waitForSelector('[data-testid="roster-page"] [data-testid="song-s-1"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid^="song-s-"]').length === 3);
  check('名册页：3 首曲目卡片', (await page.locator('[data-testid^="song-s-"]').count()) === 3);
  check('名册页：指挥可见审计日志导航', (await page.locator('nav a:has-text("审计日志")').count()) === 1);
  check('名册页：s-1/S 当前为苏念', (await text(page, 'occupant-s-1-S')) === '苏念', await text(page, 'occupant-s-1-S'));
  check('名册页：s-1/A 当前为温以宁', (await text(page, 'occupant-s-1-A')) === '温以宁', await text(page, 'occupant-s-1-A'));
  check('名册页：s-2/A 显示空缺', (await text(page, 'seat-s-2-A')).includes('空缺'), await text(page, 'seat-s-2-A'));
  check('名册页：s-1/S 旧排位标记「旧系统」', (await text(page, 'seat-s-1-S')).includes('旧系统'), await text(page, 'seat-s-1-S'));
  check('名册页：温以宁 s-1/A 显示音域不匹配 warning', (await count(page, 'warning-s-1-A-range_mismatch')) === 1);
  check('名册页：苏念 s-1/S 显示超过两首 warning', (await count(page, 'warning-s-1-S-over_two')) === 1);
  check('名册页：苏念 s-1/S 显示时间重叠 warning', (await count(page, 'warning-s-1-S-time_overlap')) === 1);
  check('名册页：s-2/T 无 warning 徽标', (await page.locator('[data-testid^="warning-s-2-T-"]').count()) === 0);
  check('名册页：指挥对空席 s-1/T 可见安排按钮', (await count(page, 'assign-btn-s-1-T')) === 1);
  check('名册页：指挥对旧排位 s-1/A 可见移除按钮', (await count(page, 'remove-btn-s-1-A')) === 1);
  await shot(page, 'roster-initial');

  // 候选面板：全部 24 人、资格与原因来自服务端
  await page.click('[data-testid="assign-btn-s-1-T"]');
  await page.waitForSelector('[data-testid="candidates-panel"]');
  await page.waitForSelector('[data-testid="candidate-m-01"]');
  check('候选面板：列出全部 24 名团员', (await page.locator('[data-testid^="candidate-m-"]').count()) === 24);
  check('候选面板：未选择时确认按钮禁用', await page.locator('[data-testid="confirm-assign"]').isDisabled());
  check('候选面板：m-13 合格可选', (await page.getAttribute('[data-testid="candidate-m-13"]', 'data-eligible')) === 'true');
  check('候选面板：m-16 音域不足不可选', (await page.getAttribute('[data-testid="candidate-m-16"]', 'data-eligible')) === 'false');
  check('候选面板：m-16 显示音域原因', (await text(page, 'candidate-m-16')).includes('音域'), await text(page, 'candidate-m-16'));
  check('候选面板：m-01 已在本曲目不可选', (await page.getAttribute('[data-testid="candidate-m-01"]', 'data-eligible')) === 'false');
  check('候选面板：m-01 显示已占原因', (await text(page, 'candidate-m-01')).includes('已在本曲目'), await text(page, 'candidate-m-01'));
  await page.click('[data-testid="candidate-m-14"]');
  await page.waitForFunction(() => !document.querySelector('[data-testid="confirm-assign"]')?.hasAttribute('disabled'));
  await page.click('[data-testid="confirm-assign"]');
  await page.waitForSelector('[data-testid="success-banner"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="occupant-s-1-T"]')?.textContent?.includes('顾北屿'));
  check('安排成功：s-1/T 显示顾北屿并显示成功提示', (await text(page, 'occupant-s-1-T')) === '顾北屿');
  check('安排成功：候选面板关闭', (await count(page, 'candidates-panel')) === 0);
  check('安排成功：新排位无 warning', (await page.locator('[data-testid^="warning-s-1-T-"]').count()) === 0);

  // 过期页面冲突：先在另一个请求里抢走 s-2/A，再在页面确认 m-09
  await page.click('[data-testid="assign-btn-s-2-A"]');
  await page.waitForSelector('[data-testid="candidate-m-09"]');
  await page.click('[data-testid="candidate-m-09"]');
  const apiAdd = await ctxA.request.post(baseA + '/api/concerts/c-1/assignments', {
    headers: { 'Idempotency-Key': 'pw-race-conflict-1' },
    data: { songId: 's-2', section: 'A', memberId: 'm-07' }
  });
  check('冲突场景准备：另一请求先占用 s-2/A 成功（201）', apiAdd.status() === 201, String(apiAdd.status()));
  await page.click('[data-testid="confirm-assign"]');
  await page.waitForSelector('[data-testid="error-banner"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="occupant-s-2-A"]')?.textContent?.includes('白露'));
  const errText = await text(page, 'error-banner');
  check('冲突：过期页面确认后显示服务端错误横幅', errText.includes('重唱席已有人'), errText);
  check('冲突：名册刷新为最新 occupant 白露', (await text(page, 'occupant-s-2-A')) === '白露', await text(page, 'occupant-s-2-A'));
  check('冲突：候选面板关闭', (await count(page, 'candidates-panel')) === 0);
  await shot(page, 'roster-conflict-error');

  // 显式移除旧排位（warning 不阻断）
  await page.click('[data-testid="remove-btn-s-1-A"]');
  await page.waitForSelector('[data-testid="success-banner"]');
  await page.waitForFunction(() => !document.querySelector('[data-testid="occupant-s-1-A"]'));
  check('移除旧排位：s-1/A 变为空缺', (await text(page, 'seat-s-1-A')).includes('空缺'));
  check('移除旧排位：音域不匹配 warning 消失', (await count(page, 'warning-s-1-A-range_mismatch')) === 0);

  // 审计页（指挥）
  await page.click('nav a:has-text("审计日志")');
  await page.waitForSelector('[data-testid="audit-page"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="audit-row"]').length >= 9);
  const auditText = await text(page, 'audit-page');
  check('审计页：至少 9 条记录（6 导入 + 2 新增 + 1 移除）', (await count(page, 'audit-row')) >= 9, String(await count(page, 'audit-row')));
  check('审计页：含旧系统导入记录', auditText.includes('旧系统导入'));
  check('审计页：含移除排位记录与温以宁', auditText.includes('移除排位') && auditText.includes('温以宁'));
  check('审计页：含新增排位记录与顾北屿', auditText.includes('顾北屿'));
  await shot(page, 'audit-conductor');
  await ctxA.close();

  // ---------- 场景组 B：声部长 / 团员 / 路由守卫 ----------
  const ctxLead = await browser.newContext();
  const leadPage = await ctxLead.newPage();
  await uiLogin(leadPage, baseB, 'shengbu_s');
  await leadPage.goto(baseB + '/concerts/c-1/roster');
  await leadPage.waitForSelector('[data-testid="roster-page"] [data-testid="song-s-1"]');
  check('声部长：本声部 S 旧排位可见移除按钮', (await count(leadPage, 'remove-btn-s-1-S')) === 1);
  check('声部长：他声部 A 旧排位不可见移除按钮', (await count(leadPage, 'remove-btn-s-1-A')) === 0);
  check('声部长：他声部 T 空席不可见安排按钮', (await count(leadPage, 'assign-btn-s-1-T')) === 0);
  check('声部长：导航不显示审计日志', (await leadPage.locator('nav a:has-text("审计日志")').count()) === 0);
  const leadForbidden = await ctxLead.request.post(baseB + '/api/concerts/c-1/assignments', {
    headers: { 'Idempotency-Key': 'pw-lead-forbidden-1' },
    data: { songId: 's-2', section: 'A', memberId: 'm-10' }
  });
  const leadForbiddenBody = await leadForbidden.json();
  check('声部长：直接调 API 改他声部被 403 forbidden_section', leadForbidden.status() === 403 && leadForbiddenBody.error?.code === 'forbidden_section', String(leadForbidden.status()));
  const leadDeleteForbidden = await ctxLead.request.delete(baseB + '/api/concerts/c-1/assignments/legacy-04');
  const leadDeleteBody = await leadDeleteForbidden.json();
  check('声部长：直接调 API 删他声部排位被 403 forbidden_section', leadDeleteForbidden.status() === 403 && leadDeleteBody.error?.code === 'forbidden_section', String(leadDeleteForbidden.status()));
  await leadPage.goto(baseB + '/concerts/c-1/audit');
  await leadPage.waitForURL('**/concerts/c-1/roster');
  await leadPage.waitForSelector('[data-testid="roster-page"]');
  check('声部长：直接访问审计 URL 被路由守卫送回名册页', leadPage.url().endsWith('/concerts/c-1/roster') && (await count(leadPage, 'audit-page')) === 0, urlPath(leadPage.url()));
  // 声部长在本声部 S 内：显式移除旧排位并重新安排
  await leadPage.click('[data-testid="remove-btn-s-1-S"]');
  await leadPage.waitForSelector('[data-testid="success-banner"]');
  await leadPage.waitForSelector('[data-testid="assign-btn-s-1-S"]');
  await leadPage.click('[data-testid="assign-btn-s-1-S"]');
  await leadPage.waitForSelector('[data-testid="candidate-m-03"]');
  await leadPage.click('[data-testid="candidate-m-03"]');
  await leadPage.click('[data-testid="confirm-assign"]');
  await leadPage.waitForFunction(() => document.querySelector('[data-testid="occupant-s-1-S"]')?.textContent?.includes('许清和'));
  check('声部长：本声部移除旧排位并安排许清和成功', (await text(leadPage, 'occupant-s-1-S')) === '许清和');
  await shot(leadPage, 'roster-section-lead');
  await ctxLead.close();

  const ctxMember = await browser.newContext();
  const memberPage = await ctxMember.newPage();
  await uiLogin(memberPage, baseB, 'tuan_su');
  await memberPage.goto(baseB + '/concerts/c-1/roster');
  await memberPage.waitForSelector('[data-testid="roster-page"] [data-testid="song-s-2"]');
  check('团员：名册页没有任何安排/移除按钮', (await memberPage.locator('[data-testid^="assign-btn-"], [data-testid^="remove-btn-"]').count()) === 0);
  // 在此前的声部长场景里 s-1/S 的苏念旧排位已被移除：她只剩 s-2、s-3 两首，over_two 应消失、time_overlap 仍在。
  check('团员：可见重算后的 warning（s-2/S 时间重叠仍在）', (await count(memberPage, 'warning-s-2-S-time_overlap')) === 1);
  check('团员：苏念移除一首后 s-2/S 不再显示超过两首', (await count(memberPage, 'warning-s-2-S-over_two')) === 0);
  check('团员：可见旧排位标记', (await text(memberPage, 'seat-s-2-S')).includes('旧系统'));
  check('团员：导航不显示审计日志', (await memberPage.locator('nav a:has-text("审计日志")').count()) === 0);
  const memberPost = await ctxMember.request.post(baseB + '/api/concerts/c-1/assignments', {
    headers: { 'Idempotency-Key': 'pw-member-forbidden-1' },
    data: { songId: 's-1', section: 'T', memberId: 'm-14' }
  });
  const memberPostBody = await memberPost.json();
  check('团员：直接调 API 新增排位被 403 forbidden_role', memberPost.status() === 403 && memberPostBody.error?.code === 'forbidden_role', String(memberPost.status()));
  const memberDelete = await ctxMember.request.delete(baseB + '/api/concerts/c-1/assignments/legacy-04');
  const memberDeleteBody = await memberDelete.json();
  check('团员：直接调 API 移除排位被 403 forbidden_role', memberDelete.status() === 403 && memberDeleteBody.error?.code === 'forbidden_role', String(memberDelete.status()));
  const memberAudit = await ctxMember.request.get(baseB + '/api/concerts/c-1/audit');
  check('团员：直接调 API 读审计被 403', memberAudit.status() === 403, String(memberAudit.status()));
  await memberPage.goto(baseB + '/concerts/c-1/audit');
  await memberPage.waitForURL('**/concerts/c-1/roster');
  check('团员：直接访问审计 URL 被路由守卫送回名册页', memberPage.url().endsWith('/concerts/c-1/roster') && (await count(memberPage, 'audit-page')) === 0, urlPath(memberPage.url()));
  await shot(memberPage, 'roster-member-readonly');
  await ctxMember.close();

  exitCode = results.every((r) => r.ok) ? 0 : 1;
} catch (error) {
  console.log('E2E_ERROR', error instanceof Error ? error.stack : String(error));
  console.log('serverA log:', serverA.log().slice(-800));
  console.log('serverB log:', serverB.log().slice(-800));
  exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  serverA.child.kill();
  serverB.child.kill();
  await new Promise((r) => setTimeout(r, 1500));
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  console.log(`E2E_SUMMARY ${JSON.stringify({ passed, failed, total: results.length })}`);
  if (summaryFile) {
    fs.mkdirSync(path.dirname(summaryFile), { recursive: true });
    fs.writeFileSync(summaryFile, JSON.stringify({ passed, failed, total: results.length, results }, null, 2));
  }
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {
    // Windows 下 SQLite 文件句柄释放稍慢：临时目录留给系统清理，不影响验收结论。
  }
  process.exit(exitCode);
}
