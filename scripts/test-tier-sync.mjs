/** 用当前领地世界书逐项核对脚本档位、外交提示和位面档读取。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadExtBook } from './ext-book.mjs';

const book = loadExtBook();
if (!book) {
  console.log('未找到领地扩展世界书，跳过对照。');
  process.exit(0);
}
const table = book.entries.find((entry) => /档\|名称\|品质\|领地价值/.test(entry.content || ''));
assert.ok(table, '世界书应有正式档位表');
const rows = table.content.split(/\r?\n/)
  .filter((line) => /^\s*\d+\|/.test(line))
  .map((line) => line.trim().split('|').slice(0, 8));
assert.equal(rows.length, 8, '应读出八档');
assert.equal(rows.at(-1)[1], '位面');

const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const context = { chat: [], chatId: 'tier-sync', chatMetadata: {} };
const document = { body: {}, querySelector: () => null, getElementById: () => null };
const browser = { document, SillyTavern: { getContext: () => context }, console };
browser.window = browser;
browser.parent = browser;

const core = read('../modules/core.js');
const boot = '  loadLog();   // 上次';
assert.ok(core.includes(boot));
const expose = [
  '  window.tiers = { all: TIERS, find: tierOf, slots: tierSlots, build: buildLedger,',
  '    hero(domain) { heroEl = {}; renderHero(domain); return heroEl.innerHTML; }',
  '  }; return;',
].join('\n');
vm.runInNewContext(core.replace(boot, expose + '\n' + boot), browser);
vm.runInNewContext(read('../modules/worldbook.js'), browser);
const promptSource = read('../modules/prompts/diplomacy.js');
vm.runInNewContext(promptSource, browser);

const { tiers, __fiefBook: worldbook } = browser;
const diplomacy = browser.__fiefPrompts['外交档案'];
const promptRows = diplomacy.system.split('\n').filter((line) => /^\s*\d+\s/.test(line))
  .map((line) => line.trim().split(/\s+/));
assert.equal(tiers.all.length, rows.length);
assert.equal(promptRows.length, rows.length);

for (const [n, name, quality, value, slots, base, delta, rank] of rows) {
  const tier = tiers.find(name);
  const displayRank = rank.match(/^(Lv\.\d+-\d+)\(([一二三四五六七])层\)$/);
  assert.ok(displayRank, name + ' 实力格式');
  assert.equal(tier.n, Number(n), name + ' 序号');
  assert.equal(tier.value, value, name + ' 领地价值');
  assert.equal(tiers.slots(tier), slots, name + ' 建筑槽');
  assert.equal(tier.base, base + '/月', name + ' 基础月结余');
  assert.equal(tier.delta, delta, name + ' 修正块');
  assert.equal(tier.lv.replace('–', '-'), '第' + displayRank[2] + '层级 ' + displayRank[1], name + ' 实力下限');
  assert.deepEqual(promptRows[Number(n) - 1], [n, name, quality, value, slots, base + '/月', delta, rank]);
  assert.equal(worldbook.placeScale('[领地规模:' + name + ']'), name);
  assert.equal(diplomacy.normalize({ 规模档: name, 人口: '十余人' }).规模档, name);
  assert.equal(diplomacy.normalize({ 规模档: name, 人口: '十余人' }).人口, '十余人', name + ' 人口取实况');
}

const plane = tiers.find('位面');
assert.ok(table.content.includes('8档须七层且具位面权柄'));
assert.match(plane.requirement, /位面权柄/);
assert.match(diplomacy.system, /第七层级（Lv\.25–28）且具位面权柄/);
assert.equal(diplomacy.normalize({ 规模档: '第八档·位面', 人口: '跨界生灵' }).人口, '跨界生灵');

context.chat = [{
  mes: '<fief_domain>\n[领地|测试位面|位面|示例]\n[状态|68|70|充足|亿级]\n</fief_domain>',
  variables: { stat_data: { 主角: { 资产: {
    测试位面: { 类型: '领地', 标签: '[领地规模:位面]', 描述: '治理: 治安68｜民心70｜物资充足｜人口跨界生灵' },
  } } } },
}];
const domain = tiers.build().domains.find((d) => d.name === '测试位面');
assert.ok(domain);
assert.equal(domain.tier.n, 8);
assert.equal(domain.gov.人口, '跨界生灵');
const hero = tiers.hero(domain);
assert.match(hero, /8\/8/);
assert.match(hero, /建筑槽 120\+/);
assert.match(hero, /已在阶梯顶档/);
assert.match(tiers.hero({ ...domain, tier: tiers.find('大国') }), /下一档 位面　槽 120\+/);
console.log('八档数值与《领地》一致，位面面板、上一级晋升提示、外交归并和实况人口全部通过。');
