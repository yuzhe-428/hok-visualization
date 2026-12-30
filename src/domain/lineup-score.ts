import { has, lineupMembers, withTag, type Five, type Member, type Trait } from './hero-traits.ts';
import type { Hero } from './model.ts';

export type Criterion = {
  points: number; met: boolean; reason: string; task: string; participants: number[];
};

// 两名英雄合作完成的条件共用一条记录，分值只计一次。
function earned(points: number, reason: string, task: string, ...members: Member[]): Criterion {
  return { points, met: true, reason, task, participants: members.map(h => h.id) };
}

function missed(points: number, reason: string): Criterion {
  return { points, met: false, reason, task: '', participants: [] };
}

function check(points: number, evidence: string | undefined, missing: string,
  task: string, ...members: Member[]): Criterion {
  return evidence ? earned(points, evidence, task, ...members) : missed(points, missing);
}

function category(name: string, parts: Criterion[]) {
  const score = parts.reduce((sum, item) => sum + (item.met ? item.points : 0), 0);
  return { name, score, parts };
}

type Link = { a: Member; b: Member; text: string };

// 先列出所有可用的技能配合，再找两组互不占用同一名英雄的组合。
function combinations(team: Five): Link[] {
  const links: Link[] = [];
  function match(left: Trait, right: Trait, describe: (a: string, b: string) => string) {
    for (const a of withTag(team, left)) {
      for (const b of withTag(team, right)) {
        if (a === b || (left === '保护' && !has(b, '持续'))) continue;
        links.push({ a, b, text: describe(a.name, b.name) });
      }
    }
  }
  match('分带', '调度', (a,b) => a + '单带，' + b + '召回');
  match('消耗', '收割', (a,b) => a + '消耗，' + b + '收割');
  match('留人', '爆发', (a,b) => a + '留人，' + b + '打爆发');
  match('先手', '突进', (a,b) => a + '开团，' + b + '切入');
  match('保护', '后排', (a,b) => a + '掩护' + b + '持续输出');
  match('刷新', '先手', (a,b) => a + '给' + b + '刷新大招');
  match('推塔', '推塔', (a,b) => a + '和' + b + '一起压塔');
  for (const x of links) {
    const y = links.find(t => t.a !== x.a && t.a !== x.b && t.b !== x.a && t.b !== x.b);
    if (y) return [x, y];
  }
  return links.slice(0, 1);
}

export function scoreLineup(team: readonly Hero[]) {
  const five = lineupMembers(team);
  if (!five) return null;
  const [side, jungle, mid, carry, roam] = five;
  const front = withTag([roam,side,jungle,mid,carry], '前排');
  const start = withTag([roam,side,jungle,mid,carry], '先手');
  const hold = withTag([roam,mid,side,jungle,carry], '留人');
  const sustain = withTag([carry,side,jungle,mid,roam], '持续')[0];
  const burst = withTag([mid,jungle,side,carry,roam], '爆发')[0];
  const range = [carry,mid,roam,jungle,side].find(h => has(h, '后排') && (has(h, '持续') || has(h, '消耗')));
  const guards = withTag([roam,side,mid,jungle,carry], '保护');
  const heal = withTag(five, '续航')[0];
  const combos = combinations(five);

  // 有多人能先手时，即使保护者也能开团，仍可由其他人先手。
  const guard = guards.find(h => start.length !== 1 || start[0] !== h) ?? guards[0];
  const initiator = start.find(h => h !== guard) ?? start[0];
  const division = !guard || guard === initiator ? undefined : (initiator
    ? initiator.name + '开团，' + guard.name + '可留守'
    : guard.name + '可以留守后排');

  const groups = [
    category('前排承伤', !front.length ? [missed(20, '五人中缺少前排')] : [
      earned(12, front[0].name + '能顶在前面', '前排', front[0]),
      check(8, front[1] && front[1].name + '能分担伤害', '缺少第二名前排', '分担', front[1]),
    ]),
    category('开团留人', [
      check(8, initiator && initiator.name + '能先手', '缺少先手开团的人', '先手', initiator),
      ...(!hold.length ? [missed(12, '缺少专门负责留人的英雄')] : [
        earned(6, hold[0].name + '负责留人', '留人', hold[0]),
        check(6, hold[1] && hold[1].name + '能接控制', '缺少第二名主控', '接控', hold[1]),
      ]),
    ]),
    category('输出手段', [
      check(8, sustain && sustain.name + '能持续输出', '缺少持续输出', '持续', sustain),
      check(6, burst && burst.name + '能打爆发', '缺少爆发伤害', '爆发', burst),
      check(6, range && range.name + '能远程' + (has(range, '消耗') ? '消耗' : '持续输出'), '缺少后排持续输出或消耗', '远程', ...(range ? [range] : [])),
    ]),
    category('保护续航', [
      ...(!guard ? [missed(16, '缺少能保护队友的人')] : [
        earned(10, guard.name + '能保护队友', '保护', guard),
        check(6, division, guard.name + '要兼顾开团和保护', initiator ? '分工' : '留守', guard, ...(initiator ? [initiator] : [])),
      ]),
      check(4, heal && heal.name + '能为团队提供续航', '缺少团队续航', '续航', heal),
    ]),
    category('技能配合', !combos.length ? [missed(20, '未匹配到双人配合')] : [
      earned(10, combos[0].text, '配合', combos[0].a, combos[0].b),
      combos[1] ? earned(10, combos[1].text, '配合', combos[1].a, combos[1].b) : missed(10, '缺少第二组独立搭档'),
    ]),
  ];
  const total = groups.reduce((sum, row) => sum + row.score, 0);
  const deductions = groups.flatMap(g => g.parts).filter(x => !x.met)
    .sort((a,b) => b.points - a.points);
  return { total, groups, deductions, combos };
}

export type LineupScore = NonNullable<ReturnType<typeof scoreLineup>>;
