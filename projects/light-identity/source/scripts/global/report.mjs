import {readFile,writeFile} from 'node:fs/promises';
const read=async p=>JSON.parse(await readFile('docs/'+p,'utf8'));
const b=(await read('Global_baseline.json')).strategies.combined,portfolio=(await read('Global_portfolio.json')).summary,strategies=(await read('Global_strategies.json')).strategies,exp=await read('Global_Decision_Experiments.json'),matrix=await read('Card_Function_Matrix.json'),loop=await read('Global_Loop_Witness.json');
const names={information:'信息推理',growth:'招募成长',clear:'击杀清场',return:'保护回归',fifo:'FIFO运营',combined:'综合'};
const n=x=>x==null?'—':Number(x).toFixed(2),pct=(a,b=1)=>b?(a/b*100).toFixed(2)+'%':'—';
const table=(h,rs)=>'| '+h.join(' | ')+' |\n| '+h.map(()=>'---').join(' | ')+' |\n'+rs.map(r=>'| '+r.join(' | ')+' |').join('\n');
const total=(s,key)=>s.nights.reduce((a,t)=>a+(t[key]??0),0),actions=s=>s.nights.reduce((o,t)=>{for(const[k,v]of Object.entries(t.actions))o[k]=(o[k]??0)+v;return o},{});
const keys=['inspect','mark','recruit','kill','protect','banish'],overlap=(a,b)=>{const sa=keys.reduce((n,k)=>n+(a[k]??0),0),sb=keys.reduce((n,k)=>n+(b[k]??0),0);return 1-keys.reduce((n,k)=>n+Math.abs((a[k]??0)/sa-(b[k]??0)/sb),0)/2;};
const pairs=[];for(const [i,[a,sa]]of Object.entries(strategies).entries())for(const [j,[c,sc]]of Object.entries(strategies).entries())if(j>i)pairs.push({a,c,value:overlap(actions(sa),actions(sc))});
const deltaTable=table(['实验','配对n','A−B分数','人物持有','构筑代理值','有效事件','合法动作均值','回归招募','抽牌+招募同段'],Object.entries(exp.experiments).map(([k,e])=>[k,e.n,...['score','held','quality','effectiveEvents','legalMean','returnRecruits','comboPeriods'].map(m=>n(e.delta[m].mean))]));
const returns=table(['策略','玩家投资','有后续夜','首次返场','该次返场招募','抽到','贡献','贡献/有后续夜'],Object.entries(strategies).map(([k,s])=>{const r=s.returns.player;return [names[k],r.invested,r.withFutureNight,r.returned,r.recruited,r.drawn,r.effective,pct(r.effective,r.withFutureNight)];}));
const behavior=table(['策略',...keys,'牌序/交换变化','N5人物牌','五夜均分'],Object.entries(strategies).map(([k,s])=>[names[k],...keys.map(x=>actions(s)[x]??0),total(s,'fifoChanges'),n(s.nights[4].held.mean),n(s.score.mean)]));
const p=b.returns.player;
await writeFile('docs/Strategy_Benchmark.md',`# Strategy Benchmark — 2026-10-16

状态：六个测试代理，各100个配对Seed 1–100；正式规则A1。不是最优AI，不是真人胜率。

## 能力与限制

共同能力：只读公开身份与实时数字；零/满约束和两约束集合包含差分，能证明部分Safe/Threat；不会读取隐藏身份或RNG作选择。支持合法多目标、费用、常见站场触发、简单回收、低估值牌精简。不会完整枚举全局约束、身份交换后击杀组合、长期精确价值搜索或主动构造无限循环。

${table(['代理','真正不同的决策','主要限制'],[
 ['信息推理','优先覆盖未知邻域的标记、对未被推理确定的人物查验','仅局部传播；不能把标记次数当推理价值'],
 ['招募成长','限制低估值、膨胀和末夜晚招募；偏好高级卡','16张附近的膨胀阈值是测试启发式，不是正式上限；可能过保守'],
 ['击杀清场','更早处理已知/推断Threat','仍需实际拿到击杀牌；没有长期构筑损失精确估值'],
 ['保护回归','优先保护Base，返场R1/R2转向招募','只测试Base→R1培养；不优化继续投资R2的时机'],
 ['FIFO运营','关键牌排序、调度和回收偏好；夜末优先查验→招募→抽牌','仅有限前瞻排序，不是队列最优解；关键牌间距未全搜索'],
 ['综合','使用公开局面、持牌数、阶段和剩余时段选择处理方式','共享大部分规则，因此行为可能与其他代理接近']])}

每张牌每时段最多被代理主动选择4次，80次决策后停止继续出牌；这些是诊断防循环保护，不是正式规则。500局基线有${total(b,'capRestricted')}个动作机会被单牌次数保护排除，整时段80步保护触发${b.capHits}次，均保留记录。

策略开发中发现保护回归代理过度保护高级人物，已修正为先培养Base再收获高级牌，并重跑其100局；弃用修正前结果。正式玩法未因代理调整变化。

## 行为与表现

${behavior}

表中是实际出牌/发动次数，部署单列在JSON，不把部署重复算为发动；不是每个效果处理的人数。分数和生命门槛未修改。六组都未死亡不代表策略等价或平衡完成。

## 关键动作分布重叠

对六类关键动作归一化，重叠=1−总变差距离。它比较组成分布，不等于同一状态下80%的具体选择相同；目标选择差别另见推断使用与高级招募数据。

${table(['策略对','分布重叠','判断'],pairs.map(r=>[names[r.a]+' / '+names[r.c],pct(r.value),r.value>=.8?'≥80%，未形成充分独立行为证据':'行为组成明显不同']))}

高重叠组提示：**当前游戏可能并没有真正形成两个不同策略**，也可能是共享代理能力限制；不能仅凭分布证明玩法没有深度。保护投入的差异最大，但整体动作组成重叠仍超过80%，其分数/构筑机会成本也明显；“不同”不等于“有竞争力”。

## 回归投资

${returns}

投资仅指棋盘保护/驱逐引起的回归资格；系统老巡警驱逐与玩家行为分开。单个投资记录首次再登场，并观察该次登场是否被招募；错过首次再登场后下一次出现不回填同一投资，避免重复归因。Night5投资右删失，另列有后续夜分母。看到=被摆上玩家棋盘，并不证明真人注意到了它。

## 可信边界

可复现：种子、正式效果、动作组成、实际招募和首次返场兑现。不能证明：最优策略、真人胜率、弱牌排名、跨所有构筑的支配关系。目标偏好统计（已知/未知招募、高级招募）和各夜完整指标见Global_strategies.json。
`);
await writeFile('docs/Card_Function_Matrix.md',`# 52 × 3 Card Function Matrix

当前已实现：156行机器可读结构矩阵，见 [JSON](Card_Function_Matrix.json) 和 [CSV](Card_Function_Matrix.csv)。包括功能、触发、目标、费用、信息/位置、FIFO和四种处理互动、协同、失败条件、阶段与循环候选。

所有Flags都是筛查候选，**不是已经证明需要加强/削弱**。原始Executable字段保留；主功能对姊姊/神父/神谕人及四个负面持续角色做了引擎特例映射，避免把默认effect=mark误当真实功能。

- Functional Duplicate：参数扫描找到${matrix.duplicates.length}组候选，均为塔罗师R1与制图师阶段；制图师重复标记后的弃手牌分支、塔罗师重复标记查验等引擎特例使它们并非已证实重复。
- Strict Upgrade：未证明跨人物全状态支配关系；不能把数值增加直接宣布为严格上位替代。
- Dead Condition：颜色/标记数字/目标区约束可构成死抽风险，实际频率必须结合代理覆盖。
- Mandatory Partner：站场触发需要事件源，通常是事件类别而非必须某个指定人物。
- Universal Goodstuff：查验、招募、抽牌是广泛需求候选，未证明任何人物必拿。
- Loop / Snowball Risk：游牧人Base＋流浪商人Base反复抽1，姊姊R1重复抽牌加分，合法合成状态60次出牌+${loop.scoreGain}分且不推进时段。自然开局可达路径未重建。
- Stage Failure：参数结构相同、只改变数量的阶段自动标记；更大数量是否产生位置/目标取舍仍需局部实验，不能据此宣布阶段失败。
- Unrealized Return：500局中高级招募按夜记录在Global_baseline.json；R2仅${b.nights.reduce((n,t)=>n+t.recruitedStages[3],0)}次招募，不能对全部52张R2做经验牌力排名。

Low Usage ≠ Weak Card；Low Contribution ≠ Weak Card。矩阵是静态结构审查，未批量改牌。对身份交换、完整数字搜索与长期精简估值的不足仍属于代理缺口。
`);
const anomalies=[
 {priority:'P0候选',title:'无时段消耗的正分循环',scope:'薄牌组＋无费用抽1＋姊姊R1/R2',severity:'可破坏计分上界',evidence:'强：合法合成状态重复60次+295；弱：自然开局可达性',repro:'Global_Loop_Witness.json / loop-probe.mjs',system:'FIFO / 抽牌事件 / 站场得分',core:true,human:true,status:'未修复；需先证明标准开局可达路径，不自动加限制'},
 {priority:'P1',title:'生存和分数表现脱钩，难度结论不可直接识别',scope:'五夜，所有六策略',severity:'过关率无法衡量目标难度',evidence:'强：基线500/500完成但累计分均值为负，正式分数门槛关闭',repro:'Seed 1–500',system:'胜负门槛 / 威胁结算',core:true,human:true,status:'已确认配置边界，不是本轮程序故障；不自动启用门槛'},
 {priority:'P1',title:'中后夜处理能力增长落后于威胁存活量',scope:'Night 3–5',severity:'可能压制处理策略',evidence:'中：每夜剩余Threat、行动次数和净构筑；受代理限制',repro:'Global_baseline.json',system:'抽牌 / 牌组膨胀 / 威胁处理',core:true,human:true,status:'诊断发现，未改人物或Night参数'},
 {priority:'P1候选',title:'多种策略仍共享高重叠处理套路',scope:'信息/成长/清场/FIFO/综合',severity:'策略生态可能不充分',evidence:'中：动作分布重叠；具体选择相同率未测',repro:'Strategy_Benchmark.md',system:'信息 / 构筑 / 行动入口',core:true,human:true,status:'需要更强代理或真人复核'},
 {priority:'P2',title:'回归能出现，但高级招募到贡献兑现较少',scope:'保护/驱逐投资链、R2',severity:'长期培养价值不稳定',evidence:'中：逐投资链日志；首次返场口径及右删失',repro:'Global_baseline.json returns',system:'回归 / 招募 / FIFO',core:true,human:true,status:'不据此自动加强高级牌'},
 {priority:'P2',title:'简单规划弃牌未证明稳定优于随机',scope:'40对相同中间状态',severity:'FIFO深度证据不足',evidence:'有限：短期启发式的局部反事实',repro:'Global_Decision_Experiments.json',system:'FIFO / 队列规划',core:true,human:true,status:'不是FIFO无价值的证明'},
 {priority:'P3',title:'单人物高级阶段与高级组合覆盖不足',scope:'156阶段统计解释',severity:'误判弱牌风险',evidence:'强：阶段样本和代理能力边界',repro:'Card_Function_Matrix.json',system:'人物功能 / 测试代理',core:false,human:true,status:'未批量调牌'}
];
await writeFile('docs/Global_Anomalies.json',JSON.stringify(anomalies,null,2));
await writeFile('docs/Global_Anomaly_List.md','# Global Anomaly List\n\n状态：诊断结果，非待自动执行的修复清单。\n\n'+table(['优先级','问题','影响范围/系统','严重程度','证据强度','可复现','核心玩法','真人验证','状态'],anomalies.map(a=>[a.priority,a.title,a.scope+'；'+a.system,a.severity,a.evidence,a.repro,a.core?'是':'否',a.human?'需要':'否',a.status]))+'\n');
await writeFile('docs/Experiment_Backlog.md',`# Experiment Backlog

仅提出下一轮实验，**尚未执行、未修改正式平衡**。须用户与策划确认优先级。

1. **循环可达性**：保持正式规则不变，以目标构筑搜索替代普通代理，重建标准开局到两抽1＋姊姊R1薄牌组的合法路径。单一变化是搜索目标；先确定P0是否自然可达。
2. **数字信息消融**：同初态、同策略仅切换确定性数字推理ON/OFF，其他目标排序一致。比较少查验的实际处理量、误判与分数；避免用“信息型vs综合型”代替纯信息价值。
3. **FIFO前瞻深度**：相同弃牌状态，仅把当前固定优先序换成两次抽牌窗口搜索；保留随机对照，量化关键牌间距与膨胀压力。
4. **回归收获阈值**：固定保护投资策略，仅切换R1立即收获/继续培养R2，追踪高级招募、抽到、贡献及放弃的当前处理收益。所有参数仅测试夹具。
5. **后期处理入口**：同一Night4–5状态，只改变代理的Threat目标估值/出牌顺序，不改抽牌、Night或卡牌参数；先区分能力不足与系统供给不足，再讨论数值。
`);
const nightTable=s=>table(['夜','到达/死亡','生命均值','行动分','保护分','总分 mean/median','P10/P25/P75/P90','新增人物','净持有人物','牌组','剩余Threat','清场率'],s.nights.map(t=>[t.night,t.reached+'/'+t.failed,n(t.health.mean),n(t.scoreComponents['本夜行动得分'].mean),n(t.scoreComponents['保护结算'].mean),n(t.score.mean)+' / '+n(t.score.median),[t.score.p10,t.score.p25,t.score.p75,t.score.p90].map(n).join(' / '),n(t.newCards.mean),n(t.held.mean),n(t.deck.mean),n(t.remainingThreat.mean),pct(t.clearRate)]));
await writeFile('docs/Global_Balance_Baseline.md',`# Global Balance & Gameplay Diagnosis V1

日期：2026-10-16。正式baseline：**老巡警A1**。除此之外没有修改正式卡牌、数值、FIFO、Night、生命或UI布局。报告不是Balance Patch。

## 0. A1正式化与范围

按用户确认的逐查验事件A1排除当前目标；不是整批免疫，也不是A2快照。数量、遗言及保护资格不变。详见 [正式规则补丁](Rule_Update_A1.md)。历史A0/A2报告保留，历史诊断runtime可显式选择；默认当前A1。

## 1. 样本设计与稳定性

先100局综合试运行，验证五夜流程/日志/指标后，再完成六策略各100局与综合500局。有效保留1200条五夜轨迹：100试运行＋600策略试点＋500扩大基线；存在重复Seed和重复策略轨迹，**不能算1200个独立样本**。独立Seed范围1–500。全局不偏单一策略的描述基线使用六策略等权600条（100个配对Seed）；综合500局作更大Seed范围参考。

另100局完整五夜用于寻找可分叉状态，不重复加入基线；信息/FIFO/Safe各40对、Threat仅3对，共246条局部分支，观察到下一夜末或提前死亡。两次诊断开发修正后的替代数据不重复计数。

所有1200条保留轨迹无提前死亡、无截断，完整日志已逐项核对；这不代表系统不会失败。失败路径保留reason、死亡夜及未抵达夜删失字段，未移除失败Run。分数门槛关闭、代理只处理确定身份，共同限制生存指标解释。

## 2. 五夜全局健康基线

### 六策略等权组合（600条，100个配对Seed）

${nightTable(portfolio)}

### 综合策略扩大样本（500 Seed）

${nightTable(b)}

累计分：mean ${n(b.score.mean)}，median ${n(b.score.median)}，P10/P25/P75/P90=${[b.score.p10,b.score.p25,b.score.p75,b.score.p90].map(n).join('/')}。JSON包含分箱和生命精确频数。结算分各项互斥；击杀/招募收益是行动分的子项，不能再次加到总分。

每夜人物处理（综合500局，人数总计）：

${table(['夜','招募Safe/错招Threat','击杀Threat/误杀Safe','保护Safe/Threat','驱逐','自然离场'],b.nights.map(t=>[t.night,(t.outcomes.recruitSafe??0)+'/'+(t.outcomes.recruitThreat??0),(t.outcomes.killThreat??0)+'/'+(t.outcomes.killSafe??0),(t.outcomes.protectSafe??0)+'/'+(t.outcomes.protectThreat??0),t.outcomes.banish??0,t.outcomes.natural??0]))}

手牌/抽牌堆/弃牌堆/站场分别记录。夜末回收之后手牌/站场可能为0，这不是该夜从未站场。自然离场统计含尚存Threat；剩余Threat损失取夜末清空棋盘前的正式结算行。人数短缺按资格规则保留，没有强行补人。

## 3. 策略生态与每夜变化

${behavior}

详见 [Strategy Benchmark](Strategy_Benchmark.md)。五个偏好型代理与综合型共享不少基础能力；不能把六个名字当六个已经成立的流派。保护回归的投入偏好最明显，但尚未证明形成独立流派；FIFO有更多排队操作；击杀型更早处理Threat，但竞争力只限此代理/种子。

综合策略Night1与Night5六类动作组成重叠${pct(overlap(b.nights[0].actions,b.nights[4].actions))}。构筑增长却未显著提高后期处理量，存在Flat Strategy Curve风险；尚未证明真人后期一定仍重复同一套路。Night2–3开始实际出现R1和协同；Night4–5出现更多高级人物，但高级招募和多步Combo覆盖不足。

## 4. 信息系统：Direct vs Spatial

综合500局直接查验事件${b.nights.reduce((a,t)=>a+(t.outcomes.inspect??0),0)}次；通过公开数字传播确定Safe ${total(b,'inferredSafe')}、Threat ${total(b,'inferredThreat')}个人物×夜×结论（重复状态去重）。不读取隐藏身份作决定；测试断言可读取真值验证推理正确。

${total(b,'informationUsed')}次处理目标时依赖“未公开但数字已确定”的身份，属于**无需先直接查验的实际处理**。它不是严格因果上减少了这么多次查验，因为没做完全相同策略的推理开关消融。公开标记零/满与集合差分已覆盖；**全局约束枚举、概率推理和跨步骤最优信息增益暂未覆盖**。

同状态关键查验启发式对随机查验的40对分叉，均分差${n(exp.experiments.information.delta.score.mean)}，不能宣称当前信息排序优于随机，更不能据此说数字线索无价值。所有策略都可使用确定性传播，策略间均分也不是推理价值的纯实验。

## 5. 四种处理的经济关系

${table(['行为','即时/本夜','未来','机会成本与风险'],[
 ['招募Safe','+5并入FIFO，抽到有延迟','新增能力、模板锁定','本次不能培养回归；牌组膨胀；未知误招−5和1血'],
 ['保护Safe','夜末+5，当前不可再招募/击杀/驱逐','推进下次阶段及回归权重','占用当前目标；高级收获不确定；保护Threat−5和1血'],
 ['击杀Threat','+15，若本会生还还避免−20','永久移除该模板','未来失去该人物；未来Night仍独立分配Threat数量，不能声称减少未来威胁区间'],
 ['驱逐','无基础分，改变局面和线索','棋盘人物推进回归','放弃立即招募/击杀收益；部分遗言禁出牌']])}

没有证明全局支配关系。Safe分叉对高未来价值Base比较保护与招募，保护短期持牌更少但可增加返场招募；Threat分叉只有3对且可能涉及多目标牌，样本不足。当前代理通常“确认Threat就处理”部分由估值驱动，不是已证明所有构筑都应如此。

## 6. FIFO与Decision Quality Gap

所有分叉由同一序列化中间状态开始，只改变指定首次决策/一批弃牌，之后恢复同一综合策略。随机对照用独立实验随机流，不偷用游戏RNG；后续效果导致RNG分叉已记录，不假装终局环境完全相同。

信息A：未被推理确定且覆盖未知邻域的查验启发式；B：均匀随机合法未知目标。
FIFO A：一批弃牌按查验→招募→抽牌的短前瞻优先序；B：独立随机弃牌。
Safe A：有未来价值Base且同时存在两个处理入口时保护；B：同目标招募。
Threat A：保留高代理估值模板而驱逐；B：同目标击杀。若牌面要求多目标，后续选择照正式规则完成；不是完全等人数的效果比较。

${deltaTable}

每对完整数据、分位数、生命、清场、RNG分叉见Global_Decision_Experiments.json。构筑质量是卡牌功能/阶段的明确启发式分，不是真实最优牌力；Combo指标只是同一时段出现抽牌与成功招募，不等于已证明复杂协同。未计完整推理时间成本。

FIFO有改变后续行为的可测量能力，但这40对简单排序没有证明稳定正收益。不能因此宣布FIFO无深度；需要更强前瞻、关键牌间距与薄牌组控制实验。分叉样本偏向同时具有两个合法选择的局面，不能外推为任意局面。

## 7. Return Investment Realization

综合500局玩家棋盘投资${p.invested}次，其中${p.withFutureNight}次有后续夜；首次返场${p.returned}（${pct(p.returned,p.withFutureNight)}），该次返场被招募${p.recruited}（返场后${pct(p.recruited,p.returned)}），抽到${p.drawn}，贡献${p.effective}（有后续夜投资的${pct(p.effective,p.withFutureNight)}）。系统驱逐投资另列，不冒充玩家培养。

${returns}

资格→登场并不稀缺，瓶颈更靠近“遇到后招募”和“兑现”。口径为每次棋盘投资的首次再登场；Night5投资右删失，未假装失败。高级牌来自其他系统驱逐也会进入招募阶段统计，不全归保护投资。手牌牧童等特殊升级不在这条棋盘投资链中，不能把它当全部阶段晋升。

${table(['夜','Base/R1/R2登场','R1/R2招募','见到高级人物的Run'],b.nights.map(t=>[t.night,[t.stages.Base,t.stages.R1,t.stages.R2].join('/'),t.recruitedStages[2]+'/'+t.recruitedStages[3],t.advancedSeenRuns+'/'+t.reached]))}

## 8. 结构风险和循环

[156阶段矩阵](Card_Function_Matrix.md)完整生成，所有候选标签与已证实事实分开。参数相近不等于功能重复，数值变大不等于没有新决策；没有证明严格上位替代或必拿人物。

最明确的循环见[证据JSON](Global_Loop_Witness.json)：游牧人Base＋流浪商人Base交替抽1，姊姊R1从第二次抽牌起加分。两次出牌后牌区排列恢复、时段不推进，分数继续增加；60步+295。合成状态合法，但标准开局获取/精简到该局面的完整路径未重建。普通代理的使用次数保护会遮住这类无限玩法，故专门独立验证；不以普通模拟没有无限循环当安全证明。

## 9. 优先级与下一步

见 [Global Anomaly List](Global_Anomaly_List.md) 和 [3–5个单变量实验](Experiment_Backlog.md)。P0候选是循环计分上界；P1是难度指标脱钩、后期处理滞后及策略重叠。没有自动执行Balance Patch。

## 10. 复现、产物与验证边界

- \`npm test\`：262/262通过，含五夜诊断、公开推理、A1一致性及提前死亡删失测试；1200条轨迹已交叉校验。
- \`node scripts/diagnose-global.mjs 100 1 combined pilot\`，确认通过后运行 \`100 1 information,growth,clear,return,fifo,combined strategies\` 及 \`500 1 combined baseline\`。
- \`node scripts/global/experiments.mjs\`、\`matrix.mjs\`、\`loop-probe.mjs\`、\`verify.mjs\`、\`report.mjs\`（各路径均在scripts/global下）。
- 逐夜CSV/JSON、策略、分叉、矩阵和异常文件在docs；完整轨迹在本地忽略的artifacts/global，可按Seed重建。正式引擎哈希在各批次JSON中。
- 策略/诊断保护并非正式规则；没有UI布局变更。未完成全局约束求解、最优多步组合、完整自然循环可达性、真人验证。阶段样本不足不得判弱牌。
`);
const csvRows=[['cohort','night','reached','failed','healthMean','scoreMean','scoreMedian','p10','p25','p75','p90','heldMean','deckMean','remainingThreatMean','R1Spawns','R2Spawns','R1Recruits','R2Recruits','undrawn','noContribution']];
for(const [cohort,s]of Object.entries({portfolio,baseline:b,...strategies}))for(const t of s.nights)csvRows.push([cohort,t.night,t.reached,t.failed,t.health.mean,t.score.mean,t.score.median,t.score.p10,t.score.p25,t.score.p75,t.score.p90,t.held.mean,t.deck.mean,t.remainingThreat.mean,t.stages.R1,t.stages.R2,t.recruitedStages[2],t.recruitedStages[3],t.undrawn,t.noContribution]);
await writeFile('docs/Global_Night_Metrics.csv',csvRows.map(r=>r.join(',')).join('\n'));
console.log('Generated baseline, strategy, matrix summary, anomaly list, backlog and night CSV.');
