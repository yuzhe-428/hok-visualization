import type { RelationKind, RelationMetric } from '../domain/draft-relations.ts';

function waitingLabel(kind: RelationKind) {
  return kind === 'counter' ? '等待敌方选人' : '等待我方选人';
}

export function coverageLabel(kind: RelationKind, metric: RelationMetric) {
  if (metric.coverage === 'waiting') {
    return metric.selfExcluded ? '暂无其他' + (kind === 'counter' ? '敌方' : '我方') + '参照' : waitingLabel(kind);
  }
  const count = metric.evidence.length + ' / ' + metric.expected;
  if (metric.coverage === 'missing') return '数据缺失 · ' + count;
  if (metric.coverage === 'partial') return '部分缺失 · ' + count;
  return '配对覆盖 ' + count;
}
