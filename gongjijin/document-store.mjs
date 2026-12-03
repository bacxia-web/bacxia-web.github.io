import { validateDocuments } from './document-schema.mjs';

const repository = 'bacxia-web/gongjijin-policy-docs';
const repositoryApi = 'https://api.github.com/repos/' + repository;
const contentsApi = repositoryApi + '/contents/documents.json';
const branch = 'main';

function issue(code, message) {
  return Object.assign(new Error(message), { code });
}

function decodeCatalog(bytes) {
  const payload = JSON.parse(bytes);
  if (payload?.version !== 1) throw issue('FORMAT', '文档库的格式已更新，请刷新页面后重试。');
  validateDocuments(payload.documents);
  return payload.documents;
}

function encodeContent(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

async function github(url, token, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: {
        Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    throw issue('NETWORK', options.method === 'PUT'
      ? '没有收到 GitHub 的保存回执。请重新读取仓库版本，确认本次修改是否已经提交。'
      : '连接 GitHub 失败，请检查网络后重试。');
  }
  if (response.ok) return response.json();
  if (response.status === 401) throw issue('AUTH', 'GitHub 没有接受这个令牌，请检查有效期后重新连接。');
  if (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')
    throw issue('RATE_LIMIT', 'GitHub 当前请求额度已用完，请稍后重试。');
  if (response.status === 403 || response.status === 404)
    throw issue('PERMISSION', '请确认令牌已获 gongjijin-policy-docs 仓库的 Contents 读写权限。');
  if (response.status === 409) throw issue('CONFLICT', '仓库已有更新，请读取最新版本，再决定如何合并修改。');
  if (response.status === 422) throw issue('REJECTED', 'GitHub 未接受提交，请检查仓库写入规则或重新加载最新版本。');
  throw issue('UPSTREAM', 'GitHub 暂时无法完成操作（HTTP ' + response.status + '）。');
}

async function readRepository(token) {
  const file = await github(contentsApi + '?ref=' + branch, token);
  if (file.type !== 'file' || !file.sha) throw issue('FORMAT', '仓库中的文档库文件不可用。');
  // Contents API 对超过 1 MB 的文件只返回元数据；按同一 SHA 读取完整内容。
  const blob = file.encoding === 'base64' ? file : await github(repositoryApi + '/git/blobs/' + file.sha, token);
  if (blob.encoding !== 'base64' || typeof blob.content !== 'string')
    throw issue('FORMAT', '无法读取仓库中的文档内容。');
  const bytes = Uint8Array.from(atob(blob.content), c => c.charCodeAt(0));
  return { documents: decodeCatalog(new TextDecoder().decode(bytes)), revision: file.sha };
}

export function createDocumentStore() {
  let token = '';
  let generation = 0;
  return {
    async load() {
      if (token) return readRepository(token);
      const response = await fetch(new URL('./documents.json', import.meta.url), { cache: 'no-cache' });
      if (!response.ok) throw issue('READ', '文档列表加载失败，请重试。');
      return { documents: decodeCatalog(await response.text()), revision: null };
    },
    async connect(input) {
      if (!globalThis.isSecureContext) throw issue('HTTPS', '请通过 HTTPS 打开本站再连接维护账号。');
      const candidate = String(input || '').trim();
      if (!candidate) throw issue('AUTH', '请输入公积金政策文档仓库的 GitHub 令牌。');
      token = '';
      const expected = ++generation;
      const repo = await github(repositoryApi, candidate);
      if (repo.full_name?.toLowerCase() !== repository || !repo.permissions?.push)
        throw issue('PERMISSION', '这个账号没有公积金政策文档仓库的写入权限。');
      const state = await readRepository(candidate);
      if (expected !== generation) throw issue('SESSION', '维护连接已关闭。');
      token = candidate;
      return state;
    },
    disconnect() { token = ''; generation++; },
    async save(documents, knownRevision, message) {
      if (!token || !knownRevision) throw issue('AUTH', '请连接维护账号并读取最新文档，再保存修改。');
      validateDocuments(documents);
      const content = JSON.stringify({ version: 1, documents }, null, 2) + '\n';
      const currentToken = token;
      let result;
      try {
        result = await github(contentsApi, currentToken, {
          method: 'PUT',
          body: JSON.stringify({ branch, sha: knownRevision, message: String(message || '更新政策文档').slice(0, 180), content: encodeContent(content) }),
        });
      } catch (error) {
        if (error.code === 'REJECTED') {
          const latest = await readRepository(currentToken);
          if (latest.revision !== knownRevision)
            throw issue('CONFLICT', '仓库已有更新，请先读取最新版本。');
        }
        throw error;
      }
      if (!result.content?.sha || !result.commit?.sha)
        throw issue('RECEIPT', 'GitHub 返回的回执不完整，请重新读取仓库确认。');
      return { documents, revision: result.content.sha,
        commitUrl: 'https://github.com/' + repository + '/commit/' + encodeURIComponent(result.commit.sha) };
    },
  };
}
