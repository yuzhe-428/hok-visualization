import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { chromium } from 'playwright';
import { pickTestLineup, verifyCapacitySpace } from './capacity-space.browser.mjs';
import { verifyLineupTerrain, verifyTouchTerrainOrbit } from './lineup-terrain.browser.mjs';
import { baseRadius, draftCenter, liftDistance, polar, sectorAngles } from '../src/domain/geometry.ts';

const live = process.env.HOK_BROWSER_URL;
const url = live || 'http://hok.test/';
const distribution = resolve('dist');
const captures = resolve('.cache/qa');
await mkdir(captures, { recursive: true });

const browser = await chromium.launch(process.env.HOK_BROWSER
  ? { executablePath: process.env.HOK_BROWSER }
  : { channel: 'chrome' });
const errors = [];
const requests = new Set();

async function open(options, modifyRelations, modifyProfiles) {
  const page = await browser.newPage(options);
  const modifiers = { '/data/relations.json': modifyRelations, '/data/profiles.json': modifyProfiles };
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.route('**/*', async (route) => {
    const request = new URL(route.request().url());
    if (request.origin !== new URL(url).origin) {
      errors.push('Unexpected network request: ' + request.href);
      return route.abort();
    }
    requests.add(request.pathname);
    const modify = modifiers[request.pathname];
    if (modify) {
      const data = JSON.parse(await readFile(resolve(distribution, '.' + request.pathname), 'utf8'));
      modify(data);
      return route.fulfill({ json: data });
    }
    if (live) return route.continue();
    const path = resolve(distribution, '.' + decodeURIComponent(request.pathname === '/' ? '/index.html' : request.pathname));
    const remainder = relative(distribution, path);
    if (isAbsolute(remainder) || remainder.startsWith('..')) return route.abort();
    return route.fulfill({ path });
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.locator('.lane-node[data-lane="中路"]').waitFor();
  return page;
}

const screenshot = (page, file) => page.screenshot({ path: resolve(captures, file) });
const hex = (page, id) => page.locator('.hex-cell[data-hero-id="' + id + '"]');
const candidate = (page, id) => page.locator('.ring-candidate[data-hero-id="' + id + '"]');
const occupant = (page, id, zone) =>
  page.locator('.draft-occupant[data-hero-id="' + id + '"]' + (zone ? '[data-zone="' + zone + '"]' : ''));
const recommendation = (page, kind, id) =>
  page.locator('[data-recommendations="' + kind + '"] [data-recommendation-id="' + id + '"]');
const dropPoint = (zone) => polar(108, (sectorAngles[zone][0] + sectorAngles[zone][1]) / 2);

const ringEncoding = (tile) => tile.evaluate((node) =>
  [node.dataset.blue, node.dataset.red, node.dataset.lift, node.dataset.angle]);

async function checkHeroArtwork(page) {
  const artwork = page.getByRole('img', { name: /Gilded Gaze 几何图/u });
  assert.equal(await page.locator('.hero-banner img').count(), 1);
  assert.equal(await page.locator('.hero-banner input, .hero-banner .search-results').count(), 0);
  assert.equal(await page.locator('.hero-content h1 + .hero-stats').count(), 1);
  const dimensions = await artwork.evaluate(async (image) => {
    await image.decode();
    const poster = image.getBoundingClientRect();
    const banner = image.closest('.hero-banner').getBoundingClientRect();
    return {
      natural: [image.naturalWidth, image.naturalHeight],
      scaleDifference: Math.abs(poster.width / image.naturalWidth - poster.height / image.naturalHeight),
      fits: poster.left >= banner.left && poster.right <= banner.right &&
        poster.top >= banner.top && poster.bottom <= banner.bottom,
    };
  });
  assert.deepEqual(dimensions.natural, [1448, 1086]);
  assert.ok(dimensions.scaleDifference < 0.001 && dimensions.fits, 'the geometric artwork fits the banner at its original ratio');
}

async function settled(page) {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

async function toStage(page, label) {
  await page.getByRole('navigation', { name: '三个分析阶段' }).getByRole('button', { name: label }).click();
  await settled(page);
}

async function dragTo(page, origin, to, sector) {
  await page.locator('.draft-ring').scrollIntoViewIfNeeded();
  await origin.scrollIntoViewIfNeeded();
  const part = origin.locator('rect.ring-hit, circle.slot-token');
  const actual = await (await part.count() ? part : origin).boundingBox();
  assert.ok(actual, 'drag origin should be visible');
  const target = await page.locator('.draft-ring').evaluate((svg, [x, y]) => {
    const point = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
    return { x: point.x, y: point.y };
  }, to);
  await page.mouse.move(actual.x + actual.width / 2, actual.y + actual.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 19 });
  if (sector) assert.equal(await page.locator('.draft-sector.drop-active').getAttribute('data-sector'), sector);
  await page.mouse.up();
  await settled(page);
}

async function quickPick(page, query) {
  const search = page.getByRole('searchbox', { name: '搜索候选英雄' });
  await search.fill(query);
  await search.press('Enter');
  assert.equal(await search.inputValue(), '');
}

try {
  const page = await open({ viewport: { width: 1440, height: 960 } });
  await checkHeroArtwork(page);
  await screenshot(page, '01-desktop.png');
  assert.deepEqual(await page.getByRole('navigation', { name: '三个分析阶段' }).getByRole('button').allTextContents(),
    ['英雄总览', '阵容评估', 'BP 决策']);
  assert.deepEqual(await page.locator('.dashboard-body > .stage').evaluateAll((sections) => sections.map(({ id }) => id)),
    ['meta', 'lineup', 'draft']);
  assert.equal(await page.getByRole('group', { name: '五路出场占比' }).count(), 1);
  assert.equal(await page.locator('.lane-node').count(), 5);
  assert.equal(await page.locator('#meta .honey-panel, #meta .profile-panel').count(), 0);
  assert.equal(await page.locator('#meta .lane-node[aria-pressed="true"]').count(), 0);
  const laneValues = await page.locator('.lane-value').allTextContents();
  assert.deepEqual(laneValues, ['15.19%', '17.37%', '25.61%', '23.91%', '17.92%']);
  assert.equal(await page.locator('.ring-candidate').count(), 134);
  assert.equal(await page.locator('.draft-ring .sector-layout line').count(), 0);
  assert.equal(await page.locator('.stage-heading p').count(), 0);
  assert.equal(await page.locator('[data-recommendations="synergy"] .recommended-hero').count(), 3);
  const banSector = page.locator('.sector-layout > g').filter({ has: page.locator('[data-sector="ban"]') });
  const banCount = banSector.locator('.zone-count');
  assert.equal(await banSector.locator('.slot-guide').count(), 10);
  assert.equal(await banCount.textContent(), '0 / 10');
  const laneTab = (name) => page.locator('#meta .meta-lanes').getByRole('button', { name, exact: true });
  await page.locator('.lane-node[data-lane="中路"]').click();
  assert.equal(await page.locator('.morph-overlay path').count(), 1);
  assert.equal(await laneTab('中路').getAttribute('aria-pressed'), 'true');
  await laneTab('中路').press('Enter');
  assert.equal(await page.locator('#meta .lane-node').count(), 5);
  assert.equal(await page.locator('#meta .profile-panel').count(), 0);
  await page.locator('.lane-node[data-lane="中路"]').press('Enter');
  assert.equal(await hex(page, 142).getAttribute('data-rank'), '1');

  const profileTabs = page.getByRole('group', { name: '英雄档案内容' });
  assert.equal(await page.locator('.profile-panel .ranking-heading, .ranking-scroll, .ranking-chart, .rank-row').count(), 0);
  assert.equal(await page.locator('.profile-panel .profile-data:last-child').count(), 1);
  const combatTab = profileTabs.getByRole('button', { name: '实战数值' });
  assert.equal(await combatTab.count(), 1);
  assert.equal(await combatTab.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.radar-label').count(), 6);
  assert.equal(await page.locator('.radar-point').count(), 6);
  assert.match(await page.locator('.radar-values').innerText(), /有效伤害\s*23\.79%[\s\S]*参团率\s*59\.18%/u);
  assert.match(await page.locator('.radar-values').innerText(), /控制时长\s*15\.7 秒/u);
  await page.locator('.profile-panel').screenshot({ path: resolve(captures, '01c-hero-combat.png') });

  const overviewUrl = page.url();
  await hex(page, 110).hover();
  assert.match(await page.locator('.profile-identity h4').innerText(), /安琪拉/u);
  await hex(page, 110).click();
  assert.equal(page.url(), overviewUrl);
  assert.equal(await page.locator('#hero-detail').count(), 0);
  assert.match(await page.locator('.profile-identity h4').innerText(), /嬴政/u);
  assert.equal(await page.locator('.radar-label').count(), 6);
  assert.equal(await page.locator('.radar-point').count(), 6);
  assert.equal(await page.locator('.radar-shape.is-partial, .radar-partial-area').count(), 0);
  assert.equal(await page.locator('.radar-label.is-missing').count(), 0);
  assert.equal(await page.locator('.radar-label').nth(2).textContent(), '控制时长');
  assert.match(await page.locator('.radar-values').innerText(), /控制时长\s*2\.7 秒/u);
  await hex(page, 142).press('Space');
  assert.match(await page.locator('.profile-identity h4').innerText(), /安琪拉/u);

  const metricSwitch = page.getByRole('group', { name: '英雄指标' });
  const banMetric = metricSwitch.getByRole('button', { name: '禁用率', exact: true });
  assert.deepEqual(await metricSwitch.getByRole('button').allTextContents(), ['出场率', '胜率', '禁用率']);
  assert.match(await banMetric.getAttribute('title'), /被禁用/u);
  await banMetric.click();
  assert.equal(await page.locator('.profile-number strong').textContent(), '10.33%');
  await metricSwitch.getByRole('button', { name: '胜率', exact: true }).click();
  assert.equal(await page.locator('.profile-number strong').textContent(), '49.47%');
  await metricSwitch.getByRole('button', { name: '出场率', exact: true }).click();
  assert.equal(await page.locator('.profile-number strong').textContent(), '35.10%');

  assert.deepEqual(await profileTabs.getByRole('button').allTextContents(), ['实战数值', '基础指标']);
  await profileTabs.getByRole('button', { name: '基础指标' }).click();
  assert.equal(await page.locator('.side-rates + .hero-duration').count(), 1);
  assert.equal(await page.locator('.radar-label').count(), 4);
  assert.match(await page.locator('.duration-averages').innerText(), /13:28.*13:29/su);
  assert.match(await page.locator('.duration-table').innerText(), /45.68%/u);
  assert.equal(await page.locator('.hero-duration select').count(), 0);
  assert.equal(await page.locator('.duration-averages b').count(), 2);
  assert.equal(await page.locator('.duration-table tbody tr').count(), 3);
  assert.deepEqual(await page.locator('.duration-table tbody td:first-of-type').allTextContents(),
    ['45.68%', '45.95%', '46.67%']);
  await screenshot(page, '01b-hero-basic.png');

  await laneTab('游走').click();
  assert.equal(await laneTab('游走').getAttribute('aria-pressed'), 'true');
  await metricSwitch.getByRole('button', { name: '胜率', exact: true }).click();
  await hex(page, 113).press('Enter');
  assert.match(await page.locator('.profile-identity h4').innerText(), /庄周/u);
  assert.equal(page.url(), overviewUrl);
  assert.equal(await profileTabs.getByRole('button', { name: '基础指标' }).getAttribute('aria-pressed'), 'true');
  assert.equal(await metricSwitch.getByRole('button', { name: '胜率', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await laneTab('游走').getAttribute('aria-pressed'), 'true');
  await metricSwitch.getByRole('button', { name: '出场率', exact: true }).click();
  await laneTab('中路').click();
  await page.waitForFunction(() => document.querySelectorAll('.hex-cell[data-rank]').length === 29);
  const original = await hex(page, 142).elementHandle();
  const oldTransform = await hex(page, 142).getAttribute('transform');
  await page.getByRole('group', { name: '英雄指标' }).getByRole('button', { name: '胜率', exact: true }).click();
  await page.waitForFunction((old) => document.querySelector('.hex-cell[data-hero-id="142"]').getAttribute('transform') !== old, oldTransform);
  assert.equal(await original.evaluate((node) => node === document.querySelector('.hex-cell[data-hero-id="142"]')), true);
  assert.notEqual(await hex(page, 142).getAttribute('data-rank'), '1');

  await page.getByRole('button', { name: '减少动效' }).click();
  assert.equal(await page.locator('.app').getAttribute('data-motion'), 'off');
  await page.getByRole('group', { name: '英雄指标' }).getByRole('button', { name: '出场率', exact: true }).click();
  await settled(page);
  await hex(page, 106).click();
  assert.match(await page.locator('.profile-identity h4').innerText(), /小乔/u);
  assert.match(await hex(page, 106).getAttribute('class'), /is-focused/);
  await page.mouse.move(12, 195);
  assert.match(await page.locator('.profile-identity h4').innerText(), /小乔/u);
  assert.match(await page.locator('.relation-identity h4').innerText(), /安琪拉/u);
  assert.equal(await page.locator('.draft-occupant[data-zone="ally"]').count(), 0);

  await hex(page, 109).hover();
  assert.match(await page.locator('.profile-identity h4').innerText(), /小乔/u);
  await hex(page, 109).click();
  assert.equal(await page.locator('.profile-actions').count(), 0);
  assert.equal(await page.locator('.profile-panel').getByRole('button', { name: /设为本命|加入我方|移至我方/u }).count(), 0);
  assert.equal(await page.locator('.profile-identity + .profile-tabs').count(), 1);
  await page.mouse.move(12, 195);
  assert.match(await page.locator('.profile-identity h4').innerText(), /妲己/u);
  assert.equal(await occupant(page, 109, 'ally').count(), 0);

  await hex(page, 142).click();
  await settled(page);
  assert.match(await page.locator('.profile-identity h4').innerText(), /安琪拉/u);
  assert.equal(page.url(), overviewUrl);
  assert.equal(await page.locator('.app').getAttribute('data-stage'), 'meta');
  assert.equal(await occupant(page, 142, 'ally').count(), 0);
  await toStage(page, 'BP 决策');
  await quickPick(page, '安琪拉');
  await page.locator('.zone-action.ally').click();
  await occupant(page, 142, 'ally').waitFor();
  assert.equal(await page.locator('.app').getAttribute('data-stage'), 'draft');

  const opening = await page.locator('.ring-candidate').evaluateAll((nodes) =>
    nodes.map((node) => [Number(node.dataset.blue), Number(node.dataset.red)]));
  assert.ok(opening.some(([blue, red]) => blue > 0 && red === 0));
  assert.ok(opening.some(([blue, red]) => red > 0 && blue === 0));
  assert.ok(opening.some(([blue, red]) => blue > 0 && red > 0));
  assert.equal(await page.locator('.ring-candidate.is-counter').count(), 0);
  assert.match(await page.locator('[data-recommendations="counter"]').innerText(), /等待敌方选人/u);
  assert.equal(await page.locator('.pick-phase').textContent(), '第 2 手 · 先抢');
  assert.ok(await page.locator('[data-recommendations="threat"] .recommended-hero').count() <= 3);
  assert.equal(await page.locator('[data-recommendations="threat"] .recommendation-name small').count(), 0);

  await candidate(page, 121).locator('.ring-hit').hover();
  const openingTip = await page.getByRole('tooltip').innerText();
  assert.match(openingTip, /芈月/u);
  assert.match(openingTip, /潜在威胁/u);
  assert.match(openingTip, /等待敌方选人/u);
  const laneFilter = page.getByLabel('推荐分路');
  assert.equal(await laneFilter.inputValue(), 'pending');
  await laneFilter.selectOption('中路');
  assert.match(await page.locator('.lane-coverage').innerText(), /中路 · 我方 安琪拉 · 敌方 待补/u);
  assert.equal(await recommendation(page, 'synergy', 121).count(), 0);
  await laneFilter.selectOption('pending');
  const miyueRow = recommendation(page, 'synergy', 121);
  await miyueRow.click();
  assert.match(await candidate(page, 121).getAttribute('class'), /is-focused/u);
  assert.equal(await page.locator('[data-label-hero="121"]').count(), 1);
  await page.locator('#draft').evaluate((element) => element.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await screenshot(page, '02a-bp-opening.png');

  const marker = candidate(page, 513);
  const originalMarker = await marker.elementHandle();
  const originalEncoding = await ringEncoding(marker);
  await page.getByRole('button', { name: '减少动效' }).click();
  await page.waitForFunction(({ base, lift, center }) => {
    const node = document.querySelector('.ring-candidate[data-hero-id="513"]');
    const { e, f } = node.transform.baseVal.getItem(0).matrix;
    return Math.abs(Math.hypot(e - center[0], f - center[1]) - base - lift * Number(node.dataset.lift)) < 0.4;
  }, { base: baseRadius, lift: liftDistance, center: draftCenter });
  await dragTo(page, miyueRow, dropPoint('ally'), 'ally');
  await occupant(page, 121, 'ally').waitFor();
  assert.equal(await page.locator('.pick-phase').textContent(), '第 3 手 · 补强');
  const currentEncoding = await ringEncoding(marker);
  assert.notEqual(currentEncoding[0], originalEncoding[0]);
  assert.notEqual(currentEncoding[1], originalEncoding[1]);
  assert.equal(currentEncoding[3], originalEncoding[3]);
  assert.equal(await originalMarker.evaluate((node) =>
    node === document.querySelector('.ring-candidate[data-hero-id="513"]')), true);
  await page.waitForFunction(({ base, lift, center, oldLift }) => {
    const node = document.querySelector('.ring-candidate[data-hero-id="513"]');
    const { e, f } = node.transform.baseVal.getItem(0).matrix;
    const radius = Math.hypot(e - center[0], f - center[1]);
    return Math.abs(radius - base - lift * oldLift) > 1
      && Math.abs(radius - base - lift * Number(node.dataset.lift)) > 0.5;
  }, { base: baseRadius, lift: liftDistance, center: draftCenter, oldLift: Number(originalEncoding[2]) });
  assert.ok(await page.locator('.draft-ripple').evaluate((node) => Number(node.style.opacity) > 0));
  await page.getByRole('button', { name: '减少动效' }).click();
  await settled(page);
  await dragTo(page, candidate(page, 162), dropPoint('enemy'), 'enemy');
  await occupant(page, 162, 'enemy').waitFor();
  assert.deepEqual(await ringEncoding(marker), currentEncoding);
  assert.ok(Number(await marker.getAttribute('data-counter')) > 0.03);
  assert.equal(await marker.locator('.ring-counter-outline').getAttribute('opacity'), '1');
  const blueFraction = await marker.evaluate((node) =>
    Number(node.querySelector('.ring-blue').getAttribute('height')) /
    Number(node.querySelector('.ring-tile').getAttribute('height')));
  const [blue, red] = currentEncoding.map(Number);
  assert.ok(Math.abs(blueFraction - blue / (blue + red)) < 1e-8);
  assert.match(await page.locator('.actual-pick[data-actual-zone="enemy"]').innerText(), /假设候选/u);
  await laneFilter.selectOption('all');
  await recommendation(page, 'counter', 513).click();
  assert.match(await page.locator('.evidence-list').innerText(), /娜可露露/u);
  assert.match(await page.locator('.evidence-list').innerText(), /基准 .+场/u);
  await page.locator('#draft').evaluate((element) => element.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await screenshot(page, '02b-bp-counter.png');
  await laneFilter.selectOption('pending');

  await dragTo(page, occupant(page, 121, 'ally'), dropPoint('ally'));
  assert.equal(await occupant(page, 121).count(), 1);
  assert.match(await page.getByRole('status').innerText(), /已在我方区/u);
  await dragTo(page, candidate(page, 140), dropPoint('ban'), 'ban');
  await occupant(page, 140, 'ban').waitFor();
  assert.equal(await candidate(page, 140).count(), 0);
  assert.equal(await recommendation(page, 'threat', 140).count(), 0);
  assert.deepEqual(await ringEncoding(marker), currentEncoding);
  await dragTo(page, occupant(page, 140, 'ban'), dropPoint('ally'), 'ally');
  await occupant(page, 140, 'ally').waitFor();
  await page.locator('#draft').getByRole('button', { name: '撤销', exact: true }).click();
  await occupant(page, 140, 'ban').waitFor();
  await dragTo(page, occupant(page, 162, 'enemy'), polar(baseRadius, Math.PI));
  assert.equal(await occupant(page, 162).count(), 0);
  assert.equal(await marker.getAttribute('data-counter'), null);
  await page.locator('#draft').getByRole('button', { name: '撤销', exact: true }).click();
  await occupant(page, 162, 'enemy').waitFor();
  assert.ok(Number(await marker.getAttribute('data-counter')) > 0.03);
  assert.deepEqual(await ringEncoding(marker), currentEncoding);
  await dragTo(page, candidate(page, 106), draftCenter);
  assert.equal(await occupant(page, 106).count(), 0);
  assert.match(await page.getByRole('status').innerText(), /请将英雄放入/u);

  await page.getByRole('button', { name: '载入示范禁选' }).click();
  assert.equal(await page.locator('.draft-occupant[data-zone="ally"]').count(), 5);
  assert.equal(await page.locator('.draft-occupant[data-zone="enemy"]').count(), 5);
  assert.equal(await page.locator('.draft-occupant[data-zone="ban"]').count(), 2);
  await quickPick(page, '小乔');
  assert.equal(await page.locator('.zone-action.ally').isDisabled(), true);
  assert.match(await page.locator('.zone-action.ally').getAttribute('title'), /已满/u);
  await dragTo(page, candidate(page, 106), dropPoint('ally'));
  assert.equal(await occupant(page, 106).count(), 0);
  assert.match(await page.getByRole('status').innerText(), /已满/u);
  await quickPick(page, '姬小满');
  await page.locator('.zone-action.ban').click();
  await occupant(page, 564, 'ban').waitFor();
  await page.getByRole('button', { name: '移出禁用区' }).click();
  assert.equal(await occupant(page, 564).count(), 0);
  await page.locator('#draft').getByRole('button', { name: '清空', exact: true }).click();
  assert.equal(await page.locator('.draft-occupant[data-hero-id]').count(), 0);
  await page.locator('#draft').getByRole('button', { name: '撤销', exact: true }).click();
  assert.equal(await page.locator('.draft-occupant[data-hero-id]').count(), 12);
  const unpicked = await page.locator('.ring-candidate')
    .evaluateAll((nodes) => nodes.slice(0, 9).map((node) => node.getAttribute('data-hero-id')));
  for (const id of unpicked.slice(0, 7)) {
    await quickPick(page, id);
    await page.locator('.zone-action.ban').click();
  }
  assert.equal(await banCount.textContent(), '9 / 10');
  await dragTo(page, candidate(page, unpicked[7]), dropPoint('ban'), 'ban');
  assert.equal(await page.locator('.draft-occupant[data-zone="ban"]').count(), 10);
  assert.equal(await banCount.textContent(), '10 / 10');
  await quickPick(page, unpicked[8]);
  assert.equal(await page.locator('.zone-action.ban').isDisabled(), true);
  await dragTo(page, candidate(page, unpicked[8]), dropPoint('ban'));
  assert.equal(await occupant(page, unpicked[8]).count(), 0);
  assert.match(await page.getByRole('status').innerText(), /禁用区槽位已满/u);
  await page.setViewportSize({ width: 977, height: 881 });
  await page.locator('#draft').evaluate((element) => element.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await screenshot(page, '02-bp-ten-bans.png');
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.locator('#draft').getByRole('button', { name: '撤销', exact: true }).click();
  assert.equal(await banCount.textContent(), '9 / 10');
  await page.getByRole('button', { name: '载入示范禁选' }).click();
  await page.locator('#draft').evaluate((element) => element.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await screenshot(page, '02-bp.png');

  assert.equal(await page.locator('.teammate-cell').count(), 0);
  await toStage(page, '阵容评估');
  await settled(page);
  assert.deepEqual(await page.locator('#lineup .lineup-stage-actions button').evaluateAll(buttons=>buttons.map(b=>b.textContent.trim())), ['撤销','清空']);
  const lineupHeading = await page.locator('#lineup-title').boundingBox();
  assert.ok(lineupHeading && lineupHeading.y < 165, 'The final stage can align below the header');
  assert.doesNotMatch(await page.locator('#lineup').innerText(), /敌方|双方|对位|对手/u);
  await pickTestLineup(page);
  assert.equal(await page.locator('#lineup .lineup-description, #lineup .rating-losses, #lineup .rating-reason').count(),0);
  assert.equal(await page.locator('.teammate-table,.lineup-detail').count(),0);
  {
    const plot = page.locator('.route-map');
    assert.deepEqual(await plot.locator('.score-mark').evaluateAll(nodes=>nodes.map(n=>n.dataset.score)), ['20','20','20','10','20']);
    await plot.locator('.score-mark[data-index="3"]').press('Enter');
    assert.match(await page.locator('.rating-line[data-selected="true"]').innerText(),/保护续航/);
    await page.locator('.rating-toggle').click();
  }
  await screenshot(page, '03-lineup.png');
  await page.locator('.toast').waitFor({ state: 'hidden' });
  await verifyCapacitySpace(page, captures);
  await verifyLineupTerrain(page, captures);
  await page.locator('#draft').getByRole('button', { name: '撤销', exact: true }).click();
  assert.equal(await page.locator('.score-mark').count(), 5);
  await page.locator('#lineup').getByRole('button', { name: '清空', exact: true }).click();
  assert.equal(await page.locator('.teammate-cell').count(), 0);
  const laneTable = page.getByRole('table', { name: '我方选人' });
  assert.equal(await laneTable.locator('thead th').count(), 6);
  assert.equal(await laneTable.locator('tbody tr').count(), 1);
  assert.equal(await page.locator('.lineup-review').count(), 0);
  assert.match(await page.locator('.lineup-progress').innerText(), /选满五人/u);
  await page.locator('#lineup').getByRole('button', { name: '撤销', exact: true }).click();
  assert.equal(await page.locator('.score-mark').count(), 5);

  await page.setViewportSize({ width: 1280, height: 720 });
  await toStage(page, 'BP 决策');
  const ringEnd = await page.locator('.draft-legend').boundingBox();
  assert.ok(ringEnd && ringEnd.y >= 0 && ringEnd.y + ringEnd.height <= 720, 'the projection shows the BP legend');
  await screenshot(page, '02c-bp-projection.png');
  await page.getByRole('button', { name: '同屏总览' }).click();
  await settled(page);
  assert.equal(await page.locator('.overview-mode').count(), 1);
  for (const chart of ['.honey-plot', '.draft-ring', '.score-chart']) {
    const bounds = await page.locator(chart).boundingBox();
    assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 720, chart + ' should fit the projection viewport');
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await settled(page);
  await screenshot(page, '04-projection-overview.png');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 1280);
  await page.close();

  const mobile = await open({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true, isMobile: true });
  assert.equal(await mobile.locator('.app').getAttribute('data-motion'), 'off');
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  await checkHeroArtwork(mobile);
  await screenshot(mobile, '05-mobile.png');
  const mobileUrl = mobile.url();
  await mobile.locator('.lane-node[data-lane="游走"]').tap();
  await hex(mobile, 113).tap();
  assert.match(await mobile.locator('.profile-identity h4').innerText(), /庄周/u);
  assert.equal(mobile.url(), mobileUrl);
  assert.equal(await mobile.locator('.meta-lanes').getByRole('button', { name: '游走' }).getAttribute('aria-pressed'), 'true');
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  await toStage(mobile, 'BP 决策');
  await quickPick(mobile, '庄周');
  await mobile.locator('.zone-action.ally').tap();
  await occupant(mobile, 113, 'ally').waitFor();
  await toStage(mobile, '阵容评估');
  await pickTestLineup(mobile);
  assert.equal(await mobile.locator('.score-mark').count(), 5);
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  await screenshot(mobile, '05b-mobile-lineup.png');
  const mobileCapacity = mobile.getByRole('region', { name: '同分路表现', exact: true });
  await mobileCapacity.getByRole('button', { name: '弹开比较', exact: true }).tap();
  const mobileCorners = mobileCapacity.locator('.corner-pick');
  assert.equal(await mobileCorners.count(), 4);
  assert.equal(await mobileCapacity.locator('.corner-main').count(), 1);
  assert.ok(await mobileCapacity.locator('.corner-pick, .solo-label').evaluateAll(nodes => nodes.every(node => {
    const box = node.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth;
  })));
  const slotToCenter = await mobileCorners.first().getAttribute('data-slot');
  await mobileCorners.first().tap();
  assert.equal(await mobileCapacity.locator('.corner-main').getAttribute('data-slot'), slotToCenter);
  await mobileCapacity.locator('.solo-label[data-metric="controlSeconds"]').tap();
  assert.equal(await mobileCapacity.locator('.solo-label').count(), 6);
  assert.equal(await mobileCorners.locator('strong').count(), 4);
  assert.equal(await mobileCapacity.locator('.capacity-callout-lines path').count(), 1);
  await mobile.locator('.toast').waitFor({ state: 'hidden' });
  await mobileCapacity.screenshot({ path: resolve(captures, '09-capacity-mobile.png') });
  await mobileCapacity.getByRole('button', { name: '叠合比较' }).tap();
  assert.equal(await mobileCorners.count(), 0);
  assert.equal(await mobileCapacity.locator('.capacity-hero').count(), 5);
  await verifyTouchTerrainOrbit(mobile);
  await mobile.close();

  const incomplete = await open({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' }, (relations) => {
    delete relations.opponents[142][564];
    delete relations.synergy[142][564];
    delete relations.synergy[564][142];
  }, (profiles) => {
    profiles.combat.heroes[144].controlSeconds = 0;
    delete profiles.combat.heroes[531].controlSeconds;
    if (profiles.combat.controlEstimates) delete profiles.combat.controlEstimates[531];
  });
  await pickTestLineup(incomplete);
  const missingCapacity = incomplete.getByRole('region', { name: '同分路表现', exact: true });
  await missingCapacity.getByRole('button', { name: '弹开比较', exact: true }).click();
  const controlLabel = missingCapacity.locator('.solo-label[data-metric="controlSeconds"]');
  await controlLabel.click();
  assert.equal(await controlLabel.locator('strong').textContent(), '0.0%');
  assert.equal(await missingCapacity.locator('.corner-pick[data-slot="1"] strong').textContent(), '—');
  const zero = missingCapacity.locator('.corner-main[data-slot="0"] .capacity-vertex[data-active="true"]');
  assert.equal(Number(await zero.getAttribute('cx')), 0);
  assert.equal(Number(await zero.getAttribute('cy')), 0);
  assert.equal(await missingCapacity.locator('.corner-mini[data-slot="1"] .capacity-vertex[data-active="true"]').count(), 0);
  await missingCapacity.getByRole('button', { name: '径向柱图' }).click();
  const controlBars = missingCapacity.locator('.radial-bar[data-metric="controlSeconds"]');
  assert.deepEqual(await controlBars.evaluateAll(nodes => nodes.slice(0,2).map(n => n.dataset.percentile)), ['0', 'missing']);
  const missingTerrain = incomplete.getByRole('region', { name: '三维能力地形图', exact: true });
  await missingTerrain.getByRole('button', { name: '地形聚焦镜', exact: true }).click();
  assert.match(await missingTerrain.locator('.terrain-details').innerText(), /控制时长\s*缺数据/u);
  assert.equal(await missingTerrain.locator('.terrain-point[data-hero="531"][data-metric="controlSeconds"]').count(), 0);
  assert.equal(await missingCapacity.locator('.radial-bar[data-hero="531"][data-linked="true"]').count(), 6);
  await toStage(incomplete, 'BP 决策');
  await quickPick(incomplete, '安琪拉');
  await incomplete.locator('.zone-action.ally').click();
  await quickPick(incomplete, '姬小满');
  await settled(incomplete);
  assert.equal(await incomplete.locator('[data-strength="threat"]').textContent(), '—');
  assert.match(await incomplete.locator('[data-evidence-metric="threat"]').innerText(), /数据缺失/u);
  assert.equal(await candidate(incomplete, 564).getAttribute('data-coverage'), 'insufficient');
  assert.equal(await candidate(incomplete, 564).locator('.ring-hatching').getAttribute('opacity'), '1');
  await incomplete.locator('[data-evidence-metric="threat"]').click();
  assert.match(await incomplete.locator('.coverage-note').innerText(), /缺失配对 · 安琪拉/u);
  await incomplete.locator('.zone-action.enemy').click();
  assert.equal(await incomplete.locator('.teammate-cell').count(), 0);
  await incomplete.locator('#lineup').getByRole('button', {name:'清空',exact:true}).click();
  await incomplete.locator('.lineup-slot[data-side="ally"][data-lane="中路"]').click();
  await incomplete.locator('.lineup-options [data-id="142"]').click();
  await incomplete.locator('.lineup-slot[data-side="ally"][data-lane="对抗路"]').click();
  await incomplete.locator('.lineup-options [data-id="564"]').click();
  assert.equal(await incomplete.locator('.score-chart').count(), 0);
  assert.match(await incomplete.locator('.lineup-progress').innerText(),/还差3人/u);
  await incomplete.close();

  const planning = await open({ viewport: { width: 1001, height: 881 }, reducedMotion: 'reduce' });
  await toStage(planning, 'BP 决策');
  await quickPick(planning, '安琪拉');
  await planning.locator('.zone-action.ally').click();
  const flexMid = candidate(planning, 190);
  const pureMid = candidate(planning, 106);
  const beforeFilter = await ringEncoding(flexMid);
  assert.equal(await flexMid.getAttribute('data-flex'), 'true');
  await flexMid.locator('.ring-hit').hover();
  assert.match(await planning.getByRole('tooltip').innerText(), /诸葛亮 · 中路 \/ 打野[\s\S]*我方补位 · 打野/u);
  const plannerFilter = planning.getByLabel('推荐分路');
  await plannerFilter.selectOption('打野');
  assert.doesNotMatch(await flexMid.getAttribute('class'), /is-filtered/u);
  assert.match(await pureMid.getAttribute('class'), /is-filtered/u);
  assert.deepEqual(await ringEncoding(flexMid), beforeFilter);
  await plannerFilter.selectOption('pending');
  await quickPick(planning, '诸葛亮');
  await planning.locator('.zone-action.ally').click();
  assert.match(await planning.locator('.lane-coverage').innerText(), /我方 2\/5/u);
  assert.match(await planning.locator('.actual-pick').innerText(), /打野/u);
  await planning.locator('#draft').getByRole('button', { name: '清空', exact: true }).click();

  await quickPick(planning, '关羽');
  await planning.locator('.zone-action.ally').click();
  const soloLane = candidate(planning, 564);
  const flexLane = candidate(planning, 135);
  assert.doesNotMatch(await soloLane.getAttribute('class'), /is-deferred/u);
  await quickPick(planning, '吕布');
  await planning.locator('.zone-action.enemy').click();
  await settled(planning);
  assert.match(await planning.locator('.lane-coverage').innerText(), /双方已覆盖 · 对抗路/u);
  assert.match(await soloLane.getAttribute('class'), /is-deferred/u);
  assert.doesNotMatch(await flexLane.getAttribute('class'), /is-deferred/u);
  const encoding = await ringEncoding(soloLane);
  await flexLane.locator('.ring-hit').hover();
  assert.match(await planning.getByRole('tooltip').innerText(), /我方补位 · 游走/u);

  await plannerFilter.selectOption('对抗路');
  assert.doesNotMatch(await soloLane.getAttribute('class'), /is-deferred/u);
  assert.match(await planning.locator('.lane-coverage').innerText(), /对抗路 · 我方 关羽 · 敌方 吕布/u);
  assert.deepEqual(await ringEncoding(soloLane), encoding);
  await plannerFilter.selectOption('pending');
  const laneSearch = planning.getByRole('searchbox', { name: '搜索候选英雄' });
  await laneSearch.fill('姬小满');
  assert.equal(await planning.locator('.search-results').getByRole('button', { name: /姬小满/u }).count(), 1);
  assert.doesNotMatch(await soloLane.getAttribute('class'), /is-deferred/u);
  await laneSearch.fill('');
  await planning.locator('#draft').evaluate((element) => element.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await screenshot(planning, '02d-bp-covered-lane.png');
  await dragTo(planning, soloLane, dropPoint('ally'), 'ally');
  await occupant(planning, 564, 'ally').waitFor();
  await plannerFilter.selectOption('对抗路');
  assert.match(await planning.locator('.lane-coverage').innerText(), /对抗路 · 我方 关羽 · 敌方 吕布/u);

  await plannerFilter.selectOption('pending');
  await planning.getByRole('button', { name: '载入示范禁选' }).click();
  assert.match(await planning.locator('.lane-coverage').innerText(), /我方 5\/5 · 敌方 5\/5/u);
  assert.equal(await planning.locator('.draft-recommendations .recommended-hero').count(), 0);
  assert.equal(await planning.locator('.ring-candidate:not(.is-deferred)').count(), 0);
  await plannerFilter.selectOption('all');
  assert.equal(await planning.locator('.ring-candidate.is-deferred').count(), 0);
  await planning.close();

  assert.deepEqual(errors, []);
  for (const asset of ['/data/meta.json', '/data/relations.json', '/data/profiles.json', '/art/gilded-gaze-geometry.webp']) {
    assert.ok(requests.has(asset), 'Browser loaded ' + asset);
  }
  console.log('Chrome passed hover-to-profile actions, BP interactions, horizontal lane comparison, lineup scores, chart switching, projection and mobile.');
  console.log('Browser screenshots: ' + captures);
} finally {
  await browser.close();
}
