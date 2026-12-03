import * as runtime from './runtime.mjs';

const $ = (id) => document.getElementById(id);
const semanticNotice = $('semantic-notice');
if (semanticNotice) semanticNotice.hidden = !runtime.understandingEndpoint;
const historyKey = 'mossbell.housing-fund.conversations.v1';
const modes = {
  citizen: {
    label: '市民咨询', title: '公积金政策问答', intro: '缴存、提取和贷款政策，都可以在这里问。', placeholder: '输入公积金问题…',
    examples: [
      ['¥', '缴存测算', '月薪 10 万，每月交多少公积金？'],
      ['⌂', '租房提取', '在北京租房，没有发票能提多少？'],
      ['%', '贷款额度', '一个人缴了 4 年，首套房能贷多少？'],
      ['≡', '分中心政策', '国管公积金也按北京市的政策办吗？'],
    ],
  },
  agent: {
    label: '坐席辅助', title: '坐席政策参考', intro: '输入市民诉求，查看参考答复、办理依据和推荐话术。', placeholder: '输入或粘贴市民的诉求…',
    examples: [
      ['¥', '缴存咨询', '市民问，月薪 10 万，个人和单位各交多少？'],
      ['⌂', '旧规核对', '市民认为无发票租房每月只能提 1500 元，怎么解释？'],
      ['%', '贷款咨询', '夫妻缴存 5 年，购买首套房能贷多少？'],
      ['≡', '分中心口径', '国管缴存的市民咨询租房提取，应该怎样答复？'],
    ],
  },
};

function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch { /* Ignore incomplete source links. */ }
  return '';
}

function sourceLink(title, url) {
  const link = make('a', '', title);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function formattedText(parent, text) {
  const pattern = /\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    parent.append(text.slice(last, match.index));
    if (match[1]) parent.append(make('strong', '', match[1]));
    else parent.append(safeUrl(match[3]) ? sourceLink(match[2], safeUrl(match[3])) : match[2]);
    last = match.index + match[0].length;
  }
  parent.append(text.slice(last));
}

function formatAnswer(parent, text) {
  let list;
  for (const line of text.trim().split(/\r?\n/)) {
    const item = line.trim();
    if (!item) { list = null; continue; }
    const bullet = item.match(/^([-*]|\d+[.)、])\s*(.+)$/);
    if (bullet) {
      const tag = /^\d/.test(bullet[1]) ? 'OL' : 'UL';
      if (list?.tagName !== tag) { list = make(tag); parent.append(list); }
      const li = make('li'); formattedText(li, bullet[2]); list.append(li); continue;
    }
    list = null;
    const heading = item.match(/^#{1,6}\s+(.+)/);
    const p = make(heading ? 'h3' : 'p');
    formattedText(p, heading ? heading[1] : item);
    parent.append(p);
  }
}

function loadChats() {
  try {
    const saved = JSON.parse(localStorage.getItem(historyKey) || '[]');
    if (!Array.isArray(saved)) return [];
    return saved.filter((chat) => chat && typeof chat.id === 'string' && Object.hasOwn(modes, chat.mode)
      && Array.isArray(chat.messages) && chat.messages.length && chat.messages.every((m) => m
        && ['user','assistant'].includes(m.role) && typeof m.text === 'string')).slice(0, 40);
  } catch { return []; }
}

let chats = loadChats();
const requestedMode = new URL(location.href).searchParams.get('mode');
let mode = Object.hasOwn(modes, requestedMode) ? requestedMode : chats[0]?.mode || 'citizen';
let current = chats.find((chat) => chat.mode === mode) || null;
let scratch = {citizen: '', agent: ''};
const drafts = new Map();
const busy = new Set();
let composing = false;
const mobile = matchMedia('(max-width: 660px)');

function save() {
  try { localStorage.setItem(historyKey, JSON.stringify(chats.slice(0, 40))); } catch { /* This session also works when browser storage is unavailable. */ }
}
function storeDraft() {
  if (current) drafts.set(current.id, $('question').value);
  else scratch[mode] = $('question').value;
}
function restoreDraft() {
  $('question').value = (current ? drafts.get(current.id) : scratch[mode]) || '';
  updateComposer();
}
function updateComposer() {
  const field = $('question');
  const waiting = current && busy.has(current.id);
  $('send').disabled = Boolean(waiting) || !field.value.trim();
  $('send').setAttribute('aria-label', waiting ? '正在回答' : '发送问题');
  field.style.height = 'auto';
  field.style.height = Math.min(field.scrollHeight, mobile.matches ? 90 : 125) + 'px';
}
function menu(open) {
  document.querySelector('.app').classList.toggle('menu-open', open);
  $('scrim').hidden = !open;
  $('open-menu').setAttribute('aria-expanded', String(open));
  if (mobile.matches) {
    $('sidebar').inert = !open;
    $('main').inert = open;
  } else { $('sidebar').inert = false; $('main').inert = false; }
  if (open) $('new-chat').focus();
}
function select(chat, role, focus = false) {
  storeDraft();
  if (mode !== role) {
    const url = new URL(location.href);
    url.searchParams.set('mode', role);
    window.history.replaceState(null, '', url);
  }
  current = chat; mode = role;
  menu(false); render(); restoreDraft();
  if (focus && !mobile.matches) $('question').focus();
  goToEnd();
}
function goToEnd() { requestAnimationFrame(() => { $('scroll').scrollTop = $('scroll').scrollHeight; }); }
function removeChat(chat) {
  if (!window.confirm('删除这段对话吗？')) return;
  chats = chats.filter((item) => item.id !== chat.id); drafts.delete(chat.id);
  if (current?.id === chat.id) { current = chats.find((item) => item.mode === mode) || null; restoreDraft(); }
  save(); render();
}
function renderHistory() {
  const nav = $('histories'); nav.replaceChildren();
  if (!chats.length) { nav.append(make('p', 'empty-history', '还没有对话')); return; }
  for (const chat of chats) {
    const active = chat.id === current?.id;
    const row = make('div', 'chat-row' + (active ? ' current' : ''));
    const button = make('button','chat-open'); button.type = 'button';
    const title = chat.messages.find((m) => m.role === 'user')?.text || '新对话';
    button.title = title;
    if (active) button.setAttribute('aria-current', 'page');
    button.append(make('strong','',title), make('small','',modes[chat.mode].label));
    button.addEventListener('click', () => select(chat, chat.mode));
    const remove = make('button','chat-remove','×'); remove.type = 'button'; remove.setAttribute('aria-label', '删除对话：' + title);
    remove.addEventListener('click', () => removeChat(chat));
    row.append(button,remove); nav.append(row);
  }
}
function renderExamples() {
  const config = modes[mode];
  $('welcome-title').textContent = config.title; $('intro').textContent = config.intro;
  $('question').placeholder = config.placeholder;
  const list = $('examples'); list.replaceChildren();
  for (const [glyph,label,question] of config.examples) {
    const button = make('button','example'); button.type = 'button';
    const icon = make('span','glyph',glyph); icon.setAttribute('aria-hidden','true');
    const body = make('span'); body.append(make('strong','',label), make('small','',question));
    button.append(icon,body); button.addEventListener('click', () => submit(question)); list.append(button);
  }
}
function renderMessages() {
  const box = $('messages'); box.replaceChildren();
  const hasMessages = Boolean(current?.messages.length);
  $('welcome').hidden = hasMessages; box.hidden = !hasMessages;
  if (!hasMessages) return;
  for (const msg of current.messages) {
    const group = make('article','message ' + msg.role);
    group.append(make('div','speaker',msg.role === 'user' ? '你' : modes[mode].label === '市民咨询' ? '政策助手' : '坐席助手'));
    const body = make('div','bubble');
    if (msg.role === 'user') body.textContent = msg.text;
    else formatAnswer(body,msg.text);
    group.append(body);
    if (msg.sources?.length) {
      const links = make('div','sources'); const seen = new Set();
      links.append(make('strong','','政策依据'));
      for (const source of msg.sources) {
        const url = safeUrl(source?.url); if (!url || seen.has(url)) continue; seen.add(url);
        links.append(sourceLink(source.title || source.id || url,url));
      }
      if (seen.size) group.append(links);
    }
    box.append(group);
  }
  if (busy.has(current.id)) box.append(make('p','waiting','正在查找政策依据…'));
  else if (current.messages.at(-1)?.role === 'user') {
    const notice = make('div','error-note',current.failed ? '这次回答未能完成。' : '上次回答尚未完成。');
    const retry = make('button','retry','重新回答'); retry.type = 'button'; retry.addEventListener('click', () => respond(current));
    box.append(notice,retry);
  }
}
function render() {
  for (const button of document.querySelectorAll('[data-mode]')) button.setAttribute('aria-pressed',String(button.dataset.mode === mode));
  renderExamples(); renderHistory(); renderMessages(); updateComposer();
}
async function respond(chat) {
  if (!chat || busy.has(chat.id) || chat.messages.at(-1)?.role !== 'user') return;
  const last = chat.messages.at(-1);
  busy.add(chat.id); chat.failed = false;
  if (current?.id === chat.id) { renderMessages(); updateComposer(); goToEnd(); }
  try {
    const { replyToQuestion } = await import('./reply.mjs');
    const history = chat.messages.slice(0,-1)
      .filter(message => message.role === 'user')
      .map(({text,semanticQuestion}) => ({role:'user', content:text, semanticQuestion}));
    const reply = await replyToQuestion(last.text, history, {mode:chat.mode});
    if (!reply || typeof reply.text !== 'string' || !reply.text.trim()) throw new Error('empty answer');
    if (reply.semanticQuestion) last.semanticQuestion = reply.semanticQuestion;
    chat.messages.push({role:'assistant',text:reply.text,sources:Array.isArray(reply.sources) ? reply.sources.filter(Boolean) : []});
    if (current?.id === chat.id) $('status').textContent = '回答已完成';
  } catch {
    chat.failed = true;
    if (current?.id === chat.id) $('status').textContent = '回答未完成，可以重试';
  } finally {
    busy.delete(chat.id); save();
    if (current?.id === chat.id) { renderMessages(); updateComposer(); goToEnd(); }
  }
}
function submit(question) {
  const text = question.trim();
  if (!text || (current && busy.has(current.id))) return;
  if (!current) {
    // Older browsers and HTTP pages can lack randomUUID. This ID only keys local history.
    const id = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    current = {id, mode, messages:[]};
  }
  const chat = current; chat.messages.push({role:'user',text}); chat.failed = false;
  chats = [chat, ...chats.filter((item) => item.id !== chat.id)].slice(0,40);
  scratch[mode] = ''; drafts.delete(chat.id); $('question').value = '';
  save(); renderHistory(); respond(chat);
}
for (const button of document.querySelectorAll('[data-mode]')) button.addEventListener('click', () => {
  const next = button.dataset.mode;
  if (next !== mode) select(chats.find((chat) => chat.mode === next) || null, next);
});
$('new-chat').addEventListener('click', () => {
  select(null,mode,true); scratch[mode] = ''; $('question').value = ''; updateComposer();
});
$('open-menu').addEventListener('click', () => menu(true));
$('scrim').addEventListener('click', () => { menu(false); $('open-menu').focus(); });
window.addEventListener('keydown',(event) => { if (event.key === 'Escape' && !$('scrim').hidden) { menu(false); $('open-menu').focus(); } });
mobile.addEventListener('change', () => menu(false));
$('form').addEventListener('submit', (event) => { event.preventDefault(); if (!composing) submit($('question').value); });
$('question').addEventListener('input', updateComposer);
$('question').addEventListener('compositionstart', () => { composing = true; });
$('question').addEventListener('compositionend', () => { composing = false; });
$('question').addEventListener('keydown',(event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229 && !composing) {
    event.preventDefault(); submit($('question').value);
  }
});
menu(false); render(); restoreDraft(); goToEnd();
