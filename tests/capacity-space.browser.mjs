import assert from 'node:assert/strict';

export async function pickTestLineup(page) {
  const lineup = page.locator('#lineup');
  assert.equal(await lineup.locator('.lineup-slot.is-open').count(), 5);
  assert.equal(await lineup.locator('.lineup-slot[data-hero-id]').count(), 0);
  assert.equal(await lineup.getByRole('button', { name: '撤销', exact: true }).isDisabled(), true);
  assert.equal(await page.locator('#draft').getByRole('button', { name: '导入阵容' }).isDisabled(), true);
  for (const [i, id] of [144, 531, 521, 547, 509].entries()) {
    await lineup.locator('.lineup-slot').nth(i).click();
    await lineup.locator('.lineup-options [data-id="' + id + '"]').click();
  }
}

export async function verifyCapacitySpace(page, captures) {
  const systemReduced = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.app[data-motion="off"]').waitFor();
  const panel = page.getByRole('region', { name: '同分路表现', exact: true });
  const scene = panel.locator('.capacity-scene');
  const cards = panel.locator('.capacity-hero');
  const crystals = scene.locator('.corner-main > .capacity-shared, .corner-mini > .capacity-shared');
  const poses = () => crystals.evaluateAll(nodes => nodes.sort((a,b) =>
    Number(a.parentNode.dataset.slot) - Number(b.parentNode.dataset.slot)).map(node => ({
    position: node.getAttribute('transform'),
    axes: Array.from(node.querySelectorAll('.capacity-guide'), axis =>
      [axis.getAttribute('x2'), axis.getAttribute('y2')]),
    faces: Array.from(node.querySelectorAll('polygon[data-face]'), face => face.getAttribute('points')),
    scale: node.transform.baseVal.numberOfItems > 1 ? node.transform.baseVal.getItem(1).matrix.a : 1,
  })));
  await panel.scrollIntoViewIfNeeded();
  assert.equal(await cards.count(), 5);
  assert.equal(await panel.getByRole('slider').count(), 0);
  assert.equal(await panel.getByRole('button', { name: '晶体空间' }).getAttribute('aria-pressed'), 'true');
  const shared = scene.locator('.capacity-shared');
  const stackedHeroes = () => shared.locator('polygon[data-hero]').evaluateAll(nodes =>
    new Set(nodes.map(node => node.dataset.hero)).size);
  assert.equal(await stackedHeroes(), 5);
  assert.equal(await shared.locator('.capacity-guide').count(), 6);
  const nearGrid = shared.locator('.capacity-grid-near');
  const nearGridBefore = await nearGrid.getAttribute('d', { timeout: 3000 });
  assert.match(nearGridBefore, /M[\d-]/u);
  assert.match(await cards.nth(3).locator('.capacity-peak').innerText(), /经济转伤\s*90\.5%/u);
  await panel.screenshot({ path: captures + '/05-capacity-stacked.png' });
  await cards.nth(3).click();
  const labels = panel.locator('.capacity-metric-label');
  const damage = panel.locator('.capacity-metric-label[data-metric="effectiveDamage"]');
  assert.equal(await labels.count(), 6);
  assert.match(await damage.innerText(), /有效伤害\s*57\.1%/u);
  const guides = () => shared.locator('.capacity-guide').evaluateAll(nodes =>
    nodes.map(node => [node.getAttribute('x2'), node.getAttribute('y2')]));
  const axesBefore = await guides();
  const sphere = await shared.locator('.capacity-sphere-hit').boundingBox();
  await page.mouse.move(sphere.x + sphere.width / 2, sphere.y + sphere.height * .25);
  await page.mouse.down();
  await page.mouse.move(sphere.x + sphere.width / 2 + 33, sphere.y + sphere.height * .25 + 24, { steps: 8 });
  await page.mouse.up();
  assert.notDeepEqual(await guides(), axesBefore);
  assert.notEqual(await nearGrid.getAttribute('d'), nearGridBefore);
  assert.match(await damage.innerText(), /57\.1%/u);
  await panel.screenshot({ path: captures + '/06-capacity-stacked-focus.png' });
  await panel.getByRole('button', { name: '弹开比较', exact: true }).click();
  const sceneNode = await scene.elementHandle();
  const main = scene.locator('.corner-main');
  const corner = panel.locator('.corner-pick');
  const line = panel.locator('.capacity-callout-lines path');
  assert.equal(await crystals.count(), 5);
  assert.equal(await corner.count(), 4);
  assert.equal(await main.getAttribute('data-slot'), '3');
  assert.equal(await line.count(), 0);
  const opening = await poses();
  assert.equal(new Set(opening.map(pose => pose.position)).size, 5);
  assert.ok(opening.every(pose => pose.axes.length === 6 && pose.faces.length >= 4));
  assert.ok(opening[3].scale > 1.8 && opening.every((pose,i) => i === 3 || pose.scale < 1));
  await panel.screenshot({ path: captures + '/05-capacity-default.png' });

  const labelPositions = () => labels.evaluateAll(nodes => nodes.map(node =>
    [node.dataset.metric, node.style.left, node.style.top]));
  const startLabels = await labelPositions();
  await damage.click();
  assert.equal(await damage.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await poses(), opening);
  assert.deepEqual(await labelPositions(), startLabels);
  assert.equal(await corner.locator('strong').count(), 4);
  assert.equal(await line.count(), 1);
  await scene.locator('.capacity-axis-pick[data-metric="participation"]').press('Enter');
  const turned = await poses();
  assert.notDeepEqual(turned[3].axes, opening[3].axes);
  assert.equal(await panel.locator('.solo-label[aria-pressed=true]').getAttribute('data-metric'), 'participation');
  assert.equal(await line.count(), 1);

  const beforeDrag = await labelPositions();
  const ball = await main.locator('.capacity-sphere-hit').boundingBox();
  const scroll = await page.evaluate(() => window.scrollY);
  await page.mouse.move(ball.x + ball.width * .5, ball.y + ball.height * .32);
  await page.mouse.down();
  await page.mouse.move(ball.x + ball.width * .68, ball.y + ball.height * .58, { steps: 10 });
  assert.equal(await line.count(), 0);
  assert.deepEqual(await labelPositions(), beforeDrag);
  await page.mouse.up();
  assert.equal(await line.count(), 1);
  const rotated = await poses();
  assert.notDeepEqual(rotated[3].axes, turned[3].axes);
  assert.deepEqual(rotated.map(p => p.position), opening.map(p => p.position));
  assert.equal(await page.evaluate(() => window.scrollY), scroll);

  await panel.locator('.corner-pick[data-slot="0"]').click();
  assert.equal(await main.getAttribute('data-slot'), '0');
  const focused = await poses();
  assert.deepEqual(focused.map(p => p.position), [3,1,2,0,4].map(i => opening[i].position));
  assert.deepEqual(focused.map(p => p.axes), rotated.map(p => p.axes));
  assert.match(await page.locator('.route-row[data-linked="true"]').textContent(), /程咬金/u);
  assert.equal(await page.locator('.terrain-hero[data-linked="true"]').getAttribute('data-hero'), '144');
  assert.equal(await labels.count(), 6);
  assert.match(await damage.innerText(), /有效伤害\s*56\.0%/u);
  await panel.screenshot({ path: captures + '/07-capacity-focus.png' });
  await panel.locator('.corner-pick[data-slot="2"]').press('Enter');
  assert.equal(await main.getAttribute('data-slot'), '2');
  await panel.locator('.corner-pick[data-slot="0"]').press('Enter');
  await panel.getByRole('button', { name: '重置视角' }).click();
  assert.equal(await line.count(), 0);
  const defaultPoses = await poses();
  const dimension = panel.locator('.solo-label[data-metric="controlSeconds"]');
  await dimension.click();
  assert.match(await panel.locator('.capacity-leader').innerText(), /控制时长.*最高/u);
  assert.equal(await scene.locator('.capacity-vertex[data-active="true"]').count(), 5);
  const shown = await corner.evaluateAll(nodes => {
    const values = [];
    for (const node of nodes) values[Number(node.dataset.slot)] = node.querySelector('strong').textContent;
    return values;
  });
  shown[0] = await dimension.locator('strong').textContent();
  await panel.getByRole('button', { name: '径向柱图' }).click();
  const exact = await panel.locator('.radial-bar[data-metric="controlSeconds"]').evaluateAll(nodes =>
    nodes.map(node => node.dataset.percentile === 'missing' ? '—' : (Number(node.dataset.percentile) * 100).toFixed(1) + '%'));
  assert.deepEqual(shown, exact);
  await panel.screenshot({ path: captures + '/08-capacity-radial.png' });
  await panel.getByRole('button', { name: '晶体空间' }).click();
  assert.equal(await dimension.getAttribute('aria-pressed'), 'true');
  await dimension.click();

  const slot = scene.locator('.corner-mini[data-slot="2"]');
  const originalNode = await slot.elementHandle();
  const beforeReplacement = await poses();
  await page.locator('.route-row[data-lane="中路"]').click();
  await page.getByRole('dialog').getByRole('button', { name: /安琪拉/u }).click();
  assert.equal(await slot.getAttribute('data-hero'), '142');
  assert.ok(await originalNode.evaluate(node => node.isConnected && node.dataset.hero === '142'));
  const replaced = await poses();
  assert.notDeepEqual(replaced[2].faces, defaultPoses[2].faces);
  assert.deepEqual(replaced.filter((_, i) => i !== 2).map(pose => pose.faces),
    defaultPoses.filter((_, i) => i !== 2).map(pose => pose.faces));
  assert.deepEqual(replaced.map(pose => pose.position), beforeReplacement.map(pose => pose.position));
  await page.locator('#lineup').getByRole('button', { name: '撤销', exact: true }).click();
  assert.deepEqual((await poses()).map(pose => pose.faces), defaultPoses.map(pose => pose.faces));

  await page.locator('.route-row[data-lane="中路"]').click();
  await page.getByRole('dialog').getByRole('button', { name: '移出海月', exact: true }).click();
  await panel.waitFor({ state: 'hidden' });
  assert.equal(await sceneNode.evaluate(node => node.isConnected), true);
  await page.locator('.lineup-slot[data-lane="中路"]').click();
  await page.getByRole('dialog').getByRole('button', { name: '海月', exact: true }).click();
  assert.equal(await sceneNode.evaluate(node => node.isConnected), true);
  assert.deepEqual(await poses(), beforeReplacement);
  await panel.getByRole('button', { name: '叠合比较', exact: true }).click();
  assert.equal(await stackedHeroes(), 5);
  assert.equal(await shared.locator('.capacity-guide').count(), 6);
  await page.emulateMedia({ reducedMotion: systemReduced ? 'reduce' : 'no-preference' });
}
