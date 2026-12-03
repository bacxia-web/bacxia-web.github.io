import { readFile, writeFile } from 'node:fs/promises';
import { validateDocuments } from '../../gongjijin/document-schema.mjs';

const [input, output] = process.argv.slice(2);
const data = JSON.parse(await readFile(input, 'utf8'));
if (data.version !== 1) throw new Error('不支持的政策文档版本');
validateDocuments(data.documents);

// 只发布访客页面使用的字段。维护备注及其他新增字段留在私有仓库。
const documents = data.documents.map(({ id, title, date, scope, type, active, url, clauses }) => ({
  id, title, date, scope, type, active, url,
  clauses: clauses.map(({ id, text }) => ({ id, text })),
}));
await writeFile(output, JSON.stringify({ version: 1, documents }, null, 2) + '\n');
