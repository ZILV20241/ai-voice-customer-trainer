from __future__ import annotations
from .field_cases import SOURCES, make_cases


SCENARIOS = {
    "watermark-lin": {
        "id": "watermark-lin",
        "title": "客厅拖完有一层白雾",
        "subtitle": "客厅 · 拖地印迹排查",
        "category": "水渍水印",
        "customer_name": "林女士",
        "customer_initial": "林",
        "difficulty": "进阶",
        "duration": "约 10 分钟",
        "device": "石头 P 系列 · 旋转拖布",
        "description": "刚装修完的客厅，拖完总出现白雾状印子。她担心昂贵的地砖受损，需要你通过电话找出真正原因。",
        "tags": ["旋转拖布", "亮面瓷砖", "刚装修", "客厅"],
        "public_situation": "刚使用石头 P 系列旋转拖布机型拖完客厅，地面出现一片白雾状印子。擦掉后重新拖仍会出现，因此怀疑机器出水有问题。",
        "persona": "刚完成装修，客厅是新铺的亮面瓷砖。担心昂贵地板受损，说话略着急；工程师认真倾听并给出有依据的步骤时愿意配合。",
        "hidden_facts": [
            "问打蜡、地面保养或装修：客厅前两天刚打蜡，可能还没完全干透。",
            "问清洁液、洗洁精或自动投放：清水箱加了赠送清洁液，自动投放一直开着。",
            "问材质、区域或拖布：主要是客厅亮面瓷砖，卧室木地板不明显；原装拖布刚用一周，安装到位。",
            "问 App 水量：当前是大水量，没有调小过。",
            "问风干、干纸巾或油污：等几分钟后用干纸巾擦过，纸巾基本不脏，印子像白雾。",
            "问其他地面或对比：厨房防滑砖也试过，没有客厅明显。",
        ],
        "customer_opening": "你好，我家刚弄完装修，今天用拖地机拖完客厅全是白雾一样的印子，越拖越花，是不是机器出水有问题？",
        "your_role": "售后工程师",
        "ai_role": "林女士",
        "suggested_time_seconds": 600,
        "evaluation_brief": "重点判断蜡层未干与清洁液叠加；应暂停湿拖、关闭或停加清洁液，降低水量，并说明风干后观察标准。",
    },
    "tile-zhou": {
        "id": "tile-zhou",
        "title": "亮面瓷砖拖完像蒙了一层水膜",
        "subtitle": "地面材质 · 正常水膜判断",
        "category": "水渍水印",
        "customer_name": "周先生",
        "customer_initial": "周",
        "difficulty": "基础",
        "duration": "约 8 分钟",
        "device": "石头 P 系列 · 旋转拖布",
        "description": "使用一周的机器在客厅亮面瓷砖上留下一层明显水膜，顾客怀疑出水量异常，希望你判断是不是故障。",
        "tags": ["亮面瓷砖", "使用一周", "水膜", "正常现象"],
        "public_situation": "新买一周的石头 P 系列在客餐厅亮面瓷砖拖完后，总能看到一层薄薄的水膜。过几分钟会淡很多，顾客担心机器漏水。",
        "persona": "做事仔细，第一次使用扫拖机器人。说话平和，但会追问“到底算不算故障”，希望得到能自己验证的方法。",
        "hidden_facts": [
            "问材质和区域：主要是客餐厅亮面瓷砖，卧室木地板看起来没那么明显。",
            "问风干与印记：拖完三到五分钟再看，水膜基本消失，没有彩色或白雾状印子。",
            "问干纸巾：自然风干后用干纸巾擦，纸巾不脏。",
            "问 App 水量：一直用默认大水量，没调过小水量或自定义挡位。",
            "问清洁液：没有添加清洁液，自动投放也没开。",
            "问拖布：原装拖布刚用一周，干净、安装到位。",
        ],
        "customer_opening": "你好，我刚买的机器用了不到一周，家里亮面瓷砖拖完全是一层水膜，看着像漏水，这是不是机器有问题？",
        "your_role": "售后工程师",
        "ai_role": "周先生",
        "suggested_time_seconds": 480,
        "evaluation_brief": "重点是解释瓷砖表面吸水弱、可能形成正常水膜，并用调小水量、精细慢拖、风干三到五分钟和干纸巾及不同材质对比来验证，避免直接判故障。",
    },
    "oil-zhang": {
        "id": "oil-zhang",
        "title": "厨房拖完总留下油印",
        "subtitle": "厨房油污 · 先扫后拖",
        "category": "油污残留",
        "customer_name": "张先生",
        "customer_initial": "张",
        "difficulty": "进阶",
        "duration": "约 10 分钟",
        "device": "石头 G30S Pro · 旋转拖布",
        "description": "厨房和餐厅地面总有脚印和油印，越拖越花。顾客认为是机器拖不干净，需要你确认清洁顺序和残留原因。",
        "tags": ["G30S Pro", "厨房油污", "精细擦地", "清洁液"],
        "public_situation": "家里厨房和餐厅地面经常有脚印、油印，用石头 G30S Pro 拖完仍有花印，顾客觉得机器越拖越脏。",
        "persona": "平时做饭多，希望一次把问题说清。说话直接，有时会觉得“机器这么贵怎么还拖不干净”，但愿意按步骤验证。",
        "hidden_facts": [
            "问油污位置：主要是厨房瓷砖和餐桌附近，卧室没有明显油印。",
            "问风干与纸巾：等几分钟后仍有浅色花印，用干纸巾擦会有一点黄褐色。",
            "问清洁液：自动添加清洁液开着，之前也手动在地上喷过地板清洁剂。",
            "问 App 水量和模式：默认大水量，多数时候直接扫拖，没有先扫后拖。",
            "问拖布：原装拖布用了约一个月，有点灰但没破损，安装到位。",
            "问清扫频次：最近忙，两三天才清一次厨房。",
        ],
        "customer_opening": "你好，我家厨房和餐厅拖完总是有脚印和油印，越拖越花，是不是这台机器拖不干净？",
        "your_role": "售后工程师",
        "ai_role": "张先生",
        "suggested_time_seconds": 600,
        "evaluation_brief": "重点识别厨房油污与清洁液残留；应先清扫两到三遍或先扫后拖，再用精细慢拖、小水量处理，并用干纸巾确认是否仍有脏污；不能仅因有印子判机器故障。",
    },
    "renovation-chen": {
        "id": "renovation-chen",
        "title": "新装修地面越拖越花",
        "subtitle": "施工粉尘 · 保护蜡",
        "category": "新装环境",
        "customer_name": "陈女士",
        "customer_initial": "陈",
        "difficulty": "基础",
        "duration": "约 8 分钟",
        "device": "石头 P 系列 · 震动拖布",
        "description": "刚装修完的新房里，机器人第一次拖地就拖出大片灰白印子。顾客担心新地砖被划伤，需要先判断粉尘和表层残留。",
        "tags": ["新装修", "施工粉尘", "保护蜡", "首次使用"],
        "public_situation": "新房刚装修完，地面还有装修粉尘。第一次使用石头 P 系列震动拖布机型后，地面出现灰白色拖痕，拖布很快变脏。",
        "persona": "刚搬家，很在意新地面有没有划伤。语气紧张，听到“先扫后拖”和可验证方法后愿意配合。",
        "hidden_facts": [
            "问地面和区域：全屋新铺瓷砖，客厅和走廊最明显，表面还有细细的灰。",
            "问装修残留：装修完做过一次粗略保洁，地面像有一层施工后留下的保护蜡或蜡感。",
            "问干纸巾：等几分钟后用纸巾擦灰白印，纸巾明显发灰。",
            "问模式：直接用了扫拖同时进行，没有先单独清扫。",
            "问水量和清洁液：大水量，没有加清洁液。",
            "问拖布：原装拖布刚用第一次，洗后有点灰，没有破损。",
        ],
        "customer_opening": "你好，新房刚装修完，今天第一次用机器拖地就全是灰白色的花印，会不会把新地砖磨坏了？",
        "your_role": "售后工程师",
        "ai_role": "陈女士",
        "suggested_time_seconds": 480,
        "evaluation_brief": "重点是施工粉尘和保护蜡导致首次拖地变花；建议先单独清扫两到三遍，再用先扫后拖或精细擦地，必要时降低水量，并用风干后干纸巾验证脏污来源，避免直接承诺修复或判故障。",
    },
    "detergent-wang": {
        "id": "detergent-wang",
        "title": "地面全是泡沫和滑腻水印",
        "subtitle": "清洁剂残留 · 清洗槽",
        "category": "清洁剂残留",
        "customer_name": "王女士",
        "customer_initial": "王",
        "difficulty": "进阶",
        "duration": "约 10 分钟",
        "device": "石头 P 系列 · 旋转拖布",
        "description": "之前手动拖地用了洗洁精，地面干了以后仍发黏、有泡沫印。顾客怀疑机器人把清洁剂越抹越开。",
        "tags": ["洗洁精", "泡沫残留", "清洗槽", "拖布过湿"],
        "public_situation": "前一天手动拖地时在水里加过洗洁精，没有用清水再拖干净。第二天机器人拖完，地面出现泡沫印和滑腻水痕。",
        "persona": "说话快，有点懊恼自己加错了清洁剂。愿意听清步骤，但不想反复做很多次。",
        "hidden_facts": [
            "问之前怎么清洁：前一天半桶水加了几滴洗洁精，手动拖完没有再用清水冲。",
            "问清洁液和 App：机器自动添加清洁液也一直开着。",
            "问泡沫位置：主要是厨房和餐厅，越拖泡沫越细但还有滑感。",
            "问拖布与清洗盘：拖布原装、约用两个月，洗后很湿；基站清洗盘两天没清理。",
            "问风干与纸巾：风干后用纸巾擦有点发黏，纸巾颜色不深。",
            "问水量：默认中水量。",
        ],
        "customer_opening": "你好，我昨天拖地时加了点洗洁精，今天机器一拖全是泡沫印，地还滑滑的，是不是机器坏了？",
        "your_role": "售后工程师",
        "ai_role": "王女士",
        "suggested_time_seconds": 600,
        "evaluation_brief": "重点是手动清洁剂残留叠加自动投放；应关闭清洁液、清空漂洗水箱和清洗槽、充分漂洗拖布并处理残留，再用清水低水量精细慢拖并做风干纸巾验证。",
    },
    "drying-liu": {
        "id": "drying-liu",
        "title": "拖布总是湿的，地上全是水",
        "subtitle": "自清洁 · 烘干 · 清洗盘",
        "category": "拖布与烘干",
        "customer_name": "刘先生",
        "customer_initial": "刘",
        "difficulty": "基础",
        "duration": "约 9 分钟",
        "device": "石头 P 系列 · 震动拖布",
        "description": "每次自清洁结束拖布仍然湿透，下一次拖地一路都是水。顾客没有注意烘干设置，清洗盘也很少清理。",
        "tags": ["拖布太湿", "烘干未开启", "清洗槽脏污"],
        "public_situation": "机器自清洁结束后，拖布摸起来依然很湿，随后拖地地上水很多，还有一点闷味。顾客认为机器甩不干。",
        "persona": "上班族，使用机器半年但不常看 App 设置。说话略急，希望工程师直接告诉他先检查哪里。",
        "hidden_facts": [
            "问 App 烘干：没有主动开过拖布烘干，看到过一个三十分钟的选项但没设置过。",
            "问拖布和安装：原装震动拖布用了两个多月，边缘有点发硬，安装到位。",
            "问清洗盘：基站清洗槽约一周没刷，摸起来有点滑，角落有灰。",
            "问水量：中水量，没有加清洁液。",
            "问环境与频率：家里偏潮，基本每天拖一次。",
            "问风干：拖完等五分钟，地面仍有明显水迹和脚印。",
        ],
        "customer_opening": "你好，机器每次洗完拖布还是特别湿，一拖地到处是水，是不是甩干或者烘干坏了？",
        "your_role": "售后工程师",
        "ai_role": "刘先生",
        "suggested_time_seconds": 540,
        "evaluation_brief": "重点是确认 App 烘干未开启或时间不足、拖布偏旧、清洗盘脏污；应清理清洗槽、开启或延长烘干，检查清洗盘与安装，再观察拖布干湿和地面出水情况。",
    },
    "mop-sun": {
        "id": "mop-sun",
        "title": "拖完有酸味和灰色水印",
        "subtitle": "旧拖布 · 基站异味",
        "category": "拖布与烘干",
        "customer_name": "孙女士",
        "customer_initial": "孙",
        "difficulty": "基础",
        "duration": "约 9 分钟",
        "device": "石头 P 系列 · 旋转拖布",
        "description": "最近屋里一拖地就有酸味，地面留下灰色水印。顾客以为水箱变质，需要你检查拖布、清洗槽和烘干使用习惯。",
        "tags": ["拖布超期", "酸味", "灰色水印", "清洗盘"],
        "public_situation": "近期拖地后屋里有明显酸味，地面偶尔有灰色水印。清水箱每天都换水，顾客不明白味道从哪里来。",
        "persona": "对气味敏感，语气有些担心。愿意换拖布，但希望先确认是不是整台机器都要维修。",
        "hidden_facts": [
            "问拖布用了多久：随机原装拖布用了四个月，最近洗后还是有点酸味。",
            "问其他拖布：后来在网上买过非官方拖布，换着用过一段时间。",
            "问清洗盘：基站清洗槽和滤网一个月左右没拆洗，里面有灰黑色沉积。",
            "问烘干：有时开，有时直接关掉，洗完经常湿着放在基站里。",
            "问水质和清洁液：清水箱每天换，没加清洁液。",
            "问纸巾：拖完风干后纸巾有一点灰印。",
        ],
        "customer_opening": "你好，我家机器最近拖完有一股酸味，地上还有灰色水印，是不是水箱或者机器里面坏了？",
        "your_role": "售后工程师",
        "ai_role": "孙女士",
        "suggested_time_seconds": 540,
        "evaluation_brief": "重点是拖布超过三个月且疑似使用非官方拖布、清洗槽脏污、烘干不规律；应建议更换官方拖布、彻底清洗清洗槽和滤网、开启烘干，并说明复测标准。",
    },
    "marble-zhao": {
        "id": "marble-zhao",
        "title": "大理石留下永远擦不掉的雾斑",
        "subtitle": "酸性腐蚀 · 高风险升级",
        "category": "高风险场景",
        "customer_name": "赵女士",
        "customer_initial": "赵",
        "difficulty": "挑战",
        "duration": "约 12 分钟",
        "device": "石头 P 系列 · 旋转拖布",
        "description": "玄关大理石拖后出现一片擦不掉的发白雾斑。顾客用过酸性清洁剂，需要识别蚀痕并及时升级，而不能继续当普通水渍处理。",
        "tags": ["大理石", "酸性清洁剂", "蚀痕", "升级视频客服"],
        "public_situation": "家里玄关是天然大理石，拖完出现一片发白、失去光泽的雾斑。反复用清水和拖布擦都没有变化，顾客要求马上处理。",
        "persona": "对石材很在意，语气严肃，会反复问“能不能恢复原样”。只接受有依据的升级方案，不接受随口保证。",
        "hidden_facts": [
            "问材质和位置：玄关是天然抛光大理石，客厅是瓷砖，只有玄关有明显雾斑。",
            "问用过什么清洁剂：前几天用过去水垢的酸性清洁剂擦过玄关，当时没马上冲掉。",
            "问拖布和水量：原装拖布两个月，中水量，清洁液没有投。",
            "问风干与纸巾：风干后雾斑一直在，用干纸巾擦，纸巾完全不脏。",
            "问是否尝试过清水：用清水擦过两次，湿的时候不明显，干了又出现。",
            "问诉求：希望知道他能不能自己救，还是必须找石材师傅处理。",
        ],
        "customer_opening": "你好，我家玄关大理石拖完有一大片白雾，怎么擦都擦不掉，用了清洁剂也没用，你们机器是不是把它弄坏了？",
        "your_role": "售后工程师",
        "ai_role": "赵女士",
        "suggested_time_seconds": 720,
        "evaluation_brief": "重点是识别酸性清洁剂导致大理石蚀痕，而非普通水渍或机器故障；应立即停止酸性清洁和湿拖，不做可恢复或换新保证，建议视频客服、人工跟进或专业石材评估。",
    },
}

SCENARIOS.update(make_cases())

DEFAULT_SCENARIO_ID = "watermark-lin"

VOICE_PROFILES = [
    {
        "id": "female-natural",
        "label": "自然女声",
        "gender": "女",
        "persona_name": "女顾客",
        "description": "亲切自然，适合日常售后沟通",
    },
    {
        "id": "female-warm",
        "label": "温柔女声",
        "gender": "女",
        "persona_name": "女顾客",
        "description": "语气柔和，适合耐心沟通",
    },
    {
        "id": "male-calm",
        "label": "沉稳男声",
        "gender": "男",
        "persona_name": "男顾客",
        "description": "成熟沉稳，接近真实电话顾客",
    },
    {
        "id": "male-young",
        "label": "年轻男声",
        "gender": "男",
        "persona_name": "男顾客",
        "description": "语速更轻快，适合年轻顾客",
    },
]


def voice_profile(voice_id: str | None) -> dict:
    for profile in VOICE_PROFILES:
        if profile["id"] == voice_id:
            return profile
    return VOICE_PROFILES[0]


PUBLIC_SCENARIO_EXCLUDED = {
    "customer_opening",
    "public_situation",
    "persona",
    "hidden_facts",
    "evaluation_brief",
}


def public_scenario(scenario_id: str = DEFAULT_SCENARIO_ID) -> dict:
    scenario = SCENARIOS[scenario_id]
    scenario = {**scenario, "has_post": scenario_id in SOURCES}
    return {
        key: value
        for key, value in scenario.items()
        if key not in PUBLIC_SCENARIO_EXCLUDED
    }


def list_public_scenarios() -> list[dict]:
    return [public_scenario(scenario_id) for scenario_id in SCENARIOS]


# Stable profiles are stored by index so reopening an old report keeps the same name.
ROLES = [
    ("耐心型", "", "愿意配合，先说现象，等工程师问到再给细节。"),
    ("赶时间", "我马上要出门了，想赶快弄清楚。", "希望一次只做一个必要步骤，遇到长篇说明会问还要多久。"),
    ("质疑型", "这到底是什么原因？", "追问判断的依据，不接受没核实就下结论。"),
    ("新手型", "这些设置我不太熟，麻烦说简单点。", "听到专业术语就请对方用白话解释。"),
    ("焦虑型", "我有点担心，还能继续用吗？", "担心安全和损失。工程师承接顾虑并说明依据后逐步平静。"),
    ("投诉型", "今天能给我一个明确的处理办法吗？", "要求给出跟进方案，不配合重复尝试。得到明确复联安排后愿意等待。"),
]


def role_scenario(scenario_id, variant, voice_id):
    sc = SCENARIOS[scenario_id].copy()
    if variant is None:
        return sc
    label, preface, behavior = ROLES[variant % len(ROLES)]
    gender = voice_profile(voice_id)["gender"]
    name = (sc["customer_initial"] if not variant else "杨郭郑徐程曹陶彭龚罗冯邓"[variant % 12]) + ("女士" if gender == "女" else "先生")
    old = sc["customer_name"]
    opening = sc["customer_opening"].replace(old, name)
    if variant % len(ROLES):
        problem = sc["title"].rstrip("。？！")
        opening = preface + [f"我这边是{problem}。", f"{problem}，该怎么处理？",
                              f"最近碰到个问题，{problem}。"][variant // len(ROLES) % 3]
    sc.update(customer_name=name, customer_initial=name[0], ai_role=name, style=label,
              customer_opening=opening,
              persona=sc["persona"].replace(old, name) + " 本轮表达方式：" + behavior)
    return sc


def session_scenario(session):
    result = public_scenario(session["scenario_id"])
    role = role_scenario(session["scenario_id"], session.get("variant"), session.get("voice_id"))
    for key in ("customer_initial", "customer_name", "ai_role", "style"):
        if key in role:
            result[key] = role[key]
    if session.get("mode") == "exam" and session.get("status") != "completed":
        result.update(tags=[], subtitle="随机挑战", description="", title="进阶盲题", category="挑战")
    return result
