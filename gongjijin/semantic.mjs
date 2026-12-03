import { answerQuestion } from './engine.mjs';
import { validateSemanticFrame } from './semantic-contract.mjs';
export { SEMANTIC_SYSTEM_PROMPT, validateSemanticFrame } from './semantic-contract.mjs';

// The model names the role of a quoted phrase. Insert only locally owned labels into the original
// question, next to their evidence; amounts, units, limits, negations and remaining words stay in place.
const digits = '(?:[0-9０-９]+(?:[,，][0-9０-９]{3})*(?:[.．][0-9０-９]+)?(?:万|千|[wWkK])?|[零〇一二两三四五六七八九十百千万]+)';
const bound = '(?:至少|至多|最多|不低于|不超过|不到|不足|高于|超过|低于|少于|大于|小于)';
const limit = bound + '?';
const money = new RegExp(limit + digits + '(?:\\s*(?:元|块钱|块))?(?:\\s*[-~～—至到]\\s*' + digits + '(?:元|块钱|块)?)?', 'g');
const normalize = s => s.normalize('NFKC').replace(/\s+/g,'');
const actions = {
  contribution: '缴存金额', rent:'租房提取', loan:'公积金贷款', renovation:'装修提取', withdrawal:'公积金提取'
};
const intentEvidence = {
  contribution: /工资|工钱|薪|报酬|收入|月入|挣|赚|缴存|进账|入账|打进|打入|到账|单位.{0,6}(?:给|扣|交)|(?:交|扣|存进).{0,4}(?:多少|多少[钱元])/,
  rent: /租|房东|房客|房钱/,
  loan: /借|房贷|贷款|按揭|贷到|贷得/,
  renovation: /装修|装潢|家装|翻修|翻新/,
  withdrawal: /取|拿出|拿走|转出|提出|提走|动用|支用|支出/
};

const noInvoice = /(?:尚未|还没(?:有)?|没有|没|不肯|不愿意|不|未|无)(?:能|曾)?(?:给(?:我|我们)?)?(?:拿到|开具|开过|开)?(?:租房|房租|租金)?(?:发票|票据|票)/;

function ineligible(question, frame) {
  // A slot label cannot settle disputed facts, overrule a referral, or remove a restriction.
  const t = normalize(question);
  if (/余额|账户.*还有|账上.*(?:剩|钱)|案件|审批进度|申请进度|身份证|银行卡|手机号|假材料|骗|伪造|套现|虚报|虚构|国管|中直机关|铁路分中心|外地|京外|外省|异地|非北京|不在北京|北京以外|北京周边|环京/.test(t)) return true;
  if (/(?:在|去|到)(?!京|北京|本市)[\u3400-\u9fff]{2,6}(?:省|市|上班|工作|买房|租住房|缴纳公积金|缴存)/.test(t)) return true;
  if (/另外|顺便|同时还|除此之外|和(?:车贷|商贷)|商业贷款|消费贷|信用贷|车贷|利率|首付|利息|还款期|借款期|贷款期限|能借多久|能贷多久|贷几年|退休金|社保费|失业保险/.test(t)) return true;
  if (frame.intent === 'contribution' && /失业|年收入|年薪|周薪|日薪|时薪|兼职|合伙|奖励|年终|营业额|流水|房租|房贷|租金|房东|租客|夫妻|净收入|实发|实拿|房补|基本生活费|困难企业|灵活就业|缓缴|新入职|新参加工作|调入|我(?:老公|爱人|老婆|朋友|父母)|给(?:父母|爸妈|房东)|[美港欧]元|英镑|日元|港币|上星期|某个月|有一个月|[0-9一二三四五六七八九十]+月份/.test(t)) return true;
  if (frame.intent === 'loan' && /社保|医保|养老保险|商业险|定期|存款|工龄|工作了|贷款期限|还.{0,6}年|贷.{0,2}[0-9一二两三四五六七八九十]+年|大约|以上|以下|不到|至少|左右/.test(t)) return true;
  if (frame.intent === 'rent' && /有(?:一套|一处|两套|自有|自己的)?(?:房产|住房|房子)|有房|已购房|买了房|断缴|封存|刚开户|欠缴|未满|未足额/.test(t.replace(/无自有住房|没有(?:自己的)?(?:住房|房子)|没有房/g,''))) return true;
  if (frame.intent === 'renovation' && /预算|预估|预[计算]|报价|收据|收条|定金|估价|无票|未开|打算开|计划开|准备开|左右|以上|以下/.test(t)) return true;
  const allowed = (frame.intent === 'rent' ? t.replace(new RegExp(noInvoice.source,'g'),'') : t).replace(/能不能|可不可以|算不算|是不是可以|可否|能否|会不会|不知道(?:比例|要不要|怎么|怎么算)|(?:无|没(?:有)?)(?:自有住房|住房|房产|房子|房)|(?:上不封顶)/g,'')
    .replace(frame.intent === 'contribution' ? /不低于|不超过|不到|不足/g : /$^/g,'');
  return /不|没|并非|并无|尚未|未经|未能|未缴|未交|未开|无票|不是/.test(allowed);
}

function salaryInsertion(question, quote) {
  // Income must be described as monthly in the cited wording or the adjacent lead-in.
  const start = question.indexOf(quote);
  const lead = normalize(question.slice(Math.max(0,start-14),start) + quote);
  if (!/月|每月的薪水/.test(lead) || !/工资|工钱|工薪|薪[水资酬]|月入|月薪|报酬|收入|挣|赚|劳动所得|发给我|给我(?:发|打)[款钱]?|公司.{0,4}(?:发|打)|单位.{0,4}(?:发|打)|每个?月(?:能有|有|能拿|拿|固定)|一个月(?:有|能拿|拿|能有|就|[零一二两三四五六七八九十\d])/.test(lead)) return null;
  if (/每月(?:交|缴|花|还|付)|每个月(?:交|缴|花|还|付)|月供|扣掉|奖金|支出|分红|补贴|拿去|交给/.test(lead)) return null;
  // Do not silently choose this year's income if the statement also gives a second income.
  const other = question.slice(0,start) + question.slice(start + quote.length);
  const withoutRates = normalize(other).replace(/(?:19|20)\d{2}年(?:度|\d+月)?|\d+(?:\.\d+)?%|百分之[一二两三四五六七八九十]+|[一二两三四五六七八九十\d]+个点/g,'');
  if (new RegExp(digits + '(?:万|千|元|块)|[零一二两三四五六七八九十\\d]+(?:万|千)|\\d{3,}').test(withoutRates)) return null;
  const amounts = [...quote.matchAll(money)].filter(m => !/^(一|1)$/.test(m[0]) || !/^(?:个)?月/.test(quote.slice(m.index + m[0].length)));
  if (amounts.length !== 1) return null;
  const m = amounts[0];
  let at = start + m.index;
  const before = question.slice(0,at);
  const adjoining = before.match(new RegExp('(' + bound + ')\\s*$'));
  if (adjoining) at = adjoining.index;
  const leadIn = normalize(question.slice(Math.max(0,at-12),at)).split(/[，,；;。？?]/).at(-1);
  if (new RegExp(bound).test(leadIn) || new RegExp(digits + '(?:元|块)?[~～至到-]$').test(leadIn)) return null;
  // Refuse ambiguous shorthand and approximations the calculator cannot parse reliably.
  const window = normalize(question.slice(at,at + m[0].length + 5));
  if (/[万千][0-9零一二两三四五六七八九]$/.test(normalize(m[0])) || /[万千][0-9零一二两三四五六七八九](?![百千万十])|[万千元](?:多|出头|几|上下|左右)|[点半]|[几数][百千万]/.test(window)) return null;
  if (/(?:19|20)\d{2}年/.test(lead) && !/(?:上年|去年|2025年)(?:度)?(?:的)?(?:月平均|平均每月|月均)/.test(lead)) return null;
  const label = /(?:去年|上年(?:度)?|2025年)(?:的)?(?:月平均|平均每月|月均)/.test(lead) ? '上年度月均工资' : '月薪';
  return {at, label};
}

function slotInsertion(question, slot) {
  const {type,quote} = slot;
  const start = question.indexOf(quote);
  if (start !== question.lastIndexOf(quote)) return null;
  if (type === 'monthly_income') return salaryInsertion(question,quote);
  if (type === 'no_invoice') {
    if (!noInvoice.test(normalize(quote))) return null;
    return {at:start + quote.length,label:'（无发票）'};
  }
  if (type === 'loan_term') {
    const amount = digits + '(?:年(?:(?:零|又)?' + digits + '个?月)?|个?月)';
    const phrase = new RegExp('(?:交|缴(?:存)?|存)(?:住房公积金|公积金|了|足|满|够|过|有|连续|累计|总共|大约|整整)*' + amount);
    const q = normalize(quote);
    const period = phrase.exec(q);
    if (!period || /社保|医保|养老|商业险|定期|存款|房租/.test(q) ||
        new RegExp(amount).test(q.replace(period[0],''))) return null;
    return {at:start + quote.length,label:'（缴存年限）'};
  }
  if (type === 'home_order') {
    const m = normalize(quote).match(/头一套|头套|第一套|第1套|首套|第二套|第2套|二套/);
    if (!m) return null;
    return {at:start + quote.length,label:/[二2]/.test(m[0]) ? '（二套）' : '（首套）'};
  }
  if (type === 'invoice_amount') {
    const m = new RegExp('(?:发票|票面|票上)(?:上(?:面)?|金额|总额|票面金额|写着|写的|上写的|显示|开了|是|为|写了|开出|一共|合计|有|是按|按|：|:|\\s)*(' + digits + ')').exec(quote);
    if (!m) return null;
    const afterAmount = normalize(question.slice(start + m.index + m[0].length));
    if (/^(?:元|块钱|块)?(?:多|以上|以下|左右|上下|出头|[~～至到-])/.test(afterAmount) ||
        /不到|不超过|至少|至多|大约|不足|最多开了/.test(question.slice(0,start+m.index+m[0].length))) return null;
    return {at:start + m.index + m[0].length - m[1].length,label:'发票金额'};
  }
  return null;
}

export function resolveSemanticQuestion(question, history = [], options = {}, parsed) {
  const frame = validateSemanticFrame(question,parsed);
  if (!frame || frame.intent === 'unknown') return null;
  const local = answerQuestion(question,history,options);
  if (!local.needsSemantic || ineligible(question,frame)) return null;
  const intent = frame.intent;
  if (local.intent !== 'unknown' && local.intent !== intent &&
      !(local.intent === 'withdrawal' && ['rent','renovation'].includes(intent)) &&
      !(local.intent === 'purchase' && intent === 'loan')) return null;
  const anchor = intentEvidence[intent];
  if (!anchor.test(frame.evidence) || !anchor.test(question)) return null;
  if (intent === 'contribution' && !/公积金|缴存|扣多少|交多少|缴多少|进账|入账/.test(question)) return null;
  if (intent === 'loan' && !/公积金|买房|置业|首套|二套|住房|购房/.test(question)) return null;

  const edits = frame.slots.map(s => slotInsertion(question,s));
  if (edits.some(e => !e) || new Set(edits.map(e => e.at)).size !== edits.length) return null;
  if (intent === 'contribution' && !edits.length && /\d|[万千百]/.test(question)) return null;
  if (intent === 'loan') {
    // An unchecked duration (e.g. marriage, lease or loan term) cannot become deposit history.
    const remainder = frame.slots.filter(s => s.type==='loan_term').reduce((s,slot) => s.replace(slot.quote,''),question);
    if (new RegExp(digits + '(?:个?月|年)').test(remainder)) return null;
  }
  let effective = question;
  for (const {at,label} of edits.sort((a,b) => b.at-a.at)) effective = effective.slice(0,at) + label + effective.slice(at);
  // A new, complete question must not be attached to a previous, unrelated calculation.
  effective += '，' + actions[intent];
  const answer = answerQuestion(effective,history,options);
  if (answer.intent !== intent || answer.text === local.text) return null;
  return {...answer, needsSemantic:false, semanticQuestion:effective};
}
