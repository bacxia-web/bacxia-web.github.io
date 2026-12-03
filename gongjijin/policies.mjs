import { validateDocuments } from './document-schema.mjs';

const auxiliarySources = {
  "S6-original": {
    "id": "S6-original",
    "title": "北京三部门关于进一步优化调整本市房地产政策的通知",
    "url": "https://gjj.beijing.gov.cn/web/zwgk61/2024zcwj/436433464/436433467/744089355/index.html"
  },
  "rounding": {
    "id": "rounding",
    "title": "月缴存额取整规则",
    "url": "https://gjj.beijing.gov.cn/web/zwgk61/2024zcjd/436439572/index.html"
  },
  "annual": {
    "id": "annual",
    "title": "北京2026年度缴存通知及金额上限表",
    "url": "https://gjj.beijing.gov.cn/web/zwgk61/2024zcwj/436433461/744103382/index.html"
  },
  "rate": {
    "id": "rate",
    "title": "北京单位与个人缴存比例规定",
    "url": "https://gjj.beijing.gov.cn/web/zwgk61/2024zcwj/436433464/436433466/436439074/index.html"
  },
  "rules": {
    "id": "rules",
    "title": "北京住房公积金缴存管理办法",
    "url": "https://gjj.beijing.gov.cn/web/zwgk61/2024zcwj/436433461/436438758/index.html"
  },
  "service": {
    "id": "service",
    "title": "北京住房公积金管理中心",
    "url": "https://gjj.beijing.gov.cn/"
  }
};

// Live ES-module bindings are published together after the entire input has passed validation.
export let documents = [];
export let policies = [];
export let sources = Object.create(null);
export let clausesById = new Map();
let previousJSON = '';
let generation = 0;

export function setPolicyDocuments(payload) {
  if (payload?.version !== 1) throw new Error('不支持的政策资料版本。');
  validateDocuments(payload.documents);
  const serialized = JSON.stringify(payload.documents);
  if (serialized === previousJSON) return;
  const docs = JSON.parse(serialized);
  const nextSources = Object.assign(Object.create(null), auxiliarySources);
  const rows = [];
  for (const doc of docs) {
    nextSources[doc.id] = {id:doc.id, title:doc.title, url:doc.url};
    for (const clause of doc.clauses) {
      rows.push({id:clause.id, source:doc.id, date:doc.date, active:doc.active,
        scope:doc.scope, type:doc.type, text:clause.text});
    }
  }
  documents = docs;
  policies = rows;
  sources = nextSources;
  clausesById = new Map(rows.map(p => [p.id,p]));
  previousJSON = serialized;
  generation++;
}

const dataUrl = new URL('./documents.json', import.meta.url);
let pending;
async function loadSnapshot() {
  if (dataUrl.protocol === 'file:' && typeof process !== 'undefined' && process.versions?.node) {
    const { readFile } = await import('node:fs/promises');
    return JSON.parse(await readFile(dataUrl, 'utf8'));
  }
  const response = await fetch(dataUrl, {cache:'no-store'});
  if (!response.ok) throw new Error('读取政策资料失败（HTTP ' + response.status + '）。请重试。');
  return response.json();
}

export async function refreshPolicyDocuments() {
  if (!pending) {
    const started = generation;
    pending = loadSnapshot().then(payload => {
      if (generation === started) setPolicyDocuments(payload);
    }).finally(() => { pending = undefined; });
  }
  await pending;
  return documents;
}

// Node callers can use the synchronous rule engine immediately after import.
// The browser refreshes in replyToQuestion, so a temporary network error can be retried.
if (dataUrl.protocol === 'file:' && typeof process !== 'undefined' && process.versions?.node) {
  await refreshPolicyDocuments();
}
