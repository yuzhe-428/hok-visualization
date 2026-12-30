import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const turn = 2 * Math.PI;
const closeAngle = (x, y) => Math.abs(Math.sin((x - y) / 2)) < .02;

async function waitFor(read, description, timeout = 4000) {
  const deadline = Date.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await pause(50);
  } while (Date.now() < deadline);
  assert.fail(description);
}

// Keep the same checks for a supplied Playwright page and for the local browser proxy.
function readChart() {
  const chart = document.querySelector('#lineup .team-terrain');
  const stage = chart?.querySelector('.terrain-stage');
  if (!stage?.clientWidth) return null;
  const all = selector => [...chart.querySelectorAll(selector)];
  const frame = stage.getBoundingClientRect();
  const ticks = all('.terrain-height-tick');
  const heroes = all('.terrain-hero');
  const controls = all('button');
  const reset = controls.find(button => [button.ariaLabel, button.textContent.trim()].includes('重置视角'));
  const hasOverflow = element => {
    const box = element.getBoundingClientRect();
    return box.left < frame.left - 1 || box.right > frame.right + 1 ||
      box.top < frame.top - 1 || box.bottom > frame.bottom + 1;
  };
  const leftOfCenter = element => element.getBoundingClientRect().x < frame.x + frame.width / 2;
  const points = all('.terrain-point');
  const badges = all('.terrain-peak-badge');
  const boxes = badges.map(e => e.querySelector('rect')?.getBoundingClientRect()).filter(Boolean);
  return {
    view: stage.dataset.view, yaw: Number(stage.dataset.yaw), canReset: reset && !reset.disabled,
    ticks: ticks.map(t => t.textContent), axisLeft: ticks.length ? leftOfCenter(ticks[0]) : null,
    overflow: [...heroes, ...ticks, ...all('.terrain-axis-name, .terrain-peak-badge rect, .terrain-peak-badge text')].filter(hasOverflow).map(e => e.textContent),
    heroCount: heroes.length, metricCount: all('.terrain-axis-metric').length,
    heights: [stage.clientHeight, chart.offsetHeight, document.documentElement.scrollHeight],
    samples: new Set(points.map(e => e.dataset.hero + '/' + e.dataset.metric)).size,
    visible: points.filter(p => p.dataset.visible === 'true').length,
    hiddenLabels: all('.terrain-point[data-visible="false"] text, .terrain-point-value, .terrain-guide').length,
    peaks: all('.terrain-peaks button').map(e => e.textContent),
    oldLabels: all('.terrain-valleys, .terrain-valley-badge').length,
    badges: badges.map(e => e.dataset.hero + '/' + e.dataset.key).sort(),
    badLinks: badges.filter(e => Boolean(e.querySelector('path')) !== (e.dataset.visible === 'true')).length,
    overlap: boxes.some((a, i) => boxes.slice(i + 1).some(b =>
      a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)),
    haiyue: chart.querySelector('.terrain-point[data-hero="521"][data-metric="controlSeconds"]')?.dataset.visible,
    detail: chart.querySelector('.terrain-details')?.textContent || '',
    rows: all('.terrain-details .terrain-detail-row').length,
    terrain: chart.querySelector('.terrain-hero[aria-pressed="true"]')?.dataset.hero,
    route: document.querySelector('#lineup .route-row[data-linked="true"]')?.dataset.heroId,
    crystal: document.querySelector('#lineup .capacity-hero[aria-pressed="true"]')?.ariaLabel,
    tooltip: chart.querySelector('[role="tooltip"]')?.textContent || '',
    views: all('.terrain-controls .segments button').map(button => button.textContent.trim()),
    contours: all('.terrain-floor-contour').length, profiles: all('.terrain-profile-line').length,
  };
}

function canvasStats() {
  const canvas = document.querySelector('.team-terrain canvas');
  const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let filled = 0, hash = 0;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i]) filled++;
    hash = Math.imul(hash ^ pixels[i] ^ (pixels[i - 1] << 8), 16777619);
  }
  return { hash, ratio: filled / (pixels.length / 4) };
}

function pointerDrag({ turns, dy, pointerType }) {
  const svg = document.querySelector('.team-terrain .terrain-overlay');
  const rect = svg.getBoundingClientRect();
  const x = rect.x + 8 + rect.width * Math.max(0, -turns);
  const send = (type, amount) => svg.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerType, pointerId: 1, isPrimary: true,
    button: 0, buttons: type === 'pointerup' ? 0 : 1,
    clientX: x + rect.width * turns * amount, clientY: rect.y + 7 + dy * amount,
  }));
  send('pointerdown', 0);
  for (let i = 1; i <= 6; i++) send('pointermove', i / 6);
  send('pointerup', 1);
}

function verifyAxes(state) {
  assert.deepEqual(state.ticks, ['0%', '25%', '50%', '75%', '100%']);
  assert.equal(state.heroCount, 5);
  assert.equal(state.metricCount, 6);
  assert.deepEqual(state.overflow, [], 'Labels clipped at angle ' + state.yaw);
  assert.equal(state.axisLeft, Math.sin(state.yaw) * Math.cos(state.yaw) >= 0, 'Height axis at ' + state.yaw);
  assert.equal(state.hiddenLabels, 0);
  assert.equal(state.oldLabels, 0);
  assert.equal(state.badLinks, 0, '只为可见的最高点显示连线');
  assert.deepEqual(state.badges, ['144/0-1', '531/1-1', '521/2-2', '547/3-3', '509/4-2'].sort());
  assert.equal(state.overlap, false, '五个个人最高项浮标不能相互遮挡');
}

export async function verifyLineupTerrain(page, captures) {
  const read = () => page.evaluate(readChart);
  const click = name => page.evaluate(name => {
    const scope = document.querySelector('#lineup .team-terrain');
    const target = name === '海月'
      ? scope.querySelector('.terrain-peak-badge[data-hero="521"][data-key="2-2"]')
      : [...scope.querySelectorAll('button,[role=button]')].find(e =>
        e.getAttribute('aria-label') === name || e.textContent.trim() === name);
    if (!target || target.disabled) throw Error('不可用的地形图按钮 ' + name);
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  }, name);
  const capture = async name => {
    if (captures) await page.locator('.team-terrain').screenshot({ path: resolve(captures, name + '.png') });
  };
  const first = await waitFor(async () => {
    const state = await read();
    return state?.samples === 30 && state.visible && state;
  }, '三维能力地形图未加载，请检查初始示范阵容', 15000);
  assert.equal(first.view, 'perspective');
  assert.deepEqual(first.views, ['3D透视', '侧视']);
  assert.equal(first.contours, 0, '三维视图的底面应只保留直线网格');
  assert.equal(first.canReset, false);
  assert.equal(first.samples, 30);
  assert.ok(first.visible > 0 && first.visible < 30);
  assert.equal(first.peaks.length, 5);
  for (const [name, label, value] of [
    ['程咬金', '参团率', '76.0%'], ['镜', '参团率', '89.7%'], ['海月', '控制时长', '46.4%'],
    ['卢雅那', '控制时长', '90.5%'], ['盾山', '控制时长', '92.3%'],
  ]) {
    assert.ok(first.peaks.some(text => text.includes(name) && text.includes(label) && text.includes(value)), name + ' 的个人最高项');
  }
  verifyAxes(first);
  const front = await page.evaluate(canvasStats);
  assert.ok(front.ratio > .04, 'The canvas contains a painted surface');
  await capture('阵容能力地形');
  await page.evaluate(() => document.querySelector('.terrain-stage').scrollIntoView({ block: 'center', behavior: 'instant' }));

  const drag = async (turns, dy = 0) => {
    const before = await read();
    if (page.mouse) {
      const rect = await page.locator('.terrain-stage').boundingBox();
      const x = rect.x + 8 + rect.width * Math.max(0, -turns);
      await page.mouse.move(x, rect.y + 7);
      await page.mouse.down();
      await page.mouse.move(x + turns * rect.width, rect.y + 7 + dy, { steps: 8 });
      await page.mouse.up();
    } else {
      await page.evaluate(pointerDrag, { turns, dy, pointerType: 'mouse' });
    }
    const state = await waitFor(async () => {
      const after = await read();
      return closeAngle(after.yaw, before.yaw - turns * turn) && after;
    }, '拖动后视角没有到达预期位置');
    verifyAxes(state);
    return state;
  };
  await drag(.5);
  assert.notEqual((await page.evaluate(canvasStats)).hash, front.hash);
  await capture('阵容能力地形-背面');
  assert.ok(closeAngle((await drag(.5)).yaw, first.yaw));
  await drag(-.25, 25);
  const reset = async () => {
    await click('重置视角');
    await waitFor(async () => {
      const s = await read();
      return !s.canReset && closeAngle(s.yaw, first.yaw);
    }, '重置未返回初始视角');
  };
  await reset();
  assert.equal((await page.evaluate(canvasStats)).hash, front.hash);

  // The badge stays available when a nearer ridge obscures the hero's highest point.
  let obstructed = await drag((first.yaw - 2.45) / turn);
  for (let i = 0; obstructed.haiyue !== 'false' && i < 3; i++) obstructed = await drag(-.25);
  assert.equal(obstructed.haiyue, 'false', '至少一个视角应遮挡海月的控制时长节点');
  await click('海月');
  const focused = await waitFor(async () => {
    const s = await read();
    return s.haiyue === 'true' && !closeAngle(s.yaw, obstructed.yaw) && s.rows === 6 && s;
  }, '点击海月的最高项后，节点未转至可见位置。请保持测试标签可见', 6500);
  await pause(330);
  const settled = await read();
  assert.equal(settled.haiyue, 'true');
  assert.deepEqual([focused.terrain, focused.route, focused.crystal], ['521', '521', '聚焦海月']);
  assert.deepEqual(settled.heights, first.heights, '聚焦不应改变图表或整页高度');
  assert.deepEqual(settled.badges, ['521/2-2']);
  await capture('能力地形-海月');
  const resting = await page.evaluate(canvasStats);
  await page.evaluate(() => {
    const row = [...document.querySelectorAll('.terrain-details .terrain-detail-row')]
      .find(e => e.textContent.includes('参与控龙'));
    row.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
    row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  });
  await waitFor(async () => (await page.evaluate(canvasStats)).hash !== resting.hash, '悬停明细后指标未高亮');
  await click('返回全队');
  verifyAxes(await read());
  if ((await read()).canReset) await reset();
  await click('地形聚焦卢雅那');
  const hero = await read();
  assert.equal(hero.crystal, '聚焦卢雅那');
  assert.equal(hero.rows, 6);
  assert.match(hero.detail, /卢雅那[\s\S]*有效伤害[\s\S]*57\.1%/u);
  assert.match(hero.detail, /26\.65%/u);
  await capture('能力地形-卢雅那');

  await click('侧视');
  const profile = await read();
  assert.equal(profile.view, 'profile');
  assert.equal(profile.profiles, 5);
  assert.equal(profile.canReset, false);
  const point = '.terrain-point[data-visible="true"][data-hero="547"][data-metric="effectiveDamage"] .terrain-point-mark';
  if (page.mouse) await page.locator(point).hover();
  else await page.evaluate(selector => {
    document.querySelector(selector).dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
  }, point);
  const tip = await waitFor(async () => (await read()).tooltip, '可见节点悬停无读数');
  assert.match(tip, /卢雅那[\s\S]*有效伤害[\s\S]*57\.1%[\s\S]*26\.65%/u);
  await click('3D透视');
  assert.equal((await read()).view, 'perspective');
  await page.evaluate(() => document.querySelector('.capacity-hero[aria-label="聚焦镜"]').click());
  const mirror = await read();
  assert.equal(mirror.terrain, '531');
  assert.match(mirror.detail, /镜[\s\S]*参团率[\s\S]*89\.7%/u);
  await page.evaluate(() => document.querySelector('#lineup .capacity-return').click());
  assert.equal((await read()).rows, 0);
}

export async function verifyTouchTerrainOrbit(page) {
  const start = (await page.evaluate(readChart)).yaw;
  for (let i = 1; i <= 4; i++) {
    await page.evaluate(pointerDrag, { turns: .25, dy: 0, pointerType: 'touch' });
    const expected = start - i * turn / 4;
    await waitFor(async () => closeAngle((await page.evaluate(readChart)).yaw, expected), '触摸拖动未旋转');
  }
  await page.locator('.terrain-hero image').first().tap();
  await page.locator('.terrain-details').waitFor({ timeout: 3000 });
  assert.equal(await page.locator('.terrain-details .terrain-detail-row').count(), 6);
}

async function runStandalone() {
  const proxy = async (path, body) => {
    const response = await fetch('http://127.0.0.1:3456/' + path, {
      method: body === undefined ? 'GET' : 'POST', body, signal: AbortSignal.timeout(20000),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || '代理请求失败 ' + path);
    return data;
  };
  const health = await proxy('health');
  await fetch('http://127.0.0.1:9222/json/version', { signal: AbortSignal.timeout(1700) }).catch(() => {});
  assert.ok(health.connected, '现有浏览器代理未连接');
  const args = process.argv.slice(2);
  const current = args[0] === '--target' ? args[1] : args[0]?.replace(/^--target=/, '');
  if (args.length) assert.match(current || '', /^[a-z0-9-]+$/i, '请用 --target 指定测试页的标签编号');
  const url = process.env.HOK_BROWSER_URL || new URL('../打开峡谷情报.html', import.meta.url).href;
  const id = current || (await proxy('new', url)).targetId;
  assert.ok(id, '没有找到测试标签');
  try {
    const evaluate = async (fn, arg) => {
      const source = '(() => { try {return {ok: true, data: (' + fn + ')(' + JSON.stringify(arg) +
        ')}} catch (error) {return {ok: false, reason: String(error)}} })()';
      const { value } = await proxy('eval?target=' + encodeURIComponent(id), source);
      if (!value?.ok) throw Error(value?.reason || '无法读取测试标签');
      return value.data;
    };
    await verifyLineupTerrain({ evaluate });
    console.log('5 个个人最高项、30 个轴点、整圈旋转与重置、遮挡定位、三图联动、三维透视和侧视切换验证通过。');
  } finally {
    if (!current) await proxy('close?target=' + encodeURIComponent(id));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runStandalone();
}
