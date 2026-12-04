from pathlib import Path
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

OUT = Path(r'D:/桌面/项目文件/规则/LightIdentity_游戏完整规则汇总_V0.1_20261011.docx')
doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Cm(21), Cm(29.7)
sec.top_margin = sec.bottom_margin = Cm(1.8)
sec.left_margin = sec.right_margin = Cm(2)
for name in ['Normal','Title','Subtitle','Heading 1','Heading 2','List Bullet','List Number']:
    st = doc.styles[name]
    st.font.name = 'Microsoft YaHei'
    st.element.get_or_add_rPr().rFonts.set(qn('w:eastAsia'), 'Microsoft YaHei')
    st.font.color.rgb = RGBColor(0,0,0)
normal = doc.styles['Normal']
normal.font.size = Pt(10.5)
normal.paragraph_format.line_spacing = 1.18
normal.paragraph_format.space_after = Pt(6)
for name,size in [('Title',23),('Heading 1',16),('Heading 2',12)]:
    doc.styles[name].font.size=Pt(size)
    doc.styles[name].paragraph_format.space_before=Pt(12)
    doc.styles[name].paragraph_format.space_after=Pt(7)
    doc.styles[name].paragraph_format.keep_with_next=True
doc.core_properties.title='Light Identity 游戏完整规则汇总'
doc.core_properties.subject='现行规则 Demo测试参数及完整游戏扩展规划'
doc.core_properties.author='Light Identity 项目'
footer=sec.footer.paragraphs[0];footer.alignment=WD_ALIGN_PARAGRAPH.RIGHT
r=footer.add_run('Light Identity  ·  ');r.font.size=Pt(8)
field=OxmlElement('w:fldSimple');field.set(qn('w:instr'),'PAGE');footer._p.append(field)

def p(text): return doc.add_paragraph(text)
def b(text): return doc.add_paragraph(text,style='List Bullet')
def h(text): return doc.add_heading(text,level=2)
def page(title): doc.add_page_break();doc.add_heading(title,level=1)
def table(headers, rows, widths):
    t=doc.add_table(rows=1,cols=len(headers));t.alignment=WD_TABLE_ALIGNMENT.CENTER;t.autofit=False
    for c,w in zip(t.columns,widths):c.width=Cm(w)
    for i,x in enumerate(headers):t.rows[0].cells[i].text=x
    for row in rows:
        cells=t.add_row().cells
        for i,x in enumerate(row):cells[i].text=str(x)
    repeat=OxmlElement('w:tblHeader');t.rows[0]._tr.get_or_add_trPr().append(repeat)
    borders=OxmlElement('w:tblBorders')
    for side in ['top','left','bottom','right','insideH','insideV']:
        e=OxmlElement('w:'+side);e.set(qn('w:val'),'single');e.set(qn('w:sz'),'4');e.set(qn('w:color'),'D9D9D9');borders.append(e)
    t._tbl.tblPr.append(borders)
    for ri,row in enumerate(t.rows):
        no_split=OxmlElement('w:cantSplit');row._tr.get_or_add_trPr().append(no_split)
        for ci,cell in enumerate(row.cells):
            cell.width=Cm(widths[ci]);cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
            props=cell._tc.get_or_add_tcPr();margins=OxmlElement('w:tcMar')
            for side,value in [('top',85),('bottom',85),('left',95),('right',95)]:
                e=OxmlElement('w:'+side);e.set(qn('w:w'),str(value));e.set(qn('w:type'),'dxa');margins.append(e)
            props.append(margins)
            shade=OxmlElement('w:shd');shade.set(qn('w:fill'),'E5EBEF' if ri==0 else ('F7F8FA' if ri%2==0 else 'FFFFFF'));props.append(shade)
            for para in cell.paragraphs:
                para.paragraph_format.space_after=Pt(0);para.paragraph_format.line_spacing=1.1
                if ci==0:para.paragraph_format.keep_with_next=False
                for run in para.runs:run.font.size=Pt(9.5);run.bold=ri==0
    doc.add_paragraph().paragraph_format.space_after=Pt(0)

doc.add_paragraph('Light Identity 游戏完整规则汇总',style='Title')
p('V0.1  当前规则与扩展规划  2026年10月11日')
p('本文件供规则核对、试玩与后续牌表修改使用，汇总整个游戏的核心玩法、夜晚流程、牌序、处理行为、结算、跨夜成长和扩展方向。现行规则以本次对话确认口径为准；测试参数可以调整，规划内容不自动视为正式规则或已实现功能。')
table(['状态','含义'],[
('现行规则','本轮已确认，当前Demo按此执行。'),('测试参数','目前使用的数量、分数与门槛，待试玩验证。'),('后续规划','完整游戏方向，尚未全部确定或实装。')],[3,14])
doc.add_heading('1 游戏定义与开局',level=1)
h('1.1 玩家目标')
p('这是一款单人身份推理与牌组构筑游戏。玩家扮演警长，在有限生命与钟声内调查、处理棋盘人物，并通过招募、退役和牌序调整形成构筑。一次完整游玩称为Run，由多个连续夜晚组成。每夜必须存活且达到当夜得分门槛。')
p('当前Demo为电脑浏览器两夜流程：第一夜 → 结算 → 成长三选一 → 第二夜 → 最终结算。六夜完整Run属于后续规划。')
h('1.2 当前开局参数')
table(['项目','当前数值'],[('生命','3/3'),('每夜最大钟声','6回合'),('每回合基础抽牌','3张'),('初始牌组及上限','8张 / 上限10张'),('开局线索','2个数字，不揭露身份'),('每夜误杀阈值','4次，达到即失败'),('两夜规模及门槛','第一夜12人 / 90分；第二夜16人 / 120分')],[6,11])

page('2 人物身份与区域信息')
h('2.1 人物模板与当夜身份')
table(['内容','规则'],[('人物模板','姓名、职业、颜色、外观和卡牌能力属于模板。'),('当夜身份','安全或威胁；与职业、颜色、能力独立，每夜重新分配。'),('实例','棋盘人物与玩家卡牌为不同实例，同名卡牌互不覆盖。')],[3.5,13.5])
p('同一人物这一夜安全，下一夜可能成为威胁。同一夜默认不重复刷新同一人物模板。玩家不能看到准确的剩余威胁数量，也不能从合法目标高亮中获得尚未揭露的真实身份。')
p('目前安全与威胁对应好人与坏人阵营。狼人、种狼等特殊身份尚未加入现行规则。绿色偏调查，红色偏处置，蓝色偏信任，黄色偏调度；这些颜色不代表阵营。')
h('2.2 地图与线索')
b('地图由外框和有效格集合构成，可以是不规则形状。无效格不承载人物，不参与普通目标与线索统计。')
b('当前Demo线索范围为自身格加周围八格，最多9个有效格；保留十字模式作为测试配置。')
b('数字表示范围内当前仍在场的威胁数量，实时更新，不是历史快照。')
b('威胁离场使相关数字减少，安全人物离场不改变数字；单纯揭露身份不改变数字。')
b('人物离场后原位置仍是有效格，已显示线索保留并继续更新。档案格不属于普通在场人物目标。')
b('开局显示两条线索，身份仍隐藏。受保护人物仍在场，因此施加保护时数字不变。')
h('2.3 标记与查验的分工')
p('标记使目标格的线索数字可见，不揭露人物身份。查验揭露人物当前身份，不自动显示线索。已揭露人物通常不再需要普通查验，除非卡牌明确允许。')
p('例如某格数字为2，表示自身与八邻范围内共有两名仍在场的威胁，并不直接说明该格人物是否为威胁。普通巡查只显示目标格数字；助手会显示目标格及八邻有效格各自的数字。')

page('3 处理行为与保护')
table(['行为','效果及约束'],[
('招募','安全：离场，+2分，获得人物卡。威胁：失败，揭露身份，留场，玩家受伤1点。'),
('击杀','威胁+10分；安全−15分并累计一次误杀。无论阵营，真正击杀后人物模板本Run不再刷新。'),
('驱逐','当前人物离场，无基础分，不主动揭露身份；未来仍可返场。数字变化可以提供间接信息。'),
('退役','永久移除玩家卡牌实例；不等于死亡或驱逐，不改变模板未来刷新资格。'),
('保护','持续到本夜结算，不立即揭露身份或离场，不可撤销。')],[3,14])
h('3.1 保护期间的限制')
p('受保护人物本夜不能再被招募、击杀、驱逐或重复保护；仍可查验，其所在格也可标记。即使后来发现其为威胁，保护承诺也不能撤销，本夜不能再强制处理。')
h('3.2 保护的夜末结算')
b('先揭露受保护人物的当前身份。')
b('安全：保护成功，人物离场，获得6分，并记录非击杀离场经历。')
b('威胁：玩家受伤1点，人物留场，计入活动威胁生还惩罚，并阻止清场。')
b('保护伤害使生命归零时立即失败，不能依靠随后计分判定过关。')
h('3.3 招募与整编')
p('普通招募得到的新卡进入弃牌队列末尾；卡牌明确写有其他去向时按其文字执行，例如信使使新卡直接进入手牌。招募后超过牌组上限，必须选择足够数量的旧牌退役才能继续操作。本次刚得到的新卡不能抵消此次超限。基础警员牌也可以退役。')
h('3.4 当前能力的边界')
p('卡牌必须遵守目标限制，例如未知人物、已知人物、已知安全或已知威胁。职业能力公开，但隐藏阵营不能用于提前判断合法性。棋盘人物的自主行动、感染、反扑与特殊死亡尚未在当前Demo启用。')

page('4 牌组牌序与回合')
h('4.1 牌区及FIFO')
p('抽牌堆、手牌、弃牌队列与玩家战场的卡都计入牌组上限。Run开始只洗牌一次，之后回库和跨夜均不再自动洗牌。抽牌堆用尽时，弃牌队列按原顺序回库，越早进入队列的牌越早再次抽到。')
p('普通使用牌的效果完成后进入弃牌队列末尾，正在结算的牌不提前参与自己的额外抽牌。调度等卡可以按明确文字改变队列顺序，但不会因此改变现有抽牌堆。')
h('4.2 当前初始8张牌')
table(['卡牌','数量','能力'],[('巡查警员','1','标记1个有效格'),('警探','1','查验1名未知人物'),('执行警员','2','击杀1名已知威胁'),('治安警员','1','驱逐1名已知人物'),('招募警员','1','招募1名人物'),('社区警员','1','保护1名人物'),('调度警员','1','另一手牌置于候班队首，再抽1张')],[4,1.5,11.5])
h('4.3 回合流程')
b('第一回合正常抽3张，没有额外初始手牌。显示从第1/6回合至第6/6回合。')
b('行动阶段没有行动点或固定出牌次数限制。有牌且满足条件即可继续行动。')
b('结束回合时必须弃置剩余手牌，玩家决定本次弃牌的完整顺序。')
b('前五次结束回合后推进钟声并抽3张；最后一回合结束后进入夜末结算。成长可改变最大回合数。')
b('玩家可以主动结束本夜。清除全部威胁不会自动结束，仍可运营牌组或继续保护。')
h('4.4 出牌操作')
p('没有合法目标时不能确认使用。尚未确认目标可以取消且不消耗卡牌。效果或必要选择未完成时锁定冲突操作。点击和拖拽执行同一套规则。当前初始牌全部是使用牌，站场能力尚未接入。')

page('5 夜末计分失败与成长')
h('5.1 失败优先于得分')
p('生命归零或本夜误杀累计达到4次立即失败。钟声耗尽进入结算，不直接判负。未触发硬失败时，完成保护等夜末处理，再计算当夜最终得分；未达到门槛则Run失败。')
table(['得分来源','数值','时机'],[('击杀威胁','+10/人','立即'),('误杀安全','−15/人','立即'),('成功招募','+2/人','立即'),('安全保护','+6/人','夜末'),('活动威胁生还','−12/人','夜末'),('剩余钟声','+10/个','夜末'),('剩余生命','+10/点','夜末'),('清场','+20','夜末')],[7,4,6])
p('清场是夜末不存在活动威胁，安全人物留场不影响清场。剩余钟声按最大回合数减当前回合号计算。即时得分在夜末汇总，不重复添加。过关比较当夜得分，累计总分另外记录。两夜测试门槛为90分与120分。')
h('5.2 跨夜保留与重置')
p('保留牌组、牌序、当前生命、永久成长、人物死亡记录和离场经历。不自动恢复当前生命。重置当夜身份、保护、误杀次数与钟声进度。')
h('5.3 当前夜间成长三选一')
table(['选项','永久效果'],[('扩充编制','牌组上限+1'),('延长夜巡','最大钟声+1'),('补给休整','最大生命+1，并恢复1点当前生命')],[5,12])
p('当前三选一用于验证跨夜成长，不代表完整游戏最终奖励池。其他恢复、退役、抽牌或得分成长尚需设计和测试。')

page('6 人物返场与完整游戏规划')
h('6.1 当前返场规则')
b('真正击杀使人物模板退出本Run刷新池。')
b('招募、驱逐、保护成功等规则造成的非击杀离场提高返场权重，自然夜末清盘不自动加权。')
b('返场时重新随机当夜身份，当前能力仍与基础版相同。')
p('测试权重为W=min(4, 1+0.75E+0.50M)。E为累计非击杀离场次数，M为最近非击杀离场后连续缺席夜数。被击杀时权重为0。权重是出现倾向，不保证下一夜必定出现。')
h('6.2 返场能力变化尚未启用')
p('规划方向为基础版、回归Ⅰ、回归Ⅱ。技能可读取招募、保护、驱逐等经历，而非仅按夜数增加数值。特殊人物必定返场、增强条件、分支技能，以及已持有同名卡是否同步升级，均未最终确定。')
h('6.3 六夜Run的数值建议')
table(['夜晚','有效人物','威胁','目标分'],[('N1',12,4,90),('N2',16,5,120),('N3',20,7,165),('N4',24,9,225),('N5',28,11,305),('N6',32,14,410)],[4,4.5,4,4.5])
p('以上为既有Run规划中的Alpha建议，当前只实现前两夜测试流程，后四夜未启用。完整人物池曾建议72名，当前32名测试人物不等于完整正式牌池。')
h('6.4 扩展机制候选')
p('后续包括站场与持续、抵挡、遗言与反扑、拜访、多阶段目标、月亮全局效果、身份感染与交换、人物移动及动态刷新。这些机制技术上可实现，但不自动纳入现行规则。')
p('特殊身份可与好人/坏人阵营分开。例如种狼感染好人，狼王被发现后自爆；普通狼人敲钟击杀且不公布死者身份是本轮新增设想，尚未定稿。需要明确触发时机、保护能否阻止、查验揭露范围、死亡返场与计分归属。')

page('7 效果结算及当前测试牌池')
h('7.1 完整规则的结算原则')
p('卡牌先确认目标区域，再依文字顺序执行。事件修改顺序为禁止或取消 → 替代或转移 → 数值增减 → 抵挡 → 最终结算。同时触发时按当前卡牌文字、棋盘人物从上到下从左到右、玩家战场从左到右、其他效果产生顺序处理，仍无法区分时按实例创建顺序。')
p('已经进入队列的触发，即使来源后来离场也继续结算；持续效果要求来源仍在规定区域。目标中途失效时跳过无法执行的部分，其余继续，除非卡牌写明失败则停止。以上完整触发体系尚未全部实装。')
h('7.2 当前棋盘人物能力映射')
table(['人物','当前测试能力'],[
('猎人、铁匠、旅人','击杀任意人物，不含遗言'),('助手、向导','标记目标及八邻有效格'),('预言家、档案员','查验未知人物，同时标记所在格'),('议员','招募未知人物，成功抽2'),('信使、邮差','招募已知安全，新卡入手'),('侦探、教师','查验未知，威胁+4分，不重复触发'),('搬运工、钟表匠、车手、盗贼、船夫、工匠','暂用调度能力'),('巡警、园丁、报童','暂用巡查标记能力'),('书记员、守夜人、灯夫','暂用警探查验能力'),('守卫、医师、厨师、药师','暂用社区保护能力'),('店主、裁缝','暂用普通招募能力'),('消防员、木匠','暂用驱逐已知人物能力')],[8,9])
p('上述32名人物不等于32种独立能力，且部分人物为占位名称。当前统一用不同职业图标代替正式立绘；短描述保留图标、标签、数量和目标条件，可展开完整说明。图标不代表隐藏身份。')
p('版本依据：2026年10月11日对话确认规则；完整规则参考稿V2.0；Run数值设计与牌池规划V0.2；卡牌设计.xlsx；当前浏览器Demo。旧规则中的固定线索、查验附带线索、8/8编制与跨夜回满生命不作为本版口径。')

OUT.parent.mkdir(parents=True,exist_ok=True)
doc.save(OUT)
print(OUT)
