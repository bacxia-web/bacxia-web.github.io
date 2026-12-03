export function containsPrivateIdentifier(text) {
  if (typeof text !== 'string') return false;
  const value = text.normalize('NFKC');
  return /[\w.%+-]+@[\w.-]+\.[a-z]{2,}/i.test(value) ||
  /(?:^|[^\d])(?:\d[ -]?){10,18}[\dXx](?!\d)/.test(value) ||
  /(?:身份证号|银行卡号|手机号|联系电话|公积金账号|登录密码|验证码|api[ _-]?key|access[ _-]?token)\s*[:：=为是]\s*\S/i.test(value) ||
  /\b(?:github_pat_|gh[pousr]_|sk-)[A-Za-z0-9_-]{12,}/.test(value);
}
