import { has, lineupMembers, withTag, type Five, type Member } from './hero-traits.ts';
import type { DurationTable, Hero } from './model.ts';

type Plan = { play: string; caution: string };
const names = (group: Member[]) => group.map(h => h.name).join('和');
const move = (hero: Member) => hero.name + hero.action;

// 比较同一英雄的短局、长局胜率。只在相差至少 3 个百分点、且该档也高于中间档时使用。
function pace(hero: Member, records: DurationTable) {
  const [short, middle, long] = records[hero.id] ?? [];
  if (!short || !middle || !long) return '';
  const gap = Math.round((short.win - long.win) * 10000);
  if (gap >= 300 && short.win > middle.win) return 'early';
  if (gap <= -300 && long.win > middle.win) return 'late';
  return '';
}

function planFor(five: Five, records: DurationTable): Plan {
  const [side, jungle, mid, carry, roam] = five;
  const front = withTag(five, '前排');
  const starters = withTag([roam, side, jungle, mid], '先手');
  const defenders = withTag([roam, side, mid, jungle], '保护');
  const back = withTag([carry, mid, jungle, roam, side], '后排');
  const core = back.find(h => has(h, '需保护')) ?? back[0];
  const divers = withTag([jungle, side, carry, mid], '突进');
  const poke = withTag([mid, carry, roam, jungle, side], '消耗');
  const late = five.filter(h => pace(h, records) === 'late');
  const early = five.filter(h => pace(h, records) === 'early');
  const push = withTag([mid, carry, roam, jungle, side], '推塔');
  const split = [carry, side].find(h => has(h, '分带'));
  const bridge = five.find(h => has(h, '调度'));
  const reset = five.find(h => has(h, '刷新'));

  // 只有队友的技能能直接衔接时才给出特定配合。
  if (roam.id === 525 && has(carry, '需保护')) {
    const follow = [mid, jungle, side].find(h => has(h, '爆发')) ?? mid;
    return {
      play: roam.name + '先把二技能连给' + carry.name + '，再用大招聚人。' +
        move(follow) + '，' + move(carry) + '。',
      caution: carry.name + '别急着点链子去追人，留着位移躲开第一轮突进。'
    };
  }
  if (roam.id === 118 && front.some(h => has(h, '先手'))) {
    const opener = front.find(h => has(h, '先手'))!;
    const output = [mid, carry, jungle].find(h => h !== opener && has(h, '后排')) ?? carry;
    return {
      play: '这套适合加速开团。' + roam.name + '先开二技能，' + move(opener) + '，' + move(output) + '。',
      caution: '加速结束后，' + opener.name + '如果还在追人，' + output.name + '很容易跟不上。'
    };
  }

  // 留在正面的四人需要能拖住，单带才有意义。
  if (split && bridge) {
    const keeper = [mid, carry, jungle, roam].find(h => h !== split && h !== bridge)!;
    return {
      play: split.name + '先把边线带过河，' + keeper.name + '跟着中路兵线施压。等边路有人回防，' +
        bridge.name + '就能用大招把' + split.name + '叫回来，正面以多打少。',
      caution: '传送有落地时间，正面四人要等队友到齐再上。'
    };
  }
  const ranged = poke.find(h => h !== split && has(h, '后排'));
  if (split && ranged && (pace(split, records) === 'early' || !front.length || split === carry)) {
    const four = five.filter(h => h !== split);
    const tanks = withTag(four, '前排');
    const first = starters.find(h => h !== split && h !== ranged);
    const follow = divers.filter(h => h !== split && h !== first && h !== ranged);
    const exposed = withTag(four, '需保护')[0] ?? ranged;
    const start = split.name + (pace(split, records) === 'early' ? '前期可以在边路牵制，' : '可以单带一条边线，') +
      '正面让' + move(ranged) + '。';
    let next = '';
    if (first && follow.length) {
      next = '等' + move(first) + '，' + names(follow.slice(0, 2)) + '再跟进。';
    } else if (follow.length) {
      next = '等有人落单，' + move(follow[0]) + '。';
    } else if (first) {
      next = '等兵线进塔，' + move(first) + '。';
    }
    let caution = '边线还没推到塔下，正面四人就开团，很容易少人。';
    if (!tanks.length) caution = '正面四人缺少前排，兵线没到塔下前先保持距离，别急着接团。';
    if (tanks.length === 1 && tanks[0] !== ranged) {
      caution = '前排主要靠' + tanks[0].name + '，一旦追得太深，' + exposed.name + '就容易落单。';
      if (has(tanks[0], '保护') && has(tanks[0], '先手')) {
        caution = tanks[0].name + '既要开团又要保护' + exposed.name + '，追得太深，后排就容易被切。';
      }
      if (four.some(h => h !== tanks[0] && h !== exposed && has(h, '保护'))) {
        caution = tanks[0].name + '是正面唯一的前排，得等' + split.name + '带出兵线再往前压。';
      }
    }
    return {play: start + next, caution};
  }

  if (reset) {
    const partner = [side, mid, jungle, carry].find(h => [123, 115, 152, 197, 120, 132, 182, 312].includes(h.id)) ??
      [side, mid, jungle].find(h => has(h, '先手') && h.id !== 171) ??
      [mid, jungle, carry, side].find(h => has(h, '爆发')) ?? side;
    const ally = carry === partner ? mid : carry;
    return {
      play: '这套可以分两轮打。' + partner.name + '先交大招，' + reset.name +
        '接着帮' + partner.name + '刷新大招，' + ally.name + '跟上输出。',
      caution: front.length ? '两人要靠近些，' + partner.name + '进场太深，' + reset.name + '就很难及时跟上。' :
        '阵容缺少前排，第一轮打完先拉开距离，别站在原地硬拼。'
    };
  }
  if (push.length >= 2 || (push.length && early.length >= 3)) {
    const leader = push.find(h => h.id === 114);
    const hitter = push.find(h => h !== leader) ?? carry;
    const start = leader ? leader.name + '干扰防御塔，' + hitter.name + '跟着兵线拆塔' :
      names(push.slice(0, 2)) + '跟着兵线压塔';
    const scout = [roam, jungle, side, mid, carry].find(h => h !== hitter && h !== leader && !push.slice(0, 2).includes(h))!;
    return {
      play: (early.length >= 3 ? '前期可以主动压塔。' : '这套阵容拆塔快。') + scout.name + '先看住侧面，' + start + '。',
      caution: '兵线一清就撤，越塔追人反而会丢掉下一波推塔的机会。'
    };
  }
  if (poke.length >= 2 || (!starters.length && poke.length)) {
    const shooters = poke.slice(0, 2);
    const follow = [jungle, side, mid, carry].find(h => !shooters.includes(h) && has(h, '收割')) ??
      starters.find(h => !shooters.includes(h)) ?? divers.find(h => !shooters.includes(h));
    const finish = follow ? '等有人残血，' + move(follow) + '。' : '等有人被迫回城，再跟着兵线压塔。';
    const guard = defenders.find(h => h !== follow && !shooters.includes(h));
    const caution = !front.length ? '阵容缺少前排，进河道前先用技能探草，别让' + shooters[0].name + '走在最前面。' :
      guard ? guard.name + '要看住侧面，一味往前追容易让' + shooters[0].name + '被近身。' :
      '消耗技能刚交完时别急着开团，先拉开距离等下一轮。';
    const start = shooters.length > 1 ? names(shooters) + '可以在远处轮流消耗。' : '开团前先让' + move(shooters[0]) + '。';
    return {play: start + finish, caution};
  }
  if (has(carry, '需保护') && has(roam, '保护') && !has(roam, '先手')) {
    const cover = front.find(h => h !== roam);
    const prefix = late.length >= 3 && late.includes(carry) ? '前期先让' + carry.name + '安心发育。' :
      '团战可以围着' + carry.name + '打。';
    return {
      play: prefix + move(roam) + '，' + move(carry) + '。',
      caution: cover ? cover.name + '要卡住侧面的入口，离后排太远就很难回头保护' + carry.name + '。' :
        !front.length ? '队里缺少前排，' + jungle.name + '先看好侧面，别让' + carry.name + '走在最前面。' :
        roam.name + '还要照看后排，' + side.name + '和' + jungle.name + '别同时追出太远。'
    };
  }
  if (divers.length >= 3) {
    const first = starters[0] ?? divers[0];
    const next = divers.filter(h => h !== first).sort((a, b) => Number(has(a, '收割')) - Number(has(b, '收割')));
    const last = next.at(-1)!;
    return {
      play: '这套适合分批进场。' + move(first) + '，' + next[0].name + '从侧面跟进，' +
        last.name + (has(last, '收割') ? '最后收割。' : '等第一轮控制交完再上。'),
      caution: core && ![first, ...next].includes(core) ?
        '如果几个人一起往前冲，留在后面的' + core.name + '就容易被单独盯上。' :
        '几个人同时冲进同一片区域，容易被一个控制技能一起留住。'
    };
  }
  if (starters.length) {
    const first = starters[0];
    const follow = [mid, jungle, side, roam].filter(h => h !== first && h.id !== 521);
    const second = follow.find(h => h === mid && (has(h, '爆发') || has(h, '留人') || has(h, '持续'))) ??
      follow.find(h => has(h, '留人') && !has(h, '续航')) ?? follow.find(h => has(h, '爆发')) ?? follow[0];
    const start = late.length >= 3 && late.includes(carry) && has(carry, '持续')
      ? '前期先让' + carry.name + '发育。团战时，'
      : has(second, '留人') && has(first, '留人') ? '这套适合接连打控制。' : '';
    const plan = start + move(first) + '，' + move(second) + '，' + move(carry) + '。';
    const cover = defenders.find(h => h !== first && h !== second && h !== core);
    const flank = divers.filter(h => h !== first && h !== second);
    let risk = '如果' + first.name + '没能留住人，' + second.name + '先把技能留在手里，等下一次机会。';
    if (!front.length) risk = '这套缺少前排，' + first.name + '先手没中就先撤，别让队友硬接团。';
    else if (core && has(core, '需保护')) {
      if (cover) risk = cover.name + '要留在' + core.name + '附近，防止有人绕后切入。';
      else if (flank.length && first !== core) {
        const actors = names(flank.slice(0, 2));
        risk = actors + '切入时，' + first.name + (has(first, '保护') ? '要留一手控制保护' + core.name + '。' : '要留意' + core.name + '的位置，别和后排脱节。');
      } else risk = core.name + '缺少位移，前排要等人跟上再往前压。';
    } else if (front.length === 1) {
      risk = '前排主要靠' + front[0].name + '，第一轮没打出优势就得先退，等技能恢复。';
    } else if (starters.some(h => h !== first && h !== second)) {
      risk = starters.find(h => h !== first && h !== second)!.name + '可以晚一步再进场，避免把两轮控制交在一起。';
    }
    return { play: plan, caution: risk };
  }

  const focus = [mid, jungle, side, carry].find(h => has(h, '留人')) ?? mid;
  const chaser = [jungle, side, carry].find(h => h !== focus && has(h, '突进')) ??
    [jungle, carry].find(h => h !== focus)!;
  const healer = withTag(five, '续航').find(h => h !== focus && h !== chaser);
  return {
    play: '这套更适合等人靠近再反打。' + move(focus) + '，' + move(chaser) + '。',
    caution: healer ? move(healer) + '，' + chaser.name + '追得太远就很难得到支援。' :
      '缺少稳定的先手，' + roam.name + '先探好视野，尽量在狭窄的路口接团。'
  };
}

export function describeLineup(team: Hero[], records: DurationTable): Plan | null {
  const heroes = lineupMembers(team);
  return heroes ? planFor(heroes, records) : null;
}
