# 我方阵容的离线判断规则

选满五人后显示阵容分工和五项得分。评分明细列出各项得分依据与失分原因。

## 阵容评分

评分衡量五人能承担哪些任务。项目给五个方面各分配 20 分，按英雄特点逐项计分。

| 分项 | 得分条件 |
| --- | --- |
| 前排承伤 | 一人能顶在前面得 12 分，另一人能分担伤害再得 8 分。 |
| 开团留人 | 有人能先手得 8 分。按英雄特点表中的“留人”标签统计主要控制人选，每人 6 分，最多计两人。 |
| 输出手段 | 持续输出 8 分，爆发伤害 6 分，能持续输出或远程消耗的后排 6 分。 |
| 保护续航 | 有人能保护队友得 10 分。保护者不用兼任全队唯一的先手，再得 6 分。团队续航占 4 分。 |
| 技能配合 | 每组搭档 10 分，最多计两组。两组须由四位不同的英雄组成。 |

技能配合有七种搭配。单带英雄可以配合能召集队友的英雄，远程消耗后可以由队友收割，留住目标后可以接爆发伤害，先手开团后可以由队友突进。其余三种是保护后排持续输出、刷新开团英雄的大招和两人一起压塔。[评分程序](../src/domain/lineup-score.ts)会先找出能配合的搭档，再寻找两组人选互不重叠的组合。

### 五人阵容得分示例

| 分项 | 参与英雄与分值 | 得分 |
| --- | --- | ---: |
| 前排承伤 | 盾山在前排承伤 12 分，程咬金分担伤害 8 分 | 20 |
| 开团留人 | 盾山先手 8 分、留人 6 分，海月接控 6 分 | 20 |
| 输出手段 | 卢雅那持续输出 8 分、远程输出 6 分，海月打爆发 6 分 | 20 |
| 保护续航 | 盾山保护队友 10 分 | 10 |
| 技能配合 | 海月留人、镜打爆发 10 分，盾山掩护卢雅那持续输出 10 分 | 20 |
| **合计** | | **90** |

## 英雄特点表

[英雄表](../src/domain/hero-traits.ts)收录了 134 位英雄的技能特点。

### 对抗路（26 位）

| 英雄 | 特点 | 配合动作 | 参考 |
| --- | --- | --- | --- |
| 钟无艳 | 前排、先手、留人、爆发 | 突进后用石化留人 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/117.shtml) |
| 白起 | 前排、先手、留人、保护 | 跳进人群打出群体嘲讽 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/120.shtml) |
| 芈月 | 分带、持续 | 靠吸血在边路持续施压 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/121.shtml) |
| 吕布 | 前排、先手、突进、持续 | 用大招封住退路 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/123.shtml) |
| 元歌 | 分带、消耗、突进、爆发 | 用傀儡试探再接连招 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/125.shtml) |
| 夏侯惇 | 前排、先手、留人、保护 | 用大招先手再接击飞 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/126.shtml) |
| 曹操 | 分带、突进、持续 | 开大招贴身缠斗 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/128.shtml) |
| 达摩 | 先手、突进、留人、爆发 | 找角度把人踢到墙上 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/134.shtml) |
| 项羽 | 前排、先手、留人、保护 | 绕到侧面用一技能回推 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/135.shtml) |
| 老夫子 | 分带、持续、先手、留人 | 用大招捆住一个目标 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/139.shtml) |
| 关羽 | 先手、突进、留人 | 绕后把人推向队友 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/140.shtml) |
| 程咬金 | 前排、分带、持续 | 靠大招回血牵扯兵线 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/144.shtml) |
| 兰陵王 | 突进、爆发、收割 | 隐身绕后找落单目标 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/153.shtml) |
| 花木兰 | 分带、突进、爆发、留人 | 从侧面切入再换重剑打控制 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/154.shtml) |
| 亚瑟 | 前排、突进、留人 | 用沉默打断关键技能 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/166.shtml) |
| 哪吒 | 突进、分带 | 用大招飞到目标身边 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/180.shtml) |
| 狂铁 | 突进、爆发、留人 | 攒好能量再突进击飞 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/503.shtml) |
| 孙策 | 前排、先手、突进、留人 | 开船撞起目标 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/510.shtml) |
| 猪八戒 | 前排、先手、留人 | 用大招筑墙封路 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/511.shtml) |
| 亚连 | 突进、持续 | 用大招跟住目标再连续普攻 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/514.shtml) |
| 蒙恬 | 前排、持续、推塔 | 带兵顶在前面压塔 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/527.shtml) |
| 盘古 | 先手、突进、留人、保护 | 用缴械限制普攻 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/529.shtml) |
| 夏洛特 | 突进、持续 | 叠好被动再贴身追击 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/536.shtml) |
| 司空震 | 分带、突进、持续 | 开大招进场连续打出强化普攻 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/537.shtml) |
| 影 | 突进、持续、收割 | 从侧面进场追击残血 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/0927ying.html) |
| 姬小满 | 突进、留人、爆发 | 绕到侧面把目标踢回来 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/564.shtml) |

### 打野（30 位）

| 英雄 | 特点 | 配合动作 | 参考 |
| --- | --- | --- | --- |
| 赵云 | 先手、突进、留人、爆发 | 用大招跳进人群打击飞 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/107.shtml) |
| 阿轲 | 突进、爆发、收割 | 从背后进场收割 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/116.shtml) |
| 典韦 | 突进、持续 | 跳向目标后贴身持续输出 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/129.shtml) |
| 宫本武藏 | 突进、留人、爆发 | 用大招锁住一个目标 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/130.shtml) |
| 李白 | 突进、收割、爆发 | 攒好剑气再进场收割 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/131.shtml) |
| 司马懿 | 突进、爆发、收割 | 穿墙切入接沉默 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/137.shtml) |
| 露娜 | 突进、持续 | 借标记连续位移追击 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/146.shtml) |
| 韩信 | 分带、突进、收割 | 从侧面挑飞落单目标 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/150.shtml) |
| 娜可露露 | 突进、爆发、收割 | 开大招绕后打爆发 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/162.shtml) |
| 橘右京 | 突进、留人、爆发 | 用二技能留人再接大招 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/163.shtml) |
| 孙悟空 | 突进、爆发、收割 | 跳入战场打出强化普攻 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/167.shtml) |
| 刘备 | 突进、持续 | 开盾近身连续输出 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/170.shtml) |
| 杨戬 | 突进、收割、留人 | 等血量压低后用一技能追击 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/178.shtml) |
| 雅典娜 | 突进、持续 | 连续突进打出强化普攻 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/183.shtml) |
| 铠 | 前排、突进、爆发 | 开大招顶上去贴身输出 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/193.shtml) |
| 百里玄策 | 先手、突进、留人、收割 | 用钩镰把目标甩回来 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/195.shtml) |
| 梦奇 | 前排、持续、突进 | 靠护盾贴身缠斗 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/198.shtml) |
| 裴擒虎 | 消耗、突进、推塔 | 先远程压低血量再切虎形态追击 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/502.shtml) |
| 云中君 | 突进、持续 | 越过地形绕到侧后方进场 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/506.shtml) |
| 大司命 | 持续、收割 | 用魂链持续输出，追击残血 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/0328dasiming.html) |
| 马超 | 突进、分带、收割 | 捡枪加速后从侧面追击 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/518.shtml) |
| 曜 | 突进、爆发、收割 | 进场打一套再回到原位 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/522.shtml) |
| 澜 | 突进、收割、留人 | 潜水绕后把人推回队友身边 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/528.shtml) |
| 镜 | 突进、爆发、收割 | 用镜像换位追击 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/531.shtml) |
| 阿古朵 | 推塔、持续 | 指挥野怪一起进场 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/533.shtml) |
| 云缨 | 先手、突进、留人 | 用大招打断移动并留住目标 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/538.shtml) |
| 暃 | 突进、收割、爆发 | 从墙上入场收割 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/542.shtml) |
| 心魔六耳 | 突进、爆发、留人 | 突进后用大招打出控制 | [游侠网](https://m.ali213.net/news/gl2606/1782697.html) |
| 元流之子(刺客) | 突进、爆发、收割 | 从侧翼切入收割 | [游侠网](https://m.ali213.net/news/gl2602/1747977.html) |
| 刀锋宝贝 | 突进、收割、爆发 | 收掉残血后刷新技能追击 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/daofengbaobei.html) |

### 中路（29 位）

| 英雄 | 特点 | 配合动作 | 参考 |
| --- | --- | --- | --- |
| 小乔 | 后排、爆发、留人 | 用旋风击飞后接扇子和大招 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/106.shtml) |
| 妲己 | 后排、留人、爆发 | 用二技能定住一个目标再打爆发 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/109.shtml) |
| 嬴政 | 后排、消耗、持续、需保护 | 用大招远距离扫射 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/110.shtml) |
| 高渐离 | 突进、持续 | 开大招贴近人群持续输出 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/115.shtml) |
| 扁鹊 | 持续、续航、后排、需保护 | 叠加印记给队友回血 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/119.shtml) |
| 周瑜 | 后排、消耗、持续、推塔 | 铺开火区封路 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/124.shtml) |
| 甄姬 | 后排、消耗、留人 | 用大招封路并叠加冰冻 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/127.shtml) |
| 武则天 | 后排、留人、爆发 | 用大招接上范围控制 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/136.shtml) |
| 王维 | 爆发、收割 | 用一二技能打爆发，大招追击残血 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/wangwei.html) |
| 貂蝉 | 持续、突进 | 在大招范围里反复位移输出 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/141.shtml) |
| 安琪拉 | 后排、留人、爆发、需保护 | 用二技能眩晕后接大招 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/142.shtml) |
| 姜子牙 | 后排、消耗、需保护 | 蓄力释放大招压低血量 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/148.shtml) |
| 王昭君 | 后排、留人、消耗 | 用冰冻接大招封路 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/152.shtml) |
| 不知火舞 | 先手、突进、留人、爆发 | 从侧面进场打出连续控制 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/157.shtml) |
| 杨玉环 | 续航、消耗、后排 | 用一技能消耗，留大招给队友回血 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/176.shtml) |
| 女娲 | 后排、消耗、爆发 | 用矩阵封路再远程消耗 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/179.shtml) |
| 干将莫邪 | 后排、消耗、爆发 | 用飞剑压低血线 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/182.shtml) |
| 诸葛亮 | 突进、收割、爆发 | 用大招收割残血刷新技能 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/190.shtml) |
| 大乔 | 保护、留人、调度 | 用大招召集队友 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/191.shtml) |
| 弈星 | 后排、先手、留人 | 用棋盘封住退路 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/197.shtml) |
| 沈梦溪 | 后排、消耗、爆发 | 从远处投弹压低血量 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/312.shtml) |
| 米莱狄 | 推塔、消耗、后排、需保护 | 用机械仆从磨塔 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/504.shtml) |
| 上官婉儿 | 突进、爆发、收割 | 借兵线起飞打爆发 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/513.shtml) |
| 嫦娥 | 前排、留人、爆发 | 定住目标后贴身开大 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/515.shtml) |
| 海月 | 后排、留人、爆发 | 用大招把关键目标拉入幻境 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/521.shtml) |
| 西施 | 后排、先手、留人 | 用一技能把目标拉回来 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/523.shtml) |
| 金蝉 | 后排、留人、保护 | 用紧箍限制位移 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/540.shtml) |
| 海诺 | 消耗、持续、后排 | 在远处反复投矛消耗 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/563.shtml) |
| 元流之子(法师) | 后排、持续、消耗 | 在远处持续施法 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/0627yuanliuzhizi.html) |

### 发育路（22 位）

| 英雄 | 特点 | 配合动作 | 参考 |
| --- | --- | --- | --- |
| 孙尚香 | 后排、爆发、消耗 | 翻滚后用强化普攻压低血量 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/111.shtml) |
| 鲁班七号 | 后排、持续、需保护 | 在后排连续扫射 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/112.shtml) |
| 马可波罗 | 消耗、突进、持续 | 先用一技能叠印记再进场开大 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/132.shtml) |
| 狄仁杰 | 后排、持续、留人 | 用黄牌接上控制再连续普攻 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/133.shtml) |
| 孙权 | 后排、持续、收割 | 边移动边连射，等血量压低再追击 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/0703sunquan.html) |
| 艾琳 | 后排、持续 | 边移动边普攻叠加大招层数 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/155.shtml) |
| 后羿 | 后排、持续、需保护 | 在后排持续普攻 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/169.shtml) |
| 蚩奼 | 突进、持续、收割 | 叠好攻速后近身连续普攻 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/chicha.html) |
| 李元芳 | 后排、爆发、推塔 | 用一技能叠满印记打爆发 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/173.shtml) |
| 虞姬 | 后排、消耗、爆发 | 用一技能远程消耗 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/174.shtml) |
| 苍 | 后排、持续 | 借草丛掩护，配合狼群追击 | [腾讯游戏更新记录](https://apps.apple.com/cn/app/id6468988672) |
| 黄忠 | 后排、持续、需保护、推塔 | 在安全位置架炮压制 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/192.shtml) |
| 百里守约 | 后排、消耗 | 在远处架枪消耗 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/196.shtml) |
| 公孙离 | 后排、持续 | 借伞换位持续输出 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/199.shtml) |
| 李信 | 分带、推塔 | 清完边线后从侧面接团 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/507.shtml) |
| 伽罗 | 后排、持续、需保护 | 开长弓远距离持续输出 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/508.shtml) |
| 敖隐 | 后排、爆发、消耗 | 用强化普攻远程消耗 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/0206aoyin.html) |
| 蒙犽 | 后排、持续、消耗 | 边移动边扫射 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/524.shtml) |
| 莱西奥 | 后排、持续、收割 | 腾空输出后用大招收割 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/545.shtml) |
| 卢雅那 | 后排、持续 | 靠加速拉开距离持续普攻 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/luyana.html) |
| 戈娅 | 后排、持续、留人 | 边移动边射击，用大招限制走位 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/548.shtml) |
| 元流之子(射手) | 后排、持续 | 在后排持续射击 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/0627yuanliuzhizi.html) |

### 游走（27 位）

| 英雄 | 特点 | 配合动作 | 参考 |
| --- | --- | --- | --- |
| 廉颇 | 前排、先手、保护、留人 | 冲进人群打出击飞 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/105.shtml) |
| 墨子 | 消耗、保护、留人 | 用远程炮击眩晕目标 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/108.shtml) |
| 庄周 | 前排、保护 | 留大招帮队友解控 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/113.shtml) |
| 刘禅 | 前排、先手、留人、推塔 | 用一技能击飞目标 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/114.shtml) |
| 孙膑 | 保护、续航 | 用二技能带队拉开距离 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/118.shtml) |
| 刘邦 | 前排、保护、分带 | 用大招传送到队友身边给盾 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/149.shtml) |
| 张良 | 留人、保护、先手 | 用大招压制一个目标 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/156.shtml) |
| 朵莉亚 | 保护、续航、刷新 | 给队友刷新大招 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/159.shtml) |
| 牛魔 | 前排、先手、留人、保护 | 用大招击飞多人 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/168.shtml) |
| 张飞 | 前排、先手、留人、保护 | 从侧面开大分割战场 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/171.shtml) |
| 钟馗 | 先手、留人 | 用钩子把人拉回来 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/175.shtml) |
| 蔡文姬 | 续航、保护、留人 | 靠近队友持续回血 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/184.shtml) |
| 太乙真人 | 前排、先手、留人、保护 | 蓄满一技能后进场眩晕 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/186.shtml) |
| 东皇太一 | 前排、先手、留人、保护 | 用大招压制一个目标 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/187.shtml) |
| 大禹 | 前排、先手、留人、续航、保护 | 落鼎击飞目标 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/dayu.html) |
| 鬼谷子 | 先手、留人 | 带队隐身靠近，再把人拉到一起 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/189.shtml) |
| 苏烈 | 前排、先手、留人、保护 | 蓄力开大击飞多人 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/194.shtml) |
| 明世隐 | 续航、保护 | 用链子增强队友输出 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/501.shtml) |
| 瑶 | 保护 | 附身给队友加盾 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/505.shtml) |
| 盾山 | 前排、先手、留人、保护 | 把目标背到队友面前 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/509.shtml) |
| 鲁班大师 | 先手、留人、保护 | 用大招把人拉到一起 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/525.shtml) |
| 桑启 | 续航、保护、留人 | 用一技能击飞并给队友回血 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/534.shtml) |
| 赵怀真 | 前排、保护、留人 | 用大招吸收飞行技能 | [王者荣耀官网](https://pvp.qq.com/web201605/herodetail/544.shtml) |
| 空空儿 | 保护 | 用分身探草，替队友挡技能 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/0327kongkonger.html) |
| 少司缘 | 保护、续航、留人 | 给队友回血，再找机会留人 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/0810shaosiyuan.html) |
| 元流之子(坦克) | 前排、先手、留人 | 顶在前面打出控制 | [王者荣耀官网](https://pvp.qq.com/ingame/all/tobe/newheros/0627yuanliuzhizi.html) |
| 元流之子(辅助) | 保护、续航 | 给队友增加攻击距离 | [九游](https://www.9game.cn/wzry/11127175.html) |
