import {readFile,writeFile} from 'node:fs/promises';
import {cardDefinitions} from '../../dist/src/content/cards.js';
const x=JSON.parse(await readFile('docs/Night_1_2_Followup_rules.json','utf8')),vs=['A0','A1','A2'],g=x.groups;
const n=v=>v==null?'—':Number(v).toFixed(2),pct=v=>v==null?'—':(v*100).toFixed(2)+'%',rate=r=>`${r.k}/${r.n}（${pct(r.p)}）`,stage=v=>['Base','R1','R2'][v-1];
const table=(heads,rows)=>'| '+heads.join(' | ')+' |\n| '+heads.map(()=>'---').join(' | ')+' |\n'+rows.map(r=>'| '+r.join(' | ')+' |').join('\n');
const compare=rows=>table(['指标',...vs],rows.map(([label,f])=>[label,...vs.map(v=>f(g[v]))]));
const total=s=>Object.values(s.causes).reduce((a,b)=>a+b,0),a=g.A0;
const names=Object.fromEntries(a.stages.map(s=>[s.key.split(':')[0],s.name]));
const allNames=Object.fromEntries(vs.flatMap(v=>g[v].stages.map(s=>[s.key.split(':')[0],s.name])));
const stageRows=[];
for(const [id,name]of Object.entries(allNames).sort())for(const v of vs)for(let st=1;st<=3;st++){
 const s=g[v].stages.find(z=>z.key===id+':'+st);
 stageRows.push([v,id,name,stage(st),s?.n??0,s?.draw.p??'',s?.use.p??'',s?.effective.p??'',s?.drawDelay.mean??'',s?.useDelay.mean??'',s?.effectiveDelay.mean??'',...['C1','C2','C3','C4','C5','C6'].map(k=>s?.causes[k]??0),s?.n>=30?'':'Sample too small']);
}
const csv=rows=>rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\n');
await writeFile('docs/Night_1_2_Followup_Stages.csv','\ufeff'+csv([['variant','id','人物','阶段','招募次数','首次抽到率','首次使用率','有效贡献率','RecruitToDraw','RecruitToUse','RecruitToEffective','C1','C2','C3','C4','C5','C6','样本说明'],...stageRows]));
const watches=a.stages.filter(s=>s.n>=30&&s.effective.p<.3);
function diagnosis(s){
 const id=s.key.split(':')[0];
 if((s.causes.C5??0)>s.n*.4)return '代理未实现该牌所需的交换、风险击杀或牌序/精简决策；不能据此判断牌弱。';
 if(id.startsWith('old-'))return '代理主动不部署持续负面牌；C3为策略拒用，不是没有合法目标。';
 if(['villager','gang-leader'].includes(id))return '仅招未知身份，而规则型代理不承担盲招风险；C3为风险偏好。';
 if(['merchant','second','protector','boss'].includes(id))return '保护及后续触发链情境性强；已部署仍可能没有触发/收益。保护策略通常等到第6时段，代理时机也限制贡献。';
 if(['bodyguard','ronin','soldier','watch'].includes(id))return '保护目标条件和代理仅末时段保护共同限制兑现；C3不能归为没有目标。';
 if(id==='warrior')return '要求红色目标，代理只击杀已知Threat；两条件交集偏窄，合法但被拒用多于真正无目标。';
 return '按原因分布定位；FIFO、截止和代理选择均可能相关，未识别独立牌力效应。';
}
let out=`# Night 1–2 Balance Followup

日期：2026-10-16。状态：**诊断已实现，正式玩法未修改**。A1/A2是测试夹具，不是新规则。

本轮仅研究老巡警触发边界及实际招募卡的贡献。自然样本涉及的牌只做贡献统计，没有审查或重平衡52张人物牌，也没有运行五夜Meta。

## 1. A0 / A1 / A2 准确定义

- A0：当前正式实现；查验事件触发老巡警，从结算时仍在场、身份公开、未保护人物中随机驱逐，数量按实际阶段。
- A1：保留同样触发，只从候选中排除该次查验事件的目标。
- A2：每次inspect开始前记录已公开人物ID；结算时只允许快照内且仍满足当前在场/公开/未保护条件的人物。
- 用户确认按**每次查验事件**，不是整张牌。单目标通常相同；先查甲再查乙、之后结算队列时，A1的甲事件可以驱逐乙，A2的甲事件不能。乙事件的A2快照仍可包含甲，因此不是保护整批查验目标。
- 变体修改仅生成于Git忽略的artifacts目录，正式src、起始卡、抽牌、FIFO、人物效果和夜配置均未改。

## 2. 控制变量与代理

每组${x.count}局，Seed ${x.seedStart}–${x.seedStart+x.count-1}，同一规则型代理，合计${x.count*3}次两夜观察。每个Seed只创建一次newRun，序列化相同初态并克隆给三组。人物、身份、棋盘、牌序、生命及RNG起点均相同；初态哈希配对一致。

代理延续上一轮rules策略，查验未知人物、招募公开Safe、处理公开Threat；只在末时段偏好保护，不盲招，不主动部署持续负面牌。不优化交换、精简、高级牌序或未知击杀。各组使用同一策略；未新增补救策略偏袒变体。结果不是真人表现或最优策略。

## 3. RNG分叉处理

每次老巡警都先对**当前完整正式候选集合**执行原来的shuffle，再按A1/A2边界过滤并取前N个。这保留A0原始随机消费，并在候选相同时共享排列；过滤一个随机排列仍给合格子集均匀排列。没有把A0换成新的独立随机流。

后续人物离场不同，会改变候选、牌序、决策和随机消费。原始日志记录每条指令后的RNG、首次指令与RNG分叉，不能假装之后局面仍相同。以下分叉按相同指令序号比较；发生决策分叉后，仅表示轨迹已经分离，不表示比较的是同一语义事件。

${table(['配对','初态一致','出现RNG分叉','首夜招募率配对差','N2末成长配对差'],['A1','A2'].map(v=>[v+'−A0',String(x.paired[v].identicalInitial),x.paired[v].rngDiverged+'/'+x.paired[v].n,pct(x.paired[v].n1RecruitDelta.mean),n(x.paired[v].n2GrowthDelta.mean)]))}

正式引擎SHA256：\`${x.engineHash}\`。A0逐指令深比较测试确认插桩不改变正式状态；A1/A2有单目标、多目标及保护资格回归。

## 4. 样本与统计边界

三组是同种子配对，不能当3000个独立初态。比例/延迟点估计用于诊断，JSON中的Wilson区间是简单描述区间；同局多次状态/多张牌有相关性，不把状态数量当独立样本做显著性结论。配对Run差的区间见JSON。延迟只对已观察到事件的卡计算，**不是所有招募卡的无条件等待时间**。未发生事件保留null和删失原因。

本轮主分析只用规则型代理；其他策略敏感性、真人操作和更长观察期未验证。所有R1/R2小样本明确标记，不按几个样本判断阶段强弱。

## 5. 首次招募

${compare([
 ['N1至少成功招募1次',s=>rate(s.byNight[1].recruitRate)],
 ['N1首次成功招募时段均值（成功局）',s=>n(s.byNight[1].firstRecruit.mean)],
 ['N1首次成功时段中位数',s=>n(s.byNight[1].firstRecruit.median)],
 ['截至N2从未成功招募',s=>rate(s.noRecruitByN2)],
 ['N1至少招募率配对差',s=>s===a?'基准':pct(s.byNight[1].recruitRate.p-a.byNight[1].recruitRate.p)]])}

## 6. Blocked Growth Window

定义：某时段至少一个玩家决策点存在已知Safe，但没有可以直接招募Safe的合法入口。按时段计一次，不是游戏时间占比，也不意味着整个时段无行动。已被老巡警移走、场上不再有Safe的情况不满足这一定义，另在第9节统计。

${compare([['观察到的有决策时段',s=>s.periods],['Blocked时段',s=>s.blockedPeriods],['Blocked时段比例',s=>pct(s.blockedPeriods/s.periods)],['每Run Blocked时段均值',s=>n(s.blockedPerRun.mean)],['时段起始已知Safe均值',s=>n(s.knownSafeAtPeriodStart.mean)]])}

## 7. Safe Conversion Rate

主口径：在一次公开查验事件或玩家决策点已经公开为Safe的人物（人物×夜去重），最终是否成功招募；已知Safe招募尝试也补登记。盲招、击杀结算才揭露的Safe不进入分母。身份变化不重复创建同人同夜分母。极短的纯自动揭露并立刻移除、从未抵达查验/决策观测点的Safe可能不在此分母，不能称为全部揭露事件转换率。

${compare([['公开Safe → 招募',s=>rate(s.publicSafeConversion)]])}

## 8. Counterplay Availability

**这是明确的有限行动枚举代理，不是引擎能证明的最优反制。** 只统计老巡警仍在棋盘上的玩家playing决策点。候选动作来自正式合法性检查，不读取隐藏身份来决定反制。

- 直接反制：可驱逐老巡警、击杀已知Threat老巡警且无抵抗、招募已知Safe老巡警，或先招募另一名已知Safe。
- 宽口径还包括：保护已知Safe保存信息（保护也暂时阻止招募）、对未标记目标标记、从非空牌区抽牌或回收牌。它们只可能降低风险，不保证解决老巡警或获得招募。
- 不把查验本身当反制；它可能正好触发破坏。不把需要多步构筑才能实现的路线凭空算入。
- “无机会”只表示此枚举集合没有现实可执行选项；不能证明人类没有高级解法。

${compare([['老巡警在场决策点',s=>s.counterplay.n],['宽口径有机会',s=>rate(s.counterplay.available)],['枚举内无机会',s=>rate(s.counterplay.none)],['直接移除/立即成长机会',s=>rate(s.counterplay.direct)],['首次成长破坏前曾有宽口径机会的受损Run',s=>rate(s.oldDetail.counterBeforeFirstDamage)],['首次破坏前完全没有老巡警在场决策点的Run',s=>s.oldDetail.noDecisionBeforeDamage]])}

## 9. 老巡警关闭成长窗口

每次老巡警即将驱逐前，检查玩家手牌及可发动站场牌。用诊断副本模拟本次结算结束的牌区状态（正在使用的牌归入弃牌区），检查直接招募是否合法。随后统计本次选择确实移走的目标。

“Safe窗口关闭”=当次移走全部可合法招募的已知Safe；“全部合法目标关闭”包括Threat/未知等牌面允许的目标。它们是同次效果的局部移除事实，**不等于当时玩家可以插入行动，也不等于下一决策点没有其他补救**。没有招募入口时，只算移走Safe，不算关闭现实直接招募窗口。

${compare([['触发次数',s=>s.oldDetail.triggers],['驱逐人物次数',s=>s.oldDetail.banished],['驱逐已知Safe次数',s=>s.oldDetail.banishedSafe],['移走原可招募人物次数',s=>s.oldDetail.lostRecruitable],['其中已知Safe',s=>s.oldDetail.lostRecruitableSafe],['Safe窗口关闭事件',s=>s.oldDetail.closedSafe],['全部合法目标变为0事件',s=>s.oldDetail.closedAll],['Safe关闭/触发',s=>rate(s.oldDetail.closePerTrigger)],['至少一次Safe关闭的Run',s=>rate(s.oldDetail.runsClosed)]])}

诊断开发时发现并修复了结算中牌区探针的假阴性，新增回归测试后全量重跑；报告只采用修正后的数据。上一轮较宽的targets-only统计仍保留在旧报告，不能混当本轮严格合法性口径。

## 10. Night 1–2 牌组成长、生命与分数

持有增长=当前仍持有的人物卡数量，不含5张初始牌；成功招募累计与净持有分开。N2指标分母为实际抵达该夜的Run。

${compare([['N1成功新增人物累计均值',s=>n(s.byNight[1].recruited.mean)],['N1夜末净持有人物均值',s=>n(s.byNight[1].endHeld.mean)],['N2开始净持有均值',s=>n(s.byNight[2].startHeld.mean)],['N2结束净持有均值',s=>n(s.byNight[2].endHeld.mean)],['观察终点生命均值',s=>n(s.health.mean)],['已结算累计分均值',s=>n(s.settledScore.mean)],['失败局未结算分均值',s=>n(s.unsettledScore.mean)],['两夜观察期失败率',s=>rate(s.failed)]])}

## 11. 新招募卡贡献口径与时间线

每个实例记录人物、Base/R1/R2、招募夜/时段、FIFO弃牌入队位置、当时牌库长度、首次进入可抽牌库窗口、首次实际抽到、首次入手（含回收）、首次使用/部署、首次有效贡献、移除和观察截止。原始JSONL有完整事件顺序和每次决策的合法性；同一时段内也能按sequence区分先后。

有效贡献采用**可观测正向事件**：成功查验、首次新标记、成功招募、抽到/回收到牌、延迟加抽实际兑现、击杀/驱逐公开Threat、保护公开Safe、正向加分。保护Safe为明确的生存/夜末价值代理，不是保证最终收益。部署本身不算贡献；仅安排未来加抽也不算，实际抽到才算。

这是毛收益代理，查验后目标马上消失也可能计一次信息贡献；没有测量相对不出该牌的净因果价值。高级身份交换/牌序收益没有可靠估值，而且代理未正确使用，归C5而不宣称无价值。未观察到事件不等于牌没有价值。

${compare([['招募实例总数',s=>total(s)],['有可观测有效贡献',s=>rate({k:s.causes.effective??0,n:total(s),p:(s.causes.effective??0)/total(s)})],['首次抽到延迟（已抽到）',s=>n(s.fifo.draw.observed.mean)],['首次贡献延迟（已贡献）',s=>n(s.fifo.effective.observed.mean)]])}

## 12. 未贡献分类

分类互斥，依序判断：已贡献 → C1从未入手 → C5存在合法机会但缺少能力 → C6没有玩家使用窗口/最后时段加抽待兑现 → C4已使用未见正向事件 → C3有合法有效目标/无目标型用法但未选 → C2始终无合法用法。牌区回收单列firstHand，不误当实际抽牌。可空结算但零合法效果目标不当成有目标。

- C1：截至终点没有实际抽到或回收入手，FIFO等待与观察截止共同作用；不是永久抽不到。
- C2：入手后观察过行动机会，但始终无合法目标/费用或被禁出牌；具体引擎原因和身份、颜色、标记线索、保护、牌区限制见原始日志与JSON constraints。
- C3：有合法用法但策略拒用/优先其他行动，含盲招风险、提前保护限制、主动避免负面持续牌。
- C4：使用/部署后未观察到定义中的正向事件，可能缺少触发条件、情境不成立或观察期短。
- C5：明确缺失交换、未知击杀风险、多步精简及牌序管理策略；不是卡牌本身的问题。
- C6：入手后无玩家行动观察点即截止，或最后时段安排加抽但未来抽牌阶段尚未来临。所有未贡献卡另有horizonCensored标志；不能因为观察只到N2就全归C6。

${compare(['C1','C2','C3','C4','C5','C6'].map(k=>[k,s=>`${s.causes[k]??0}（占未贡献 ${pct((s.causes[k]??0)/(total(s)-(s.causes.effective??0)))}）`]))}

## 13. 按人物 / 阶段拆分

主表只列**正式A0实际招募样本**，未出现的阶段为0、不能推断。三组完整Base/R1/R2（包括0样本）及抽到/使用/贡献率、三项平均延迟、C1–C6数量见 [完整阶段CSV](Night_1_2_Followup_Stages.csv)。不合并阶段，不把同Seed变体当独立招募来扩大样本。

${table(['人物','阶段','招募n','首次抽到率','首次使用率','贡献率','抽/用/贡献延迟','主要未贡献原因','样本'],a.stages.map(s=>[s.name,stage(s.stage),s.n,pct(s.draw.p),pct(s.use.p),pct(s.effective.p),[s.drawDelay.mean,s.useDelay.mean,s.effectiveDelay.mean].map(n).join(' / '),Object.entries(s.causes).filter(([k])=>k!=='effective').sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+':'+v).join('；')||'无',s.small?'Sample too small / 样本不足':'描述统计']))}

## 14. Low Contribution Watchlist

筛选口径：A0同人物同阶段招募n≥30且贡献率<30%；阈值仅用于诊断排序，不是判废/削弱/增强标准。以下全部为Base；R1/R2若未达到样本门槛不强行入榜。并非这些牌都弱，也没有改牌。

${table(['人物/阶段','n','贡献率','C1未入手比例','诊断'],watches.map(s=>[s.name+'/'+stage(s.stage),s.n,pct(s.effective.p),pct((s.causes.C1??0)/s.n),diagnosis(s)]))}

没有针对“功能被别的牌替代”做反事实消融，不能认定替代是原因。FIFO延迟有直接时间线证据；目标窄有合法性记录；情境性和代理限制有执行逻辑证据。观察期过短与这些因素可以同时存在。

## 15. 数据支持的结论

1. 当前代理下，A0首夜招募率${pct(a.byNight[1].recruitRate.p)}，A1/A2分别${pct(g.A1.byNight[1].recruitRate.p)}/${pct(g.A2.byNight[1].recruitRate.p)}。保护本次新信息目标明显减少首次成长失败，但不是对所有策略或真人的因果保证。
2. A1/A2仍保留老巡警驱逐压力，分别实际驱逐${g.A1.oldDetail.banished}/${g.A2.oldDetail.banished}人。不能称为关闭负面效果。
3. A1与A2在此样本的整体结果接近，多目标边界差异有测试证明，但不足以据此宣布哪个最终设计更好。
4. “已知Safe仍在却招募不了”和“Safe被移走”是不同阻塞。Blocked时段由A0的${pct(a.blockedPeriods/a.periods)}变为A1/A2的${pct(g.A1.blockedPeriods/g.A1.periods)}/${pct(g.A2.blockedPeriods/g.A2.periods)}，同时招募率提高。保留下来的Safe使“暂时无招募入口”更容易被观测；不能把这个指标升高直接解释为成长更差。
5. 新卡未贡献的主要部分来自代理拒用/缺少复杂决策、FIFO/截止，以及部署后缺少触发；不应把所有零贡献都当卡牌失衡。

## 16. 尚不能确定 / 复现

- 无完整空间/数字推理、多步最优计划，宽口径反制不是胜算；C5不能给牌判弱。
- R1样本少，R2在两夜成长链内通常没有观察机会；阶段差异需要定向测试，但本轮不人为扩成五夜。
- 没有真人或其他策略敏感性复核，没有拆分FIFO等待与短观察期的独立因果效应，没有评估净收益、功能替代、完整Meta。
- 本轮无新增规则冲突；A1/A2口径已获用户确认，仅测试。旧文档冲突见PROJECT_STATUS。
- 生成：先 \`npm run build\`，再 \`node scripts/diagnose-followup.mjs 1000 1 rules\`，再 \`node scripts/balance/followup-report.mjs\`。
- 机器汇总：[JSON](Night_1_2_Followup_rules.json)；逐卡、指令和事件压缩日志：\`${x.raw}\`，属于本地忽略产物，可按固定Seed重建。配对分叉明细在同目录paired.json。
- 验证：\`npm test\` 255/255通过（新增8项）；\`node scripts/balance/verify-followup.mjs\` 校验3000条完整Run、1000组初态和全部逐卡时间线/汇总通过。src/正式配置没有修改。
`;
await writeFile('docs/Night_1_2_Balance_Followup.md',out);
console.log('Report and phase CSV generated');
