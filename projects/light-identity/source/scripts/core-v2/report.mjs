import {readFile,writeFile} from 'node:fs/promises';
const data=JSON.parse(await readFile('docs/Core_V2_Data.json','utf8'));
const supply=JSON.parse(await readFile('docs/Core_V2_Card_Supply.json','utf8'));
const loop=JSON.parse(await readFile('docs/Core_V2_Loop_Search.json','utf8'));
const b=data.baseline.combined,nights=b.nights;
const f=x=>x==null?'—':Number(x).toFixed(2),pct=(a,b)=>b?f(100*a/b)+'%':'—';
const table=(headers,rows)=>'| '+headers.join(' | ')+' |\n| '+headers.map(()=> '---').join(' | ')+' |\n'+rows.map(r=>'| '+r.join(' | ')+' |').join('\n')+'\n';
const metric=(n,k)=>n.metrics[k].mean;
const common='日期：2026-10-17。正式A1不变；本轮所有改动仅在诊断工具、隔离运行副本与文档中。Confirmed / Likely / Uncertain / Design Proposal 分别表示已证实、较强迹象、仍不确定、未实施建议。\n\n';
const write=(name,text)=>writeFile('docs/'+name,common+text);
const reasons={noOwnedKillSupply:'未持有直接击杀能力',notInHandOrActiveField:'持有但不在可发动牌区',blockedUsedOrNoLegalTarget:'已发动/禁出牌/无合法目标',identityColorOrOtherTargetRestriction:'身份/颜色等目标约束',protected:'目标被保护',legalKillAvailable:'结束时仍有合法击杀',unconfirmedTrueThreat:'真实Threat尚未公开（观察器）',inferredButNotRevealedThreat:'其中已可推断但未公开'};
await write('Threat_Opportunity_Analysis.md',`# 威胁处理机会分析

## 口径

综合代理200个Seed（1–200），各夜均值；其他五策略各100局见机器数据。登场指登场效果前的初始Threat；净新增包含登场转Threat及之后身份变更。已确认指在场时公开身份的去重人物，不把击杀时才揭露者算提前确认。系统遗言、老巡警等与玩家持牌来源分开。

${table(['夜','初始Threat','净新增','提前公开Threat','击杀','其中玩家牌来源','驱逐','其中玩家牌来源','夜末残留'],nights.map(n=>[n.night,...['startThreat','netNewThreat','confirmed','killThreat','playerKillThreat','banishThreat','playerBanishThreat','remaining'].map(k=>f(metric(n,k)))]))}

Confirmed：每局每夜满足 初始Threat＋净新增＝击杀＋驱逐＋夜末保护Threat＋残留。修复了同链身份重分配后离场的统计遗漏，全量重新运行；未用差额猜测已确认身份。

## 直接击杀能力漏斗

${table(['夜','本夜新获击杀牌总数','平均持有过','抽到过','主动使用过','公开Threat覆盖数','完全未持有局/200','持有但本夜未抽到局'],nights.map(n=>[n.night,n.killSupply.acquired,f(n.killSupply.owned.mean),f(n.killSupply.drawn.mean),f(n.killSupply.used.mean),f(n.killSupply.covered.mean),n.killSupply.noOwnedRunNights,n.killSupply.ownedButNotDrawn]))}

“持有/抽到/使用”是每局不同卡实例数；覆盖是某次真实行动窗口可由合法直接击杀作用的公开Threat去重数。它们不是同一分母的转化率。站场已留场者可以不用重新抽到而发动。刺客交换后击杀、猎人棋盘遗言不属于直接击杀牌供给，处理流水仍计入相应来源。

## 为什么未处理

下表为每次玩家结束时段前的**目标×时段末**次数，同一人物跨时段可重复；不是独立人物数或时间占比。前六类互斥地分类已公开Threat，最后两类是未知Threat及其推断子集，不能全部相加。

${table(['原因',...nights.map(n=>'N'+n.night)],Object.entries(reasons).map(([key,name])=>[name,...nights.map(n=>n.reasons[key]??0)]))}

Confirmed：公开Threat的无入口主要包括持牌供给缺失和抽取/站场时机缺失；本次综合代理没有在时段结束时留下可立即合法击杀的公开目标。这不等于代理最优：它可能先查验掉审判官所需的未知目标、选错构筑或把行动安排在错误时间。

Likely：更大的棋盘、有限信息行动与目标条件共同限制后期兑现。大量真实Threat尚未公开，是观察器看到的信息缺口；不能把隐藏真值送给代理直接选择。已经推断的未知Threat可能被审判官处理，也可能仍需先公开才能满足赏金猎人的条件。

## 多目标与代理差距

${table(['夜','多目标主动使用均值','名义目标槽均值','多目标来源击杀均值','抵抗消耗均值'],nights.map(n=>[n.night,...['multiUses','multiNominalSlots','multiActualKills','resistanceBlocks'].map(k=>f(metric(n,k)))]))}

名义槽并非无条件产能；连锁/遗言也可能造成同来源击杀，不能把两列直接当利用率。基线中多目标直接击杀极少；容量×2的隔离实验平均每局少残留${f(data.experiments.capacity.delta.remainingDelta.mean*-1)}名Threat、加${f(data.experiments.capacity.delta.scoreDelta.mean)}分，但${data.experiments.capacity.equal}/200局得分不变，单加数量无法解决未获取/未抽到/没有信息的问题。

Uncertain：复杂身份交换、空间多步安排和真人风险决策未充分覆盖。代理延后一个可用动作不必然是错误；readyButDeferred记录在JSON，仅作为过程指标。
`);

const funcs=['draw','inspect','recruit','kill','protect','schedule'];
await write('Deck_Efficiency_Analysis.md',`# 牌组成长与有效能力

## 规模、吞吐与需求

${table(['夜','夜末牌组','新增牌','不同抽到牌','不同使用牌','总抽取次数','总使用/部署','Threat处理/抽取'],nights.map(n=>[n.night,f(metric(n,'endDeck')),f(metric(n,'newCards')),f(n.uniqueDrawn.mean),f(n.uniqueUsed.mean),f(metric(n,'draws')),f(metric(n,'uses')),f(n.processedPerDraw)]))}

Confirmed：牌组变大并不意味着每夜抽得更多；六个时段的观察窗口固定，实际抽牌/使用总量下降。**并非所有“效率”都下降**：全来源Threat处理数/抽取次数从${f(nights[0].processedPerDraw)}到${f(nights[4].processedPerDraw)}，反而上升；但处理需求增长更快、后期绝对击杀数低于N3。该比值包含系统来源处理，不能当单张抽牌的因果收益。

## 功能牌抽取间隔和贡献

间隔是同一实例两次实际抽取之间的时段数，可跨夜；只统计已经出现第二次抽取的样本，未再次抽到者删失，不能当无条件等待时间。

${table(['功能',...nights.map(n=>'N'+n.night+'平均间隔')],funcs.map(e=>[e,...nights.map(n=>f(n.cardDrawIntervals[e]?.mean))]))}

${table(['夜','功能','抽取次数','使用/部署次数','实际贡献事件'],nights.flatMap(n=>funcs.map(e=>[n.night,e,n.functions[e]?.draws??0,n.functions[e]?.uses??0,JSON.stringify(n.functions[e]?.contributions??{})])))}

贡献指新增公开信息、首次标记、成功招募、威胁处理、实际抽到/回收、保护事件、实际牌序改变和正分事件；是可观测毛收益，不是净收益或独立因果价值。保护事件不保证最终兑现；FIFO改变本身不证明队列更优；重复事件不能与人数、分数相加。站场被部署不保证触发，低使用率不能直接判弱牌。

## 规模相关性

${table(['夜','夜初牌组 vs 击杀数 Pearson r','夜初牌组 vs 全来源处理数 r'],nights.map(n=>[n.night,f(n.deckVersusKillCorrelation),f(n.deckVersusHandlingCorrelation)]))}

这些是同夜跨Seed的相关性，不是“多一张牌导致少处理”的因果斜率。N1夜初牌组固定为5，相关系数无定义。需要独立控制精简/构筑选择才能归因。

## 阶段兑现

按招募发生夜分组；抽取/使用/贡献观察至第五夜结束。后期样本观察时间更短。

${table(['招募夜','阶段','获得','截至终点抽到','使用','贡献','当夜贡献'],nights.flatMap(n=>[1,2,3].map(st=>{const a=n.stages[st];return [n.night,['Base','R1','R2'][st-1],a.acquired,a.drawnByHorizon,a.usedByHorizon,a.effectiveByHorizon,a.effectiveSameNight];})))}

逐人物×阶段的获取、抽取、使用、贡献、首次抽牌延迟与未使用原因位于Core_V2_Data.json baseline.*.cards。未抽到、抽到从无合法窗口、合法但未使用、使用无所测贡献分别保留。交换、复杂精简、全局推理等代理缺口单独标于Card_Supply_Review；这些分类不等于牌弱。R2总样本很少，不形成52张R2强度排序。
`);

const scoreRows=Object.entries(data.baseline).flatMap(([s,a])=>a.nights.map(n=>[s,n.night,...['kill','recruit','保护结算','活动威胁生还','清场奖励','剩余钟声','剩余生命','directCard','otherAction'].map(k=>f(n.scoreParts[k].mean)),f(n.score.mean)]));
await write('Score_Economy_Analysis.md',`# 得分经济分解

## 正式规则下逐夜、逐策略分解

综合200局，其他策略各100局。以下项目互斥，逐局可加回夜分；其他行动残差全部为0。直接卡牌分包括正负award，击杀/招募列已经含错误处理损失。夜末保护不重复放进行动分。

${table(['策略','夜','击杀','招募','保护','残留Threat','清场','余钟','生命','卡牌直接分','其他','总分'],scoreRows)}

Confirmed：综合N1残留惩罚${f(nights[0].scoreParts['活动威胁生还'].mean)}，N5为${f(nights[4].scoreParts['活动威胁生还'].mean)}；N5击杀/招募/保护/直接卡牌的收入未随威胁需求同步增长。六策略都等到第六时段结束，余钟收益为0，是代理能力边界，不能宣称该正式来源没有价值。晚夜清场奖励也几乎没有兑现。

直接卡牌分按人物名的来源总额在JSON scoreLabels中。固定生命结算每夜约30分，不会随牌组扩张自然增加。有限得分机会、信息/处理入口与循环无上界是不同问题，不能只调一个总分目标掩盖。

## 不改计分、提高处理能力

在当前牌组与公开信息代理下，直接击杀目标容量×2：每Run得分配对均差${f(data.experiments.capacity.delta.scoreDelta.mean)}，残留差${f(data.experiments.capacity.delta.remainingDelta.mean)}；N4–5处理代理变更得分差${f(data.experiments.late.delta.scoreDelta.mean)}。前者包含后续人物永久排除、招募和随机流变化，是完整干预结果，不是只给每多杀一人机械加35分。

## 单独改变残留Threat惩罚的敏感性

仅隔离测试−20→−10；其他分值不变。综合200对实际运行的指令序列与RNG序列完全一致，得分差等于10×五夜累计残留；另对六策略共同Seed1–100固定轨迹重算。

${table(['策略','配对n','正式均分','−10重算均分','差值'],Object.entries(data.sensitivity).map(([s,a])=>[s,a.n,f(a.baseline.mean),f(a.penaltyMinus10.mean),f(a.delta.mean)]))}

这次六策略平均分排序未变化。Confirmed：数值平移没有提升任何处理能力或减少一个残留Threat；留下威胁更多的轨迹反而获得更大的重算加分。不把转正率或负分改善认作成功。Uncertain：若真人/更强代理根据奖励重新规划，策略排序仍可能变化；本实验未求各参数下重新优化的策略。
`);

await write('Card_Supply_Review.md',`# 156阶段功能供给审查

沿用V1的156行矩阵，不重定义正式效果。补充数据在Core_V2_Card_Supply.json，逐行含主次功能、触发、目标、费用、阶段差异、代理覆盖与循环标签。

${table(['主功能','Base','R1','R2'],[...new Set(Object.values(supply.stages).flatMap(s=>Object.keys(s.primary)))].map(k=>[k,...['Base','R1','R2'].map(st=>supply.stages[st].primary[k]??0)]))}

注意：banish主功能含老巡警负面持续、手牌/牌库精简，不代表有5张自由棋盘驱逐牌；不能按功能标签直接当可用Threat产能。

## 高需求处理能力

${table(['阶段','人物','条件','时机'],Object.entries(supply.stages).flatMap(([st,a])=>a.directKill.map(c=>[st,c.name,JSON.stringify(c.condition),c.timing])))}

Confirmed：直接击杀供给只有Base5、R1四、R2五个人物；另有刺客的身份交换后击杀和猎人遗言。屠夫R1转招募，因此阶段提升不是统一增加击杀能力。武士限红色，审判官限未知，赏金猎人限公开Threat；这些目标集合互不相同。更高数量只有同时满足目标条件时才能兑现。

## 阶段/组合边界

- 猎人和赏金猎人进阶转主动站场，可改变重复发动机会，不能只比较count。
- 审判官R2具有连续处理分支，前提是未知目标与威胁判断；先查验可能反而消灭其合法对象。
- 姊姊R1/R2把第二次之后的抽牌事件转换成重复分数，与可循环抽牌引擎组合已证明无上界。
- 商人、老三、企业家、妹妹、神父等依赖保护/查验安全/招募事件；属于事件源协同，不代表必须绑定唯一某张牌。
- 刺客、多步交换、制图师精简、法官换牌、调度员全局队列、主动培养回归：测试能力不足。当前矩阵没有将它们判为弱牌。
- R1/R2数量提升和数值提升是否改善有效处理需结合样本；R2获取稀少，不能把未观察到收益当阶段设计失败。

## 循环审查

Confirmed：标准Seed2可达 姊姊R1站场＋后勤辅警Base与流浪商人R1交替抽牌；不必把所有其他手牌都删除，留在手中的牌不妨碍空抽牌堆与FIFO弃牌往返。每2次出牌+10分，同一夜/时段/生命/牌区循环。V1游牧人组合是合成示例，本轮找到的是不同且自然可达的组合。

尚未穷举所有正分循环。绘制所有抽牌→回库→触发关系或给所有牌统一硬限次，都不是本轮正式修改。
`);

await write('Balance_Experiment_Results.md',`# 单变量对照实验

## 控制与样本

正式A1基线700局：综合200＋其他五策略各100；四个变体各200局，共800局。复用Seed1–200，不是1500个独立Seed。另循环目标搜索2局，在预算500内找到见证即停止；不估计循环出现率。开发试跑和统计修正前数据不加入交付样本。

初态逐对哈希一致。行为不同后仍使用真实引擎RNG，后续地图和身份可能分叉；不宣称后续同局面。不对改变候选池的实验强行固定后夜地图，以免绕过死亡/持牌锁定。firstRngIndexDivergence仅比较命令索引上的RNG，不代表语义对齐的随机事件。

循环搜索保留同Seed1、2正式综合基线与构筑代理的初态哈希和差值（Core_V2_Data.json loopComparison）；未重复无限循环的构筑轨迹得分差为${data.loopComparison.rows.map(r=>'Seed'+r.seed+': '+r.delta).join('，')}。样本2且找到即停，不能据此估计得分提升或循环发生率；无限得分证据来自可重复状态与合法路径，不来自均值比较。

## 实验定义

1. 自然循环：唯一变化为测试代理构筑目标。所有牌从标准起始、合法招募和精简获得；保存完整252条前缀指令与2条循环指令；正式引擎重放并连续重复10轮通过。
2. late：前三夜完全沿用综合代理；N4–5优先处理可确认Threat，查验优先服务已持有的已知目标击杀牌、招募更偏处理功能。只改代理目标估值/优先序，不改能力；不是已证明最优代理。
3. fifo：仅改变时段/夜末待弃牌排序；两次抽牌窗口的公开信息简化估值，最多16位置、两轮交换搜索。牌序以真实已有draw/discard前缀为起点；不读未来身份。没有修改普通打牌/招募策略，也没有全局无限前瞻。
4. capacity：隔离副本中直接kill能力目标容量×2，新增槽可选，原单目标最少仍1；既有多目标本来可少选。无新增牌、无额外抽牌，不改目标身份/颜色、费用、分数。猎人遗言等单独分支不变。它测“已获取能力的目标供给”，不测增加处理牌获取率。
5. penalty：隔离规则对象survivingThreat从−20改−10，其余不变。六策略额外做固定轨迹精确重算；不声称重新优化行为后的均衡。

## 差值分布（变体−正式基线）

${table(['实验','配对n','均差','均差95%近似区间','中位','P10/P90','最小/最大','改善/变差/不变','残留差','击杀差','指令分叉/RNG索引分叉'],Object.entries(data.experiments).map(([name,e])=>[name,e.n,f(e.delta.scoreDelta.mean),e.delta.scoreDelta.mean95Normal.map(f).join(' / '),f(e.delta.scoreDelta.median),[e.delta.scoreDelta.p10,e.delta.scoreDelta.p90].map(f).join(' / '),[e.delta.scoreDelta.min,e.delta.scoreDelta.max].map(f).join(' / '),[e.improved,e.worse,e.equal].join('/'),f(e.delta.remainingDelta.mean),f(e.delta.killedDelta.mean),e.commandDiverged+'/'+e.rngIndexDiverged]))}

区间为配对Seed差的均值±1.96标准误，非最优策略保证；含0/偏态时应同时看中位和分位数。逐Seed分数、生命、处理量与逐夜差保留在Core_V2_Data.json experiments.*.rows。

Confirmed：循环自然可达。Likely：后期目标规划和容量对部分局面有效，但容量中位差0，不能替代信息/获取/抽取修复。Uncertain：两窗口FIFO规划未显示稳定正收益，既有队列前缀可能使排序动作到下一窗口仍无影响；这不是FIFO无价值的证明。

## 防护与复现

普通代理继承单牌每时段4次、每时段80决策的模拟保护；不是正式限制。循环探针独立于此保护，保留完整合法路径。原始压缩事件/卡实例/指令哈希/RNG记录在artifacts/core-v2，Git忽略，可重建。

~~~powershell
npm run build
# 其他五策略各100局
foreach ($s in @('information','growth','clear','return','fifo')) { node scripts/core-v2/run.mjs baseline 100 1 $s }
node scripts/core-v2/run.mjs baseline 200 1 combined
foreach ($m in @('late','fifo','capacity','penalty')) { node scripts/core-v2/run.mjs $m 200 1 combined }
node scripts/core-v2/loop-search.mjs 500
node scripts/core-v2/analyze.mjs
node scripts/core-v2/report.mjs
npm test
~~~

本轮构建与269项测试通过（原262项＋新增7项）。聚合器校验V1六策略前100Seed均分完全复现、所有运行未截断、总分/夜分/各得分源一致、Threat账目一致、penalty组指令和RNG完全一致。测试另逐指令比对正式引擎、验证隐藏信息独立性和配置隔离。
`);

await write('Balance_Patch_Candidates.md',`# 高优先级问题与候选方案

**以下全部为 Design Proposal，未实施；不是自动修复清单。** 不以负分基线本身为平衡目标，重点是正确决策、构筑和协同能否兑现持续正收益。

| 优先级/证据 | 问题 | 候选方案（择一做单变量） | 预期收益 | 潜在副作用 | 验证指标 |
| --- | --- | --- | --- | --- | --- |
| P0 / Confirmed | 自然可达的重复抽牌得分无上界 | ①限制姊姊每时段有效计分触发次数；②对同一时段反复循环抽牌采用递减计分 | 恢复有限得分上界 | 可能伤害正常抽牌协同；递减提示更复杂 | 标准路径无法无限加分；正常非循环构筑收益、策略差异、可解释性 |
| P1 / Likely | 后期信息供给跟不上扩大棋盘与合法身份条件 | ①单独增加既有一类信息效果覆盖；②仅放宽一个处理能力的公开身份前置 | 提高可行动Threat覆盖 | 可能削弱数字推理或鼓励盲打 | 每夜推断/公开/合法覆盖、误杀、决策差异、无需查验的正确处理 |
| P1 / Confirmed供给集中、Likely收益受限 | 处理能力集中且多目标难兑现 | ①只对选定既有击杀牌提高可选目标数量；②只放宽一种颜色/目标条件 | 不增抽牌也能提高处理量 | 清场过易、永久死亡池改变、单牌必拿 | 配对残留、分数分布、正收益Run、低收益Seed覆盖、人物获取集中度 |
| P2 / Likely | 牌组增长伴随关键功能再抽间隔拉长，高级卡窗口短 | ①只改善既有精简能力的可用条件；②只测试一种既有调度能力的操作深度 | 提升有效循环与高级卡兑现 | 进一步助长无限循环、形成必拿调度 | 关键牌间隔、R1/R2实际贡献、薄牌组循环审计、同夜有效成长 |
| P2 / Confirmed经济结构、Uncertain最优参数 | 常规正分来源未随需求增长，惩罚调整易掩盖问题 | ①处理能力修正后再单独扫描残留惩罚；②单独测试击杀收益斜率 | 确定不同策略合理得分激励 | 降惩罚奖励放任威胁；加击杀收益可能压制培养 | 固定轨迹与适应策略分开、策略排序、处理率、决策收益，而非仅平均转正 |

先解决/决定P0规则边界，再确认信息与处理哪个先做正式单变量补丁。当前200对容量实验不是把所有击杀牌翻倍的发布建议；FIFO与阶段样本也不足以直接批量调52张牌。
`);

await write('Core_Balance_Diagnosis_V2.md',`# Core Balance Diagnosis V2

## 核心回答

牌组规模增长并未等比例增加每夜的有效行动窗口：综合200局夜末牌组${f(metric(nights[0],'endDeck'))}→${f(metric(nights[4],'endDeck'))}，但总抽取${f(metric(nights[0],'draws'))}→${f(metric(nights[4],'draws'))}、使用/部署${f(metric(nights[0],'uses'))}→${f(metric(nights[4],'uses'))}；初始Threat${f(metric(nights[0],'startThreat'))}→${f(metric(nights[4],'startThreat'))}，提前公开Threat反而${f(metric(nights[0],'confirmed'))}→${f(metric(nights[4],'confirmed'))}。有限信息、处理供给与FIFO时机共同限制实际覆盖，负分主要由未处理Threat的累计惩罚驱动。

不能把“效率下降”泛化到全部比值。全来源处理/抽牌并未下降；更明确的是处理能力增长不足以匹配需求，后期绝对击杀数和单夜得分低于中期。也不能以当前负均分为设计目标：本轮保留正收益、改善/恶化Seed与循环风险，目标是为正确决策和协同的可兑现性提供证据。

## 证据分级

- **Confirmed**：标准Seed2、第五夜第二时段自然可达无限计分；完整前缀重放与重复循环验证通过。正式玩法未修补。
- **Confirmed**：直接击杀人物供给Base/R1/R2分别5/4/5；信息、条件和抽取窗口限制使持牌数量不能等同处理量。
- **Confirmed**：−20→−10惩罚实验只改变账面分数，200对中处理和指令完全不变；不是平衡成功。
- **Likely**：后期处理优先规划（均差${f(data.experiments.late.delta.scoreDelta.mean)}分）及额外可选击杀容量（${f(data.experiments.capacity.delta.scoreDelta.mean)}分）能改善一部分局面；不能单独覆盖全部瓶颈。
- **Uncertain**：更强FIFO规划的价值、最佳复杂构筑、高级阶段真实强度和真人上限。两窗口代理均差${f(data.experiments.fifo.delta.scoreDelta.mean)}分，未证明稳定提升。
- **Design Proposal**：仅列5个优先问题与备选方案，等待策划选择，没有应用Balance Patch。

## 样本、限制与文件

700条正式基线＋800条配对变体；最多200个不同Seed。另目标构筑搜索2局找到循环，不能据此估算普遍发生率。六策略100Seed结果与V1复现一致。所有行为代理只用公开信息；观察器可读隐藏真值分类结果。有限步保护、复杂牌覆盖不足、后期删失均保留，不把低使用直接叫弱牌。

全部交付：

- [威胁机会](Threat_Opportunity_Analysis.md)
- [牌组效率](Deck_Efficiency_Analysis.md)
- [得分经济](Score_Economy_Analysis.md)
- [156阶段供给](Card_Supply_Review.md)
- [实验结果与复现](Balance_Experiment_Results.md)
- [候选方案（未实施）](Balance_Patch_Candidates.md)
- [机器数据与逐Seed差值](Core_V2_Data.json)
- [156阶段补充数据](Core_V2_Card_Supply.json)
- [循环搜索记录](Core_V2_Loop_Search.json)
- [标准开局循环完整合法路径](Core_V2_Natural_Loop_Witness.json)

测试与账目校验详见实验报告；本轮正式src、参数和V1报告保持不变。下一轮须由策划确定单变量补丁优先级。
`);
console.log('Generated all seven Core Balance V2 reports.');
