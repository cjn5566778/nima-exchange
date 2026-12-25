/* ============================================================
   逆马交易所 · 基础数据与工具
   ============================================================ */
'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const pick = list => list[Math.floor(Math.random() * list.length)];
const round2 = value => Math.round((value + Number.EPSILON) * 100) / 100;

function randn() {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function hexToRgba(hex, alpha) {
  const clean = String(hex).replace('#', '');
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean.padEnd(6, '0');
  const value = parseInt(full.slice(0, 6), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

const fmtNum = (value, digits = 2) => (Number.isFinite(Number(value)) ? Number(value) : 0)
  .toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const fmtMoney = (value, digits = 2) => `${value < 0 ? '-' : ''}¥${fmtNum(Math.abs(Number(value) || 0), digits)}`;
const fmtSignedMoney = (value, digits = 2) => `${value > 0 ? '+' : value < 0 ? '-' : ''}¥${fmtNum(Math.abs(Number(value) || 0), digits)}`;
const fmtPct = (value, digits = 2) => {
  const p = (Number(value) || 0) * 100;
  return `${p > 0 ? '+' : ''}${p.toFixed(digits)}%`;
};
const fmtCompact = value => {
  const n = Number(value) || 0;
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1e8) return `${sign}${(abs / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4) return `${sign}${(abs / 1e4).toFixed(abs >= 1e6 ? 0 : 1)}万`;
  return `${sign}${fmtNum(abs, abs % 1 === 0 ? 0 : 2)}`;
};
const toneOf = value => (value > 0.0000001 ? 'up' : value < -0.0000001 ? 'down' : 'flat');
const fillTemplate = (text, asset) => String(text).replace(/\{name\}/g, asset.name);
const todayLabel = day => `第 ${day} 交易日`;

/* ============================================================
   参数
   ============================================================ */
const CFG = Object.freeze({
  saveKey: 'nima_exchange_save_v1',
  version: 3,
  startCash: 1000000,
  target: 10000000,
  initialHistory: 100,
  maxHistory: 160,
  commissionRate: 0.00025,
  commissionMin: 5,
  stampRate: 0.0005,
  maintenanceRate: 0.60,
  bankRate: 0.0001,
  overdueRate: 0.0008,
  maxNews: 90,
  maxLedger: 120,
  maxIndexHistory: 180,
  autoIntervalMs: 1900
});

/* ============================================================
   行情资产
   ============================================================ */
const ev = (title, detail, min, max) => ({ title, detail, min, max });

const STOCK_DEFS = [
  {
    id: 'xinghe', name: '星河科技', code: '600101', sector: '科技', theme: 'AI 终端与算力', glyph: '星', color: '#ff8274',
    price: 92.80, vol: 0.024, beta: 1.45, baseVolume: 8200000, stamp: true,
    events: {
      up: [
        ev('新一代 AI 终端芯片流片成功，性能指标超预期', '新品进入客户验证阶段，市场开始上修下一代产品的出货预期。', 0.05, 0.085),
        ev('获云服务巨头三年算力大单，订单能见度提升', '长单锁定了未来产能利用率，但也意味着交付节奏成为新的观察点。', 0.045, 0.075),
        ev('海外开发者生态扩张，月活数据创历史新高', '生态粘性增强，订阅与增值服务的变现空间被重新审视。', 0.03, 0.06)
      ],
      down: [
        ev('核心客户推迟新品量产，全年出货指引下修', '产业链验证周期拉长，短期收入确认节奏后移。', -0.075, -0.04),
        ev('研发团队多名核心成员离职，新品节奏蒙阴', '市场担忧技术迭代放缓，机构纷纷下调估值假设。', -0.06, -0.03),
        ev('海外出口许可收紧，部分产品交付延后', '合规审查增加不确定性，海外收入占比成为双刃剑。', -0.055, -0.03)
      ]
    }
  },
  {
    id: 'chiyan', name: '赤岩能源', code: '600102', sector: '能源', theme: '油气开采与天然气', glyph: '岩', color: '#e4b36a',
    price: 36.40, vol: 0.018, beta: 0.95, baseVolume: 6500000, stamp: true,
    events: {
      up: [
        ev('国际油价走高，上游资产估值迎来修复', '现货价格与远期曲线同步抬升，市场重新评估上游资产的现金流。', 0.04, 0.07),
        ev('新矿井提前投产，产量指引上调', '资本开支效率好于预期，产量释放有望摊薄单位成本。', 0.035, 0.06),
        ev('公司签订长期供气协议，现金流稳定性增强', '长约价格锁定了部分波动，公用事业属性获得更高估值权重。', 0.025, 0.05)
      ],
      down: [
        ev('主力矿区临时停产，产量损失或超预期', '安全检查延长了停产时间，短期产量与盈利预测同步下调。', -0.07, -0.035),
        ev('能源保供限价政策落地，盈利空间受挤压', '价格上限限制了高景气阶段的利润弹性，估值中枢下移。', -0.055, -0.025),
        ev('勘探项目进度不及预期，资本开支上升', '新增储量不及规划，市场担忧自由现金流被持续投入消耗。', -0.05, -0.025)
      ]
    }
  },
  {
    id: 'changchuan', name: '长川银行', code: '600103', sector: '金融', theme: '城商行与零售信贷', glyph: '川', color: '#6fc7d8',
    price: 14.60, vol: 0.010, beta: 0.65, baseVolume: 4800000, stamp: true,
    events: {
      up: [
        ev('净息差企稳回升，零售信贷质量改善', '负债成本下行叠加风险指标好转，盈利预期出现边际修复。', 0.025, 0.05),
        ev('获准设立理财子公司，中间业务扩容', '轻资本收入占比有望提升，市场给予更高的估值容忍度。', 0.03, 0.055),
        ev('地方化债方案落地，资产质量担忧缓解', '风险处置路径逐渐清晰，此前压制的估值折价开始收敛。', 0.03, 0.06)
      ],
      down: [
        ev('房地产风险敞口暴露，拨备计提上升', '拨备覆盖率承压，净利润增速可能低于此前一致预期。', -0.06, -0.03),
        ev('贷款不良率抬头，机构下调盈利预测', '零售与对公不良生成率同步上升，信用成本上行。', -0.055, -0.025),
        ev('存款定期化加剧，负债成本高于预期', '净息差修复慢于预期，息差底部的判断被延后。', -0.045, -0.02)
      ]
    }
  },
  {
    id: 'qinghe', name: '青禾生物', code: '600104', sector: '医药', theme: '创新药与生物科技', glyph: '禾', color: '#c4a2f7',
    price: 61.20, vol: 0.028, beta: 0.85, baseVolume: 3900000, stamp: true,
    events: {
      up: [
        ev('核心创新药三期临床达到主要终点', '试验数据达到预设目标，上市申请与商业化预期迅速升温。', 0.06, 0.09),
        ev('新药获批上市，商业化进程提速', '首批处方与渠道铺货节奏好于预期，收入曲线开始进入兑现期。', 0.045, 0.075),
        ev('海外授权交易落地，里程碑付款增厚利润', 'license-out 验证了研发平台价值，后续里程碑款项提供额外弹性。', 0.04, 0.07)
      ],
      down: [
        ev('核心管线临床数据不及预期，估值重挫', '有效性或安全性数据低于市场预期，风险调整后的峰值销售被下调。', -0.085, -0.045),
        ev('主力产品纳入集采，价格降幅超预期', '以价换量能否弥补降价影响存疑，短期盈利预测被下修。', -0.065, -0.03),
        ev('临床试验暂停入组，监管沟通仍在进行', '研发时间表出现不确定性，市场开始重新评估现金流消耗。', -0.06, -0.03)
      ]
    }
  },
  {
    id: 'yunling', name: '云岭消费', code: '600105', sector: '消费', theme: '休闲食品与渠道', glyph: '岭', color: '#7dd9b3',
    price: 28.90, vol: 0.014, beta: 0.80, baseVolume: 5500000, stamp: true,
    events: {
      up: [
        ev('黄金周动销超预期，渠道补库积极', '终端动销与经销商回款同步改善，市场开始上修旺季收入。', 0.03, 0.06),
        ev('主力单品提价顺利，毛利率环比改善', '成本压力顺利向下游传导，利润弹性得到验证。', 0.025, 0.055),
        ev('直播渠道放量，新客占比明显提升', '新渠道带来增量客流，品牌复购率成为下一阶段的观察重点。', 0.03, 0.055)
      ],
      down: [
        ev('食品安全舆情发酵，多个渠道下架产品', '品牌信任受损，短期销售与长期品牌资产同时承压。', -0.065, -0.035),
        ev('居民消费意愿走弱，库存周转天数上升', '渠道库存压力增大，市场担忧促销费用侵蚀利润率。', -0.05, -0.025),
        ev('原料成本上涨，毛利率承压', '成本上行而终端提价受阻，盈利预测被小幅下调。', -0.045, -0.02)
      ]
    }
  },
  {
    id: 'jinsui', name: '金穗黄金', code: '518101', sector: '黄金', theme: '黄金 ETF · 免印花税', glyph: '金', color: '#e7c861',
    price: 58.60, vol: 0.012, beta: -0.25, baseVolume: 9600000, stamp: false,
    events: {
      up: [
        ev('金价刷新阶段新高，避险与降息预期共振', '实际利率回落与避险需求叠加，黄金 ETF 获得资金持续申购。', 0.03, 0.055),
        ev('全球央行连续增持，黄金 ETF 获资金流入', '官方储备与配置盘形成合力，金价的长期支撑逻辑被强化。', 0.025, 0.05),
        ev('美元指数走弱，贵金属板块整体走强', '美元计价的金价获得额外弹性，资金回流贵金属板块。', 0.025, 0.05)
      ],
      down: [
        ev('美元与美债收益率走强，金价承压回落', '持有黄金的机会成本上升，部分获利盘选择兑现。', -0.05, -0.025),
        ev('风险偏好回升，避险资金流出黄金', '资金从防御资产流向风险资产，黄金短线失去边际买盘。', -0.045, -0.02),
        ev('黄金期货持仓拥挤，多头集中减仓', '拥挤交易出现松动，价格在情绪降温中回吐涨幅。', -0.04, -0.02)
      ]
    }
  }
];

const FUTURE_DEFS = [
  {
    id: 'gold', name: '黄金主连', code: 'AU2612', sector: '贵金属', theme: '避险与利率预期', glyph: '金', color: '#e7c36f',
    price: 562.40, vol: 0.0105, beta: -0.22, multiplier: 100, marginRate: 0.10, fee: 5, tick: 0.02, digits: 2,
    limit: 0.06, unit: '元/克', baseVolume: 185000,
    events: {
      up: [
        ev('美联储降息预期升温，实际利率下行', '美元与美债收益率同步回落，无息资产黄金的持有成本下降。', 0.02, 0.045),
        ev('地缘局势骤然升温，避险买盘涌入金市', '资金寻求确定性，黄金的避险属性被重新定价。', 0.03, 0.055),
        ev('多国央行继续增持黄金，储备需求强劲', '官方购金为金价提供中长期的边际买盘。', 0.018, 0.04),
        ev('美元指数明显走弱，以美元计价的黄金走强', '汇率折算效应叠加配置盘回流，金价短线获得支撑。', 0.015, 0.035)
      ],
      down: [
        ev('美国就业数据大超预期，降息交易降温', '利率市场重新定价，黄金的降息溢价被压缩。', -0.045, -0.022),
        ev('美元与美债收益率同步攀升，金价承压', '实际利率反弹提高了持有黄金的机会成本。', -0.04, -0.02),
        ev('风险偏好回升，黄金多头获利了结', '资金从防御资产撤出，金价在高位出现技术性回撤。', -0.035, -0.015),
        ev('黄金 ETF 出现连续净流出', '配置盘减持带来边际抛压，市场情绪转向谨慎。', -0.03, -0.012)
      ]
    }
  },
  {
    id: 'oil', name: '原油主连', code: 'SC2612', sector: '能源化工', theme: '供给、库存与需求', glyph: '油', color: '#f09a63',
    price: 512.60, vol: 0.023, beta: 0.82, multiplier: 100, marginRate: 0.14, fee: 8, tick: 0.1, digits: 2,
    limit: 0.07, unit: '元/桶', baseVolume: 124000,
    events: {
      up: [
        ev('OPEC+ 意外延长减产，供给端收紧', '产量纪律好于预期，原油平衡表出现更紧的边际变化。', 0.035, 0.065),
        ev('关键航运通道受阻，原油运输风险溢价上升', '绕行与保险费上升，现货市场出现区域性供应紧张。', 0.03, 0.06),
        ev('美国商业原油库存降幅超预期', '去库速度加快，市场对旺季需求成色的信心增强。', 0.02, 0.045),
        ev('主要经济体制造业数据回暖，需求预期改善', '工业活动回升带动燃料需求预期，油价获得需求端支撑。', 0.02, 0.045)
      ],
      down: [
        ev('OPEC+ 讨论加速增产，供给过剩担忧升温', '产量政策转向宽松，市场开始交易份额争夺的风险。', -0.06, -0.03),
        ev('美国原油库存超预期累积，需求旺季成色不足', '汽油裂解价差走弱，炼厂开工率可能被动下调。', -0.045, -0.02),
        ev('主要消费国释放战略储备，油价短线承压', '额外供应进入市场，近端合约的紧张预期得到缓解。', -0.035, -0.018),
        ev('机构下调全球石油需求增速预测', '经济增长前景转弱，原油的长期需求曲线被重新评估。', -0.04, -0.02)
      ]
    }
  },
  {
    id: 'copper', name: '沪铜主连', code: 'CU2612', sector: '有色金属', theme: '制造需求与库存周期', glyph: '铜', color: '#e28a65',
    price: 78420, vol: 0.015, beta: 1.02, multiplier: 5, marginRate: 0.12, fee: 12, tick: 10, digits: 0,
    limit: 0.06, unit: '元/吨', baseVolume: 96000,
    events: {
      up: [
        ev('矿端供应扰动升级，冶炼厂检修增多', '原料紧张与检修叠加，精铜供应的边际增量被下调。', 0.03, 0.055),
        ev('电网与新能源订单超预期，铜需求走强', '电网投资与新能源装机带动铜杆、铜箔需求回暖。', 0.028, 0.055),
        ev('交易所库存持续去化，现货升水扩大', '低库存下现货偏紧，期货近月合约获得支撑。', 0.02, 0.045),
        ev('美元走弱叠加制造业回暖，有色板块普涨', '宏观与基本面形成共振，资金增配有色的多头头寸。', 0.018, 0.04)
      ],
      down: [
        ev('伦铜库存大幅累积，市场担忧需求转弱', '隐性库存显性化，现货升水回落，铜价承压。', -0.045, -0.022),
        ev('制造业 PMI 跌破荣枯线，工业金属承压', '新订单与生产指数同步回落，需求预期被下修。', -0.045, -0.022),
        ev('矿端供应恢复超预期，加工费触底反弹', '原料约束缓解，精铜供应的增长预期重新升温。', -0.035, -0.016),
        ev('美元走强，基金减持有色金属多头', '金融属性拖累铜价，多头资金选择降低敞口。', -0.035, -0.015)
      ]
    }
  },
  {
    id: 'meal', name: '豆粕主连', code: 'M2701', sector: '农产品', theme: '天气、压榨与养殖需求', glyph: '粕', color: '#a9cf79',
    price: 3120, vol: 0.014, beta: 0.32, multiplier: 10, marginRate: 0.10, fee: 4, tick: 1, digits: 0,
    limit: 0.05, unit: '元/吨', baseVolume: 760000,
    events: {
      up: [
        ev('主产区持续干旱，作物优良率下滑', '天气预报显示降雨偏少，单产预期随之下调。', 0.028, 0.052),
        ev('生猪存栏回升，饲料采购需求改善', '养殖端补栏带动豆粕提货量增加，油厂挺价意愿增强。', 0.02, 0.04),
        ev('压榨利润走低，油厂开机率下降', '供应端主动收缩，豆粕库存压力得到阶段性缓解。', 0.015, 0.032),
        ev('出口检验数据强劲，美豆期货带动连粕上行', '外盘成本端抬升，连粕跟随走强。', 0.02, 0.04)
      ],
      down: [
        ev('南美天气好转，丰产预期持续强化', '降雨改善作物前景，机构上调南美大豆产量预测。', -0.04, -0.02),
        ev('进口大豆集中到港，豆粕库存高企', '油厂被迫降价去库，现货基差承压。', -0.032, -0.015),
        ev('养殖利润低迷，饲料配方下调豆粕添加比例', '替代品性价比提升，豆粕的饲用需求被边际压缩。', -0.03, -0.014),
        ev('报告上调全球大豆期末库存，外盘承压拖累连粕', '宽松的平衡表压制成本端，豆粕回吐此前涨幅。', -0.032, -0.015)
      ]
    }
  },
  {
    id: 'nasdaq', name: '纳指主连', code: 'NQ2612', sector: '海外股指', theme: '科技权重与利率预期', glyph: '纳', color: '#91a8ff',
    price: 20160, vol: 0.016, beta: 1.25, multiplier: 10, marginRate: 0.14, fee: 15, tick: 0.2, digits: 2,
    limit: 0.08, unit: '点', baseVolume: 65000,
    events: {
      up: [
        ev('龙头科技公司财报大超预期，AI 资本开支上修', '盈利兑现叠加资本开支扩张，市场提高科技板块的盈利预期。', 0.03, 0.06),
        ev('降息预期升温，成长股估值扩张', '折现率下行，远期现金流占比较高的科技股弹性更大。', 0.025, 0.05),
        ev('美债收益率回落，科技权重集体走强', '无风险利率下行改善估值，长久期资产获得资金回流。', 0.02, 0.042),
        ev('回购潮延续，美股风险偏好回升', '企业回购提供稳定买盘，市场情绪转向积极。', 0.015, 0.035)
      ],
      down: [
        ev('美债收益率飙升，高估值科技股承压', '折现率快速上行，长久期资产的估值被压缩。', -0.05, -0.025),
        ev('反垄断调查升级，权重科技股走弱', '监管风险溢价上升，权重股拖累指数表现。', -0.045, -0.022),
        ev('通胀数据超预期，降息交易遭冷水', '利率市场推迟降息时点，成长股的风险偏好回落。', -0.04, -0.02),
        ev('AI 投资回报遭质疑，资金从成长板块撤离', '市场开始重新审视资本开支的回报周期，估值出现分化。', -0.045, -0.02)
      ]
    }
  }
];

const STOCK_COUNT = STOCK_DEFS.length;
const FUTURE_COUNT = FUTURE_DEFS.length;

const MACRO_EVENTS = {
  up: [
    ev('央行宣布降准 0.5 个百分点，释放长期流动性', '银行体系可用资金增加，风险资产的估值获得支撑。', 0.008, 0.022),
    ev('稳增长政策加码，市场风险偏好回升', '财政与产业政策同步发力，顺周期与成长板块均获得情绪提振。', 0.006, 0.018),
    ev('海外通胀降温，全球风险资产同步走强', '加息压力缓和，资金重新流入股票与商品市场。', 0.006, 0.016),
    ev('长期资金入市方案落地，机构增量资金可期', '配置盘预期改善，市场对中期资金的供给更有信心。', 0.007, 0.018)
  ],
  down: [
    ev('海外加息预期突然升温，全球风险资产承压', '全球无风险利率上行，成长资产与商品同步承压。', -0.022, -0.008),
    ev('最新经济数据低于预期，盈利担忧升温', '需求与生产指标同步走弱，市场下调顺周期的盈利预测。', -0.02, -0.007),
    ev('汇率波动加大，外资短线流出', '风险偏好收缩，资金降低高波动资产的敞口。', -0.018, -0.006),
    ev('监管收紧信号出现，高估值板块首当其冲', '政策不确定性上升，市场优先卖出估值最贵的资产。', -0.02, -0.008)
  ]
};

const REGIMES = {
  recovery: {
    id: 'recovery', name: '复苏', label: '风险偏好回暖', glyph: '升', drift: 0.0008, vol: 1.02, tone: 'up',
    minDays: 10, maxDays: 20, weight: 28,
    desc: '增长与流动性预期同步改善，股票相对顺风，商品跟随需求分化。',
    newsDetail: '增长与流动性预期同步改善。历史不会简单重复，但风险偏好往往先于盈利修复。'
  },
  range: {
    id: 'range', name: '震荡', label: '多空拉锯', glyph: '平', drift: 0, vol: 0.88, tone: 'flat',
    minDays: 6, maxDays: 13, weight: 26,
    desc: '方向未明，指数来回拉锯；仓位与耐心比预测更重要。',
    newsDetail: '多空力量暂时均衡。没有趋势时，频繁交易会被手续费和情绪慢慢磨损。'
  },
  riskoff: {
    id: 'riskoff', name: '避险', label: '资金收缩', glyph: '退', drift: -0.0011, vol: 1.18, tone: 'down',
    minDays: 7, maxDays: 14, weight: 22,
    desc: '风险偏好回落，高贝塔资产承压；黄金与防御方向可能相对抗跌。',
    newsDetail: '资金从高波动资产撤出，相关性在下跌中往往上升。控制仓位比寻找“避风港”更关键。'
  },
  mania: {
    id: 'mania', name: '狂热', label: '情绪过热', glyph: '热', drift: 0.0024, vol: 1.45, tone: 'up',
    minDays: 5, maxDays: 9, weight: 12,
    desc: '趋势最强，波动也最大。上涨本身就在积累风险，别把杠杆当成信仰。',
    newsDetail: '情绪与资金形成正反馈，价格可以涨得比想象更久，也可以回撤得比想象更快。'
  },
  crisis: {
    id: 'crisis', name: '危机', label: '流动性骤降', glyph: '危', drift: -0.0032, vol: 1.72, tone: 'down',
    minDays: 4, maxDays: 7, weight: 6,
    desc: '相关性趋近于 1，现金与保证金比故事更值钱。',
    newsDetail: '流动性收缩时，几乎所有风险资产都会被抛售。活下来，才有资格谈抄底。'
  }
};

/* ============================================================
   借款产品
   ============================================================ */
const LOAN_PRODUCTS = [
  {
    id: 'flex', name: '随借随还', tag: '灵活', icon: '灵', term: null, termLabel: '无固定期限',
    rate: 0.00045, min: 10000, step: 1000, accent: '#e5ba6e', accentSoft: 'rgba(229,186,110,.10)', accentLine: 'rgba(229,186,110,.26)',
    desc: '没有到期日，适合短差周转。每天按剩余本金计息，有闲钱随时可还。'
  },
  {
    id: 'turn', name: '30日周转', tag: '常用', icon: '周', term: 30, termLabel: '30 天后到期',
    rate: 0.00032, min: 10000, step: 1000, accent: '#ff8a7a', accentSoft: 'rgba(255,102,86,.10)', accentLine: 'rgba(255,102,86,.26)',
    desc: '一笔钱用一个周期，到期自动扣款。适合有明确计划和退出时点的布局。'
  },
  {
    id: 'project', name: '90日项目', tag: '低息', icon: '项', term: 90, termLabel: '90 天后到期',
    rate: 0.00025, min: 50000, step: 10000, accent: '#bda2ff', accentSoft: 'rgba(189,162,255,.10)', accentLine: 'rgba(189,162,255,.26)',
    desc: '利率最低，但期限最长。只有拿得住的中长线机会，才配得上这份低息。'
  }
];
const LOAN_MAP = Object.fromEntries(LOAN_PRODUCTS.map(product => [product.id, product]));

function defaultUi() {
  return {
    view: 'market',
    market: 'stock',
    selected: { stock: STOCK_DEFS[0].id, future: FUTURE_DEFS[0].id },
    range: '3m',
    stockSide: 'buy',
    stockQty: '100',
    futureSide: 'long',
    futureQty: '1',
    newsFilter: 'all',
    savingsAmount: '100000',
    loanInputs: { flex: '100000', turn: '100000', project: '100000' }
  };
}

/* ============================================================
   价格历史生成
   ============================================================ */
function roundAssetPrice(asset, value) {
  if (asset.tick) {
    const stepped = Math.max(asset.tick, Math.round(value / asset.tick) * asset.tick);
    return Number(stepped.toFixed(asset.tick < 1 ? 4 : 2));
  }
  return round2(Math.max(0.01, value));
}

function genCandles(asset, type, count, endDay = 1) {
  const raw = [];
  const limit = type === 'stock' ? 0.10 : asset.limit;
  let cursor = asset.price;
  for (let i = 0; i < count; i++) {
    const prev = cursor;
    const drift = (Math.random() - 0.5) * 0.00028;
    const move = clamp(randn() * asset.vol * 0.82 + drift, -limit * 0.86, limit * 0.86);
    cursor = prev * (1 + move);
    const open = prev * (1 + clamp(randn() * asset.vol * 0.16, -0.018, 0.018));
    const close = cursor;
    const wick = Math.abs(randn()) * asset.vol * 0.28 + asset.vol * 0.12;
    const high = Math.max(open, close) * (1 + wick * rand(0.25, 1));
    const low = Math.min(open, close) * (1 - wick * rand(0.25, 1));
    const volume = Math.max(1, Math.round(asset.baseVolume * rand(0.65, 1.45) * (1 + Math.abs(move) * 6)));
    raw.push({ open, high, low, close, volume });
  }
  const scale = asset.price / raw[raw.length - 1].close;
  const bars = raw.map((c, i) => {
    const open = roundAssetPrice(asset, c.open * scale);
    const close = roundAssetPrice(asset, c.close * scale);
    let high = roundAssetPrice(asset, c.high * scale);
    let low = roundAssetPrice(asset, c.low * scale);
    high = Math.max(open, close, high);
    low = Math.min(open, close, low);
    return { day: endDay - count + 1 + i, open, high, low, close, volume: c.volume };
  });
  const last = bars[bars.length - 1];
  last.close = asset.price;
  last.high = Math.max(last.high, last.open, last.close);
  last.low = Math.min(last.low, last.open, last.close);
  return bars;
}

function buildIndexHistory(stocks) {
  const n = stocks[0].candles.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (const stock of stocks) sum += stock.candles[i].close / stock.candles[0].open;
    raw.push(1000 * (sum / stocks.length));
  }
  const scale = 1000 / raw[raw.length - 1];
  return raw.map(value => round2(value * scale));
}

function cloneAssetDef(def) {
  return {
    ...def,
    events: {
      up: def.events.up.map(item => ({ ...item })),
      down: def.events.down.map(item => ({ ...item }))
    }
  };
}

function ensureUi(target) {
  const defaults = defaultUi();
  const incoming = target.ui && typeof target.ui === 'object' ? target.ui : {};
  const ui = { ...defaults, ...incoming };
  ui.selected = { ...defaults.selected, ...(incoming.selected || {}) };
  ui.loanInputs = { ...defaults.loanInputs, ...(incoming.loanInputs || {}) };
  if (!['market', 'portfolio', 'finance', 'news'].includes(ui.view)) ui.view = 'market';
  if (!['stock', 'future'].includes(ui.market)) ui.market = 'stock';
  if (!['1m', '3m', 'all'].includes(ui.range)) ui.range = '3m';
  if (!['buy', 'sell'].includes(ui.stockSide)) ui.stockSide = 'buy';
  if (!['long', 'short'].includes(ui.futureSide)) ui.futureSide = 'long';
  if (!['all', 'macro', 'stock', 'future'].includes(ui.newsFilter)) ui.newsFilter = 'all';
  if (!target.stocks.some(item => item.id === ui.selected.stock)) ui.selected.stock = target.stocks[0].id;
  if (!target.futures.some(item => item.id === ui.selected.future)) ui.selected.future = target.futures[0].id;
  for (const key of Object.keys(defaults.loanInputs)) ui.loanInputs[key] = String(ui.loanInputs[key] ?? defaults.loanInputs[key]);
  ui.stockQty = String(ui.stockQty ?? '100');
  ui.futureQty = String(ui.futureQty ?? '1');
  ui.savingsAmount = String(ui.savingsAmount ?? '100000');
  target.ui = ui;
  return ui;
}

/* ============================================================
   游戏状态
   ============================================================ */
let state = null;

function createInitialState() {
  const stocks = STOCK_DEFS.map(def => ({
    ...cloneAssetDef(def),
    qty: 0,
    cost: 0,
    realized: 0,
    candles: []
  }));
  stocks.forEach(asset => { asset.candles = genCandles(asset, 'stock', CFG.initialHistory, 1); });

  const futures = FUTURE_DEFS.map(def => ({
    ...cloneAssetDef(def),
    positions: { long: null, short: null },
    realized: 0,
    candles: []
  }));
  futures.forEach(asset => { asset.candles = genCandles(asset, 'future', CFG.initialHistory, 1); });

  const regimeChoice = Math.random() < 0.64 ? 'recovery' : 'range';
  const regime = REGIMES[regimeChoice];
  const macro = {
    id: regime.id, name: regime.name, label: regime.label, glyph: regime.glyph, drift: regime.drift, vol: regime.vol, tone: regime.tone,
    daysLeft: randInt(regime.minDays, regime.maxDays), age: 1, sinceDay: 1
  };

  const initial = {
    version: CFG.version,
    started: false,
    ended: false,
    endReason: null,
    won: false,
    victoryAcknowledged: false,
    day: 1,
    cash: CFG.startCash,
    bank: 0,
    startCash: CFG.startCash,
    target: CFG.target,
    stocks,
    futures,
    loans: [],
    loanSeq: 0,
    rumors: [],
    news: [],
    newsSeq: 0,
    ledger: [],
    ledgerSeq: 0,
    equity: [{ day: 1, value: CFG.startCash }],
    index: 1000,
    indexHistory: buildIndexHistory(stocks),
    macro,
    ui: defaultUi(),
    stats: { trades: 0, maxNetWorth: CFG.startCash, maxDrawdown: 0 },
    createdAt: Date.now(),
    lastSaved: Date.now()
  };
  state = initial;

  addNews({
    kind: 'macro', tag: '开市',
    title: '逆马交易所开市：股票、期货与信用三大市场同步上线',
    detail: `你的启动资金为 ${fmtMoney(CFG.startCash, 0)}。目标是在控制风险的前提下，把净资产做到 ${fmtMoney(CFG.target, 0)}。`,
    impact: 0, tone: 'flat'
  });
  addNews({
    kind: 'macro', tag: '阶段',
    title: `开盘环境：${macro.name}｜${macro.label}`,
    detail: `${REGIMES[macro.id].desc} 阶段环境会随交易日切换，没有哪种风格永远占优。`,
    impact: 0, tone: macro.tone
  });
  addNews({
    kind: 'stock', tag: '科技', assetType: 'stock', assetId: 'xinghe',
    title: '机构调研密集关注 AI 终端产业链',
    detail: '多家机构近期密集调研科技板块。行情不会只朝一个方向走，先看懂价格，再决定下注。',
    impact: 0, tone: 'flat'
  });
  addLedger('system', '开', '账户开立', '启动资金已到账，交易权限已开通。', CFG.startCash, 'gold');
  return initial;
}

function addNews(item) {
  if (!state) return;
  const tone = item.tone || toneOf(item.impact || 0);
  state.newsSeq += 1;
  state.news.unshift({
    id: state.newsSeq,
    day: state.day,
    kind: item.kind || 'macro',
    tag: item.tag || '市场',
    title: item.title,
    detail: item.detail || '',
    impact: Number(item.impact) || 0,
    tone,
    assetType: item.assetType || null,
    assetId: item.assetId || null,
    rumor: !!item.rumor,
    resolved: !!item.resolved
  });
  if (state.news.length > CFG.maxNews) state.news.length = CFG.maxNews;
}

function addLedger(kind, icon, title, detail, amount = null, tone = 'neutral') {
  if (!state) return;
  state.ledgerSeq += 1;
  state.ledger.unshift({
    id: state.ledgerSeq, day: state.day, kind, icon, title, detail,
    amount: amount === null ? null : round2(amount), tone
  });
  if (state.ledger.length > CFG.maxLedger) state.ledger.length = CFG.maxLedger;
}

function saveGame() {
  if (!state) return false;
  try {
    state.lastSaved = Date.now();
    localStorage.setItem(CFG.saveKey, JSON.stringify(state));
    return true;
  } catch (error) {
    console.warn('保存失败：', error);
    return false;
  }
}

function loadGame() {
  try {
    const raw = localStorage.getItem(CFG.saveKey);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.version !== CFG.version || !data.started) return null;
    if (!Array.isArray(data.stocks) || data.stocks.length !== STOCK_DEFS.length) return null;
    if (!Array.isArray(data.futures) || data.futures.length !== FUTURE_DEFS.length) return null;
    if (!Array.isArray(data.equity) || !data.equity.length) return null;
    if (typeof data.cash !== 'number' || typeof data.day !== 'number') return null;
    if (!data.stats) data.stats = { trades: 0, maxNetWorth: data.startCash || CFG.startCash, maxDrawdown: 0 };
    if (!Array.isArray(data.loans)) data.loans = [];
    if (!Array.isArray(data.rumors)) data.rumors = [];
    if (!Array.isArray(data.news)) data.news = [];
    if (!Array.isArray(data.ledger)) data.ledger = [];
    if (!Array.isArray(data.indexHistory) || data.indexHistory.length < 2) data.indexHistory = data.stocks[0].candles.slice(-60).map(c => c.close);
    ensureUi(data);
    return data;
  } catch (error) {
    console.warn('读取存档失败：', error);
    return null;
  }
}

function resetToNewGame(started = true) {
  stopAuto();
  const fresh = createInitialState();
  fresh.started = started;
  saveGame();
  return fresh;
}

