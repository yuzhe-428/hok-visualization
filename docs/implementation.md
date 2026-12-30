# 实现说明

## 入口与模块

| 文件 | 职责 |
|---|---|
| [src/main.tsx](../src/main.tsx) | React 入口、本地数据加载状态与失败重试 |
| [src/data.ts](../src/data.ts) | 从相对路径或单文件 HTML 读取数据和资源 |
| [src/App.tsx](../src/App.tsx) | 分路、指标、聚焦、BP 状态、同屏模式、减少动效和页面导航 |
| [src/domain/model.ts](../src/domain/model.ts) | 类型契约、指标、分路和阵营定义 |
| [src/domain/analytics.ts](../src/domain/analytics.ts) 与 [draft-relations.ts](../src/domain/draft-relations.ts) | 通用统计与独立的适配、威胁、反制计算 |
| [src/domain/draft.ts](../src/domain/draft.ts) | 选位事务、撤销与分路匹配 |
| [src/domain/draft-recommendations.ts](../src/domain/draft-recommendations.ts) | 阶段权重、候选排序与补位 |
| [阵容评分](../src/domain/lineup-score.ts) | 五项计分、得分依据和参与英雄 |
| [src/domain/geometry.ts](../src/domain/geometry.ts) | 六边形轴向螺旋、径向位置、扇区投放判定 |
| [src/components/MetaOverview.tsx](../src/components/MetaOverview.tsx) 与 [MetaCharts.tsx](../src/components/MetaCharts.tsx) | 五路、Morph、蜂窝、雷达 |
| [src/components/HeroProfile.tsx](../src/components/HeroProfile.tsx) | 英雄档案中的实战数值和基础指标 |
| [src/components/DraftStage.tsx](../src/components/DraftStage.tsx)、[DraftRing.tsx](../src/components/DraftRing.tsx) 与 [DraftInsights.tsx](../src/components/DraftInsights.tsx) | BP 状态与筛选、圆环和榜单拖放、推荐、原始关系证据 |
| [src/components/HeroDuration.tsx](../src/components/HeroDuration.tsx) | 单英雄均时和分时段胜率、占比 |
| [src/components/LineupStage.tsx](../src/components/LineupStage.tsx) | 我方五路选人、撤销和评分 |
| [scripts/build-offline.mjs](../scripts/build-offline.mjs) | 将同次构建的脚本、样式、数据和封面写入双击入口 |
| [src/styles/main.css](../src/styles/main.css) | 页面构图、图表样式、投影与窄屏布局 |

## 数据与状态流

`prepare_data.py` 从给定 ZIP 生成三份前端 JSON。`meta` 存储榜单与来源信息，`relations` 把两两矩阵压成按英雄编号检索的 `[胜率, 场数]`，`profiles` 保存两个时长来源、胜负均时与红蓝胜率。

`App` 的 `useReducer` 持有三个阵营数组和撤销历史。列表拖放和 BP 详情操作共用选位规则。点击蜂窝图中的英雄时，`selectHero` 更新 `profileFocus`，同步右侧档案和选中标记。

`DraftStage` 按我方或敌方名单变化重算三项关系及推荐。禁用名单变化更新候选池，可复用原有关系。`LineupStage` 独立保存我方五人的选人记录，按得分条件记录参与人和分值，双人合作共用一条得分记录。`HeroDuration` 根据档案当前英雄和数据来源更新。

## D3 代码要点

- **轴向布局与选择绑定。** `axialSpiral` 从原点按六个方向扩环。`Honeycomb` 使用 `selection.data(data, key).join(...)` 按英雄 ID 更新。雷达刻线用分路百分位，外形用同轴数的路径插值。
- **圆形过渡。** `LaneMorph` 在屏幕坐标里用等点数插值连接圆轮廓与正六边形。蜂窝根据当前分路展开。命名过渡会中断旧位置更新，快速切换仍落到最新指标的位置。
- **径向位置与投放。** `DraftRing` 用 `d3.arc` 绘制扇区和分路轨道，按固定角度与平方根半径定位候选。SVG 候选和 HTML 榜单共用 `d3.drag`，以同一 SVG 坐标系识别落点。`dropTarget` 用半径和角度识别有效扇区、外圈或空白。成功投放时同步吸附徽记和短波纹。
[阵容分工线路图](../src/components/LineupRoutes.tsx) 通过 D3 的 scalePoint 排列分路和分项，使用 linkHorizontal 连接技能配合的两位英雄。图中职责取自英雄特点表，分项和配合组合由评分函数返回。
- **交互事件。** D3 事件通过当前回调引用访问 React 状态。悬停只调整强调和详情，避免在单次交互中重复生成图形。`prefers-reduced-motion` 和用户设置共用动画开关。键盘可操作核心控件；在候选外环用左右键浏览可用候选。

API 参考见 [D3 数据绑定](https://d3js.org/d3-selection/joining)、[D3 Drag](https://d3js.org/d3-drag) 和 [Vite 构建指南](https://vite.dev/guide/build.html)。

## 验证

`tests/domain.test.mjs` 覆盖时长数据、配对排名、分路匹配、缺失对位和选位事务。`tests/browser.mjs` 使用实际构建验证桌面、投影与移动布局。`tests/offline.mjs` 断网打开双击入口，验证分路切换、蜂窝选人和阵容分工图。运行方式见 [README](../README.md)。
