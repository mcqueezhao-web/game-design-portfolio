import {readFile,writeFile} from 'node:fs/promises';
const data=JSON.parse(await readFile('docs/Night_1_2_Balance_Data.json','utf8'));
const snow=JSON.parse(await readFile('docs/Night_1_2_Snowball_Data.json','utf8'));
const names={rules:'规则型',growth:'积极成长型',information:'信息优先型'},starters={patrol:'警卫',detective:'警探',survey:'调查警员',recruitment:'便衣警察',logistics:'后勤辅警'};
const n=x=>Number.isFinite(x)?x.toFixed(2):'N/A',pct=x=>Number.isFinite(x)?(100*x).toFixed(1)+'%':'N/A';
const prop=x=>`${pct(x.p)} (${x.k}/${x.n})${x.ci95?'，95% CI '+x.ci95.map(pct).join('–'):''}`;
const dist=x=>`n=${x.n}；均值 ${n(x.mean)}；P10/中位/P90/P95 ${[x.p10,x.median,x.p90,x.p95].map(n).join('/')}；均值95% CI ${x.ci95?.map(n).join('–')??'N/A'}`;
const table=(head,rows)=>'| '+head.join(' | ')+' |\n| '+head.map(()=> '---').join(' | ')+' |\n'+rows.map(r=>'| '+r.join(' | ')+' |').join('\n')+'\n';
let out=`# Night 1–2 Balance Diagnosis / 前期成长数据诊断

日期：2026-10-16。性质：探索性代理实验与代码审计，**测量问题，不修平衡**。

正式玩法修改：**NO**。所有运行时观测与老巡警隔离仅在 artifacts/balance 下的生成副本中。源码、正式配置、初始牌、人数、身份比例、生命和 FIFO 均未改动。

## 1. 当前规则静态审计

依据 src/content/cards.ts、abilities.ts、src/config/rules.ts、src/core/engine.ts、events.ts、queries.ts。5张起始牌各1张，仅开局洗一次；每时段基础抽3张（含夜初），没有额外初始手牌。登场抽牌等会使实际进入行动阶段的手牌超过3张。当前五夜各6时段，观察窗口只到第二夜结算。

| 初始牌 | 合法条件 | 作用类别 |
| --- | --- | --- |
| 警卫 | 已知、在场、未受保护；不能重复保护 | 处理/夜末得分，立即阻止此目标被招募 |
| 警探 | 在场且身份未知；受保护也可查验 | 信息 |
| 调查警员 | 在场且存在另一名四邻人物；选择一对四邻人物，不选空格 | 信息；重复标记可能合法但没有新信息 |
| 便衣警察 | 已知、在场、未受保护；已知威胁在程序上也可选 | 初始唯一直接招募/构筑增长入口；安全成功，威胁失败扣分伤血 |
| 后勤辅警 | 行动阶段可打出；即使没有牌可抽也可能程序合法 | 抽2、提高牌序周转；不是直接招募 |

遗言禁止出手牌时以上均不能出。没有额外行动点。新招募人物可能增加招募入口，不能把“初始唯一入口”误写成整局唯一入口。

### 老巡警：精确顺序

- 响应 inspect 事件，无论查出 Safe 或 Threat。必须是成功查验；已知人物不能重复普通查验。
- 可由棋盘持续人物或玩家站场的老巡警产生；执行时要求来源仍在有效区域。基础/R1/R2随机驱逐上限1/2/3名。
- 候选：当前棋盘 present && known && !protected；包括已知威胁，可能包括自己。
- shuffle 对整个候选集合做 Fisher–Yates，再取前 count 名；不是只在刚查验的目标上投币。k个候选消费 max(k−1,0) 次随机数。
- 查验先揭露，再发事件；触发按棋盘从上到下、从左到右，然后站场顺序加入任务队尾。当前效果的其他任务和已有任务也可能在其前面，不应概括为无条件抢占所有效果。
- 任务队列会在恢复玩家行动前处理；期间可能出现其他效果选择，但不能插入普通招募出牌。刚查出的 Safe 若是唯一合格候选且持续来源有效，会先被驱逐。

### FIFO：获得不等于兑现

成功招募的卡默认追加弃牌队列尾；完整使用链结束后，正在使用的牌才进入弃牌队列。每次抽牌若 draw 为空，先把整个 discard 按现有顺序搬到 draw，再从头抽，绝不重洗。新牌可能被同一时段后续抽牌抽到，延迟可真实为0；也可能跨夜甚至观察结束仍未抽到。

影响时间的因素：招募时的 draw 长度、discard 中的位置、后续额外抽牌、主动弃牌排序、调度/交换/回收、站场减少循环牌数、卡牌移除。信使可把新牌直接送手牌，这是“入手”，不是一次 draw 事件；日志分别记录。

## 2. 指标定义与代理边界

- **时段取样**：每个可操作时段的第一次 playing 状态（登场选择结束后）；另记该时段每次回到 playing 的状态。开场/连续效果中一闪而过的 Safe 不伪装成玩家可操作窗口。
- **Legal Hand Rate**：手牌至少一张通过正式 dispatch(play) 检查；允许无收益出牌。诊断检查用独立克隆，结果不提交、不把隐藏结果给代理。
- **Actionable Hand Rate**：手牌或可发动站场中存在代理认为有意义的动作：新信息、安全招募、已知威胁处理、实际可抽牌、正向站场部署等。它是策略口径，不是客观最优性证明。
- **Growth Opportunity Rate**：当前可直接执行代理接受的招募；规则/信息型只接受已公开安全，成长型可接受有限风险。另报 safeGrowth（明确安全可招募），以免把信息获取等同于即时成长。本轮没有穷举多步“先抽牌再查验再招募”的可达机会。
- **Blocked Growth Window（严格）**：至少一名仍在场已知 Safe，但手牌/可发动站场没有能合法招募其中任意一名的行动。每时段最多计1；“本时段曾阻断”和“时段起始阻断”不能混用。已离场 Safe 另列历史机会损失，不当作仍在场目标。
- **Safe Conversion**：按夜晚＋人物模板去重，曾公开为 Safe 的人物最终成功招募比例。主指标要求处理前已有安全查验事件或招募前已知Safe；排除盲招成功/击杀结算时才揭露的Safe。另保留宽口径总表。观察终点仍在场且缺少离场映射的少量样本标为未分类，不硬塞进主分母。
- **老巡警关闭窗口**：持续执行前，手中/可发动站场本来有可招募的已知Safe，且当次驱逐覆盖全部这类目标。是效果链内的潜在直接窗口代理；后续任务仍可能改变局面，不宣称这些必定会被玩家招募。
- 延迟以跨夜连续时段索引计算，N1R6→N2R1为1。同一时段为0；“使用”是成功消费/部署，“有效贡献”需实际新增标记/查验、成功招募、抽到牌、回收、正分、已知威胁处理或已知安全保护。纯部署不算；抽牌增益要等到实际多抽出牌才算。
- 未抽到/未生效保留 null、截止时段和原因。死亡/移除属于竞争终止，第二夜截止属于行政删失；**只报告已观察样本的条件均值，不将其冒充全部新牌的无条件平均等待时间**。
- “无法恢复成长”无法从两夜证明永久性；仅报告首次阻断后截至第二夜仍未成功招募的比例。

### 三种简化策略

共同：只读公开身份、公开标记数字、牌面和合法集合；并列按ID确定，策略不消费游戏RNG。不做全局约束求解。无主动提前结束夜晚，每夜走满6时段；剩余手牌按现有手牌顺序弃置，夜末再弃站场。保护只在第6时段对已知Safe考虑；不刻意误杀/招募已知Threat。可选登场驱逐跳过，跨区交换按现有顺序，不针对牌序求最优。

- 规则型：已知安全招募 > 查验 > 抽牌 > 标记；拒绝未知招募。
- 成长型：同样优先招募，但生命至少2且本时段尚未尝试未知招募时，允许本地公开线索启发式风险≤0.35的未知目标。该风险值不是校准概率；初始便衣不能选未知，因此风险来自后续人物招募牌。
- 信息型：查验 > 新标记 > 安全招募 > 抽牌，拒绝未知招募。
- 不使用复杂身份交换、调度优化、主动精简组合，不主动部署持续干扰卡；这些是策略覆盖限制，不是卡牌无法使用。每牌每时段最多4次、每时段80指令后结束、每局4000指令截断；命中情况见质量检查。强制多步效果由合法选项收尾。

## 3. 数据来源、复现与质量控制

在 LightIdentity_WebDemo 目录运行：先 npm run build，再 node scripts/diagnose-balance.mjs 1000 1，再 node scripts/balance/snowball.mjs 1000，最后 node scripts/balance/report.mjs。已有原始日志可用 node scripts/balance/aggregate.mjs 重新汇总。

输出：docs/Night_1_2_Balance_Data.json（可审计汇总）；artifacts/balance/runs.jsonl.gz（本地完整压缩日志，不进Git）。每行是一局，包括初始序列化状态、初始hash、Seed/策略/组别、每时段手牌合法性及理由、六类动作目标数、公开棋盘统计、行动状态、事件源、牌库/弃牌/站场、逐卡招募与兑现时间。

插桩源引擎 SHA256：${data.engineHash}。生成副本使用精确锚点校验，源结构改变会拒绝继续。三策略×20种子逐指令与正式引擎深比较相等；另测隔离组当次RNG保留、公开信息决策不读隐藏值、删失统计和同回合FIFO抽取。

本轮完整 npm test：247项通过，0失败（原有241项＋6项诊断验证）。

本工具尚未接入浏览器真人遥测。原始诊断JSON来自模拟器，不把它称作真实玩家数据。

## 4. 样本量与统计口径

每策略 ${data.count} 个种子（${data.seedStart}–${data.seedStart+data.count-1}），各跑正式A与隔离B，共 ${data.count*6} 次模拟。C组复用A的自然生成样本，并非额外独立实验。三策略使用相同种子，不能把不同策略视为独立随机样本叠加扩大显著性。

Run比例使用Wilson 95%区间；均值与配对差用种子为单位的近似正态95%区间。时段聚合比例给描述值，另给每Run时段比例的均值区间，避免把同局时段当独立试验。连续种子属于可复现实验样本，区间只描述该代理下种子差异，不覆盖真人策略不确定性。

`;
for(const night of [1,2]){
 out+=`## ${night+4}. Night ${night} 正式组结果\n\n`;
 out+=table(['策略','到达/完成局数','本夜至少成功招募一次','首次招募时段（已成功条件下）','本夜/累计成功招募张数均值','夜初/夜末持有人物牌均值'],Object.entries(data.strategies).map(([id,g])=>{const a=g.A.byNight[night];return [names[id],a.reached+'/'+a.completed,prop(a.recruitRate),`${n(a.firstRecruit.mean)}（中位${n(a.firstRecruit.median)}，P90 ${n(a.firstRecruit.p90)}）`,n(a.recruited.mean)+' / '+n(a.cumulativeRecruited.mean),n(a.startHeld.mean)+' / '+n(a.endHeld.mean)];}));
 out+='\n第二夜数据以实际到达第二夜的局为分母，已完成与提前死亡分开；夜末持有数是在本夜结算或死亡时的存量。累计成功招募次数与仍持有张数不同，详情见JSON。\n\n';
}
out+='## 7–9. Legal / Actionable / Growth Opportunity\n\n';
out+=table(['策略','观察时段','Legal：起始 / 时段曾有','Actionable：起始 / 时段曾有','Growth：起始 / 时段曾有','已知安全Growth：起始'],Object.entries(data.strategies).map(([id,{A:a}])=>[names[id],a.periods,...['legal','actionable','growth'].map(k=>pct(a.metrics[k].startPooled)+' / '+pct(a.metrics[k].anyPooled)),pct(a.metrics.safeGrowth.startPooled)]));
for(const [id,{A:a}]of Object.entries(data.strategies)){out+=`\n${names[id]}，每Run起始状态比例分布（均值CI按Run聚类）：\n\n`;for(const k of ['legal','actionable','growth'])out+=`- ${k}：${dist(a.metrics[k].perRun)}\n`;}
out+='\n## 10. Safe Conversion Rate\n\n';
out+=table(['策略','成功招募 / 曾公开Safe','转换率','未转化的最终去向'],Object.entries(data.strategies).map(([id,{A:a}])=>[names[id],a.priorSafeConversion.recruited+'/'+a.priorSafeConversion.safe,pct(a.priorSafeConversion.recruited/a.priorSafeConversion.safe),JSON.stringify(a.priorSafeConversion.reasons)+'；未分类 '+a.priorSafeConversion.unclassified]));
out+='\n这是处理前已公开Safe的人物/夜晚转换比例，未对人物之间的相关性套用独立二项置信区间。包含结算才揭露的宽口径保留在JSON.safeConversion，主表为priorSafeConversion。离场原因是实际结果，不推断玩家主观放弃原因。\n\n## 11. Blocked Growth Window：Q1\n\n';
out+=table(['策略','本时段曾出现阻断 / 可操作时段','每Run阻断时段分布','原因计数（可重叠）'],Object.entries(data.strategies).map(([id,{A:a}])=>[names[id],`${a.blockedPeriods}/${a.periods} (${pct(a.blockedPeriods/a.periods)})`,dist(a.blockedPerRun),JSON.stringify(a.blockedReasons)]));
out+='\nnoRecruitCard=手中/站场没有直接招募牌；protected=目标保护；playBlocked=遗言禁止出手牌；otherLegality=身份/范围/次数等其他限制。oldPatrolDeparture是本时段老巡警移走Safe；departedSafeHistory是决策时还能看到已离场Safe记录，两者为单独的历史机会损失口径，不能加到严格阻断总数上。多个原因可以同一时段共存。\n\n## 12. 老巡警 A/B 与自然观察 C：Q2\n\n';
out+='A/B从同一份未结算登场的初始状态深复制（因此包含相同棋盘、身份、牌序、随机状态），B仍计算原候选shuffle再不执行驱逐，其他效果未关闭。首次对应触发不会因跳过随机数分叉；之后对象数量、选择、死亡、回归和抽牌路径不同，仍会改变后续RNG消费。**不是全程同步随机流，也不能把N2差异全部归为单个即时驱逐的净效应**。\n\n';
for(const [id,g]of Object.entries(data.strategies)){
 out+=`### ${names[id]}\n\n`;
 out+=table(['指标','正式A','隔离B'],[
 ['N1成功招募率',prop(g.A.byNight[1].recruitRate),prop(g.B.byNight[1].recruitRate)],
 ['首次成功招募时段',n(g.A.byNight[1].firstRecruit.mean),n(g.B.byNight[1].firstRecruit.mean)],
 ['老巡警触发/Run（B为执行机会）',n(g.A.oldTriggers.mean),n(g.B.oldTriggers.mean)],
 ['老巡警驱逐已知Safe/Run',n(g.A.oldSafe.mean),n(g.B.oldSafe.mean)],
 ['当次关闭潜在直接招募窗口/Run',n(g.A.closedWindows.mean),n(g.B.closedWindows.mean)],
 ['N1末持有人物牌',n(g.A.byNight[1].endHeld.mean),n(g.B.byNight[1].endHeld.mean)],
 ['N2末持有人物牌（到达N2）',n(g.A.byNight[2].endHeld.mean),n(g.B.byNight[2].endHeld.mean)],
 ['观察终点生命',n(g.A.health.mean),n(g.B.health.mean)],
 ['累计已结算分',n(g.A.settledScore.mean),n(g.B.settledScore.mean)],
 ['死亡时未结算即时分均值（其余为0）',n(g.A.unsettledScore.mean),n(g.B.unsettledScore.mean)],
 ['前两夜死亡率',prop(g.A.failed),prop(g.B.failed)],
 ['至N2从未招募',prop(g.A.noRecruitByN2),prop(g.B.noRecruitByN2)],
 ['首次阻断后未恢复成长（截至观察终点）',prop(g.A.noRecoveryByHorizon),prop(g.B.noRecoveryByHorizon)]]);
 out+=`\n配对N1成功率差 B−A：${dist(g.paired.n1RateDelta)}（比例单位，乘100为百分点）。N1持牌差：${dist(g.paired.n1HeldDelta)}。N2持牌差仅双方均到达N2：${dist(g.paired.n2HeldDelta)}。初始hash全部一致：${g.paired.identicalInitial}；终点RNG不同 ${g.paired.rngDiverged}/${g.paired.n}。\n\n`;
 out+=table(['自然C组：N1是否生成老巡警','样本','N1招募率','首次招募时段均值','N2末持牌','终点生命','累计结算分','两夜死亡率'],Object.entries(g.C).map(([k,a])=>[k,a.n,prop(a.byNight[1].recruitRate),n(a.byNight[1].firstRecruit.mean),n(a.byNight[2].endHeld.mean),n(a.health.mean),n(a.settledScore.mean),prop(a.failed)]));
}
out+='\nC是相关性：其他人物构成、登场事件和后续局面都不匹配。不可把present/absent差值当老巡警因果效应。\n\n## 13. FIFO兑现延迟：Q3\n\n';
out+=table(['策略(A)','招募→首次抽到：已观察分布','未抽到 / 总招募','招募→首次有效贡献：已观察分布','未生效 / 总招募'],Object.entries(data.strategies).map(([id,{A:a}])=>[names[id],dist(a.fifo.draw.observed),`${a.fifo.draw.censored}/${a.fifo.draw.total}`,dist(a.fifo.effective.observed),`${a.fifo.effective.censored}/${a.fifo.effective.total}`]));
for(const [id,{A:a}]of Object.entries(data.strategies)){
 out+=`\n${names[id]}删失/竞争终止：抽到 ${JSON.stringify(a.fifo.draw.censorReasons)}；有效贡献 ${JSON.stringify(a.fifo.effective.censorReasons)}。\n\n`;
 out+=table([names[id]+'首次招募时段','样本','N1抽到','N1生效','截至N2生效'],a.fifo.firstRecruitUse.map(x=>[x.round,x.n,pct(x.drawN1.p),pct(x.effectiveN1.p),pct(x.effectiveByN2.p)]));
}
out+='\n同一时段生效不代表毫无等待：本指标不计玩家点击数或秒数。晚招募样本留给N1兑现的时间更短，不能把这张表解释成“晚招募本身导致差牌”。没有抽到的新牌仍保留在分母；因代理未覆盖其技能而没生效也不能推断卡牌本身无效。\n\n## 14. 首次招募成功/失败后的 Snowball\n\n';
for(const [id,{A:a}]of Object.entries(data.strategies))out+=table([names[id]+'首次尝试结果','样本','随后至少再次成功','下次成功延迟均值','N1/N2末持牌','终点生命/结算分','死亡率'],Object.entries(a.snowball).map(([k,b])=>[k,b.n,prop(b.laterSuccess),n(b.delay.mean),n(b.n1Growth.mean)+' / '+n(b.n2Growth.mean),n(b.health.mean)+' / '+n(b.score.mean),prop(b.failed)]));
out+='\n无首次招募尝试者不进入此表。规则型/信息型若没有失败样本则为N/A，不制造对照。本次三种自然代理均没有首次失败样本：便衣只能选择已知人物，代理拒绝已知威胁；成长型也必须先成功招募才拿得到未知招募技能。后续失败不能冒充首次失败。自然组无法回答此因果问题，因此另做下述受控决策实验。下次成功延迟只对观察到再次成功者计算，其他仍属未恢复/删失。这里的得分是两夜观察终点累计已结算分，不是完整五夜最终分。\n\n### 首次错误招募的受控分支\n\n';
out+=`受控首招募实验（独立于A/B）：先用信息型策略筛选 ${snow.screened} 个自然Seed，只取第一次招募同时存在已知Safe与已知Threat合法目标的 ${snow.eligible} 个状态；其中N1 ${snow.eligibleByNight[1]}、N2 ${snow.eligibleByNight[2]}。从完全相同状态分别执行招募Safe / 招募Threat（明确模拟一次错误操作），之后双方均用规则型策略。没有修改身份、生命、牌序或牌文。原始分支保留于 artifacts/balance/snowball.jsonl.gz。\n\n`;
out+=table(['受控首招募结果','样本','之后成功招募','下一次成功延迟','N1末持牌（条件n）','N2末持牌','生命','累计结算分','死亡率'],Object.entries(snow.groups).map(([k,b])=>[k,b.n,prop(b.subsequentSuccess),dist(b.delay),`${n(b.n1Held.mean)} (n=${b.n1Held.n})`,n(b.n2Held.mean),n(b.health.mean),n(b.score.mean),prop(b.failed)]));
out+=`\n失败−成功的配对差：N2持牌 ${dist(snow.paired.n2Held)}；生命 ${dist(snow.paired.health)}；累计结算分 ${dist(snow.paired.settledScore)}。这是“已同时知道Safe/Threat却选择错误目标”的局部受控结果，不能外推所有失败或复杂玩家策略。多数分支能恢复招募，不等于证明不存在Snowball；此筛选本就要求存在可供下一次招募的已知Safe。\n\n`;
out+='## 15. 起始牌使用情况\n\n';
for(const [id,{A:a}]of Object.entries(data.strategies))out+=table([names[id]+'起始牌','抽到','实际使用','抽到后曾用比例','首次可行动检查时无法使用','平均合法目标数','不能使用原因'],Object.entries(a.starter).map(([k,b])=>[starters[k],b.draws,b.uses,pct(b.usedDraws/b.draws),b.unable,n(b.targetSum/b.assessed),JSON.stringify(b.reasons)]));
out+='\n抽到按真实draw事件及初始正常抽牌计数；回收/交换入手不伪装成draw。使用按实际消费/部署计数，重复回收可能使使用次数超过抽牌次数，因此比例用“该次抽到后至少用过一次”的票据计算。无法使用在抽到后的首次playing状态检查；若此前被自动弃掉/游戏结束则记noActionWindow，不代表目标规则错误。无目标抽牌/站场部署的目标数是0，不把整张棋盘误算成目标。程序合法不代表推进局势。\n\n## 16. 异常Seed与重现\n\n';
for(const [id,{A:a,B:b}]of Object.entries(data.strategies))out+=`- ${names[id]} A：${JSON.stringify(a.anomalies)}；4000指令截断A/B ${a.truncations.length}/${b.truncations.length}，80指令护栏命中 ${a.capHits}/${b.capHits}。\n`;
out+='\n复现单种子：node scripts/diagnose-balance.mjs 1 SEED（仍会跑三策略两组，覆盖当前输出；请先保留原结果）。日志中的initial和initialHash结合相同策略及工具版本，可用于复现同一局。\n\n## 17. 有数据支持的结论\n\n';
for(const [id,g]of Object.entries(data.strategies)){
 const a=g.A;out+=`- ${names[id]}：Q1严格阻断 ${a.blockedPeriods}/${a.periods} 时段（${pct(a.blockedPeriods/a.periods)}），每局均值 ${n(a.blockedPerRun.mean)}；Q2老巡警每局移走已知Safe ${n(a.oldSafe.mean)}、关闭潜在直接窗口 ${n(a.closedWindows.mean)}；Q3已观察到的首次抽到/有效贡献平均延迟 ${n(a.fifo.draw.observed.mean)}/${n(a.fifo.effective.observed.mean)} 时段，未观察到 ${a.fifo.draw.censored}/${a.fifo.effective.censored} 张。\n`;
}
out+='\n这些是明确代理与观察窗口下的测量，不是对卡牌强弱的最终裁定。原始逐时段记录可区分信息阶段、手牌缺入口、效果链内丢目标和FIFO等待。\n\n## 18. 尚属假设与下一步数据缺口\n\n- 无法仅凭两夜判断“永远无法恢复成长”；需要更长观察或真人策略重放。\n- 复杂交换/精简/调度组合、玩家从数字线索演绎身份的能力未覆盖，因此不能把代理无动作当作游戏无解。\n- Snowball表是条件相关性，自然组没有首次失败；受控分支只覆盖同时有Safe/Threat候选的局部状态，仍需要更广泛真人记录。\n- FIFO未兑现样本包含死亡、移除和观察期截止；无条件平均等待时间没有被识别，不能拿条件均值代替。\n- 未接入真人遥测。后续真人日志至少需要同样的状态快照、命令与事件时间戳、公开信息边界，以及玩家是否主动放弃机会。\n- 不给出多抽牌、削弱老巡警、换起始牌、加生命或修改FIFO的结论。\n\n## 19. 按设计维度分类\n\n| 维度 | 当前证据与边界 |\n| --- | --- |\n| Power | 起始牌程序合法率与实际使用差异可测；不等于单卡数值弱 |\n| Consistency | 不同seed首招募时间、无成长比例与区间体现稳定性；仍受代理策略影响 |\n| Synergy | 初始查验→便衣依赖多环节；新增招募/抽牌/站场的协同记录可查，尚未穷举组合 |\n| Information | 已知Safe与可招募集合分离；重复标记合法却无新增信息，不能只看出牌率 |\n| Opportunity Cost | 保护会占用安全目标招募机会，代理第6时段才保护；非最优策略证明 |\n| Snowball | 首次失败后指标有观察分组，样本选择与生存偏差限制因果解释 |\n| Bottleneck | 分别测到入口卡缺失、目标离场、链内驱逐与FIFO兑现等待，不合并成单一“成长慢” |\n';
await writeFile('docs/Night_1_2_Balance_Diagnosis.md',out);
console.log('Wrote docs/Night_1_2_Balance_Diagnosis.md');
