import test from 'node:test';
import { newLineup, lineupReducer } from '../src/domain/lineup-slots.ts';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { summarizeLanes, percentRank } from '../src/domain/analytics.ts';
import { draftSlots, setDraftSlot, importLineup, assignDraftLanes, draftLaneCoverage, emptyDraft, draftReducer, placeProblem, withDraftLanes } from '../src/domain/draft.ts';
import { getDraftRecommendations } from '../src/domain/draft-recommendations.ts';
import { highlightMatchMinimum, rankHeroPairs, relationFor, relationLift } from '../src/domain/draft-relations.ts';
import { axialSpiral, baseRadius, draftCenter, dropTarget, polar, slotPositions, slotTokenRadius } from '../src/domain/geometry.ts';
import { heroTraits, traits } from '../src/domain/hero-traits.ts';
import { describeLineup } from '../src/domain/lineup-description.ts';
import { combatReading, combatRows } from '../src/domain/lineup-combat.ts';
import {
  buildTerrain, fullTerrainTurn, initialTerrainPose, interpolateTerrain, lastHero, lastMetric, terrainCamera, terrainPresets, turnTerrain,
} from '../src/domain/lineup-terrain.ts';
import { scoreLineup } from '../src/domain/lineup-score.ts';
import {
  crystalRadius, initialCrystalRotation, interpolateCrystalValues, layoutCrystalCallouts, layoutCrystals,
  projectCrystal, spaceCenter, spaceHeight, spaceWidth, turnCrystal,
} from '../src/domain/capacity-space.ts';

const readData = (name) => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url)));
const meta = readData('meta');
const pairs = readData('relations');
const profiles = readData('profiles');
const hero = (id) => meta.heroes.find((row) => row.id === id);

test('terrain heights preserve all measured nodes and leave a gap around missing data', () => {
  const rows = combatRows([144, 531, 521, 547, 509].map(hero), meta.heroes, profiles.combat);
  const terrain = buildTerrain(rows);
  assert.equal(terrain.samples.length, 30);
  assert.deepEqual(terrain.bands.map(b => b.level), [.25, .5, .75]);
  assert.deepEqual(terrain.peaks.map(p => [p.row.hero.name, p.cell.key, (100 * p.value).toFixed(1)]), [
    ['程咬金', 'participation', '76.0'], ['镜', 'participation', '89.7'],
    ['海月', 'controlSeconds', '46.4'], ['卢雅那', 'controlSeconds', '90.5'],
    ['盾山', 'controlSeconds', '92.3'],
  ]);
  for (const { row, metric, value } of terrain.samples) {
    assert.equal(interpolateTerrain(terrain.values, metric, row.slot), value);
  }
  assert.equal(interpolateTerrain(terrain.values, 2, 0), 3/25);
  assert.equal(Number((interpolateTerrain(terrain.values, 2, 4) * 100).toFixed(1)), 92.3);
  assert.ok(terrain.heights.every(height => height === null || height >= 0 && height <= 1));
  const grid = terrain.values.map(line => [...line]);
  grid[1][2] = null;
  assert.equal(interpolateTerrain(grid, 2, 1), null);
  assert.equal(interpolateTerrain(grid, 2, .5), null);
  assert.equal(interpolateTerrain(grid, 2, 0), 3/25);
});

test('terrain picks one maximum per hero, preserves ties in metric order and skips missing values', () => {
  const rows = combatRows([144, 531, 521, 547, 509].map(hero), meta.heroes, profiles.combat);
  const values = [[null, .7, .7, .2, null, 0], [null, null, null, null, null, null], [null, 0, null, null, null, null]];
  const changed = rows.slice(0, 3).map((row, i) => ({
    ...row, cells: row.cells.map((cell, j) => ({ ...cell, percentile: values[i][j] })),
  }));
  assert.deepEqual(buildTerrain(changed).peaks.map(p => [p.row.slot, p.metric, p.value]), [[0, 1, .7], [2, 1, 0]]);
});

test('terrain orbits through all quadrants at a fixed scale and wraps in either direction', () => {
  const viewAt = yawDelta => terrainCamera(340, 337, turnTerrain(initialTerrainPose, yawDelta, 0), 'perspective');
  const front = viewAt(0);
  const pixelHeight = camera => camera.project(0, 0, 0).y - camera.project(0, 0, 1).y;
  for (const delta of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2, fullTerrainTurn, -fullTerrainTurn]) {
    const camera = viewAt(delta);
    const near = camera.project(camera.nearMetric, camera.nearSlot, 0);
    const far = camera.project(lastMetric - camera.nearMetric, lastHero - camera.nearSlot, 0);
    assert.ok(near.depth < far.depth);
    assert.ok(Math.abs(pixelHeight(camera) - pixelHeight(front)) < 1e-8);
  }
  const back = viewAt(Math.PI);
  assert.equal(back.nearMetric, lastMetric - front.nearMetric);
  assert.equal(back.nearSlot, lastHero - front.nearSlot);
  for (const turn of [-fullTerrainTurn, fullTerrainTurn]) {
    const a = front.project(1, 3, .6);
    const b = viewAt(turn).project(1, 3, .6);
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.depth - b.depth) < 1e-8);
  }
});

test('the terrain height axis follows the front end of the opposite wall through an entire orbit', () => {
  const quadrants = terrainPresets.map(pose => {
    const c = terrainCamera(491,573,pose,'perspective');
    return [c.zAxisMetric,c.zAxisSlot,c.zAxisSide];
  });
  assert.deepEqual(quadrants, [[0,0,-1],[0,4,1],[5,4,-1],[5,0,1]]);
  for (const [w,h] of [[295,335],[365,414],[491,573],[650,510]]) {
    for (const tilt of [.24,.50,1.03]) for (let deg=0;deg<360;deg+=2) {
      const c = terrainCamera(w,h,{yaw:deg*Math.PI/180,tilt},'perspective');
      assert.equal(c.zAxisMetric, lastMetric-c.nearMetric);
      assert.equal(c.zAxisSlot, c.nearSlot);
      const mid=c.project(lastMetric/2,lastHero/2,0);
      const bottom=c.project(c.zAxisMetric,c.zAxisSlot,0);
      const top=c.project(c.zAxisMetric,c.zAxisSlot,1);
      assert.equal(top.x,bottom.x);
      assert.ok(top.y<bottom.y && top.y>40 && bottom.y<h-35);
      assert.ok(bottom.x>=45 && bottom.x<=w-45);
      assert.ok((bottom.x-mid.x)*c.zAxisSide>0);
    }
  }
});

test('crystal vertices use one linear radius and retain the octahedral topology', () => {
  const values = [.25, 1, .5, .75, .1, .6];
  const mesh = projectCrystal(values, initialCrystalRotation);
  assert.equal(mesh.axisTips.length, 6);
  assert.equal(mesh.faces.length, 8);
  assert.deepEqual(mesh.faces.map(({ axes }) => axes.length), Array(8).fill(3));
  for (const [axis, vertex] of mesh.vertices.entries()) {
    assert.ok(Math.abs(Math.hypot(...vertex) - values[axis] * crystalRadius) < 1e-9);
    assert.equal(mesh.faces.filter(face => face.axes.includes(axis)).length, 4);
  }
  const rotated = projectCrystal(values, turnCrystal(initialCrystalRotation, 80, -53));
  assert.notDeepEqual(rotated.vertices, mesh.vertices);
  assert.notDeepEqual(rotated.axisTips, mesh.axisTips);
  rotated.vertices.forEach((vertex, axis) => {
    assert.ok(Math.abs(Math.hypot(...vertex) - Math.hypot(...mesh.vertices[axis])) < 1e-9);
    const tip = rotated.axisTips[axis];
    assert.ok(Math.abs(Math.hypot(...tip) - crystalRadius) < 1e-9);
    assert.ok(vertex.every((value, coordinate) => Math.abs(value - values[axis] * tip[coordinate]) < 1e-9));
  });
});

test('an observed zero reaches the origin, and a missing value has no vertex or incident faces', () => {
  const mesh = projectCrystal([null, .6, .8, .9, .5, .4], initialCrystalRotation);
  assert.equal(mesh.vertices[0], null);
  assert.ok(Math.abs(Math.hypot(...mesh.axisTips[0]) - crystalRadius) < 1e-9);
  assert.equal(mesh.faces.length, 4);
  assert.ok(mesh.faces.every(face => !face.axes.includes(0)));
  const observed = projectCrystal([0, .6, .8, .9, .5, .4], initialCrystalRotation);
  assert.equal(Math.hypot(...observed.vertices[0]), 0);
  assert.ok(observed.faces.some(face => face.axes.includes(0)));
  assert.deepEqual(interpolateCrystalValues([.2, .8, null, .1], [.6, null, .3, 0], .5), [.4, null, .3, .05]);
});

test('the fixed ring and each focus layout keep five crystals in view and apart', () => {
  for (const focus of [null, 0, 1, 2, 3, 4]) {
    const placements = layoutCrystals(focus);
    assert.equal(placements.length, 5);
    if (focus === null) {
      assert.ok(placements.every(({ scale }) => scale === 1));
    } else {
      assert.deepEqual(placements[focus].point, spaceCenter);
      assert.ok(placements[focus].scale > 1);
      const corners = placements.filter((_, index) => index !== focus);
      assert.ok(corners.every(({ scale }) => scale < 1));
      assert.equal(new Set(corners.map(({ point: [x, y] }) =>
        [Math.sign(x - spaceCenter[0]), Math.sign(y - spaceCenter[1])].join(','))).size, 4);
    }
    for (const [i, { point: [x, y], scale }] of placements.entries()) {
      const radius = scale * crystalRadius;
      assert.ok(x >= radius && x <= spaceWidth - radius);
      assert.ok(y >= radius && y <= spaceHeight - radius);
      assert.ok(placements.slice(i + 1).every(({ point: [px, py], scale: otherScale }) =>
        Math.hypot(px - x, py - y) > radius + otherScale * crystalRadius));
    }
  }
});

test('shared crystals use the same center and radius and callouts identify the actual projected vertices', () => {
  const placements = layoutCrystals(null, 'shared');
  assert.equal(placements.length, 5);
  assert.ok(placements[0].scale > 2);
  assert.ok(placements.every(p => p.scale === placements[0].scale));
  assert.ok(placements.every(p => p.point[0] === spaceCenter[0] && p.point[1] === spaceCenter[1]));
  const mesh = projectCrystal([.571, .476, .9, .905, .667, null], initialCrystalRotation);
  const labels = layoutCrystalCallouts(mesh, placements[0], 'shared', true);
  assert.equal(labels.length, 6);
  assert.equal(new Set(labels.map(label => label.axis)).size, 6);
  assert.equal(labels.filter(label => label.side === 'left').length, 3);
  assert.equal(labels.find(label => label.axis === 5).vertex, null);
  const first = labels.find(label => label.axis === 0);
  assert.deepEqual(first.vertex, [
    spaceCenter[0] + mesh.vertices[0][0] * placements[0].scale,
    spaceCenter[1] - mesh.vertices[0][1] * placements[0].scale,
  ]);
  assert.ok(layoutCrystals(3)[3].scale > 1.8);
});

test('每位可选英雄的编号对应一张独立的本地头像', () => {
  const files = JSON.parse(readFileSync(new URL('../src/hero-portraits.json', import.meta.url)));
  const heroes = meta.heroes.filter(h => h.id === h.baseId);
  assert.equal(Object.keys(files).length, heroes.length);
  const hashes = new Set();
  for (const h of heroes) {
    const file = files[h.id];
    assert.equal(file.split('.')[0], String(h.id));
    assert.match(file, /^\d+\.(png|jpg|webp)$/);
    const bytes = readFileSync(new URL('../public/art/heroes/' + file, import.meta.url));
    assert.ok(bytes.length > 0);
    hashes.add(createHash('sha256').update(bytes).digest('hex'));
  }
  assert.equal(hashes.size, heroes.length);
});

test('五个我方分路独立换人、清空和撤销', () => {
  const pick = (slot,id) => ({ type:'choose', slot, hero:hero(id) });
  const empty = newLineup();
  const first = lineupReducer(empty, pick(0, 123));
  const both = lineupReducer(first, pick(2, 142));
  const after = lineupReducer(both, pick(2, 106));
  assert.deepEqual(after.current, [123, null, 106, null, null]);
  assert.equal(lineupReducer(both, pick(2, 169)), both);
  const firstFlex = lineupReducer(empty, pick(0, 105));
  assert.equal(lineupReducer(firstFlex, pick(4, 105)), firstFlex);
  const bans = draftReducer({draft:emptyDraft, history:[]}, {type:'place', id:142, zone:'ban', banLimit:10});
  const cleared = lineupReducer(after, {type:'clear'});
  assert.deepEqual(cleared.current, empty.current);
  assert.deepEqual(bans.draft.ban, [142]);
  const restored = lineupReducer(cleared, {type:'undo'});
  assert.deepEqual(restored, after);
  assert.deepEqual(draftReducer(bans, {type:'undo'}).draft, emptyDraft);
  assert.deepEqual(lineupReducer(restored, {type:'undo'}), both);
});

test('hero detail ranks the current hero’s directed rates and keeps low-sample history', () => {
  const top = (id, kind) => rankHeroPairs(pairs, id, kind).find(({ matches }) => matches >= highlightMatchMinimum);
  assert.deepEqual(top(142, 'synergy'), { id: 121, rate: 0.533, matches: 591 });
  assert.deepEqual(top(142, 'opponents'), { id: 140, rate: 0.3995, matches: 1194 });
  assert.deepEqual(rankHeroPairs(pairs, 105, 'synergy').find(({ id }) => id === 113), { id: 113, rate: 0.625, matches: 24 });
  assert.deepEqual(rankHeroPairs(pairs, 50701, 'synergy'), []);
});

test('四图对比使用同一组五项得分，含满分、半分和零分', () => {
  for (const [ids,values,total] of [
    [[144,531,521,547,509],[20,20,20,10,20],90],
    [[121,131,182,172,188],[12,14,20,14,20],80],
    [[125,131,182,196,501],[0,0,12,20,10],42],
  ]) {
    const lineup = ids.map(hero).map(withDraftLanes);
    assert.ok(lineup.every((h,i)=>h.lanes.includes(['对抗路','打野','中路','发育路','游走'][i])));
    const rating = scoreLineup(lineup);
    assert.deepEqual(rating.groups.map(g=>g.score),values);
    assert.equal(rating.total,total);
  }
});

test('the source snapshot preserves entries and five unique primary-lane counts', () => {
  assert.equal(meta.heroes.length, 136);
  assert.equal(meta.heroes.filter((row) => row.id === row.baseId).length, 134);
  assert.equal(meta.snapshot, '2026-11-19');
  assert.equal(hero(50701).baseId, 507);
  assert.equal(hero(142).pick, 0.351);
  assert.equal(hero(646).pickDelta, null);
  assert.deepEqual(summarizeLanes(meta.heroes).map(({ count }) => count), [26, 30, 29, 22, 27]);
});

test('lane shares use the total base-hero pick rates and display a combined 100 percent', () => {
  const shares = summarizeLanes(meta.heroes);
  const base = meta.heroes.filter(({ id, baseId }) => id === baseId);
  const totalPick = base.reduce((sum, { pick }) => sum + pick, 0);
  const midPick = base.filter(({ lanes }) => lanes[0] === '中路').reduce((sum, { pick }) => sum + pick, 0);
  assert.ok(Math.abs(shares.find(({ lane }) => lane === '中路').share - midPick / totalPick) < 1e-12);
  assert.deepEqual(shares.map(({ displayShare }) => Math.round(displayShare * 10_000)), [1519, 1737, 2561, 2391, 1792]);
  assert.ok(summarizeLanes([]).every(({ share, displayShare }) => share === null && displayShare === null));
});

test('tied values use a shared percentile and missing history stays missing', () => {
  assert.equal(percentRank([0.1, 0.2, 0.2, 0.3], 0.2), 0.5);
  assert.equal(percentRank([0.1, null, 0.2], 0.2), 1);
  assert.equal(percentRank([0.2], 0.2), 0.5);
  assert.equal(percentRank([0.1], null), null);
});

test('combat profiles preserve source values and leave unavailable metrics missing', () => {
  assert.ok(profiles.combat);
  const { date, heroes } = profiles.combat;
  assert.equal(date, '2026-11-20');
  assert.equal(Object.keys(heroes).length, 134);
  assert.deepEqual(heroes[142], {
    effectiveDamage: 0.2379, damagePerGold: 8.53, participation: 0.5918,
    towerAssists: 3.88, objectiveAssists: 2.65, controlSeconds: 15.7,
  });
  assert.equal(heroes[110].controlSeconds, undefined);
  assert.equal(heroes[50701], undefined);
  assert.equal(heroes[50702], undefined);
});

test('实测与估算分开存储，缺少两者时保留空值，实测零值优先', () => {
  const data = profiles.combat;
  const ids = Object.keys(data.heroes).map(Number);
  assert.equal(ids.filter(id => data.heroes[id].controlSeconds != null).length, 121);
  assert.equal(Object.keys(data.controlEstimates).length, 13);
  assert.deepEqual(data.controlEstimates[115], { rank: 125, seconds: 1.5 });
  for (const id of ids) {
    const item = combatReading(data, id, 'controlSeconds');
    assert.ok(Number.isFinite(item.value) && item.value >= 0);
    assert.equal(!!item.estimate, data.heroes[id].controlSeconds == null);
    assert.equal(combatReading(data, id, 'participation').estimate, undefined);
  }
  const observed = { ...data, heroes: { ...data.heroes, 115: { controlSeconds: 0 } } };
  assert.deepEqual(combatReading(observed, 115, 'controlSeconds'), { value: 0, estimate: undefined });
  assert.equal(combatReading(data, 50701, 'controlSeconds').value, undefined);
});

test('each BP metric uses its own reference and win-rate direction with sample shrinkage', () => {
  const draft = { ally: [113], enemy: [646], ban: [] };
  const result = relationFor(105, draft, pairs);
  const [synergy] = result.synergy.evidence;
  const [threat] = result.threat.evidence;
  const [counter] = result.counter.evidence;
  assert.equal(synergy.rate, 0.625);
  assert.equal(synergy.matches, 24);
  assert.equal(synergy.perspective, 105);
  assert.ok(synergy.effect < 0.015);
  assert.equal(threat.anchor, 113);
  assert.equal(threat.perspective, 113);
  assert.equal(threat.rate, pairs.opponents[113][105][0]);
  assert.equal(threat.baseline, pairs.baselines[113]);
  assert.ok(Math.abs(threat.effect - (threat.baseline - threat.rate) * threat.matches / (threat.matches + 300)) < 1e-12);
  assert.equal(counter.rate, 0.5769);
  assert.equal(counter.matches, 104);
  assert.equal(counter.anchor, 646);
  assert.equal(counter.perspective, 105);
  assert.ok(Math.abs(counter.effect - (0.5769 - pairs.baselines[105]) * 104 / 404) < 1e-12);
  assert.equal(relationFor(105, emptyDraft, pairs).threat.coverage, 'waiting');
  assert.equal(relationFor(113, draft, pairs).threat.selfExcluded, true);
});

test('Angela already yields all three mix types, and enemies add counter without changing the blue-red scale', () => {
  const opening = { ...emptyDraft, ally: [142] };
  const relations = meta.heroes.filter((candidate) => candidate.id === candidate.baseId && candidate.id !== 142)
    .map((candidate) => relationFor(candidate.id, opening, pairs));
  assert.ok(relations.some((relation) => relation.blue > 0 && relation.red === 0));
  assert.ok(relations.some((relation) => relation.red > 0 && relation.blue === 0));
  assert.ok(relations.some((relation) => relation.blue > 0 && relation.red > 0));
  assert.ok(relations.every((relation) => relation.counter.coverage === 'waiting' && !relation.counterMarked));
  const withMiyue = { ...opening, ally: [142, 121] };
  const current = relationFor(513, withMiyue, pairs);
  assert.notEqual(current.threat.value, relationFor(513, opening, pairs).threat.value);
  assert.equal(current.synergy.coverage, 'partial');
  const withEnemy = relationFor(513, { ...withMiyue, enemy: [162] }, pairs);
  assert.ok(withEnemy.counter.value > 0.03);
  assert.ok(withEnemy.counterMarked);
  assert.deepEqual([withEnemy.blue, withEnemy.red, withEnemy.lift], [current.blue, current.red, current.lift]);
  assert.deepEqual(relationFor(513, { ...withMiyue, ban: [140] }, pairs), current);
  assert.equal(relationLift(0.0125), 0.5);
  assert.equal(relationLift(0.05), 1);
  assert.equal(relationLift(0.08), 1);
});

test('unavailable matchups are excluded from averages and retain their coverage status', () => {
  const opponents = { ...pairs.opponents, 142: { ...pairs.opponents[142] } };
  delete opponents[142][564];
  const input = { ...pairs, opponents };
  const draft = { ...emptyDraft, ally: [142, 121], enemy: [162] };
  const result = relationFor(564, draft, input);
  assert.equal(result.threat.coverage, 'partial');
  assert.deepEqual(result.threat.missing, [142]);
  assert.equal(result.threat.expected, 2);
  assert.equal(result.threat.value, relationFor(564, { ...draft, ally: [121] }, pairs).threat.value);
  const missing = relationFor(564, { ...draft, ally: [142] }, input);
  assert.equal(missing.threat.value, null);
  assert.equal(missing.threat.coverage, 'missing');
  assert.equal(missing.red, 0);
  assert.ok(missing.hasCoverageGap);
});

test('draft coverage uses one lane per hero and includes roles documented in the directory', () => {
  assert.deepEqual(withDraftLanes(hero(137)).lanes, ['打野', '中路']);
  assert.deepEqual(withDraftLanes(hero(190)).lanes, ['中路', '打野']);
  assert.deepEqual(withDraftLanes({ ...hero(106), directoryPlacement: '法师/中路' }).lanes, ['中路']);
  assert.deepEqual(hero(137).lanes, ['打野']);
  const coverage = draftLaneCoverage([withDraftLanes(hero(121)), hero(123), hero(142)], [hero(140)]);
  assert.equal(coverage.ally.get('对抗路').id, 123);
  assert.equal(coverage.ally.get('打野').id, 121);
  assert.equal(coverage.enemy.get('对抗路').id, 140);
  assert.deepEqual([...coverage.shared], ['对抗路']);
});

test('pending teams recommend a flex fill and omit redundant mid picks before the enemy picks', () => {
  const mid = hero(106);
  const flex = hero(190);
  const ours = hero(142);
  const data = {
    baselines: { 106: 0.5, 142: 0.5, 190: 0.5 },
    synergy: { 106: { 142: [0.56, 600], 190: [0.56, 600] }, 190: { 142: [0.55, 600] } },
    opponents: { 142: { 106: [0.43, 900] } },
  };
  const rank = (ally, candidates, laneScope) => getDraftRecommendations({
    candidates, ally, enemy: [], data, laneScope, popularity: new Map(),
    relations: new Map(candidates.map(({ id }) => [id, relationFor(id, {
      ally: ally.map((pick) => pick.id), enemy: [],
    }, data)])),
  });
  const pending = rank([ours], [mid, flex], 'pending');
  assert.deepEqual(pending.lists.synergy.map(({ id }) => id), [190]);
  assert.deepEqual(pending.lists.threat.map(({ id }) => id), [106]);
  assert.deepEqual(pending.allyGains.get(190), { lane: '打野', opened: '打野' });
  assert.equal(pending.allyGains.has(106), false);
  assert.equal(rank([ours], [mid, flex], 'all').lists.synergy.length, 2);
  assert.deepEqual(rank([ours], [mid, flex], '中路').lists.synergy.map(({ id }) => id).sort(), [106, 190]);
  const swap = rank([flex], [mid], 'pending');
  assert.deepEqual(swap.allyGains.get(106), { lane: '中路', opened: '打野' });
  assert.equal(swap.lists.synergy[0].id, 106);
});

test('moving into a full team is atomic, and undo includes removals and reset', () => {
  const start = { draft: { ally: [105, 106, 107, 108, 109], enemy: [110], ban: [] }, history: [] };
  assert.match(placeProblem(start.draft, 110, 'ally', 10), /已满/u);
  assert.equal(draftReducer(start, { type: 'place', id: 110, zone: 'ally', banLimit: 10 }), start);
  let state = draftReducer(start, { type: 'place', id: 110, zone: 'ban', banLimit: 10 });
  assert.deepEqual(state.draft.enemy, []);
  assert.deepEqual(state.draft.ban, [110]);
  assert.equal(draftReducer(state, { type: 'place', id: 110, zone: 'ban', banLimit: 10 }), state);
  state = draftReducer(state, { type: 'remove', id: 110 });
  assert.deepEqual(state.draft.ban, []);
  state = draftReducer(state, { type: 'undo' });
  assert.deepEqual(state.draft.ban, [110]);
  state = draftReducer(state, { type: 'reset' });
  assert.deepEqual(state.draft, emptyDraft);
  assert.deepEqual(draftReducer(state, { type: 'undo' }).draft.ban, [110]);
});

test('hero profiles retain both duration sources and the observed win/loss times', () => {
  assert.equal(profiles.durations.tianyuan[105][0].win, 0.4503);
  assert.equal(profiles.durations.susu[105][0].win, 0.445);
  assert.equal(profiles.durations.tianyuan[50701], undefined);
  assert.deepEqual(profiles.averageSeconds?.[142], { won: 808.42, lost: 808.78 });
  assert.equal(Object.keys(profiles.averageSeconds).length, 134);
  assert.equal(profiles.averageSeconds[50701], undefined);
});

test('lane matching assigns each hero once and moves a flex pick when that opens a lane', () => {
  const plan = assignDraftLanes([hero(135), hero(123)]);
  assert.deepEqual([...plan].map(([lane, pick]) => [lane, pick.id]), [['对抗路', 123], ['游走', 135]]);
  assert.equal(assignDraftLanes([hero(121), hero(123)]).size, 1);
});

test('recommendations shift from contest popularity to supported enemy matchups as picks progress', () => {
  const first = { ...hero(142), id: 1001, baseId: 1001 };
  const second = { ...hero(142), id: 1002, baseId: 1002 };
  const allies = [hero(123), hero(105), hero(121)];
  const enemy = hero(162);
  const data = {
    baselines: { 1001: 0.5, 1002: 0.5, [enemy.id]: 0.5 },
    synergy: { 1001: {}, 1002: {} },
    opponents: {
      1001: { [enemy.id]: [0.48, 3000] },
      1002: { [enemy.id]: [0.58, 3000] },
      [enemy.id]: { 1001: [0.52, 3000], 1002: [0.42, 3000] },
    },
  };
  for (const ally of allies) {
    data.synergy[1001][ally.id] = [0.54, 3000];
    data.synergy[1002][ally.id] = [0.54, 3000];
  }
  const candidates = [first, second];
  const popularity = new Map([[1001, 1], [1002, 0], [enemy.id, 0.7]]);
  const rank = (ally) => getDraftRecommendations({
    candidates, ally, enemy: [enemy], data, popularity,
    relations: new Map(candidates.map(({ id }) => [id, relationFor(id, {
      ally: ally.map((pick) => pick.id), enemy: [enemy.id],
    }, data)])),
  });
  assert.equal(rank(allies.slice(0, 1)).lists.synergy[0].id, 1001);
  assert.equal(rank(allies).lists.synergy[0].id, 1002);
  assert.deepEqual(rank(allies).lists.counter.map(({ id }) => id), [1002]);
  assert.deepEqual(rank(allies).lists.threat, []);
});

test('the axial spiral fills one center and six neighbors before later rings', () => {
  const layout = axialSpiral(37, 25);
  assert.deepEqual(layout[0], [0, 0]);
  assert.equal(new Set(layout.map((point) => point.join())).size, 37);
  const distances = layout.map(([x, y]) => Math.hypot(x, y));
  assert.ok(distances.slice(1, 7).every((distance) => Math.abs(distance - 25 * Math.sqrt(3)) < 1e-9));
  assert.ok(Math.min(...distances.slice(7)) > distances[1]);
});

test('rendered BP slots agree with hit detection and the neutral gaps reject drops', () => {
  for (const zone of ['ally', 'enemy', 'ban']) {
    const slots = slotPositions(zone, 10);
    assert.equal(slots.length, zone === 'ban' ? 10 : 5);
    assert.ok(slots.every(([x, y]) => dropTarget(x, y) === zone));
    for (const [index, [x, y]] of slots.entries()) {
      for (const [otherX, otherY] of slots.slice(index + 1)) {
        assert.ok(Math.hypot(otherX - x, otherY - y) >= 2 * slotTokenRadius, zone + ' slots should not overlap');
      }
    }
  }
  assert.equal(dropTarget(...draftCenter), null);
  assert.equal(dropTarget(...polar(baseRadius, Math.PI)), 'return');
  assert.equal(dropTarget(25, 25), null);
});

test('阵容特点表覆盖全部可选英雄，名称、特点和动作均有效', () => {
  const ids = meta.heroes.filter(h => h.id === h.baseId).map(h => h.id);
  assert.equal(ids.length, 134);
  assert.deepEqual(heroTraits.map(row=>row[0]).sort((a,b)=>a-b), ids.sort((a,b)=>a-b));
  for (const [id, name, tags, action] of heroTraits) {
    assert.equal(name, hero(id).name);
    assert.ok(tags.split(' ').every(t => traits.includes(t)), name);
    assert.ok(action.length > 3 && !action.includes('。'));
  }
});

test('实战热力图按所选位置统计，保留并列名次，纳入估算的控制时长',()=>{
  const pool=meta.heroes.filter(h=>h.id===h.baseId).map(withDraftLanes);
  const base=[144,531,521,547,509].map(hero);
  const rows=combatRows(base,pool,profiles.combat);
  const view=(i,j)=>[rows[i].cells[j].rank,rows[i].cells[j].count,rows[i].cells[j].display];
  assert.deepEqual(view(4,1),[12,27,'70.98%']);
  assert.deepEqual(view(4,2),[3,27,'37.47秒']);
  assert.deepEqual(view(1,1),[4,30,'65.29%']);
  assert.deepEqual(view(3,3),[3,22,'9.15']);
  assert.equal(rows[4].cells[1].percentile,14.5/26);
  assert.deepEqual(rows.map(r=>r.cells.length),[6,6,6,6,6]);
  const off=combatRows([hero(121),hero(144),...base.slice(2)],pool,profiles.combat);
  assert.equal(off[0].cells[2].percentile,1/25);
  assert.equal(off[0].cells[2].estimated,true);
  assert.equal(off[0].cells[2].display,'0.80秒');
  assert.equal(off[1].lane,'打野');
  assert.equal(off[1].cells[1].count,31);
  for(const h of pool) {
    const lane=['对抗路','打野','中路','发育路','游走'].indexOf(h.lanes[0]);
    const team=base.slice();team[lane]=h;
    const result=combatRows(team,pool,profiles.combat)[lane];
    assert.ok(result.stats.effectiveDamage>0&&result.stats.participation>0);
    for(const c of result.cells){
      assert.ok(Number.isFinite(c.percentile));
      assert.ok(c.rank>=1&&c.rank<=c.count&&c.percentile>=0&&c.percentile<=1);
    }
  }
});

const example = [121, 131, 182, 172, 188];
const duration = profiles.durations.tianyuan;
const readPlan = (ids, data = duration) => describeLineup(ids.map(hero), data);

test('选满才给短评，少人、重复人选和未知英雄不沿用上次的结论', () => {
  for (let n = 0; n < 5; n++) assert.equal(readPlan(example.slice(0,n)), null);
  assert.equal(readPlan([121,131,182,172,121]), null);
  assert.equal(describeLineup([...example.slice(0,4).map(hero), {id: 99999}], duration), null);
  assert.ok(readPlan(example, {}).play);
});

test('边线牵制时排除带线英雄，换射手或换前排后重新分配任务', () => {
  const {play,caution} = readPlan(example);
  assert.match(play,/芈月.*边路.*干将莫邪.*飞剑.*大禹.*李白和蚩奼/);
  assert.match(caution,/大禹.*保护干将莫邪/);
  const swap = readPlan([121,131,182,169,188]);
  assert.match(swap.caution,/保护后羿/);
  assert.doesNotMatch(swap.play + swap.caution,/蚩奼/);
  const noTank = readPlan([121,131,182,172,184]);
  assert.match(noTank.caution,/缺少前排/);
  assert.doesNotMatch(noTank.play+noTank.caution,/大禹/);
  assert.deepEqual(readPlan(example), {play,caution});
});

test('按英雄特征匹配分带、接控制、反打、推塔、远程消耗和辅助配合', () => {
  const team = [123, 130, 142, 169, 105];
  const demo = readPlan(team);
  assert.match(demo.play, /廉颇.*安琪拉.*后羿/);
  assert.match(demo.caution,/宫本武藏.*吕布.*保护后羿/);
  assert.match(readPlan([123,130,106,169,105]).play, /小乔/);
  assert.match(readPlan([139,116,191,169,156]).play, /大乔.*老夫子/);
  assert.match(readPlan([140,107,157,132,168]).play, /分批进场/);
  assert.match(readPlan([126,116,142,169,184]).play, /蔡文姬.*回血.*后羿/);
  assert.match(readPlan([126,131,142,112,525]).play, /二技能连给鲁班七号/);
  assert.match(readPlan([126,131,142,169,118]).play, /孙膑.*夏侯惇/);
  assert.match(readPlan([123,131,142,169,159]).play, /朵莉亚.*刷新/);
  assert.match(readPlan([139,131,504,169,114]).play, /刘禅.*米莱狄/);
  assert.match(readPlan([126,131,182,196,105]).play, /远处轮流消耗/);
  assert.match(readPlan([128,129,141,199,113]).play, /分批进场/);
  assert.match(readPlan([144,131,119,199,113]).play, /反打/);
});

test('短局、长局相差至少三个百分点且高于中间档时才触发节奏提示', () => {
  const demo = [123,130,142,169,105];
  const fixture = wins => Object.fromEntries(demo.map(id=>[id,wins.map(win=>({win}))]));
  assert.doesNotMatch(readPlan(demo,fixture([.48,.50,.5099])).play, /先让后羿发育/);
  assert.match(readPlan(demo,fixture([.48,.50,.51])).play, /先让后羿发育/);
  assert.doesNotMatch(readPlan(demo,fixture([.48,.51,.51])).play, /先让后羿发育/);
  assert.doesNotMatch(readPlan(demo,{}).play, /先让后羿发育/);
});

test('五人按五项能力计分，列出每一项得分和扣分原因', () => {
  const team = example.map(hero);
  const rating = scoreLineup(team);
  assert.equal(rating.total, 80);
  assert.deepEqual(rating.groups.map(g=>g.score), [12,14,20,14,20]);
  assert.deepEqual(rating.deductions.map(x=>x.points), [8,6,6]);
  assert.match(rating.deductions.map(x=>x.reason).join(''),/第二名前排.*第二名主控.*大禹/);
  assert.deepEqual(rating.combos.map(c=>c.text), ['干将莫邪消耗，李白收割', '大禹开团，蚩奼切入']);
  assert.equal(scoreLineup(team.slice(0,4)), null);
  assert.equal(scoreLineup([...team.slice(0,4),team[0]]), null);
  assert.equal(scoreLineup([...team.slice(0,4),{id:99999}]), null);
  const demo = [123, 130, 142, 169, 105].map(hero);
  assert.equal(scoreLineup(demo).total, 96);
});

test('阵容线路上的各项分值和参与人对应，两人合作只计一次', () => {
  const current=scoreLineup([144,531,521,547,509].map(hero));
  assert.equal(current.total,90);
  const earned=current.groups.map(group=>group.parts.filter(x=>x.met));
  assert.deepEqual(earned.map(group=>group.map(x=>[x.points,...x.participants])),[
    [[12,509],[8,144]], [[8,509],[6,509],[6,521]], [[8,547],[6,521],[6,547]],
    [[10,509]], [[10,521,531],[10,509,547]]
  ]);
  const split=scoreLineup([123,130,142,169,105].map(hero)).groups[3];
  assert.equal(split.parts.find(x=>x.task==='分工').participants.length,2);
  assert.equal(split.score,16);
});

test('同一人不能在两组配合中重复得分，没有前排时承伤得零分', () => {
  const rating = scoreLineup([125,131,182,196,501].map(hero));
  assert.equal(rating.groups[0].score,0);
  assert.equal(rating.groups[4].score,10);
  assert.equal(rating.combos.length,1);
});

test('覆盖所有可选分路并抽查一万套不重复选人的阵容', () => {
  const roster = meta.heroes.filter(h => h.id === h.baseId).map(withDraftLanes);
  const pools = ['对抗路','打野','中路','发育路','游走'].map(lane => roster.filter(h=>h.lanes.includes(lane)));
  let seed = 837;
  const covered = pools.map(()=>new Set());
  for (let i=0;i<10000;i++) {
    const team = [];
    for (const [slot,pool] of pools.entries()) {
      let h;
      do {
        seed = seed*16807%2147483647;
        h = pool[seed%pool.length];
      } while(team.includes(h));
      team.push(h);
      covered[slot].add(h.id);
    }
    const {play,caution} = describeLineup(team,duration);
    const rated = scoreLineup(team);
    assert.equal(rated.groups.length,5);
    for(const part of rated.groups.flatMap(g=>g.parts)) {
      if(!part.met){assert.deepEqual(part.participants,[]);continue;}
      assert.equal(part.participants.length,['分工','配合'].includes(part.task)?2:1);
      assert.equal(new Set(part.participants).size,part.participants.length);
      assert.ok(part.participants.every(id=>team.some(h=>h.id===id&&part.reason.includes(h.name))));
    }
    assert.equal(rated.total,rated.groups.reduce((n,g)=>n+g.score,0));
    assert.equal(rated.total + rated.deductions.reduce((n,x)=>n+x.points,0),100);
    for(const group of rated.groups) {
      assert.equal(group.parts.reduce((n,x)=>n+x.points,0),20);
      assert.ok(group.parts.every(x=>x.reason && x.points>0 && !/undefined|NaN|对方|敌方/.test(x.reason)));
    }
    const participants = rated.combos.flatMap(c=>[c.a.id,c.b.id]);
    assert.equal(new Set(participants).size,participants.length);
    assert.ok(participants.every(id=>team.some(h=>h.id===id)));
    assert.equal(rated.groups[4].score, rated.combos.length*10);
    const text = play + caution;
    assert.ok(play.endsWith('。') && caution.endsWith('。') && text.length <= 130, text);
    assert.doesNotMatch(text,/undefined|NaN|对方|敌方|对阵|对手|对位|中位数|胜率|。。，|，，|，。|%/);
    assert.ok(team.filter(h=>text.includes(h.name)).length>=2,text);
  }
  assert.deepEqual(covered.map(g=>g.size),pools.map(g=>g.length));
});

const draftRoster = new Map(meta.heroes.filter(h => h.id === h.baseId).map(h => [h.id, withDraftLanes(h)]));
const ringSlots = (draft, zone) => draftSlots(draft, zone, 10, draftRoster);
const put = (draft, zone, index, id) =>
  setDraftSlot(draft, zone, index, id == null ? null : draftRoster.get(id), 10, draftRoster);

test('ring keeps lane order on both sides and supports choosing out of order', () => {
  for (const zone of ['ally', 'enemy']) {
    const points = slotPositions(zone, 10);
    assert.ok(points.every((p, i) => i === 0 || p[1] > points[i - 1][1]));
    const mid = put(put(emptyDraft, zone, 4, 509), zone, 2, 521);
    assert.deepEqual(ringSlots(mid, zone), [null, null, 521, null, 509]);
    const changed = put(mid, zone, 2, 142);
    assert.deepEqual(ringSlots(changed, zone), [null, null, 142, null, 509]);
    assert.deepEqual(ringSlots(put(changed, zone, 2, null), zone), [null, null, null, null, 509]);
    assert.equal(put(changed, zone, 2, 144), changed);
    assert.equal(put(changed, zone, 5, 144), changed);
  }
});

test('ban slots keep exact positions and reject duplicate selections in all zones', () => {
  const draft = put(put(put(emptyDraft, 'ban', 9, 142), 'ban', 2, 531), 'enemy', 2, 109);
  assert.equal(put(draft, 'ally', 2, 142), draft);
  assert.equal(put(draft, 'ally', 2, 109), draft);
  assert.equal(put(draft, 'ban', 0, 109), draft);
  assert.equal(put(draft, 'ban', 0, 531), draft);
  assert.equal(ringSlots(put(draft, 'ban', 2, null), 'ban')[9], 142);
  const moved = draftReducer({draft, history:[]}, {type:'place', id:142, zone:'ally', banLimit:10});
  assert.equal(ringSlots(moved.draft, 'ally')[2], 142);
  assert.equal(ringSlots(moved.draft, 'ban')[9], null);
  assert.equal(draft.positions[142], 9);
});

test('import preserves open slots, secondary roles, and independent edits', () => {
  const original = put(emptyDraft, 'ally', 4, 509);
  const source = [null, 144, 142, null, null];
  const next = importLineup(original, source, 10, draftRoster);
  assert.deepEqual(ringSlots(next, 'ally'), source);
  const coverage = draftLaneCoverage(next.ally.map(id => draftRoster.get(id)), [], next.positions);
  assert.equal(coverage.ally.get('打野').id, 144);
  assert.equal(coverage.ally.has('对抗路'), false);
  assert.equal(importLineup(next, source, 10, draftRoster), next);
  assert.equal(importLineup(next, newLineup().current, 10, draftRoster), next);
  const edited = put(next,'ally',1,531);
  assert.equal(edited.ally[0], 531);
  assert.equal(source[1], 144);
  assert.deepEqual(original.ally, [509]);
});

test('one undo restores both conflicting heroes and the old ally after a full import', () => {
  let previous = put(put(emptyDraft, 'ally', 0, 123), 'enemy', 2, 521);
  previous = put(put(put(previous, 'enemy', 4, 187), 'ban', 0, 531), 'ban', 8, 109);
  const ids = [144, 531, 521, 547, 509];
  const next = importLineup(previous, ids, 10, draftRoster);
  assert.deepEqual(ringSlots(next, 'ally'), ids);
  assert.deepEqual(ringSlots(next, 'enemy'), [null, null, null, null, 187]);
  assert.deepEqual(next.ban, [109]);
  assert.equal(ringSlots(next, 'ban')[8], 109);
  const state = draftReducer({draft:previous, history:[]}, {type:'replace', draft:next});
  assert.deepEqual(draftReducer(state, {type:'undo'}).draft, previous);
  assert.deepEqual(previous.enemy, [521,187]);
  assert.deepEqual(previous.ban, [531,109]);
});

test('import into enemy preserves lane holes, removes conflicts, and undoes in one step', () => {
  let previous = put(put(emptyDraft, 'enemy', 0, 123), 'ally', 2, 521);
  previous = put(put(put(previous, 'ally', 4, 187), 'ban', 0, 531), 'ban', 8, 109);
  const ids = [144,531,521,547,509];
  const next = importLineup(previous, ids, 10, draftRoster, 'enemy');
  assert.deepEqual(ringSlots(next, 'enemy'), ids);
  assert.deepEqual(ringSlots(next, 'ally'), [null,null,null,null,187]);
  assert.deepEqual(next.ban, [109]);
  assert.equal(ringSlots(next,'ban')[8],109);
  assert.equal(importLineup(next,ids,10,draftRoster,'enemy'),next);
  const state = draftReducer({draft:previous,history:[]},{type:'replace',draft:next});
  assert.deepEqual(draftReducer(state, {type:'undo'}).draft,previous);
  assert.deepEqual(previous.enemy,[123]);
});

test('partial lineup can be imported on either side without changing the source', () => {
  const source = [null,144,142,null,null];
  const enemy = importLineup(emptyDraft, source, 10, draftRoster, 'enemy');
  assert.deepEqual(ringSlots(enemy,'enemy'),source);
  const ally = importLineup(enemy, source, 10, draftRoster, 'ally');
  assert.deepEqual(ringSlots(ally,'ally'),source);
  assert.deepEqual(ally.enemy,[]);
  assert.deepEqual(source,[null,144,142,null,null]);
  assert.deepEqual(ringSlots(enemy,'enemy'),source);
});
