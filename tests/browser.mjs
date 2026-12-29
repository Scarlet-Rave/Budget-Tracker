// Drives the real app in an installed browser. Usage: npm run test:browser   (CHANNEL=msedge to use Edge)
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const CHANNEL = process.env.CHANNEL || 'chrome';
const PORT = CHANNEL === 'chrome' ? 4733 : 4734, URL_ = process.env.BASE || `http://127.0.0.1:${PORT}/`, OUT = `test-output/${CHANNEL}`; // separate, so two browsers can be tested at once
mkdirSync(OUT, { recursive: true });
const server = spawn(process.execPath, ['tools/serve.mjs'], { env: { ...process.env, PORT } });
await new Promise(r => server.stdout.once('data', r));
const browser = await chromium.launch({ channel: CHANNEL });
const failures = [];

async function open({ w = 1440, h = 900, hash = '#/', at = '2026-12-18T12:00:00', touch = false, reduce = true, init } = {}) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, reducedMotion: reduce ? 'reduce' : 'no-preference', acceptDownloads: true });
  c.setDefaultTimeout(6000);
  const p = await c.newPage();
  p.on('pageerror', e => failures.push(`page error: ${e.message}`));
  p.on('console', m => m.type() === 'error' && failures.push(`console: ${m.text()}`));
  await p.clock.setFixedTime(new Date(at));
  if (init) await p.addInitScript(init);
  await p.goto(URL_ + hash); await p.waitForFunction(() => document.getElementById('balance').textContent);
  await p.evaluate(() => document.fonts.ready);
  return p;
}
const T = (p, s) => p.locator(s).first().innerText();
const env = (p, id) => p.locator(`.env[data-id="${id}"] .front`);
const amount = async (p, id) => T(p, `.env[data-id="${id}"] strong`);
async function drag(p, a, b) {
  const x = await p.locator(`.env[data-id="${a}"]`).boundingBox(), y = await p.locator(`.env[data-id="${b}"]`).boundingBox();
  await p.mouse.move(x.x + 50, x.y + x.height - 30); await p.mouse.down(); await p.mouse.move(y.x + 50, y.y + y.height - 30, { steps: 8 });
  const chip = await T(p, '.chip'); await p.mouse.up(); return chip;
}

const flows = {
  async 'spend, refuse wrong amounts, undo, reload'() {
    const p = await open(), b0 = await T(p, '#balance');
    await env(p, 'food').click();
    for (const v of ['', '-5', 'abc', '0', '1.234', '99999999', '900000']) {
      await p.fill('#deskForm [name=amount]', v); await p.click('#deskGo');
      assert.ok(await T(p, '#deskMsg'), `no message for "${v}"`); assert.equal(await T(p, '#balance'), b0);
    }
    await p.fill('#deskForm [name=what]', '<img src=x onerror=alert(1)>'); await p.fill('#deskForm [name=amount]', '12.50'); await p.keyboard.press('Enter');
    const b1 = await T(p, '#balance'); assert.notEqual(b1, b0); assert.equal(await T(p, '#deskMsg'), '');
    assert.match(await T(p, '#latest'), /<img src=x/);
    await p.reload(); assert.equal(await T(p, '#balance'), b1, 'kept after reload');
    await p.fill('#deskForm [name=amount]', '1'); await p.keyboard.press('Enter'); await p.click('#undo'); assert.equal(await T(p, '#balance'), b1, 'undo');
  },
  async 'drag covers overspending, form moves, balance unchanged'() {
    const p = await open({ reduce: false }), b0 = await T(p, '#balance');
    assert.match(await amount(p, 'shopping'), /RM10\.90 over/);
    assert.equal(await drag(p, 'free', 'shopping'), 'RM10.90'); assert.equal(await amount(p, 'shopping'), 'RM0.00');
    assert.equal(await drag(p, 'food', 'fun'), 'RM10.00');
    await p.click('[data-mode=move]'); await p.selectOption('#deskForm [name=from]', 'food'); await p.selectOption('#deskForm [name=to]', 'study');
    await p.fill('#deskForm [name=amount]', '99999'); await p.click('#deskGo'); assert.match(await T(p, '#deskMsg'), /only has/);
    const s0 = await amount(p, 'study'); await p.fill('#deskForm [name=amount]', '5'); await p.click('#deskGo'); await p.waitForTimeout(900);
    assert.notEqual(await amount(p, 'study'), s0); assert.equal(await p.locator('.chip').count(), 0); assert.equal(await T(p, '#balance'), b0);
  },
  async 'cover link fills the form'() {
    const p = await open(); await p.click('[data-cover]');
    assert.equal(await p.inputValue('#deskForm [name=amount]'), '10.90'); assert.equal(await p.inputValue('#deskForm [name=to]'), 'shopping');
    await p.keyboard.press('Enter'); assert.equal(await amount(p, 'shopping'), 'RM0.00'); assert.match(await T(p, '#lead'), /a day from tomorrow/);
  },
  async 'money in, future dates refused, past month'() {
    const p = await open(); await p.click('[data-mode=in]'); await p.fill('#deskForm [name=amount]', '50'); await p.fill('#deskForm [name=at]', '2026-12-25T10:00'); await p.click('#deskGo');
    assert.match(await T(p, '#deskMsg'), /future/); await p.fill('#deskForm [name=at]', '2026-12-17T10:00'); const f = await amount(p, 'free'); await p.click('#deskGo'); assert.notEqual(await amount(p, 'free'), f);
    await p.click('#v-home [data-by="-1"]'); assert.match(await T(p, '#headline'), /spent in November/); assert.equal(await p.locator('.env.add').count(), 0);
    await p.click('[data-mode=spend]'); assert.equal(await p.inputValue('#deskForm [name=at]'), '2026-11-30T12:00');
    await p.click('#v-home [data-by="-1"]'); assert.ok(await p.locator('#v-home [data-by="-1"]').isDisabled());
  },
  async 'plan the month, add, edit and delete an envelope'() {
    const p = await open(); await p.click('.add [data-plan]'); await p.fill('#planForm [name=food]', 'x'); await p.click('#planForm .go'); assert.match(await T(p, '#planMsg'), /Food/);
    await p.fill('#planForm [name=food]', '9999'); assert.match(await T(p, '#planRest'), /more than you have/);
    await p.click('#planCopy'); await p.click('#planForm .go'); assert.match(await T(p, '.env[data-id=food] small'), /420/);
    await p.click('[data-add]'); await p.fill('#envForm [name=name]', 'food'); await p.click('#envForm .go'); assert.match(await T(p, '#envMsg'), /already/);
    await p.fill('#envForm [name=name]', 'Pets'); await p.fill('#envForm [name=plan]', '25'); await p.click('#envForm .go'); assert.equal(await p.locator('.env').count(), 10);
    await p.click('[data-edit=fun]'); assert.match(await T(p, '#intoLabel'), /move its/i); const h = await T(p, '#headline'); await p.selectOption('#envForm [name=into]', 'food'); await p.click('#envDelete');
    assert.equal(await p.locator('.env[data-id=fun]').count(), 0); assert.equal(await T(p, '#headline'), h, 'totals kept');
    await p.click('[data-edit=savings]'); assert.ok(await p.locator('#envDelete').isDisabled()); await p.keyboard.press('Escape');
  },
  async 'history: search, filter, edit, delete, CSV'() {
    const p = await open({ hash: '#/history' }), n = await p.locator('.hist tbody tr').count(); assert.ok(n > 50);
    await p.fill('#filters [name=text]', 'groceries'); assert.ok(await p.locator('.hist tbody tr').count() < n);
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#csv')]); const csv = readFileSync(await d.path(), 'utf8'); assert.match(csv, /^\ufeffDate,Time/); assert.ok(csv.trim().split('\r\n').slice(1).every(l => l.includes('Groceries')));
    await p.fill('#filters [name=text]', 'zzz'); assert.match(await T(p, '#rows'), /Nothing matches/); await p.click('#clear'); assert.equal(await p.locator('.hist tbody tr').count(), n);
    await p.selectOption('#filters [name=env]', 'in'); assert.equal(await p.locator('.hist tbody tr').count(), 6);
    await p.locator('.hist .ico').last().click(); await p.click('#txDelete'); assert.match(await T(p, '#txMsg'), /below zero/); await p.keyboard.press('Escape');
    await p.selectOption('#filters [name=env]', 'food'); await p.locator('.hist .ico').first().click(); await p.fill('#txForm [name=amount]', '1.23'); await p.click('#txForm .go'); assert.match(await T(p, '.hist .amt'), /1\.23/);
    const k = await p.locator('.hist tbody tr').count(); await p.locator('.hist .ico').first().click(); await p.click('#txDelete'); assert.equal(await p.locator('.hist tbody tr').count(), k - 1); await p.click('#undo'); assert.equal(await p.locator('.hist tbody tr').count(), k);
  },
  async 'months: chart, table, choosing a month'() {
    const p = await open({ hash: '#/months' }); assert.match(await T(p, '#mTitle'), /so far/); await p.hover('#line svg'); assert.match(await T(p, '.tip'), /so far/);
    await p.click('summary'); assert.equal(await p.locator('#lineTable tbody tr').count(), 18); await p.click('[data-go="2026-10"]'); assert.match(await T(p, '#v-months .month'), /October 2026/); assert.equal(await p.locator('#lineTable tbody tr').count(), 31);
  },
  async 'own budget: start, plan, switch, erase'() {
    const p = await open({ hash: '#/settings' }); await p.fill('#ownForm [name=name]', 'Aina'); await p.fill('#ownForm [name=opening]', '99'); await p.click('#ownForm .go'); assert.match(await T(p, '#ownMsg'), /RM100/);
    await p.fill('#ownForm [name=opening]', '500'); await p.click('#ownForm .go'); await p.waitForSelector('#v-home:not([hidden])'); assert.match(await T(p, '#headline'), /RM500\.00 to put into envelopes/); assert.ok(await p.locator('#strip').isHidden());
    await p.click('#lead [data-plan]'); await p.fill('#planForm [name=food]', '300'); await p.click('#planForm .go'); assert.equal(await amount(p, 'free'), 'RM200.00');
    await p.reload(); assert.equal(await amount(p, 'food'), 'RM300.00');
    await p.goto(URL_ + '#/history'); assert.match(await T(p, '#rows'), /No entries yet/);
    await p.goto(URL_ + '#/settings'); await p.click('[data-do=sample]'); await p.waitForSelector('#v-home:not([hidden])'); assert.match(await T(p, '#strip'), /Sample/);
    await p.goto(URL_ + '#/settings'); await p.click('[data-do=reset]'); await p.click('#askYes'); await p.click('[data-do=own]'); await p.waitForSelector('#v-home:not([hidden])'); assert.equal(await amount(p, 'food'), 'RM300.00');
    await p.goto(URL_ + '#/settings'); await p.click('[data-do=erase]'); await p.click('#askYes'); assert.ok(await p.locator('#ownForm').isVisible()); assert.equal(await p.evaluate(() => localStorage.getItem('budget-tracker:own')), null);
  },
  async 'phone: sheet opens, spends and closes'() {
    const p = await open({ w: 390, h: 844, touch: true }); await env(p, 'fun').tap(); assert.ok(await p.locator('#desk').evaluate(d => d.matches(':modal')));
    await p.screenshot({ path: `${OUT}/phone-sheet.png` }); await p.fill('#deskForm [name=amount]', '3'); await p.click('#deskGo'); assert.ok(await p.locator('#desk').isHidden()); await p.locator('#toastText').waitFor(); assert.match(await T(p, '#toastText'), /RM3\.00/);
    await p.click('#fab'); await p.click('.close'); assert.ok(await p.locator('#desk').isHidden()); await p.click('#fab'); await p.setViewportSize({ width: 1280, height: 720 }); await p.waitForFunction(() => !document.getElementById('desk').matches(':modal')); assert.ok(await p.locator('#deskForm').isVisible());
  },
  async 'keyboard only'() {
    const p = await open(); await p.keyboard.press('Tab'); assert.equal(await p.evaluate(() => document.activeElement.className), 'skip');
    await env(p, 'study').focus(); await p.screenshot({ path: `${OUT}/focus.png` }); await p.keyboard.press('Enter'); assert.equal(await p.inputValue('#deskForm [name=from]'), 'study'); assert.equal(await p.evaluate(() => document.activeElement.className), 'front');
    await p.locator('[data-mode=move]').focus(); await p.keyboard.press('Space'); assert.ok(await p.locator('#deskForm [name=to]').isVisible());
    await p.locator('#v-home [data-by="-1"]').focus(); await p.keyboard.press('Enter'); assert.equal(await p.evaluate(() => document.activeElement.dataset.by), '-1');
    await p.locator('[data-edit=food]').focus(); await p.keyboard.press('Enter'); await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => document.activeElement.dataset.edit), 'food', 'focus returns');
  },
  async 'damaged save, blocked storage, first and last day'() {
    let p = await open({ init: () => { if (!sessionStorage.x) { sessionStorage.x = 1; localStorage.setItem('budget-tracker:own', '{oops'); localStorage.setItem('budget-tracker:active', 'own'); } } });
    assert.match(await T(p, '#strip'), /could not be read/); assert.equal(await p.evaluate(() => localStorage.getItem('budget-tracker:own-damaged')), '{oops');
    p = await open({ init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); } });
    await p.fill('#deskForm [name=amount]', '2'); await p.click('#deskGo'); assert.match(await T(p, '#strip'), /blocking storage/);
    p = await open({ at: '2027-01-01T00:05:00' }); assert.match(await T(p, '#lead'), /a day from tomorrow/); await p.goto(URL_ + '#/months');
    p = await open({ at: '2026-12-31T23:50:00' }); assert.match(await T(p, '#lead'), /over by|last day/);
  },
};

const sizes = [[390, 844], [844, 390], [768, 1024], [1280, 720], [1440, 900], [1920, 1080], [320, 640], [1080, 800], [2560, 1440]];
for (const [w, h] of sizes) flows[`layout ${w}x${h}`] = async () => {
  const p = await open({ w, h, touch: w < 900 });
  for (const page of ['', 'history', 'months', 'settings']) {
    await p.evaluate(x => { location.hash = '#/' + x; }, page); await p.waitForTimeout(150);
    const bad = await p.evaluate(() => {
      const out = [], W = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth > W) out.push(`page scrolls sideways by ${document.documentElement.scrollWidth - W}`);
      for (const e of document.querySelectorAll('main *, header *')) {
        if (!e.checkVisibility() || e.closest('.vh,svg,.tablebox')) continue;
        const r = e.getBoundingClientRect(); if (r.width && (r.right > W + 1 || r.left < -1)) out.push(`${e.tagName}.${e.className} leaves the screen`);
        if (e.matches('button,a.btn,.nav a,input:not([type=radio],[type=checkbox]),select') && r.height < 28) out.push(`${e.tagName}.${e.className} is only ${Math.round(r.height)}px tall`);
      }
      for (const f of document.querySelectorAll('.front')) { if (!f.checkVisibility()) continue; const r = f.getBoundingClientRect(), b = f.querySelector('b').getBoundingClientRect(); if (b.top < r.top + r.height * .2) out.push('envelope text too tall'); for (const c of f.children) if (c.scrollWidth > c.clientWidth + 1) out.push('envelope text too wide: ' + c.textContent); }
      return [...new Set(out)];
    });
    for (const b of bad) failures.push(`${w}x${h} /${page}: ${b}`);
    await p.screenshot({ path: `${OUT}/${w}-${page || 'home'}.png`, fullPage: w < 1000 });
  }
};

const queue = Object.entries(flows); let passed = 0; const t0 = Date.now();
await Promise.all(Array.from({ length: 7 }, async () => {
  while (queue.length) { const [name, run] = queue.shift(); try { await run(); passed++; console.log('✔', name); } catch (e) { failures.push(`${name}: ${e.message.split('\n').slice(0, 6).join(' | ')}`); console.log('✖', name); } }
}));
await browser.close(); server.kill();
console.log(`${passed} of ${Object.keys(flows).length} passed in ${Math.round((Date.now() - t0) / 1000)}s`);
for (const f of new Set(failures)) console.log('PROBLEM', f);
process.exit(failures.length ? 1 : 0);
