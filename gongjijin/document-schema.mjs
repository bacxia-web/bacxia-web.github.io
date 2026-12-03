const auxiliarySourceIds = new Set(['S6-original', 'rounding', 'annual', 'rate', 'rules', 'service']);

function fail(label, reason) {
  throw new Error(label + '：' + reason);
}

function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(label, '请填写非空文本。');
}

function checkId(value, used, label) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value))
    fail(label, '编号须由英文字母、数字、点、下划线或连字符组成。');
  if (used.has(value)) fail(label, '编号重复：' + value);
  used.add(value);
}

export function validateDocuments(documents) {
  if (!Array.isArray(documents)) throw new Error('政策资料必须是文档数组。');
  const docIds = new Set(), clauseIds = new Set();
  for (const [i, doc] of documents.entries()) {
    const label = '第' + (i + 1) + '份文档';
    if (!doc || typeof doc !== 'object') fail(label, '文档结构无效。');
    checkId(doc.id, docIds, label);
    if (auxiliarySourceIds.has(doc.id)) fail(label, '该编号已用于固定参考链接。');
    requireText(doc.title, label + '标题');
    requireText(doc.scope, label + '适用范围');
    requireText(doc.type, label + '来源类型');
    let url;
    try { url = new URL(doc.url); } catch { fail(label, '请填写有效的来源网址。'); }
    if (!['https:', 'http:'].includes(url.protocol)) fail(label, '来源链接仅支持 HTTP 和 HTTPS。');
    const date = new Date(String(doc.date) + 'T00:00:00Z');
    if (typeof doc.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(doc.date) ||
        Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== doc.date)
      fail(label, '发布日期须是有效的 YYYY-MM-DD 日期。');
    if (typeof doc.active !== 'boolean') fail(label, '请指定文档是否生效。');
    if (!Array.isArray(doc.clauses)) fail(label, '条款应为数组。');
    for (const [index, clause] of doc.clauses.entries()) {
      const name = label + '第' + (index + 1) + '条';
      if (!clause || typeof clause !== 'object') fail(name, '条款结构无效。');
      checkId(clause.id, clauseIds, name);
      requireText(clause.text, name + '正文');
    }
  }
}
