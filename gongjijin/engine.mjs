import { policies, sources, clausesById as byId } from './policies.mjs';
const format = n => Number(n).toLocaleString('zh-CN', {maximumFractionDigits: 2});
const result = (intent, text, ids = []) => ({ intent, text, sources: [...new Set(ids)].map(id => sources[id]).filter(Boolean) });
const normalized = s => String(s ?? '').normalize('NFKC').replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '').replace(/\s+/g, '');
const has = (pattern, text) => pattern.test(text);

function record(intent, ids, mode) {
  const rows = ids.map(id => byId.get(id)).filter(p => p && (p.active || mode === 'agent'));
  return result(intent, rows.map(p => (p.active ? '' : '已失效的旧口径：') + p.text).join('\n'), rows.map(p => p.source));
}

// These revisions couple the old hand-written calculations to the specific clauses checked for them.
// Changed/new text can be quoted immediately; an updated formula must be verified separately.
const checkedRevision = {
  "S1a.1":"c81s0l", "S1a.2":"cu9g7s", "S1a.3":"1i5x8k", "S1a.4":"1pfke5b", "S1a.5":"t9nwyo", "S1a.6":"1f84hzt", "S1a.7":"19m0f6k", "S1a.8":"p6chog", "S1a.9":"zsarz4", "S1a.10":"1lxucco", "S1a.11":"13dyos1", "S1a.12":"1810tk9", "S1a.13":"18l45qt", "S1a.14":"1wnb47m",
  "S1b.1":"by9fxx", "S1b.2":"558lpo",
  "S2.1":"3ewj4a", "S2.2":"11ae09l", "S2.3":"1jtehzo", "S2.4":"ssfxwd", "S2.5":"8f63rd", "S2.6":"1oz23hy",
  "S3.1":"1la2jb9", "S3.2":"1qrmobo", "S3.3":"gdo2rs", "S3.4":"xzx7qq", "S3.5":"88qbg6", "S3.6":"t1jxzg", "S3.7":"xplvpc",
  "S4.1":"1o1j7gc", "S4.2":"14zzw5l", "S4.3":"cb22kf", "S4.4":"15wyjp5",
  "S5.1":"7psd9r",
  "S6.1":"ip9yak", "S6.2":"miqqwq", "S6.3":"1mrz1ol", "S6.4":"5g3o51", "S6.5":"k5eo6s", "S6.6":"l2epji",
  "S7.1":"6wj4kp", "S7.2":"13aw8cs", "S7.3":"1cae9s7", "S7.4":"qezx4r",
  "S8.1":"1wxdfng", "S8.2":"1wjdyhn"
};

const topics = [
  ['fraud', /假材料|虚假材料|套取|套现|骗提|假发票|伪造|合同.{0,10}(?:写高|虚报)|虚增租金/],
  ['account', /(?:公积金|账户).{0,7}(?:余额|还剩|剩下多少)|(?:查|看看|还有|剩下|现在).{0,8}(?:账户里|账户上|账上).{0,7}(?:钱|金额)|(?:账户里|账户上|账上).{0,8}(?:还有|剩下|剩多少|剩了多少|有几块)|(?:查|查询|查查|我的).{0,12}(?:余额|进度)|账户.{0,8}(?:还有|有多少)|我的.{0,10}审批.{0,8}(?:到|进度)|申请.{0,8}(?:到哪|到哪一步|进度)/],
  ['branch', /国管|铁路分中心|中直机关|中央国家机关|中央直属机关/],
  ['property_fee', /物业费/], ['flexible', /灵活就业|自由职业|非全日制|个体工商户/],
  ['loan_gap', /贷款利率|房贷利率|首付|贷款(?:的)?(?:期限|利息)|最长.{0,4}贷.{0,3}年/],
  ['unpaid', /没到账|未到账|未足额|没有到账|到账失败/], ['refund', /退房/],
  ['family', /爸妈|父母|爸爸|妈妈/], ['retirement', /退休|基本养老金/],
  ['exit', /离职|解除劳动关系|封存.{0,6}销户/], ['divorce', /离婚/],
  ['succession', /继承|缴存人死亡/], ['emigration', /出境定居|户口注销/],
  ['rent', /租房|房租|租赁|公租|保租|租金|房租发票|(?:季度|季).{0,6}4500/],
  ['renovation', /装修|装潢/], ['loan', /贷款|能贷|可贷|最多.{0,2}贷|首套|二套|带押过户/],
  ['purchase', /买房|购房|购.{0,6}住房/],
  ['contribution', /工资|月薪|年薪|月均|涨薪|涨到|涨至|缴存基数|缴费基数|缴存比例|缴多少|交多少|扣多少|每月.{0,8}(?:交|缴纳|扣除)|(?:单位|公司|个人).{0,8}(?:交|缴).{0,8}(?:多少|比例)/],
  ['withdrawal', /提取|能提|能取|取出来|取公积金/]
];

function topicOf(text) {
  if (/(?:买哪个|选哪[个套]|小区.{0,6}划算|失业保险|投资理财|天气)/.test(text)) return 'outside';
  if (/装修/.test(text) && /贷款|能贷/.test(text) && /另外|还有|以及|同时|顺便/.test(text)) return 'mixed';
  if (/(?:买房|购房).{0,8}(?:提取|提公积金)|购房提取/.test(text)) return 'purchase';
  return topics.find(([, pattern]) => pattern.test(text))?.[0] ?? 'unknown';
}

// Resolve only short continuations. A new substantive question starts its own calculation.
function contextual(question, history) {
  let previous = '', topic = 'unknown';
  for (const entry of [...(Array.isArray(history) ? history : []), {role:'user', content:question}]) {
    if (entry?.role !== 'user' || typeof entry.content !== 'string') continue;
    const text = normalized(entry.content).slice(0, 4000);
    if (!text) continue;
    const next = topicOf(text);
    const continuation = /^(?:那|如果|假定|假设|改成|换成|按|对[，,]|补充|刚才|我是|其实|我?(?:今年刚|去年|上年)|基数是|比例是)/.test(text);
    const short = text.length <= 36 && /%|成|首套|二套|发票|[一二两三四五六七八九十\d]年|个月|单人|夫妻|一人|两人|\d.*(?:元|万|千|[wk])|北京|上海|国管|商品房|公租房|无房/.test(text);
    const slot = next === topic || next === 'unknown' || (topic === 'withdrawal' && next === 'rent');
    const independentDetails = /(?:每个?月|一个月).{0,12}[零一二两三四五六七八九十百千\d]|[零一二两三四五六七八九十百\d](?:[.\d]*[万千元块wk]|[零一二两三四五六七八九十百]*[万千])/.test(text);
    const standalone = independentDetails && /(?:公积金|贷款|我的账户|房租).*(?:多少|怎么办|咋办|能不能|能否|如何|怎么样)/.test(text) &&
      !(continuation && /改成|换成|改为|调整为/.test(text));
    const follow = previous && slot && !standalone && (continuation || (next === 'unknown' && short) ||
      (topic === 'loan' && short && /^(?:夫妻|两人|单人|一个人|首套|二套)/.test(text)));
    const previousBranch = previous.match(/国管|铁路分中心|中直机关|中央国家机关|中央直属机关/);
    const keepBranch = previousBranch && topic === 'branch' && continuation && ['loan','rent','renovation','exit','contribution'].includes(next) && !/市管|北京中心/.test(text);
    previous = keepBranch ? previousBranch[0] + '，' + text : follow ? (previous + '；' + text).slice(-5000) : text;
    topic = keepBranch ? 'branch' : follow && next === 'unknown' ? topic : next;
  }
  return { text:previous, topic };
}

const numerals = {零:0,〇:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
const numeric = '(?:\\d+(?:\\.\\d+)?(?:万|千|[wWkK])?|[零〇一二两三四五六七八九十百千万]+)';
function number(token) {
  if (!token) return null;
  if (/^\d/.test(token)) {
    const v = parseFloat(token) * (/万|w/i.test(token) ? 10000 : /千|k/i.test(token) ? 1000 : 1);
    return Number.isFinite(v) && v <= 1e12 ? v : null;
  }
  let total = 0, group = 0, digit = 0;
  for (const ch of token) {
    if (ch in numerals) digit = numerals[ch];
    else if (ch === '万') { total += (group + digit || 1) * 10000; group = 0; digit = 0; }
    else { group += (digit || 1) * ({十:10,百:100,千:1000}[ch] ?? 0); digit = 0; }
  }
  return total + group + digit;
}

function matchesAfter(text, label, gap = '(?:大约|大概|约|为|是|按|每月|一个月|每个月|有|了|才|人民币|只有|达到|到|:)*') {
  return [...text.matchAll(new RegExp('(?:' + label + ')' + gap + '(' + numeric + ')', 'gi'))].map(m => number(m[1])).filter(v => v !== null);
}
function bareFollowupMoney(text) {
  const m = text.match(new RegExp('；(?:大约|约|是)?(' + numeric + ')(?:元|块)?[。.!！]?$'));
  return m ? number(m[1]) : null;
}
const lastAfter = (text, pattern, gap) => matchesAfter(text, pattern, gap).at(-1) ?? null;
function percentages(text) {
  return [...text.matchAll(/(\d+(?:\.\d+)?)%|百分之([一二两三四五六七八九十]+)|(?:按|比例(?:是|为)?)([一二两三四五六七八九十]+|\d+)(?:个点|个百分?点|(?:呢|算|计算|缴存|档)(?![元万千]))/g)].map(m => number(m[1] || m[2] || m[3]));
}

// Keep a range or inequality as supplied. A qualified wage cannot be promoted to an exact base.
function wageEvidence(text, label) {
  const gap = '(?:大约|大概|约|为|是|按|每月|有|了|才|人民币|只有|达到|:)*';
  const bound = '(?:不到|不超过|低于|不足|少于|小于|超过|高于|大于|至少|不低于|至多|最多)';
  const expr = new RegExp('(?:' + label + ')' + gap + '(' + bound + ')?(' + numeric + ')(?:元)?(?:[-~～—至到](' + numeric + ')(?:元)?)?(以下|以内|以上|及以上|及以下)?', 'gi');
  const m = [...text.matchAll(expr)].at(-1);
  if (!m) return null;
  let low = number(m[2]);
  const high = number(m[3]) ?? low;
  const unit = m[3]?.match(/[万千wk]$/i)?.[0];
  if (unit && low < 100 && !/[百千万wk]/i.test(m[2])) low *= /万|w/i.test(unit) ? 10000 : 1000;
  return {low, high, bound:m[1] || m[4], range:Boolean(m[3])};
}

function selectedRates(text) {
  const latest = text.split('；').reverse().find(part => percentages(part).length) || '';
  const correction = latest.split(/(?:改(?:成|为|按|用)|调整(?:为|成)|换(?:成|为)|实际上(?:是|按))/).at(-1);
  const rates = percentages(correction);
  if (rates.length > 1 && !/(?:分[别档]|各|比较|对比|[和与及、]|以及|[~～至到-]|或)/.test(correction)) return [rates.at(-1)];
  return [...new Set(rates)];
}

function contribution(text, mode, day) {
  const reply = (msg, ids = ['S4','annual']) => result('contribution', msg, ids);
  const dated = [...text.matchAll(/(20\d{2})年(?:(\d{1,2})月|(?:度|住房公积金年度|缴存年度)|(?=的?(?:公积金|缴存|缴费|基数|上限|下限)))/g)].filter(m =>
    !/^(?:的)?(?:工资|月均工资|月平均工资|收入)/.test(text.slice(m.index + m[0].length)));
  const period = dated.at(-1);
  const year = period ? Number(period[1]) - (period[2] && Number(period[2]) < 7 ? 1 : 0) : null;
  if (year === 2025 && mode === 'agent') return record('contribution',['S5.1'],mode);
  if ((year !== null && year !== 2026) || (year === null && (day < '2026-07-01' || day > '2027-06-30')))
    return reply('本地缴存测算覆盖2026年7月1日至2027年6月30日。所问期间应核对对应年度通知。');
  if (/年薪|税后|到手/.test(text) && !/税前月薪|核定.{0,4}基数|上年.{0,5}月均/.test(text))
    return reply('按上年度税前月平均工资核定。你工资单上的缴存基数，或上年度税前月平均工资是多少？');
  if (/基本生活费|缓缴|困难单位|困难企业|降缴|降低.{0,4}比例/.test(text))
    return record('contribution', /生活费/.test(text) ? ['S4.2'] : ['S4.4'],mode);
  if (/(?:缴存|缴费)?基数.{0,5}(?:上限|下限|最低|最高)|(?:上限|下限).{0,4}多少/.test(text) && !/月薪|工资/.test(text))
    return reply('北京2026缴存年度（2026年7月—2027年6月）月基数上限36,348元、一般下限2,540元；领取基本生活费职工的下限为1,778元。');
  if (/新入职|新参加工作|新调入|首次工作/.test(text) && !/核定.{0,4}基数|缴存基数(?:是|为)?[0-9]/.test(text))
    return reply('新参加工作或新调入职工按本人当月工资确定月缴存额。请提供单位核定的缴存基数，即可试算。',['rules']);
  const base = wageEvidence(text,'(?:公积金|核定|实际|缴存|缴费|工资单上)?(?:缴存)?基数');
  const prior = wageEvidence(text,'(?:去年|上年(?:度)?|2025年)(?:的|全年)?(?:税前)?(?:月平均工资|平均月工资|月均工资|平均工资|平均月薪|月均|平均|月薪|工资)');
  const salary = wageEvidence(text,'月薪|月平均工资|月均工资|月工资|工资|涨到|涨至');
  const bare = bareFollowupMoney(text);
  const wage = base ?? prior ?? salary ?? (bare === null ? null : {low:bare,high:bare});
  if (wage?.bound)
    return reply('你给的是工资或基数的界限，无法确定每月的准确扣款。你的核定缴存基数或上年度月平均工资具体是多少？');
  if (!wage || (!base && !prior && /(?:去年|上年).{0,12}(?:没|未|不到|低于).{0,4}(?:上限|封顶)/.test(text))) {
    if (/比例/.test(text) && !/工资|月薪|基数/.test(text))
      return reply('北京普通单位在5%至12%之间确定缴存比例，实际档位可查工资单或问单位人事。');
    return reply('一般在职职工按上年度月平均工资核定基数。你的核定月基数或上年度月平均工资是多少？');
  }
  if (wage.low <= 0 || wage.high < wage.low || /(?:月薪|工资|基数)(?:是|为)?[-负]/.test(text))
    return reply('请核对金额或区间上下限，可按“月工资1万到2万元”填写。');
  if (base && (wage.low < 2540 || wage.high > 36348))
    return reply('北京普通职工的核定基数范围是2,540至36,348元。你给出的金额是工资，还是工资单上已核定的缴存基数？');
  const rates = selectedRates(text);
  const rateTurn = text.split('；').reverse().find(part => percentages(part).length) || '';
  if (/(?:个人|本人).{0,5}\d+%.{0,10}(?:单位|公司).{0,5}\d+%|(?:单位|公司).{0,5}\d+%.{0,10}(?:个人|本人).{0,5}\d+%/.test(rateTurn) && new Set(percentages(rateTurn)).size > 1)
    return reply('北京普通职工个人与单位的缴存比例应一致。你给出的两档不同，建议核对工资单上的比例。',['rate']);
  if (rates.some(r => !Number.isInteger(r) || r < 5 || r > 12)) return reply('普通缴存选5%至12%的整档比例。单位获批降低比例的，按其批准情况核算。');
  const capped = value => Math.min(36348,Math.max(2540,value));
  const lowBase = capped(wage.low), highBase = capped(wage.high);
  const amount = (value,r) => Math.round(Math.round(value * 100) * r / 10000);
  const span = (a,b) => a === b ? format(a) : format(a) + '～' + format(b);
  const baseText = span(lowBase,highBase);
  let label = base ? '按核定基数' + baseText + '元' :
    prior ? '按上年度月均工资核定，缴存基数为' + baseText + '元' :
    wage.low >= 36348 ? '若你的缴存基数已达北京本年度上限36,348元' : '若所报月工资等于上年度月均工资，按基数' + baseText + '元估算';
  const lines = (rates.length ? rates : [null]).map(r => {
    const low = amount(lowBase,r ?? 5), high = amount(highBase,r ?? 12);
    const cash = span(low, high);
    const personalAndUnit = low === high ? '个人每月扣' + cash + '元，单位缴' + cash + '元' : '个人每月扣' + cash + '元，单位缴同额';
    return '按' + (r == null ? '5%至12%' : r + '%') + '，' + personalAndUnit + '，合计到账' + span(2*low,2*high) + '元。';
  });
  label += (rates.length > 1 ? '。\n' : '，') + lines.join('\n');
  if (!base && !prior && /刚涨|涨薪|涨到|调薪/.test(text)) label += '今年涨薪通常不直接改变按上年度工资核定的基数。';
  const refs = ['S4','annual','rounding'];
  if (lowBase - amount(lowBase,rates.length ? Math.max(...rates) : 12) < 2540) { label += '若扣款后工资低于最低工资标准，个人月缴额可按规定降低。'; refs.push('rules'); }
  return reply(label,refs);
}

function loan(text) {
  const reply = msg => result('loan', msg, ['S6','S6-original']);
  if (/结清|再次购房|带押过户/.test(text)) return reply(byId.get('S6.5')?.text || '缺少相关贷款条款。');
  if (/上浮|城六区|绿[色建]|多子女|二孩/.test(text)) return reply(byId.get('S6.3')?.text || '缺少贷款上浮条款。');
  if (/每(?:交|缴存)?(?:一|1)年|每年/.test(text)) return reply('单人缴存每满一年对应20万元，夫妻双方缴存每年对应40万元，按年限较长的一方计算。未满一整年按一整年计算。');
  const couples = /夫妻(?:双方)?(?:都|均|共同)?(?:有)?(?:在)?(?:缴|交)|双方(?:都)?(?:缴|交)|两人(?:都)?(?:缴|交)|两个人(?:都)?(?:缴|交)|(?:爱人|老婆|丈夫|妻子|老公).{0,3}(?:都|各)(?:有)?(?:缴|交)/.test(text);
  const single = /一个人|单人|一人缴|1人缴|只有我|仅一人|只有一人/.test(text);
  const first = /首套|第一套/.test(text), second = /二套|第二套/.test(text);
  const years = [...text.matchAll(new RegExp('(' + numeric + ')(?:年(?!度)|个?月)', 'g'))]
    .filter(m => !(/(?:^|\D)20\d{2}年/.test(m[0]) || /^(?:月|度|的政策)/.test(text.slice(m.index + m[0].length))))
    .map(m => number(m[1]) * (m[0].endsWith('月') ? 1 : 12));
  // For a spell such as “4年7个月”, combine the two units before rounding up.
  const combined = [...text.matchAll(new RegExp('(' + numeric + ')年(?:零|又|多)?(' + numeric + ')个?月','g'))]
    .map(m => number(m[1]) * 12 + number(m[2]));
  const duration = Math.ceil(Math.max(0, ...years, ...combined) / 12);
  if (!duration) {
    if ((first || second) && /最高|最多|上限/.test(text)) return reply((second ? '二套' : '首套') + '普通最高额度为单人' + (second ? 100 : 120) + '万元、夫妻双方' + (second ? 200 : 240) + '万元；符合城六区外首套、绿色建筑或多子女等条件可上浮，单人最多上浮60万元、夫妻双方最多上浮100万元。实际额度还受缴存年限和还款能力限制。');
    return reply('贷款要看缴存年限、单人或夫妻双方缴存，以及首套或二套。' + (couples ? '你们当中缴存较久的一方交了几年？' : single ? '你累计缴存了几年？' : '是单人缴存，还是夫妻双方都缴存？'));
  }
  const capped = pair => Math.min(duration * (pair ? 40 : 20), pair ? (second ? 200 : 240) : (second ? 100 : 120));
  if (!single && !couples) return reply('按' + duration + '年计算，单人缴存对应' + Math.min(duration*20,120) + '万元，夫妻双方对应' + Math.min(duration*40,240) + '万元（按年限较长者）。这两个数按首套普通上限估算，实际额度还看房屋套数及还款能力。');
  if (!first && !second && duration * (couples ? 40 : 20) > (couples ? 200 : 100))
    return reply('按' + duration + '年和普通上限估算：首套最多' + capped(couples) + '万元，二套最多' + (couples ? 200 : 100) + '万元；实际额度还看还款能力。');
  return reply('按' + (couples ? '夫妻双方缴存、年限较长一方' : '单人缴存') + duration + '年计算，每年' + (couples ? 40 : 20) + '万元，按普通上限可贷至' + capped(couples) + '万元；实际额度还看还款能力。');
}

function renovation(text) {
  const invoice = lastAfter(text,'发票金额|装修发票|增值税发票|装修(?:费|款|花了|花费|总价|金额)|发票') ?? bareFollowupMoney(text);
  const rule = '北京自住住房产权人或配偶可凭具备资质企业开具的装修增值税发票提取，最高为发票金额的50%，每套最多25万元；同一产权人就同一住房再次提取须间隔10年。';
  if (invoice === null || invoice <= 0) return result('renovation',rule + (/多少|额度/.test(text) ? '你的装修发票金额是多少？' : ''),['S6','S6-original']);
  return result('renovation','若合规发票金额为' + format(invoice) + '元，按50%并计入每套25万元上限，最多可提' + format(Math.min(invoice/2,250000)/10000) + '万元。',['S6','S6-original']);
}

function rent(text, mode) {
  const reply = (msg, ids = ['S3']) => result('rent',msg,ids);
  if (/房租.{0,16}(?:超过|高于).{0,6}工资|工资.{0,4}比例.{0,6}(?:能提|才能)/.test(text))
    return reply('2026年9月20日起施行的条例取消了房租须超过家庭工资一定比例的门槛。北京通常要求本人和配偶在京无自有住房、在京租房，且连续足额缴存满3个月。',['S7','S3']);
  if (/多子女|二孩|两个孩子|二胎/.test(text)) return record('rent',['S2.5','S3.4'],mode);
  if (/公租房|保租房|保障性租赁住房/.test(text)) return record('rent',['S3.5'],mode);
  if (/条件|资格|没房|无自有住房|雄安|缴存.*(?:够|满).*个月/.test(text)) return record('rent',['S3.1'],mode);
  if (/有效期|多久.{0,5}(?:续|到期)|到期.{0,8}(?:重|再)/.test(text)) return record('rent',['S2.4'],mode);
  if (/季度|4500|1500|6000.{0,6}到账/.test(text)) {
    const msg = '无发票租房现行标准为每月2,000元，新申请按月提取，有效期一年。2023年6月5日调整时，原按季领取的旧申请从下次支付起至当期事项到期前才按每季6,000元发放；到期重新申请即按月提取。';
    return reply(msg + (mode === 'agent' ? '\n已失效的旧口径为每季4,500元、每月1,500元。' : ''), mode === 'agent' ? ['S2','S1b'] : ['S2']);
  }
  if (/(?:没有|无|没)(?:有)?(?:租房)?发票|无票/.test(text)) {
    if (/共享|配偶|一起/.test(text)) return reply('无发票租房提取需夫妻双方各自申请，不能共享。',['S2']);
    return reply('无发票租房每月可提2,000元。本人凭身份证或人脸识别，可在网上业务平台、北京公积金APP、京通或柜台办理；有效期一年，到期需重新申请。');
  }
  if (/商品房|商品住房|发票|共享/.test(text)) {
    const rentAmount = lastAfter(text,'发票月租金|月租金|房租|租金|月租');
    const invoice = lastAfter(text,'发票金额|发票总额');
    const months = lastAfter(text,'租期|租赁月数');
    const monthly = rentAmount ?? (invoice && months ? invoice/months : null);
    const payments = matchesAfter(text,'月公积金缴存额|公积金月缴存额|月缴存额|月缴存|每月缴存|缴存额');
    if (monthly && payments.length && !/材料|办理|备案|到期/.test(text)) {
      const shared = /共享|两人合计/.test(text);
      const paid = shared ? payments.slice(-2).reduce((a,b) => a+b,0) : payments.at(-1);
      return reply('按' + (shared ? '夫妻共享' : '有发票商品住房') + '计算，每月取租金' + format(monthly) + '元与' + (shared ? '双方月缴存合计' : '月缴存额') + format(paid) + '元的较低值，最多可提' + format(Math.min(monthly,paid)) + '元。',shared ? ['S2','S3'] : ['S3']);
    }
    return record('rent', /共享/.test(text) ? ['S2.6'] : ['S3.3'],mode);
  }
  if (/流程|怎么办|办理|怎么提/.test(text)) return reply('一般须连续足额缴存满3个月、本人及配偶在京无房并租住。可通过北京公积金APP、京通或柜台办理。无发票只需身份证或人脸识别；有发票的商品住房还需租房发票和租赁合同备案编号。');
  return reply('无发票租房每月2,000元。有发票的普通商品住房取发票月租金与月缴存额的较低值。你租的住房属于哪一种？',['S2','S3']);
}

function branch(text) {
  if (/不知道|不清楚|怎么查|如何查|怎么区分/.test(text)) return result('branch','可先问单位人事或财务缴存在哪个管理中心，也可通过北京公积金APP或12329查询。确认后再按所属中心办理。',['S3','service']);
  const national = /国管|中央国家机关/.test(text);
  if (national && /贷款|能贷|首套|二套/.test(text)) {
    if (/8月8日|受理|之前|发放/.test(text)) return record('branch',['S8.2']);
    return result('branch','据国管政策的媒体报道，单人首套最高120万元、二套100万元，夫妻双方首套240万元、二套200万元。符合上浮条件的夫妻首套最高可达340万元。新口径适用于2026年8月8日起受理的贷款，以国管中心官方通知为准。',['S8']);
  }
  return result('branch',(national ? '中央国家机关分中心' : /铁路/.test(text) ? '北京铁路分中心' : '中共中央直属机关分中心') + '的业务按所在分中心规定办理。请向本单位经办人或所属中心核对具体条件、额度和材料。',['S3']);
}

const foreignCity = /上海|广州|深圳|杭州|苏州|成都|重庆|武汉|南京|长沙|西安|青岛|沈阳|郑州|合肥|厦门|福州|大连|宁波|无锡|济南|南昌|长春|哈尔滨|南宁|昆明|海口|石家庄|贵阳|兰州|太原|乌鲁木齐|珠海|佛山|东莞|天津|河北|浙江|广东|江苏|福建|四川|湖北|湖南|河南|山东|辽宁|陕西|安徽|江西|吉林|黑龙江|广西|海南|山西|新疆|甘肃|贵州|云南|内蒙古|青海|宁夏|西藏|(?:在外地|外地的公积金|外地(?:市)?缴存)/;
const policyExplanations = new Set(['retirement','exit','family','divorce','succession','emigration','property_fee','flexible','refund','unpaid','rent','purchase','withdrawal']);

function dispatch(text, topic, mode, day) {
  if (topic === 'outside') return result('outside','这里提供北京住房公积金政策和金额测算。选房、投资或其他险种需咨询对应机构。');
  if (topic === 'account') return result('account','个人余额和审批进度可通过北京公积金APP、京通或12329查询。这里无法读取个人账户，请勿提供身份证号和账号。',['service']);
  const purchaseElsewhere = /(?:京外|北京以外|外地|天津|河北).{0,6}(?:购房|买房|住房)|(?:购房|买房).{0,4}(?:京外|外地|天津|河北)/.test(text);
  const explicitBeijing = /(?:在)?北京(?:市管)?(?:交的|缴纳|缴存)|在京缴存|缴存地(?:是|在|为)?北京/.test(text);
  const residenceOnly = /(?:户口|户籍|老家|身份证).{0,6}(?:在|是|属)|(?:籍|户口|户籍|人)[，,。]/.test(text);
  if (/(?:不在|并非在|不是在|不是)(?:北京|京)(?:市管)?(?:缴存|缴纳|缴费|交|工作|上班)/.test(text))
    return result('jurisdiction','请按实际缴存地的公积金政策办理，可向当地住房公积金管理中心核实。');
  if (foreignCity.test(text) && !(explicitBeijing && (purchaseElsewhere || residenceOnly)) &&
      !(topic === 'purchase' && purchaseElsewhere && !/异地缴存|在(?:天津|河北)缴/.test(text)))
    return result('jurisdiction','这里收录的是北京政策。其他城市的缴存基数、提取额度和办理条件，请查当地住房公积金管理中心。');
  const edited = editedPolicyAnswer(text, topic, mode, day);
  if (edited) return edited;
  if (topic === 'fraud') return result('fraud','虚构租金或伪造材料属于违规提取，金额明显失实会被核查。核实后须退回违规款项、冻结账户并记入不良信息库，五年内不予提取和贷款。',['S1a','S3']);
  if (topic === 'branch') return branch(text);
  if (topic === 'mixed') return result('mixed',renovation(text).text + '\n贷款另算。夫妻双方缴存按年限较长的一方每年40万元；请补充缴存年限和首套或二套。',['S6','S6-original']);
  if (topic === 'loan_gap') return result('uncovered','当前知识库没有收录这项贷款参数，请查北京住房公积金管理中心官网或拨打010-12329确认。',['service']);
  if (topic === 'contribution') return contribution(text,mode,day);
  if (topic === 'loan') return loan(text);
  if (topic === 'renovation') return renovation(text);
  if (topic === 'rent') return rent(text,mode);
  if (topic === 'property_fee') return result(topic,'2026年9月20日起，自住住房物业费列入可提取范围。资料未载北京具体办理办法，可拨010-12329核对材料和流程。',['S7']);
  if (topic === 'flexible') return result(topic,'2026年9月20日起，个体工商户、非全日制从业人员等灵活就业人员可以自愿缴存。资料未载北京具体办理办法，可拨010-12329核对。',['S7']);
  if (topic === 'exit') {
    if (/港澳|外籍|台湾/.test(text)) return record(topic,['S1a.8'],mode);
    if (/非京|非本市|外地户口|不是北京|不是京籍/.test(text)) return record(topic,['S1a.7'],mode);
    return result(topic,'离职销户取决于户籍和账户封存时间。你的户籍属于京籍、非京籍还是外籍及港澳台？',['S1a']);
  }
  const fixed = {refund:['S1a.12'], unpaid:['S1a.13'],
    family:['S1a.3'],retirement:['S1a.6'], divorce:['S1a.11'], succession:['S1a.10'], emigration:['S1a.9']};
  if (fixed[topic]) return record(topic,fixed[topic],mode);
  if (topic === 'purchase') {
    if (purchaseElsewhere && /全款/.test(text)) return record(topic,['S1a.4'],mode);
    if (/已经|之前|先租|租房提取后/.test(text) && /租房/.test(text)) return record(topic,['S1a.5'],mode);
    return result(topic,'购房提取的条件和材料取决于房屋所在地及支付方式。住房在北京还是外地，准备全款购买还是贷款购买？',['S1a']);
  }
  if (topic === 'withdrawal') {
    if (/本人|个人办|单位.{0,4}办|自己办/.test(text)) return record(topic,['S1a.2'],mode);
    if (/哪些|种类|什么情况|什么情形|可提取的情形/.test(text)) return record(topic,['S1a.1','S7.2'],mode);
    return result(topic,'提取金额取决于用途。你要办理租房、购房、装修，还是退休或离职销户提取？',['S1a']);
  }
  return result('unknown','这条问题还没有匹配到可靠的本地政策。可以说一下要办的业务，例如缴存、租房提取或贷款；也可拨打北京公积金热线010-12329。',['service']);
}

const serviceNames = {
  rent:'租房提取', renovation:'装修提取', mixed:'装修提取和购房贷款', contribution:'缴存金额、基数或比例',
  loan:'公积金贷款', branch:'分中心政策', unpaid:'约定提取未到账', divorce:'离婚分割提取', refund:'退房后处理提取款',
  account:'个人账户查询', fraud:'核实违规提取风险', purchase:'购房提取', exit:'离职销户', retirement:'退休销户',
  family:'为亲属提取', flexible:'灵活就业缴存', property_fee:'物业费提取', withdrawal:'提取用途',
  succession:'继承提取', emigration:'出境定居销户', outside:'咨询范围', uncovered:'未收录的贷款参数', jurisdiction:'其他地区政策'
};

function forAgent(answer, text) {
  const notice = answer.evidenceIds ? [answer.text] : answer.text.split('\n已失效的旧口径为');
  let reference = notice[0], old = notice[1] ? '每季或每月的旧标准已失效：' + notice[1] + ' 现行依据见2023年租房提取通知。' : '无';
  if (!answer.evidenceIds && answer.intent === 'contribution' && /(?:2025年|35[,]?811|35811)/.test(text) && /已被|2025 住房公积金年度/.test(reference)) {
    old = '2025缴存年度基数上限35,811元，适用期截至2026年6月30日。';
    reference = '核算历史月份应选对应年度标准。2026年7月起适用2026年度通知。';
    answer.sources = [sources.S5,sources.S4].filter(Boolean);
  }
  if (answer.evidenceIds && !['jurisdiction','account','outside','fraud'].includes(answer.intent)) {
    const archived = updatedRows.filter(p => !p.active && inScope(p,text,answer.intent))
      .map(p => ({p,score:relevantScore(text,p)})).filter(m => m.score >= 4)
      .sort((a,b) => b.score-a.score)[0]?.p;
    if (archived) {
      old = '已失效，仅供核对历史办理口径。' + archived.text;
      answer.sources = [...new Map([...answer.sources,sources[archived.source]].map(s => [s.id,s])).values()];
      answer.evidenceIds = [...answer.evidenceIds,archived.id];
    }
  }
  const question = reference.match(/[^。；！\n？]*[？?]/g)?.at(-1)?.trim();
  const short = reference.split(/[。\n]/).filter(Boolean)[0] || reference;
  const sections = {
    '诉求':serviceNames[answer.intent] || '确认咨询业务',
    '参考答案':reference,
    '推荐话术':notice[1] ? '您现在申请无发票租房提取，每月可提2,000元，按月领取。您记得的每月1,500元是旧标准。' : short.replace(/^[^：]{1,12}：/,'') + (/[？?]$/.test(short) ? '' : '。'),
    '需追问':question || '无',
    '已失效条款提醒':old
  };
  return {...answer, sections, text:Object.entries(sections).map(([label,value]) => '【' + label + '】' + value).join('\n')};
}

export function answerQuestion(question, history = [], options = {}) {
  const mode = options?.mode === 'agent' ? 'agent' : 'citizen';
  const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0,10);
  const ctx = contextual(question, history);
  const answer = dispatch(ctx.text,ctx.topic,mode,day);
  answer.canUseModel = policyExplanations.has(answer.intent) && !/[？?]|[0-9一二三四五六七八九十百千万][,0-9]*(?:元|万元)/.test(answer.text);
  // Only an unresolved intent or a missing input that is expressed colloquially warrants interpretation.
  const clarification = /[？?]/.test(answer.text);
  const interpretable = ['contribution','rent','loan','renovation','purchase','withdrawal','exit'];
  answer.needsSemantic = !answer.evidenceIds && !!ctx.text &&
    (answer.intent === 'unknown' || (clarification && interpretable.includes(answer.intent)));
  return mode === 'agent' ? forAgent(answer, ctx.text) : answer;
}

function grams(text) {
  const clean = normalized(text).replace(/住房公积金|公积金|市民来电|请问|可以|多少|怎么|请帮我/g,'');
  return new Set(Array.from({length: Math.max(0, clean.length - 1)}, (_, i) => clean.slice(i, i + 2)));
}

// Returns local source fragments for the optional server-side model. Never exposes unrelated historical or branch records.
export function retrievePolicy(question, history = [], options = {}) {
  const {text,topic} = contextual(question,history);
  const answer = answerQuestion(question,history,options);
  if (answer.evidenceIds) return answer.evidenceIds.map(id => byId.get(id)).filter(Boolean).map(excerpt);
  if (['unknown','jurisdiction','outside','account','uncovered'].includes(answer.intent)) return [];
  const ids = new Set(answer.sources.map(s => s.id));
  if (ids.has('S6-original')) ids.add('S6');
  if (ids.has('annual')) ids.add('S4');
  const words = grams(text);
  const candidates = policies.filter(p => ids.has(p.source) &&
      (p.active || options.mode === 'agent') && (topic === 'branch' ? p.scope === '国管' || p.id === 'S3.7' : p.scope !== '国管'));
  return candidates.map(p => {
    const evidence = grams(p.text);
    const score = [...words].reduce((s,w) => s + Number(evidence.has(w)),0) + (answer.text.includes(p.text) ? 50 : 0);
    return {p,score};
  }).sort((a,b) => b.score - a.score).slice(0,4).map(({p}) => {
    return excerpt(p);
  });
}

function excerpt(p) {
  const src = sources[p.source];
  return {id:p.id, sourceId:src.id, title:src.title, url:src.url, text:p.text, active:p.active, scope:p.scope, date:p.date, type:p.type};
}

// Dependencies describe the original policy clauses used by the templates above.
// Text changes, moving a clause to a different authority, or disabling it require recalibration.
const prerequisites = {
  contribution:['S4.1','S4.2','S4.3','S4.4'], loan:['S6.2','S6.3','S6.4','S6.5'],
  renovation:['S6.6'], mixed:['S6.2','S6.4','S6.6'],
  rent:['S2.1','S2.2','S2.3','S2.4','S2.5','S2.6','S3.1','S3.2','S3.3','S3.4','S3.5'],
  branch:['S3.7'], property_fee:['S7.1','S7.2','S7.4'], flexible:['S7.1','S7.3','S7.4'],
  fraud:['S1a.14','S3.6'], family:['S1a.3'], retirement:['S1a.6'], exit:['S1a.7','S1a.8'],
  divorce:['S1a.11'], succession:['S1a.10'], emigration:['S1a.9'], unpaid:['S1a.13'],
  refund:['S1a.12'], purchase:['S1a.4','S1a.5'], withdrawal:['S1a.1','S1a.2','S7.2']
};

function relatedClauses(topic, text, mode) {
  if (topic === 'branch' && /国管|中央国家机关/.test(text) && /贷款|能贷|首套|二套/.test(text)) return ['S8.1','S8.2'];
  if (topic === 'contribution' && mode === 'agent' && /2025年|35[,]?811/.test(text)) return [...prerequisites.contribution,'S5.1'];
  if (topic === 'rent' && /季度|4500|1500|6000.{0,6}到账/.test(text))
    return mode === 'agent' ? ['S2.3','S2.4','S1b.1','S1b.2'] : ['S2.3','S2.4'];
  if (topic === 'rent' && /(?:没有|无|没)(?:有)?(?:租房)?发票|无票/.test(text))
    return /共享|配偶|一起/.test(text) ? ['S2.6'] : ['S3.2','S2.3','S2.4'];
  if (topic === 'rent' && /工资.{0,4}比例|房租.{0,16}(?:超过|高于)/.test(text)) return [...prerequisites.rent,'S7.1','S7.2'];
  if (topic === 'contribution' && !/缓缴|困难|降缴|降低.{0,4}比例|[0-4]%/.test(text)) return ['S4.1','S4.2','S4.3'];
  return prerequisites[topic] || [];
}

function revision(row) {
  let value = 2166136261;
  for (const ch of [row.id,row.source,row.date,row.scope,row.type,row.active,row.text].join('\x1f'))
    value = Math.imul(value ^ ch.codePointAt(0), 16777619);
  return (value >>> 0).toString(36);
}

let indexedRows, checkedIds, updatedRows;
function indexRevisions() {
  if (indexedRows === policies) return;
  checkedIds = new Set();
  updatedRows = [];
  for (const row of policies) {
    if (checkedRevision[row.id] === revision(row)) checkedIds.add(row.id);
    else updatedRows.push(row);
  }
  indexedRows = policies;
}

function inScope(row,text,topic) {
  if (row.scope === '全国') return true;
  if (topic === 'branch' && /国管|中央国家机关/.test(text)) return /国管|中央国家机关/.test(row.scope) || row.id === 'S3.7';
  if (topic === 'branch') return row.id === 'S3.7' || text.includes(row.scope);
  if (['北京','北京市','北京市管','市管'].includes(row.scope)) return true;
  return text.includes(row.scope);
}

function relevantScore(text, row) {
  const title = sources[row.source].title;
  const words = grams(text), titleGrams = grams(title), bodyGrams = grams(row.text);
  let common = 0, titleCommon = 0;
  for (const term of words) {
    if (bodyGrams.has(term)) common++;
    if (titleGrams.has(term)) titleCommon++;
  }
  if (text.toLowerCase().includes(row.source.toLowerCase()) && row.source.length > 4) return 100;
  return common + titleCommon + (normalized(title).length >= 2 && text.includes(normalized(title)) ? 8 : 0);
}

const searchTerms = {
  contribution:'缴存基数上限缴存比例', loan:'贷款额度缴存年限', renovation:'装修提取发票金额',
  rent:'租房提取', mixed:'装修提取贷款额度', flexible:'灵活就业', property_fee:'物业费'
};

function editedPolicyAnswer(text, topic, mode, day) {
  indexRevisions();
  const ids = relatedClauses(topic,text,mode);
  const ready = ids.every(id => checkedIds.has(id));
  const rank = row => relevantScore(text, row);
  const current = updatedRows.filter(p => p.active && p.date <= day && inScope(p,text,topic));
  // Newly published material can answer a new topic or replace an old answer when it is a direct match.
  // Related words in the same broad document title alone are insufficient to choose an unrelated clause.
  const matches = current.map(p => ({p, score:rank(p)})).sort((a,b) => b.score-a.score || b.p.date.localeCompare(a.p.date));
  let selected = matches.filter(m => m.score >= 4 && (ids.includes(m.p.id) || !Object.hasOwn(checkedRevision,m.p.id)));
  if (ready && !selected.length && ['contribution','loan','renovation'].includes(topic)) {
    const latestRule = ids.map(id => byId.get(id)?.date || '').sort().at(-1);
    selected = current.filter(p => !Object.hasOwn(checkedRevision,p.id) && p.date >= latestRule)
      .map(p => ({p,score:relevantScore(searchTerms[topic],p)}))
      .filter(m => m.score >= 7).sort((a,b) => b.score-a.score || b.p.date.localeCompare(a.p.date));
  }
  if (!ready && !selected.length) {
    // A revised required clause is the strongest evidence for an otherwise incomplete calculation.
    // Do not synthesize a number from the remaining unchanged portions of a partially updated rule.
    selected = matches.filter(m => ids.includes(m.p.id));
    if (!selected.length && searchTerms[topic]) {
      const terms = searchTerms[topic];
      selected = current.filter(p => !Object.hasOwn(checkedRevision,p.id) && relevantScore(terms,p) >= 5)
        .map(p => ({p,score:rank(p)})).sort((a,b) => b.score-a.score);
    }
  }
  if (selected.length) {
    const top = selected[0].p;
    const prefix = ['contribution','loan','renovation','rent','mixed'].includes(topic)
      ? '相关条款已更新，计算规则待复核。当前有效条款如下。\n' : '';
    return {...result(topic === 'unknown' || topic === 'loan_gap' ? 'policy_document' : topic,prefix + top.text,[top.source]), evidenceIds:[top.id]};
  }
  if (ready) {
    if (mode === 'agent' && updatedRows.some(p => !p.active && inScope(p,text,topic) && rank(p) >= 4))
      return {...result(topic,'当前未找到与该历史材料匹配的现行条款，请核对现行文件。',['service']),evidenceIds:[]};
    return null;
  }
  if (topic === 'fraud') return {...result(topic,'请按真实情况办理。当前知识库缺少核实这项行为与处理后果的有效条款。',['service']), evidenceIds:[]};
  return {...result(topic,'当前知识库缺少已核实、适用于这一问题的有效条款。请查现行官方文件或拨打北京公积金热线010-12329。',['service']), evidenceIds:[]};
}
