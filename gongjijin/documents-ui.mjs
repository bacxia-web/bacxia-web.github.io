import { createDocumentStore } from './document-store.mjs';

const $ = (id) => document.getElementById(id);
const store = createDocumentStore();
const library = $('library');
const secure = window.isSecureContext;
const sessionKey = 'gongjijin.policy-documents.maintainer';
let documents = [];
let revision;
let selected;
let edit;
let connected = false;
let busy = false;
let loaded = false;

function savedPassphrase() {
  try { return secure && sessionStorage.getItem(sessionKey); }
  catch { return null; }
}

function rememberPassphrase(value) {
  try {
    if (value) sessionStorage.setItem(sessionKey, value);
    else sessionStorage.removeItem(sessionKey);
    return true;
  } catch { return false; } // Login still works when the browser blocks storage.
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, id, action, style = 'btn') {
  const node = element('button', style, label);
  node.type = 'button';
  node.id = id;
  node.disabled = busy;
  node.addEventListener('click', action);
  return node;
}

function webAddress(value) {
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url;
  } catch { /* Incomplete addresses stay as plain text until corrected. */ }
  return null;
}

function external(label, url) {
  const link = element('a', 'doc-source', label);
  link.href = url.href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function notify(message = '', {error = false, retry, retryLabel = '重试', commitUrl, scroll = false} = {}) {
  $('notice').hidden = !message;
  $('notice').dataset.style = error ? 'error' : 'info';
  $('notice-text').textContent = message;
  const actions = $('notice-actions');
  actions.replaceChildren();
  if (retry) {
    const retryButton = button(retryLabel, 'retry', retry, 'btn small');
    retryButton.disabled = false;
    actions.append(retryButton);
  }
  const link = webAddress(commitUrl);
  if (link) actions.append(external('查看本次提交 ↗', link));
  if (message && scroll) $('notice').scrollIntoView({block:'nearest'});
}

function reportedError(error) {
  // Only our own, fixed messages reach the page. Transport errors can contain credentials.
  if (['AUTH','UNAUTHORIZED','FORBIDDEN','PERMISSION'].includes(error?.code)) return '请检查维护口令是否有修改政策文档的权限。';
  if (['NETWORK','OFFLINE'].includes(error?.code)) return '网络连接失败，请重新连接后重试。';
  if (error?.code === 'VALIDATION') return '资料未通过校验，请检查文档信息和条款。';
  return '操作未完成，请检查网络连接或仓库权限。';
}

function syncControls() {
  $('access-state').textContent = connected ? '维护权限已连接' : '公开只读';
  $('connect-open').hidden = connected;
  $('logout').hidden = !connected && !savedPassphrase();
  $('new-doc').hidden = !connected;
  for (const id of ['connect-open','logout','new-doc','cancel-edit','back-list','search']) $(id).disabled = busy;
  $('fields').disabled = busy;
  $('save-doc').disabled = busy || Boolean(edit?.conflict);
  for (const id of ['keep-remote','keep-draft','retry','edit-doc','delete-doc']) {
    if ($(id)) $(id).disabled = busy;
  }
  for (const item of document.querySelectorAll('.doc-item')) item.disabled = busy;
  $('connect-submit').disabled = busy;
  $('cancel-login').disabled = busy;
}

function lock(value) {
  busy = value;
  syncControls();
}

function adopt(snapshot) {
  documents = snapshot.documents;
  revision = snapshot.revision;
  loaded = true;
  if (!documents.some((doc) => doc.id === selected)) selected = documents[0]?.id;
  for (const [id,key] of [['scope-options','scope'],['type-options','type']]) {
    $(id).replaceChildren(...[...new Set(documents.map((doc) => doc[key]).filter(Boolean))].map((value) => {
      const option = element('option');
      option.value = value;
      return option;
    }));
  }
}

function matches(doc, query) {
  if (!query) return true;
  return [doc.title, ...doc.clauses.map((clause) => clause.text)].some((value) => value.toLocaleLowerCase().includes(query));
}

function list() {
  const query = $('search').value.trim().toLocaleLowerCase();
  const filtered = documents.filter((doc) => matches(doc, query));
  const target = $('doc-list');
  target.replaceChildren();
  $('list-count').textContent = query ? '找到 ' + filtered.length + ' 份文档' : '共 ' + documents.length + ' 份文档';
  for (const doc of filtered) {
    const item = element('button', 'doc-item');
    item.type = 'button';
    item.disabled = busy;
    item.setAttribute('aria-current', String(doc.id === selected && !edit?.isNew));
    item.append(element('strong', '', doc.title), element('small', '', [doc.scope, doc.active ? '有效' : '已失效', doc.clauses.length + ' 条'].join(' · ')));
    item.addEventListener('click', () => openDocument(doc.id));
    target.append(item);
  }
  if (!filtered.length) target.append(element('p','list-empty',query ? '没有匹配的文档，试试其他关键词。' : '文档目录为空。'));
  return filtered;
}

function facts(doc) {
  const box = element('dl','doc-facts');
  for (const [label, value] of [['发布日期',doc.date],['适用地区',doc.scope],['来源类型',doc.type]]) {
    const entry = element('div');
    entry.append(element('dt','',label),element('dd','',value));
    box.append(entry);
  }
  return box;
}

function showDocument(target, doc, withActions = false) {
  target.replaceChildren();
  if (!doc) {
    target.append(element('p','empty-detail',loaded ? '请从目录中选择一份文档。' : '正在读取文档…'));
    return;
  }
  const top = element('div','doc-topline');
  top.append(element('span','reader-kicker','政策正文'),element('span','doc-status' + (doc.active ? '' : ' expired'),doc.active ? '有效' : '已失效'));
  target.append(top,element('h2','',doc.title),facts(doc));
  const url = webAddress(doc.url);
  if (url) target.append(external('查看来源原文 ↗',url));
  if (withActions && connected) {
    const actions = element('div','action-row');
    actions.append(button('编辑文档','edit-doc',() => startEdit(doc)),button('删除文档','delete-doc',() => confirmDelete(doc),'btn danger'));
    target.append(actions);
  }
  target.append(element('h3','read-subtitle','政策条款（' + doc.clauses.length + '）'));
  const clauses = element('ol','clauses');
  doc.clauses.forEach((clause, index) => {
    const row = element('li','clause-row');
    row.append(element('span','clause-number','条款 ' + (index + 1)),element('p','',clause.text));
    clauses.append(row);
  });
  target.append(clauses);
}

function detail() {
  $('editor').hidden = Boolean(!edit);
  $('detail').hidden = Boolean(edit);
  if (!edit) showDocument($('detail'),documents.find((doc) => doc.id === selected),true);
}

function scrollToReader(focusTarget) {
  library.dataset.view = 'reader';
  focusTarget.focus({preventScroll:true});
  $('reader').scrollIntoView({block:'start'});
}

function leaveEdit() {
  if (edit?.dirty && !window.confirm('放弃这次尚未保存的修改吗？')) return false;
  edit = null;
  $('conflict').hidden = true;
  return true;
}

function openDocument(id) {
  if (busy || !leaveEdit()) return;
  selected = id;
  notify();
  list();
  detail();
  scrollToReader($('detail'));
}

function uuid() {
  if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = bytes[6] & 15 | 64;
  bytes[8] = bytes[8] & 63 | 128;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

function newId(prefix) {
  let id;
  do { id = prefix + uuid(); } while (documents.some((doc) => doc.id === id || doc.clauses.some((clause) => clause.id === id))
    || [...$('clause-fields').children].some((field) => field.dataset.id === id));
  return id;
}

function labelClauses() {
  const rows = [...$('clause-fields').children];
  rows.forEach((row,index) => {
    row.querySelector('label').textContent = '条款 ' + (index + 1);
    const remove = row.querySelector('button');
    remove.disabled = rows.length === 1;
    remove.setAttribute('aria-label','移除条款 ' + (index + 1));
  });
}

function addClause(clause) {
  const id = clause?.id || newId('C-');
  const row = element('div','edit-clause');
  row.dataset.id = id;
  const head = element('div','edit-clause-head');
  const field = element('textarea','clause-text');
  field.id = 'clause-' + id;
  field.rows = 3;
  field.required = true;
  field.value = clause?.text || '';
  const label = element('label');
  label.htmlFor = field.id;
  const remove = element('button','remove-clause','移除');
  remove.type = 'button';
  remove.addEventListener('click',() => {
    if (field.value.trim() && !window.confirm('从草稿中移除这条条款吗？')) return;
    row.remove();
    edit.dirty = true;
    labelClauses();
    $('add-clause').focus();
  });
  head.append(label,remove);
  row.append(head,field);
  $('clause-fields').append(row);
  return field;
}

function startEdit(doc) {
  if (!connected || busy || !leaveEdit()) return;
  const isNew = !doc;
  const draft = doc || {id:newId('D-'),title:'',url:'',date:'',scope:'北京市',type:'官方原文',active:true,clauses:[]};
  edit = {base:doc, draft, isNew, dirty:false, conflict:false};
  for (const key of ['title','url','date','scope','type','active']) {
    const field = $('doc-' + key);
    field.value = String(draft[key]);
    field.setCustomValidity('');
  }
  $('editor-heading').textContent = isNew ? '新增文档' : '编辑文档';
  $('clause-fields').replaceChildren();
  if (draft.clauses.length) draft.clauses.forEach(addClause);
  else addClause();
  labelClauses();
  $('conflict').hidden = true;
  notify();
  detail();
  list();
  syncControls();
  scrollToReader($('editor-heading'));
}

function readForm() {
  const base = edit.draft;
  const doc = {...base, clauses:[]};
  for (const key of ['title','url','date','scope','type']) {
    const field = $('doc-' + key);
    doc[key] = field.value.trim();
    const message = !doc[key] ? '请填写此项。'
      : key === 'url' && !webAddress(doc.url) ? '请输入有效的 HTTP 或 HTTPS 网页地址。' : '';
    field.setCustomValidity(message);
  }
  doc.active = $('doc-active').value === 'true';
  for (const row of $('clause-fields').children) {
    const field = row.querySelector('textarea');
    const id = row.dataset.id;
    const text = field.value.trim();
    field.setCustomValidity(text ? '' : '请填写条款正文。');
    doc.clauses.push({...base.clauses.find((clause) => clause.id === id),id,text});
  }
  return $('editor').reportValidity() ? doc : null;
}

function sameDoc(a,b) {
  if (!a || !b) return a === b;
  return ['id','title','url','date','scope','type','active'].every((key) => a[key] === b[key]) &&
    a.clauses.length === b.clauses.length && a.clauses.every((c,i) => c.id === b.clauses[i].id && c.text === b.clauses[i].text);
}

async function refreshConflict(change) {
  try {
    adopt(await store.load());
  } catch {
    notify('保存时版本已变化，最新版本暂未读取。当前操作仍然保留。',{
      error:true,retryLabel:'重新读取最新版本',retry:() => reconcile(change),scroll:true,
    });
    return;
  }
  const latest = documents.find((doc) => doc.id === change.id);
  list();
  if (change.remove) {
    detail();
    if (!latest) {
      notify('仓库中的这份文档已被删除。',{scroll:true});
      return;
    }
    selected = latest.id;
    detail();
    notify(sameDoc(change.base,latest) ? '其他文档已更新。你可以重试删除这份文档。' : '这份文档已被其他维护者修改。请查阅最新正文，再决定是否删除。',{
      error:true,retryLabel:'重新确认删除',retry:() => confirmDelete(latest),scroll:true,
    });
    return;
  }
  if (sameDoc(change.base,latest)) {
    edit.base = latest;
    notify('仓库中的其他文档已更新。已载入最新版，你的草稿已保留。',{error:true,retryLabel:'重试保存',retry:() => $('editor').requestSubmit(),scroll:true});
    return;
  }
  edit.conflict = true;
  edit.remote = latest;
  $('conflict').hidden = false;
  $('conflict-message').textContent = latest ? '仓库中的同一份文档已有修改。请比较正文，选择保留哪个版本。' : '这份文档已从仓库中删除。你可以保留删除结果，也可以用草稿恢复文档。';
  $('conflict-details').hidden = !latest;
  $('conflict-details').open = false;
  $('keep-remote').textContent = latest ? '采用仓库版本' : '保留删除结果';
  $('keep-draft').textContent = latest ? '用当前草稿覆盖' : '用草稿恢复';
  showDocument($('remote-doc'),latest);
  notify('保存遇到版本冲突，草稿已保留。',{error:true});
  $('conflict').scrollIntoView({block:'center'});
}

async function reconcile(change) {
  if (busy) return;
  lock(true);
  try { await refreshConflict(change); } finally { lock(false); }
}

async function publish(change) {
  if (busy || !connected) return;
  const {id, data, remove, base} = change;
  const next = remove ? documents.filter((doc) => doc.id !== id) :
    documents.some((doc) => doc.id === id) ? documents.map((doc) => doc.id === id ? data : doc) : [...documents,data];
  const title = (data || base).title;
  lock(true);
  notify(remove ? '正在提交删除…' : '正在保存文档…');
  try {
    const result = await store.save(next,revision,(remove ? '删除' : base ? '更新' : '新增') + '政策文档：' + title);
    if (!remove) selected = id;
    edit = null;
    adopt(result);
    $('search').value = '';
    list();
    detail();
    library.dataset.view = remove ? 'list' : 'reader';
    notify('已在文档仓库' + (remove ? '删除' : '保存') + '《' + title + '》。自动发布完成后，公开文档目录和问答将使用新版。',{commitUrl:result.commitUrl,scroll:true});
  } catch (error) {
    if (error?.code === 'CONFLICT') await refreshConflict(change);
    else notify(reportedError(error) + (remove ? '' : ' 你的草稿已保留。'),{
      error:true,retryLabel:remove ? '重试删除' : '重试保存',retry:remove ? () => confirmDelete(base) : () => $('editor').requestSubmit(),scroll:true,
    });
  } finally { lock(false); }
}

function confirmDelete(doc) {
  if (!connected || busy || !window.confirm('删除《' + doc.title + '》及其全部 ' + doc.clauses.length + ' 条条款，并提交至仓库？')) return;
  publish({id:doc.id,base:doc,remove:true});
}

async function load() {
  if (busy) return;
  lock(true);
  notify();
  try {
    let snapshot;
    const saved = !connected && savedPassphrase();
    if (saved) {
      try {
        snapshot = await store.connect(saved);
        connected = true;
      } catch (error) {
        if (error.code === 'AUTH' || error.code === 'PERMISSION') {
          rememberPassphrase('');
          notify('上次的维护口令已失效或缺少权限，请重新登录。', {error:true});
        } else {
          notify('暂时无法恢复维护登录，可以先查看公开文档。', {retry:load,retryLabel:'重新连接'});
        }
      }
    }
    adopt(snapshot ?? await store.load());
    list();
    detail();
  } catch (error) {
    $('list-count').textContent = '文档读取失败';
    if (!loaded) $('detail').replaceChildren();
    notify(reportedError(error),{error:true,retry:load});
  } finally { lock(false); }
}

$('connect-open').addEventListener('click', () => {
  if (busy) return;
  $('token').value = '';
  $('token').disabled = !secure;
  $('secure-login').hidden = !secure;
  $('connect-submit').hidden = !secure;
  $('insecure-login').hidden = secure;
  if (!secure) {
    const url = new URL(location.href);
    url.protocol = 'https:';
    $('switch-https').href = url.href;
  }
  $('login-error').textContent = '';
  $('login-dialog').showModal();
  if (secure) $('token').focus();
});
$('cancel-login').addEventListener('click', () => $('login-dialog').close());
$('login-dialog').addEventListener('cancel', (event) => { if (busy) event.preventDefault(); });
$('login-dialog').addEventListener('close', () => { $('token').value = ''; });
$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!secure || busy) return;
  const token = $('token').value.trim();
  $('token').value = '';
  if (!token) { $('login-error').textContent = '请输入维护口令。'; return; }
  lock(true);
  $('login-error').textContent = '正在验证仓库权限…';
  try {
    const snapshot = await store.connect(token);
    const remembered = rememberPassphrase(token);
    connected = true;
    adopt(snapshot);
    $('login-dialog').close();
    list();
    detail();
    notify(remembered ? '已登录，刷新此标签页后可以继续维护。' : '已登录。浏览器限制了会话存储，刷新后需要重新输入维护口令。');
  } catch {
    store.disconnect();
    connected = false;
    $('login-error').textContent = '连接失败。请检查网络，并确认维护口令仍在有效期内，且有政策文档仓库的 Contents 读写权限。';
    $('token').focus();
  } finally { lock(false); }
});
$('logout').addEventListener('click', async () => {
  if (busy || !leaveEdit()) return;
  rememberPassphrase('');
  store.disconnect();
  connected = false;
  adopt({documents:[],revision:null});
  list();
  notify();
  detail();
  syncControls();
  await load();
});
$('new-doc').addEventListener('click',() => startEdit());
$('back-list').addEventListener('click',() => {
  if (busy || !leaveEdit()) return;
  library.dataset.view = 'list';
  notify();
  list();
  detail();
  $('search').focus({preventScroll:true});
});
$('search').addEventListener('input',() => {
  const filtered = list();
  if (!edit && !filtered.some((doc) => doc.id === selected)) {
    selected = filtered[0]?.id;
    list();
    detail();
  }
});
$('add-clause').addEventListener('click',() => {
  if (!edit || busy) return;
  edit.dirty = true;
  const input = addClause();
  labelClauses();
  input.focus();
});
$('editor').addEventListener('input',(event) => {
  if (!edit) return;
  edit.dirty = true;
  event.target.setCustomValidity?.('');
});
$('cancel-edit').addEventListener('click',() => {
  if (busy || !leaveEdit()) return;
  notify();
  list();
  detail();
  if (!selected) library.dataset.view = 'list';
});
$('editor').addEventListener('submit',(event) => {
  event.preventDefault();
  if (!edit || edit.conflict || busy || !connected) return;
  const data = readForm();
  if (data) publish({id:data.id,base:edit.base,data});
});
$('keep-remote').addEventListener('click',() => {
  if (busy || !edit?.conflict || !window.confirm('放弃当前草稿，并采用仓库中的最新状态？')) return;
  selected = edit.remote?.id || documents[0]?.id;
  edit = null;
  notify('已采用仓库中的最新状态。',{scroll:true});
  list();
  detail();
  if (!selected) library.dataset.view = 'list';
});
$('keep-draft').addEventListener('click',() => {
  if (busy || !edit?.conflict) return;
  const data = readForm();
  if (!data || !window.confirm('将当前草稿提交为这份文档的新版本？')) return;
  edit.base = edit.remote;
  edit.conflict = false;
  $('conflict').hidden = true;
  publish({id:data.id,base:edit.base,data});
});
window.addEventListener('beforeunload',(event) => {
  if (!edit?.dirty) return;
  event.preventDefault();
  event.returnValue = '';
});
load();
