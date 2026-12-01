import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let context = { chat: [], chatId: 'first', chatMetadata: {} };
const document = { body: {}, querySelector: () => null, getElementById: () => null };
const browser = { document, SillyTavern: { getContext: () => context }, console };
browser.window = browser;
browser.parent = browser;

const core = fs.readFileSync(new URL('../modules/core.js', import.meta.url), 'utf8');
const boot = '  loadLog();   // 上次';
assert.ok(core.includes(boot));
const exposeReader = [
  '  window.reader = { parseDomainBlock, latestDomainBlocks, latestReports, messageState,',
  '    replayStateCached, buildHistory, messageSignature, varSignature }; return;',
].join('\n');
vm.runInNewContext(core.replace(boot, exposeReader + '\n' + boot), browser);
const reader = browser.reader;

const domainBlock = (name, rows) => (
  '<fief_domain>\n[领地|' + name + '|村庄|示例]\n' + rows + '\n</fief_domain>'
);
const reportBlock = (name, period) => (
  '<fief_report>\n[结算|' + name + '|村庄|' + period + ']\n</fief_report>'
);
const brief = domainBlock('甲地', '[要事|旧议案]\n[政务|查账]\n[政务|修路]');
assert.deepEqual(Array.from(reader.parseDomainBlock(brief).要事), ['查账', '修路']);
assert.deepEqual(Array.from(reader.parseDomainBlock(domainBlock('甲地', '[要事|老档仍可读]')).要事), ['老档仍可读']);
assert.deepEqual(Object.keys(reader.latestDomainBlocks([
  { mes: brief + domainBlock('乙地', '[政务|核对名册]') },
])), ['甲地', '乙地']);

const reports = reader.latestReports([
  { mes: reportBlock('甲地', '正月') + reportBlock('乙地', '正月') },
  { mes: reportBlock('甲地', '二月') },
]);
assert.equal(reports.byDomain.甲地.周期, '二月');
assert.equal(reports.byDomain.乙地.周期, '正月');
assert.equal(reports.last.领地名, '甲地');

const stats = (vault) => ({ 主角: { 资产: {
  甲地: { 类型: '领地', 结算: '金库: ' + vault + 'Z', 内部资产: {} },
} } });
const oldState = stats(100);
const activeState = stats(200);
context.chat = [{ variables: [{ stat_data: oldState }, { stat_data: activeState }], swipe_id: 1 }];
assert.equal(reader.messageState().state, activeState);
const vaultBefore = reader.varSignature();
activeState.主角.资产.甲地.结算 = '金库: 900Z';
assert.notEqual(reader.varSignature(), vaultBefore);
const governanceBefore = reader.varSignature();
activeState.主角.资产.甲地.描述 = '治理: 治安90｜民心80｜物资告急｜人口数千人';
assert.notEqual(reader.varSignature(), governanceBefore);
delete context.chat[0].swipe_id;
assert.equal(reader.messageState().state, oldState);
context.chat[0].swipe_id = 2;
assert.equal(reader.messageState(), null);

const patchBlock = (status) => ({
  mes: '<UpdateVariable>' + JSON.stringify([{
    op: 'replace', path: '/主角/资产/甲地/内部资产/粮仓/标签', value: '[状态:' + status + ']',
  }]) + ' '.repeat(60) + '</UpdateVariable>',
});
const replayTags = () => reader.replayStateCached(context.chat).主角.资产.甲地.内部资产.粮仓.标签;
context.chat = [patchBlock('在建'), { mes: '后续消息' }];
const before = reader.messageSignature();
assert.equal(replayTags(), '[状态:在建]');
assert.equal(reader.buildHistory(context.chat).byName.粮仓[0].text, '状态 → 在建');
context.chat[0] = patchBlock('完工');
const after = reader.messageSignature();
assert.notEqual(after, before);
assert.equal(reader.messageSignature(), after);
assert.equal(replayTags(), '[状态:完工]');
assert.equal(reader.buildHistory(context.chat).byName.粮仓[0].text, '状态 → 完工');
context = { ...context, chatId: 'second' };
assert.notEqual(reader.messageSignature(), after);
context.chat[0] = { mes: '' };
assert.equal(reader.buildHistory(context.chat).byName.粮仓, undefined);

console.log('读取回归通过：政务、同楼多区块、当前回复分支、指标刷新与历史重读。');
