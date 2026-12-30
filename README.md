# 峡谷情报

《王者荣耀》英雄数据可视化项目，涵盖 134 位英雄的个人表现、五人阵容分工和双方选人。

**[下载完整项目](https://github.com/yuzhe-428/hok-visualization/archive/refs/heads/main.zip)**

解压后，双击 **打开峡谷情报.html**。英雄头像、图表和数据均已内嵌，可离线使用。

## 项目内容

| 模块 | 功能 |
| --- | --- |
| 英雄总览 | 按分路查看出场率、胜率和禁用率。选中英雄后，查看实战数据、同分路百分位、红蓝方胜率和不同时长的对局表现。 |
| 阵容评估 | 选定五位英雄，查看分工和评分明细。在三维地形、侧视折线、晶体和径向柱图之间切换，对比六项实战指标。 |
| 禁选决策 | 将五人阵容导入我方或敌方，查看候选英雄、同队搭配和双方克制关系。支持自由选人及按顺序禁选。 |

## 数据来源

英雄榜单截至 2026 年 11 月 19 日。项目使用[天元之弈](https://tianyuanzhiyi.com/heroes)、[苏苏的荣耀助手](https://m.91m.top/)和[腾讯王者荣耀英雄名录](https://pvp.qq.com/zlkdatasys/heroskinlist.json)的数据。控制时长包含 121 条实测值和 13 条根据排名估算的数值，分别存储。

[数据来源明细](docs/数据来源.csv) · [英雄头像来源](docs/英雄头像来源.csv) · [统计口径](docs/data-audit.md) · [阵容评分规则](docs/lineup-rules.md)

## 本地开发

使用 Node.js 22.18 或更高版本。

```bash
npm ci
npm run dev
```

运行 `npm test` 执行测试。运行 `npm run build:offline` 生成网页目录 `dist/` 和单文件 `打开峡谷情报.html`。

网页读取 `public/data/` 中的三份数据文件。如需从原始资料重新生成，使用 Python 3.10 或更高版本运行以下命令。

```bash
python scripts/prepare_data.py --zip "data/实验5数据.zip"
```
