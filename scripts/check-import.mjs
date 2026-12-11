import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

let pass = 0, fail = 0;
const ok = (n, v, e) => { if (v) pass++; else { fail++; console.log('[!!] ' + n + (e ? ' -> ' + e : '')); } };

const j = JSON.parse(fs.readFileSync(path.join(ROOT, '领地档案.导入.json'), 'utf8'));

console.log('=== 结构 ===');
ok('type 是 script', j.type === 'script');
ok('enabled 是 true', j.enabled === true);
ok('name 以 领地档案 开头', j.name.indexOf('领地档案') === 0, j.name);
ok('name 带版本号', /v\d+\.\d+\.\d+/.test(j.name), j.name);
ok('id 存在', typeof j.id === 'string' && j.id.length > 0);
ok('content 是字符串', typeof j.content === 'string');
ok('info 是字符串', typeof j.info === 'string');
ok('button 是对象', j.button && typeof j.button === 'object');
ok('data 是对象', j.data && typeof j.data === 'object');
ok('export_with 是对象', j.export_with && typeof j.export_with === 'object');
ok('字段齐全', ['type', 'enabled', 'name', 'id', 'content', 'info', 'button', 'data', 'export_with']
  .every((k) => k in j));
/* 打开文件第一眼要能看到版本号：info 必须排在 content 前面 */
ok('info 排在 content 前面', Object.keys(j).indexOf('info') < Object.keys(j).indexOf('content'),
  Object.keys(j).join(','));
ok('info 第一行有版本号', /v\d+\.\d+\.\d+/.test(String(j.info).split('\n')[0]), j.info.split('\n')[0]);
ok('info 里不含仓库地址', !/github\.com|stealstars/i.test(String(j.info)), '仍含');

console.log('\n=== 内容 ===');
ok('导入脚本不含明文仓库账号', !/stealstars/i.test(j.content));
ok('没有单列的 OWNER 常量', j.content.indexOf('const OWNER') < 0);
ok('没有单列的 REPO 常量', j.content.indexOf('const REPO') < 0);
ok('含 jsDelivr', j.content.indexOf('cdn.jsdelivr.net') >= 0);
ok('含 raw.githubusercontent', j.content.indexOf('raw.githubusercontent') >= 0);
ok('含 manifest.json', j.content.indexOf('manifest.json') >= 0);
ok('含 SHA-256 校验', j.content.indexOf('SHA-256') >= 0);
ok('含缓存', j.content.indexOf('caches') >= 0);
ok('没有乱码', j.content.indexOf('\uFFFD') < 0 && j.content.indexOf('鈶') < 0);

console.log('\n=== 语法 ===');
let syn = true, msg = '';
try { new Function(j.content); } catch (e) { syn = false; msg = e.message; }
ok('可编译', syn, msg);

console.log('\n=== 体积 ===');
const kb = (Buffer.byteLength(j.content, 'utf8') / 1024).toFixed(1);
console.log('  content ' + kb + ' KB');
console.log('  文件    ' + (fs.statSync(path.join(ROOT, '领地档案.导入.json')).size / 1024).toFixed(1) + ' KB');
ok('体积合理（< 50 KB）', Buffer.byteLength(j.content, 'utf8') < 50 * 1024);

console.log('\n=== 能否真的跑起来（模拟环境） ===');
const requests = [];
let settleStartup;
const startup = new Promise((resolve) => { settleStartup = resolve; });
const win = {
  addEventListener() {}, removeEventListener() {},
  dispatchEvent(event) {
    if (['ready', 'error'].includes(event.detail?.phase)) settleStartup();
  },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  crypto: globalThis.crypto,
  setTimeout, clearTimeout,
  fetch(url) {
    requests.push(new URL(url));
    return Promise.reject(new Error('test'));
  },
  AbortController,
  console: { log: () => {}, error: () => {} },
  CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
  caches: null,
};
win.window = win;
const doc = {
  createElement: () => ({ style: {}, addEventListener() {} }),
  head: { appendChild() {} },
  documentElement: { appendChild() {} },
};
let runOk = true;
try {
  new Function('window', 'document', 'console', 'fetch', 'AbortController', 'CustomEvent', 'caches',
    j.content)(win, doc, win.console, win.fetch, AbortController, win.CustomEvent, null);
} catch (e) { runOk = false; msg = e.message; }
ok('能执行不崩', runOk, msg);
ok('挂上了 __fiefLoader', !!win.__fiefLoader);
ok('有 status()', win.__fiefLoader && typeof win.__fiefLoader.status === 'function');
ok('有 reload()', win.__fiefLoader && typeof win.__fiefLoader.reload === 'function');
if (runOk && win.__fiefLoader) {
  const timeout = setTimeout(settleStartup, 2000);
  await startup;
  clearTimeout(timeout);
  const version = j.name.match(/v\d+\.\d+\.\d+/)?.[0];
  const cdn = 'https://cdn.jsdelivr.net/gh/stealstars/stars@' + version + '/manifest.json';
  const raw = 'https://raw.githubusercontent.com/stealstars/stars/' + version + '/manifest.json';
  const requested = (source) => requests.some(({ origin, pathname }) => origin + pathname === source);
  ok('运行时正确请求 jsDelivr 版本清单', requested(cdn));
  ok('运行时正确请求 GitHub Raw 版本清单', requested(raw));
}

console.log('\n' + (fail ? fail + ' 项失败 / ' + (fail + pass) : '全部通过 ✔  ' + pass + ' 项'));
process.exit(fail ? 1 : 0);
