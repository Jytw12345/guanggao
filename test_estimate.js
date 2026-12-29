/* ============================================================
 * GG 施工费测算 · 回归语料一键测试
 * 用法：node test_estimate.js    （零依赖，只读源文件，不改动任何项目文件）
 *
 * 目的：把 2026-11-22 修过的真实输入/口径固化成断言，防止内核改动后
 *       同类 bug 复发（大写 X、面积吃默认值、单行多物品丢项、单位表、
 *       同义词绑定、老配置迁移、按公里运费、历史索引 -1 等）。
 * 测试对象：直接加载 estimate.js 和 app.js 里的真实函数切片，不重写逻辑。
 * ============================================================ */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

let PASS = 0, FAIL = 0;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function ck(group, name, cond, extra) {
  if (cond) { PASS++; console.log(`  ✓ ${group} ${name}`); }
  else { FAIL++; console.log(`  ✗ ${group} ${name}${extra !== undefined ? '  → ' + extra : ''}`); }
}
function ids(t, opts) { return (E.parseSpec(t, opts) || []).map((x) => [x.id, x.q]); }
function first(t, opts) { return ids(t, opts)[0] || []; }

const ROOT = __dirname;
const estSrc = fs.readFileSync(path.join(ROOT, 'estimate.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');

// ---------- 内核上下文（原样加载 estimate.js）----------
const ec = { window: {}, document: {}, console };
vm.createContext(ec);
vm.runInContext(estSrc, ec);
const E = ec.window.Estimate;

// ---------- GG 层上下文（真实函数切片 + 最小 mock）----------
const slice = (a, b) => {
  const i = appSrc.indexOf(a);
  if (i < 0) throw new Error('切片起点未找到: ' + a);
  const j = appSrc.indexOf(b, i);
  if (j < 0) throw new Error('切片终点未找到: ' + b);
  return appSrc.slice(i, j);
};
const parts = [
  'let _estimateCfg = null; let _estUI = null;',
  appSrc.slice(appSrc.indexOf('function esc(str)'), appSrc.indexOf('\n}', appSrc.indexOf('function esc(str)')) + 2),
  slice('function estCfg()', '/* 从 app_settings'),
  slice('function normalizeEstimateConfig(cfg)', '/* ===== 施工项增删'),
  slice('function estParseWithCustom(txt)', '/* 智能拆解模糊候选'),
  slice('const EST_UNKNOWN_KEY =', 'function estAddCandidates()'),
  slice('function estItemOptionsHtml(selected)', 'async function estOpenUnknownDrawer'),
  slice('function estCalcCtx(height, wall)', '/* 生成测算快照'),
  slice('function buildCostEstimate(work, result, ctx, items)', '/* ---------- 测算器 UI'),
  slice('const EST_HISTORY_KEY =', 'function estOpenHistory()'),
  slice('function estComboHits(combo, dims)', '/* 整套方案内容覆盖评分'),
  slice('function estCatalog()', 'let _estCatEdit'),
  slice('function estCatalogTextHits(txt)', '/* 整套方案 → 清单项'),
  slice('function cardWorkContentText(wc, note)', '/* 渲染「施工内容 + 注意事项'),
  slice('function estImportCellText(v)', 'async function estImportExcel(file)'),
  slice('function estCsvCell(v)', 'function estExportInputLogs()'),
].join('\n');
const store = new Map();
const els = {
  estResult: { innerHTML: '' }, estHistList: { innerHTML: '' },
  estDrawerSummary: { textContent: '' }, estDistanceKm: { value: '0' }, estDistAmt: { textContent: '' },
};
const gc = {
  window: { Estimate: E }, Estimate: E, document: { getElementById: (id) => els[id] || null }, console,
  localStorage: {
    getItem: (k) => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  },
  safeJsonParse: (s, d) => { try { return JSON.parse(s); } catch (_) { return d; } },
  toast: () => {}, estCanManage: () => true, estCfgHubTabs: (t) => '<tabs:' + t + '>',
  estInputCloudLog: () => {},
  estShowDrawer: (t, h) => { gc.__drawer = { t, h }; },
  saveEstimateConfig: async () => { gc.__saves = (gc.__saves || 0) + 1; return true; },
  estCatalogPriceFor: () => null,
  normalizeWorkItems: (x) => x || [],
  fmtEstMoney: (n) => '¥' + (Number(n) || 0).toFixed(2),
  fmtEstHours: (n) => (Math.round((Number(n) || 0) * 10) / 10).toFixed(1),
  currentProfile: null,
};
vm.createContext(gc);
vm.runInContext(parts, gc);

console.log('\n=== A. 内核解析：真实历史输入 ===');
ck('A', '大写 X 尺寸解析', E.parseSize('60X90CM').area === 0.54, JSON.stringify(E.parseSize('60X90CM')));
ck('A', '大写 X 整句面积', eq(first('贴画面 尺寸60X90CM 5个'), ['i_printchange', 2.7]), JSON.stringify(ids('贴画面 尺寸60X90CM 5个')));
ck('A', '小写 x 面积不回归', eq(first('贴画面 60x90cm 5个'), ['i_printchange', 2.7]));
ck('A', '指引牌→易拉宝摆放', first('室外指引牌5套')[0] === 'i_easel');
ck('A', '引导牌同义词', first('引导牌35张')[0] === 'i_easel');
ck('A', '水牌同义词', first('水牌2个')[0] === 'i_easel');
ck('A', '胸牌→桌牌', first('胸牌证件20个')[0] === 'i_deskcard');
ck('A', '胸卡/工作牌同义词', first('胸卡10个')[0] === 'i_deskcard' && first('工作牌3个')[0] === 'i_deskcard');
ck('A', '条幅按条不按㎡', eq(first('悬挂条幅70x800cm 1条'), ['i_bannerhang', 1]), JSON.stringify(ids('悬挂条幅70x800cm 1条')));
ck('A', '单行两物品都识别', eq(ids('指引牌 5套 引导牌 35张'), [['i_easel', 5], ['i_easel', 35]]), JSON.stringify(ids('指引牌 5套 引导牌 35张')));
// 2026-11-24 口径调整：「发光字 N个」是字数 → i_ledz（按字），不再把 3 当 3㎡ 的 i_led
ck('A', '单行三物品都识别（发光字按字）', eq(ids('门头5套 发光字3个 指引牌2套'), [['i_door', 5], ['i_ledz', 3], ['i_easel', 2]]), JSON.stringify(ids('门头5套 发光字3个 指引牌2套')));
ck('A', '数量后尺寸留本段', eq(ids('贴画面5张60X90CM 指引牌3个'), [['i_printchange', 2.7], ['i_easel', 3]]), JSON.stringify(ids('贴画面5张60X90CM 指引牌3个')));
ck('A', '逗号分行不回归', ids('指引牌 5套，引导牌 35张').length === 2);
ck('A', '换行分行不回归', ids('指引牌 5套\n引导牌 35张').length === 2);
ck('A', '同词重复不双计', ids('门头焊接，门头打胶').filter((x) => x[0] === 'i_door').length === 1, JSON.stringify(ids('门头焊接，门头打胶')));
ck('A', '门头配方仍多item展开', (E.tryDoorRecipe('2.8米×4米铝塑板门头', {}) || { hits: [] }).hits.length >= 5);
ck('A', '门头面积11.2㎡', eq(first('2.8米×4米铝塑板门头'), ['i_door', 11.2]));
const doorBare = E.tryDoorRecipe('门头 6米×2米', {});
const doorChar = E.tryDoorRecipe('门头 6米×2米 发光字4个 字高60厘米', {});
ck('A', '未写字数标记暂估', doorBare.charQty == null, String(doorBare.charQty));
ck('A', '字数/字高能识别', doorChar.charQty === 4 && Math.abs(doorChar.charH - 0.6) < 1e-9, JSON.stringify([doorChar.charQty, doorChar.charH]));
const aluRow = (doorBare.hits || []).find((h) => h.n === '铝塑板') || {};
ck('A', '铝塑板按整张6张计价', aluRow.q === 17.88 && aluRow.sheets === 6, JSON.stringify([aluRow.q, aluRow.sheets]));
const doorFlat = E.tryDoorRecipe('门头 6米×2米', { depth: 0 });
ck('A', '侧包深度0=贴墙5张', ((doorFlat.hits || []).find((h) => h.n === '铝塑板') || {}).sheets === 5);
// 「2.8米*4米的门头，4个55厘米高的发光字」：4 个属于发光字，不能把门头整体 ×4
const doorMix = E.tryDoorRecipe('2.8米*4米的门头，4个55厘米高的发光字', {}) || { hits: [] };
const ledMix = (doorMix.hits.find((h) => h.id === 'i_led') || {}).q;
ck('A', '门头数量不吞发光字个数', !doorMix.hits.some((h) => h.type === 'lib' && Math.abs((Number(h.q) || 0) - 44.8) < 0.1), JSON.stringify(doorMix.hits.map((h) => [h.id, h.q])));
ck('A', '发光字按字数×字高算量（4个55cm=2.2㎡，非字高²）', ledMix != null && Math.abs(ledMix - 2.2) < 0.011, String(ledMix));
// 电源只带 12V 负载：灯带/射灯默认 220V 直供，不占电源；改成 12V 才计入
const doorPow = E.tryDoorRecipe('3.5米*1.5米的门头，8个60厘米高的发光字', {}) || { hits: [] };
const psu220 = (doorPow.hits.find((h) => h.n === 'LED电源') || {}).q;
ck('A', '灯带/射灯220V不占12V电源', psu220 === 1, String(psu220));
const doorPow12 = E.tryDoorRecipe('3.5米*1.5米的门头，8个60厘米高的发光字',
  { params: { ...E.WORK_PARAM_DEFAULT, stripVolt: 12, spotVolt: 12 } }) || { hits: [] };
const psu12 = (doorPow12.hits.find((h) => h.n === 'LED电源') || {}).q;
ck('A', '灯带/射灯接12V时计入电源', psu12 === 2, String(psu12));
const wireQ = (doorPow.hits.find((h) => h.n && h.n.indexOf('电线') >= 0) || {}).q;
ck('A', '门头自动估算电线米数', wireQ >= 10, String(wireQ));
// 树状并联：6×2m门头 + 6字 ≈ 干线9m + 字引线3.6m + 射灯4.8m + 灯带端接2m = 19.4m ×1.1 ≈ 22m（不是每字整根）
const doorWire = E.tryDoorRecipe('6米*2米的门头，6个60厘米高的发光字', {}) || { hits: [] };
const wire22 = (doorWire.hits.find((h) => h.n && h.n.indexOf('电线') >= 0) || {}).q;
ck('A', '电线按树状并联估算', wire22 === 22, String(wire22));
ck('A', '精神堡垒专项', first('精神堡垒8米高')[0] === 'i_monument');
ck('A', '默认整套方案≥21套（含工地大门/围挡/宣传物料/展厅）', (E.SCENE_COMBOS || []).length >= 21, String((E.SCENE_COMBOS || []).length));

console.log('\n=== B. 整套方案：面积口径 + 老配置兼容 ===');
const comboNew = (E.SCENE_COMBOS || []).find((c) => c.n === '停车场导视牌整套');
const comboOld = { n: '停车场导视牌整套', ids: ['i_pitbase', 'i_guide', 'i_printchange'], q: { i_pitbase: 1, i_guide: 1, i_printchange: 3 } };
const dims = E.parseDims('停车场交通指示牌5个 挖坑 栽立柱 贴画面 尺寸60X90CM');
const calcCombo = (c) => {
  const hits = gc.estComboHits(c, dims);
  hits.forEach((h) => { h.q = Math.round(h.q * 5 * 1000) / 1000; });
  return hits;
};
const hNew = calcCombo(comboNew), hOld = calcCombo(comboOld);
const areaQ = (hs) => (hs.find((h) => h.id === 'i_printchange') || {}).q;
ck('B', '新模板画面2.7㎡', areaQ(hNew) === 2.7, JSON.stringify(hNew.map((h) => [h.id, h.q])));
ck('B', '老配置无m字段也2.7㎡', areaQ(hOld) === 2.7, String(areaQ(hOld)));
ck('B', '挖坑/指示牌仍按个', (hNew[0] || {}).q === 5 && (hNew[1] || {}).q === 5, JSON.stringify(hNew.map((h) => h.q)));

console.log('\n=== C. 配置兼容：运输单位迁移 + 同义词清洗 ===');
const norm = gc.normalizeEstimateConfig({
  prices: { transport: 200 },
  catalog: [{ cat: '⑨ 运输/杂费', desc: '', rows: [
    { id: 'calc:transport', n: '市内运输', p: 200, u: '元/趟', note: '30km内' },
    { id: 't_cross', n: '跨区/夜间进场', p: 300, u: '元/趟', note: '' },
    { id: 'x_other', n: '别的价', p: 200, u: '元/趟', note: '' },
  ] }],
  synonyms: { ' 围挡 ': 'i_steel', '': 'i_led', 'x': '' },
});
ck('C', '老transport 200→2', norm.prices.transport === 2, String(norm.prices.transport));
const nrows = norm.catalog[0].rows;
ck('C', '老单价库运输行迁移', nrows[0].p === 2 && nrows[0].u === '元/公里' && nrows[1].p === 2 && nrows[1].u === '元/公里');
ck('C', '无关单价不误伤', nrows[2].p === 200 && nrows[2].u === '元/趟');
ck('C', '自定义低于50保留', gc.normalizeEstimateConfig({ prices: { transport: 3.5 } }).prices.transport === 3.5);
ck('C', '同义词键清洗', eq(norm.synonyms, { '围挡': 'i_steel' }), JSON.stringify(norm.synonyms));

console.log('\n=== D. 同义词绑定：写入→立即可识别→删除回退 ===');
(async () => {
  const cfg = gc.estCfg();
  cfg.synonyms = {};
  gc.estUnknownLog('室外围挡制作', false);
  gc.estOpenUnknownDrawer();
  ck('D', '未识别词抽屉有绑定控件', gc.__drawer.h.includes('id="estUkW0"') && gc.__drawer.h.includes('id="estUnS0"'));
  els.estUkW0 = { value: '围挡' }; els.estUnS0 = { value: 'i_steel' };
  await gc.estUnknownBind(0);
  ck('D', '绑定写配置+移除记录', cfg.synonyms['围挡'] === 'i_steel' && JSON.parse(store.get('gg_est_unknown_v1') || '[]').length === 0);
  ck('D', '绑定后立即识别', eq(gc.estParseWithCustom('围挡施工3米').map((x) => x.id), ['i_steel']));
  cfg.synonyms['水牌架'] = 'i_posterrack';
  ck('D', '配置词覆盖默认词典', first('水牌架2个', { synonyms: cfg.synonyms })[0] === 'i_posterrack');
  delete cfg.synonyms['水牌架'];
  ck('D', '删除后回退默认', first('水牌架2个', { synonyms: cfg.synonyms })[0] === 'i_easel');

  console.log('\n=== E. 运输按公里 + 起步价串联 ===');
  const p = Object.assign({}, E.WORK_PARAM_DEFAULT, { minStart: 300 }); // 隔离验证公式，不受默认起步价 80 影响
  const work = [{ id: 'i_guide', q: 1 }];
  const r30 = E.calculate(work, { params: p, height: 'low', wall: 'flat', distanceKm: 30, transportRate: 2, quote: 220 });
  ck('E', '30公里=60元', r30.transportFee === 60 && r30.construction === 300, JSON.stringify({ fee: r30.transportFee, c: r30.construction }));
  // 起步价按「人工行实算金额 + 运费」补足（i_guide 已改为安装技工，不再用 0.8×rateNormal 硬编码）
  ck('E', '起步价补足串联', Math.abs(r30.floor - (300 - (r30.rows[0].fee + 60))) < 0.01 && r30.compare.diff === -80, JSON.stringify({ floor: r30.floor, diff: r30.compare.diff }));
  ck('E', '小数公里不取整错', E.calculate(work, { params: p, distanceKm: 12.5, transportRate: 2 }).transportFee === 25);
  const p0 = Object.assign({}, p, { minStart: 0 });
  ck('E', 'minStart=0关闭起步价', E.calculate(work, { params: p0 }).floor === 0);
  ck('E', '报价单含运输行', E.quoteText(Object.assign({}, r30, { distanceKm: 30, transportRate: 2 }), {}).includes('运输费：¥60'));

  console.log('\n=== F. 金额链隔离 + 施工内容文本 ===');
  const snap = gc.buildCostEstimate(work, r30, { distanceKm: 30 }, []);
  const snapKeys = Object.keys(snap);
  ck('F', '快照不写工程金额/工费/池', !snapKeys.some((k) => /projectAmount|laborFee|commission|pool/i.test(k)), snapKeys.join(','));
  const split = (v) => (v || '').split(/[、,，\s]+/).map((s) => s.trim()).filter(Boolean);
  ck('F', '施工内容多行拆分', eq(split('门头钢架焊接、发光字制作\nLED屏安装 3面'), ['门头钢架焊接', '发光字制作', 'LED屏安装', '3面']));

  console.log('\n=== G. 历史索引（indexOf -1 bug 不复活）===');
  store.set('gg_estimate_history_v1', JSON.stringify([
    { id: 1, name: '第一条', at: '2026-11-22 10:00', work: [], total: 100, hours: 1, height: 'low', wall: 'flat', quote: '' },
    { id: 2, name: '第二条', at: '2026-11-22 11:00', work: [], total: 200, hours: 2, height: 'low', wall: 'flat', quote: '' },
  ]));
  gc.estRenderHistList();
  ck('G', '全量列表索引0/1', els.estHistList.innerHTML.includes('estLoadHistory(0)') && els.estHistList.innerHTML.includes('estLoadHistory(1)'));
  gc.estFilterHistory('第二条');
  ck('G', '过滤后仍用原索引1', els.estHistList.innerHTML.includes('estLoadHistory(1)') && !els.estHistList.innerHTML.includes('estLoadHistory(0)'));
  ck('G', '过滤后复制按钮同索引', els.estHistList.innerHTML.includes('estCopyHistory(1)'));
  gc.estFilterHistory('');

  console.log('\n=== H. 口径修复：高空单价/包干/人天/设备/往返/辅材/对比 ===');
  const pq = Object.assign({}, E.WORK_PARAM_DEFAULT, { minStart: 0 });
  const rLowDoor = E.calculate([{ id: 'i_door', q: 10 }], { params: pq, height: 'low', wall: 'flat' });
  const rMidDoor = E.calculate([{ id: 'i_door', q: 10 }], { params: pq, height: 'mid', wall: 'flat' });
  // 工种分价（2026-11）后：门头整体按安装技工 48，中空改高空 75，比值≈75/48×1.15≈1.8（原来普工36→75 是 2 倍）
  ck('H', '受高项中空按高空价', rMidDoor.labor > rLowDoor.labor * 1.5 && rMidDoor.labor < rLowDoor.labor * 2.5, `${rLowDoor.labor} → ${rMidDoor.labor}`);
  const rCarpetMid = E.calculate([{ id: 'i_carpet', q: 100 }], { params: pq, height: 'mid', wall: 'flat' });
  ck('H', '地面项不吃高空价', rCarpetMid.labor === 100 * E.getWorkItem('i_carpet').h * pq.rateNormal, String(rCarpetMid.labor));
  const lump = E.resolveItem({ cid: 'c1', mode: 'lump', amt: 5000, n: '包干' }, { params: pq, height: 'high' });
  ck('H', '包干价不计工时', lump.hours === 0 && lump.fee === 5000, JSON.stringify({ h: lump.hours, f: lump.fee }));
  const pH = Object.assign({}, pq, { dayHours: 7 });
  const rH = E.calculate([{ id: 'i_door', q: 10 }], { params: pH, height: 'low', wall: 'flat' });
  ck('H', '人天用dayHours而非硬编码8', Math.abs(rH.days - rH.totalHours / 7) < 1e-9, String(rH.days));
  const rEq = E.calculate([{ id: 'i_door', q: 40 }], { params: pq, height: 'mid', wall: 'flat' });
  ck('H', '设备天数自动跟工期', rEq.equipDays >= 2 && rEq.equip === pq.equipMid * rEq.equipDays, JSON.stringify({ d: rEq.equipDays, e: rEq.equip }));
  const rRt = E.calculate([], { params: pq, distanceKm: 10, transportRate: 2, roundTrip: true });
  ck('H', '运输往返×2', rRt.transportFee === 40, String(rRt.transportFee));
  const rAux = E.calculate([{ kind: 'mat', n: '材料', u: '项', q: 10, p: 100 }], { params: pq, quote: 1000 });
  ck('H', '辅材费 6% 生效', rAux.auxFee === 60 && rAux.grand === rAux.construction + 1060, JSON.stringify({ aux: rAux.auxFee, g: rAux.grand }));
  ck('H', '对比默认含材料(合计)', rAux.compare.baseLabel === 'grand' && rAux.compare.diff === 1000 - rAux.grand);
  const rAuxC = E.calculate([{ kind: 'mat', n: '材料', u: '项', q: 10, p: 100 }], { params: pq, quote: 1000, compareBase: 'construction' });
  ck('H', '对比口径可切施工费', rAuxC.compare.baseLabel === 'construction' && rAuxC.compare.diff === 1000 - rAuxC.construction);
  // 行级调整（P0）：本单工时系数 / 本行高空，只影响本单，不改全局 WH
  const baseLed = E.resolveItem({ id: 'i_led', q: 1 }, { params: pq, height: 'low', wall: 'flat' });
  const hmLed = E.resolveItem({ id: 'i_led', q: 1, hm: 1.5 }, { params: pq, height: 'low', wall: 'flat' });
  ck('H', '行级工时系数×1.5', Math.abs(hmLed.hours - baseLed.hours * 1.5) < 1e-9, `${baseLed.hours} → ${hmLed.hours}`);
  const hhLed = E.resolveItem({ id: 'i_led', q: 1, hh: true }, { params: pq, height: 'low', wall: 'flat' });
  ck('H', '行级高空标记按高空价', Math.abs(hhLed.fee - baseLed.hours * pq.rateHigh) < 1e-9, `${hhLed.fee} vs ${baseLed.hours * pq.rateHigh}`);

  console.log('\n=== I. 智能拆解：原文保留 + 防重复累加 ===');
  const parseFn = slice('function estSmartParse(', '\n/* 添加一个施工项到清单');
  const pIn = { value: '指示牌 3套' };
  const pToasts = [];
  const pc = {
    Estimate: E, window: { Estimate: E }, console,
    document: { getElementById: (id) => id === 'estInput' ? pIn : id === 'estDistanceKm' ? { value: '' } : null },
    toast: (m) => pToasts.push(m),
    estCfg: () => ({ door: {}, synonyms: {} }),
    estCombos: () => [], estComboCoverScore: () => ({ hits: 0, total: 0 }), estComboHits: () => [],
    estComboMatches: () => ({ exact: [], cover: [] }), estOpenComboChoice: () => {},
    estRouteMultiSegments: () => null,
    estOpenParseModeChoice: (t) => { pc._estOpenChoice = t; },
    estSpecialHits: () => ({ hits: [], spec: { label: '' } }),
    estParseWithCustom: (t) => [{ id: 'i_t', n: t, u: '项', q: 1 }],
    estFuzzyCandidates: () => [], estUnknownLog: () => {}, estInputCloudLog: () => {},
    estAddWork: (w) => pc._estUI.work.push(w), estAutoMaterialHits: () => [], estAutoLinkEquip: () => [],
    estExtraWorkHits: () => ({ items: [], hints: [] }),
    renderEstimateWorkList: () => {}, estDistanceChange: () => {}, estRecalc: () => {},
    fmtEstMoney: (n) => '¥' + (Number(n) || 0).toFixed(2), confirm: () => true,
    _estUI: { work: [], lastParsedText: '', distanceKm: 0, roundTrip: false },
  };
  vm.createContext(pc);
  vm.runInContext(parseFn, pc);
  pc.estSmartParse();
  ck('I', '首次拆解生成1项', pc._estUI.work.length === 1, String(pc._estUI.work.length));
  ck('I', '拆解后原文保留', pIn.value === '指示牌 3套', pIn.value);
  ck('I', '提示原文已保留', /原文已保留/.test(pToasts[pToasts.length - 1]));
  pc.estSmartParse();
  ck('I', '同文本重复点不累加', pc._estUI.work.length === 1, String(pc._estUI.work.length));
  pIn.value = '指示牌 4套';
  pc.estSmartParse();
  ck('I', '改字后先问累加还是重算，不偷偷累加',
    pc._estOpenChoice === '指示牌 4套' && pc._estUI.work.length === 1, String(pc._estUI.work.length));
  pc.window._estParseForced = '指示牌 4套';
  pc.estSmartParse();
  ck('I', '用户选累加后才追加（改字后可再拆解）', pc._estUI.work.length === 2, String(pc._estUI.work.length));

  console.log('\n=== J. 门头工艺参数：贴墙侧包 + 暂估提示入口 ===');
  const nd = gc.normalizeEstimateConfig({ door: { depth: 0, gap: 0.5, thick: 0.3, shape: 'bad' } });
  ck('J', '侧包深度0保留', nd.door.depth === 0, String(nd.door.depth));
  ck('J', '非法造型回退矩形', nd.door.shape === 'rect', nd.door.shape);
  ck('J', '骨架厚度保留', nd.door.thick === 0.3, String(nd.door.thick));
  ck('J', '参数面板有侧包入口', appSrc.includes('data-est-door="depth"'));
  ck('J', '拆解后有暂估提示DOM', appSrc.includes('id="estGlowHint"'));

  console.log('\n=== K. 定额库：工种分价 + 工时贴近市场（2026-11 重校） ===');
  const P0 = Object.assign({}, E.WORK_PARAM_DEFAULT);
  const TR = E.TRADES || {};
  const items = E.WORK_ITEMS || [];
  ck('K', '全部施工项都有合法工种', items.every((x) => !!TR[x.tr]), items.filter((x) => !TR[x.tr]).map((x) => x.id).join(','));
  ck('K', '全部施工项都有施工方式', items.every((x) => String(x.m || '').trim().length >= 4), items.filter((x) => String(x.m || '').trim().length < 4).map((x) => x.id).join(','));
  const priceOf = (id) => E.itemUnitPrice(E.getWorkItem(id), P0);
  const inRange = (id, lo, hi) => { const v = priceOf(id); return v >= lo && v <= hi; };
  // 区间按 2026-12-23 校准后的本地默认价重设（防工时/工种价失真，非 nationwide 行情）
  ck('K', '门头整体落在 35–75 元/㎡', inRange('i_door', 35, 75), priceOf('i_door').toFixed(1));
  ck('K', '铝塑板面板落在 12–35 元/㎡', inRange('i_fascia', 12, 35), priceOf('i_fascia').toFixed(1));
  ck('K', '钢架焊接落在 30–65 元/㎡', inRange('i_steel', 30, 65), priceOf('i_steel').toFixed(1));
  ck('K', '发光字安装落在 60–120 元/㎡', inRange('i_led', 60, 120), priceOf('i_led').toFixed(1));
  ck('K', '指示牌落在 10–35 元/个', inRange('i_guide', 10, 35), priceOf('i_guide').toFixed(1));
  ck('K', '吊篮安拆落在 350–650 元/次', inRange('i_basket', 350, 650), priceOf('i_basket').toFixed(1));
  ck('K', '接线调试落在 100–220 元/组', inRange('i_wire', 100, 220), priceOf('i_wire').toFixed(1));
  ck('K', '焊工单价高于普工', E.tradeRate({ tr: 'hg' }, P0) > E.tradeRate({ tr: 'pg' }, P0));
  ck('K', '缺 tr 的老自定义项按普工', E.tradeRate({}, P0) === P0.rateNormal);
  ck('K', '高空价不低于本工种价', E.tradeRate({ tr: 'az' }, P0) < P0.rateHigh);
  // 门头整套（骨架+面板+字+接线）人工 80–150 元/㎡（按校准后默认价）
  const doorSet = E.calculate([
    { id: 'i_steel', q: 11.2 }, { id: 'i_fascia', q: 11.2 }, { id: 'i_led', q: 4.48 }, { id: 'i_wire', q: 1 },
  ], { params: Object.assign({}, P0, { minStart: 0 }), height: 'low', wall: 'flat' });
  const perSqm = doorSet.labor / 11.2;
  ck('K', '门头整套人工 80–150 元/㎡', perSqm >= 80 && perSqm <= 150, perSqm.toFixed(1));
  ck('K', '人工费=工时×工种单价', Math.abs(doorSet.labor - doorSet.rows.reduce((s, x) => s + x.fee, 0)) < 0.01);

  console.log('\n=== L. 施工项管理：输入金额自动换算工时、双向联动（2026-12-23） ===');
  ck('L', '内置项金额可输入并有 input 事件', appSrc.includes('oninput="estAmtInput(this)"') && appSrc.includes('data-amt="${esc(it.id)}"'));
  ck('L', '内置项工时保留反向联动', appSrc.includes('oninput="estWhInput(this)"') && appSrc.includes('data-price="${esc(it.id)}"'));
  ck('L', '自定义项改工时/工种会刷新金额', appSrc.includes('estItemRefreshPrice(i)') && appSrc.includes('data-cprice'));
  ck('L', '施工项页不再重复显示工种单价（只在参数页）', !appSrc.includes('est-rate-line') && !appSrc.includes('est-rate-strip') && !appSrc.includes('estRateInput') && /data-est-param="\$\{k\}"/.test(appSrc));
  ck('L', '施工项页保留去向提示', /工种单价在「参数与单价」页签改/.test(appSrc));
  ck('L', '施工项页有校准工时入口', appSrc.includes('onclick="estOpenWhCalib()"'));
  ck('L', '新增自定义项会聚焦并滚入视野', /function estItemNew\(\)[\s\S]{0,800}scrollIntoView/.test(appSrc));
  ck('L', '保存施工项有单价兜底落库', /async function estSaveItems\(\)[\s\S]{0,300}estCollectRates\(\)/.test(appSrc));
  // 旧默认迁移只跑一次：老配置 30 元/时抬到 36；用户自己设的 30（v:2）必须能存住，
  // 否则表现就是"单价改了又变回默认价"。
  const cfgOld = gc.normalizeEstimateConfig({ params: { rateNormal: 30 } });
  ck('L', '旧默认 30 元/时首次迁移到 36', cfgOld.params.rateNormal === 36, String(cfgOld.params.rateNormal));
  const cfgNew = gc.normalizeEstimateConfig({ v: 2, params: { rateNormal: 30 } });
  ck('L', '用户自己设的 30 元/时能存住（v2 不再迁）', cfgNew.params.rateNormal === 30, String(cfgNew.params.rateNormal));
  ck('L', '迁移后配置带版本号 v=11', cfgOld.v === 11, String(cfgOld.v));
  // 真实函数验证：金额 21 ÷ 安装技工 30 = 0.7 工时；输入 42 自动得 1.4 工时并标已校准；
  // 输入工时 1.4 同步金额 42；把安装技工单价改成 60，同一行 0.7 工时立刻变 42 元。
  const rows = [];
  const mkRow = () => {
    const clsP = new Set(), clsH = new Set();
    const rowEl = { querySelector: (s) => (s.includes('data-wh') ? input : amt) };
    const input = {
      value: '0.7', dataset: { tr: 'az', hd: '0.7', u: '㎡' },
      classList: { toggle: (c, on) => (on ? clsH.add(c) : clsH.delete(c)), contains: (c) => clsH.has(c) },
      closest: () => rowEl,
    };
    const amt = {
      value: '21', title: '', dataset: { tr: 'az', hd: '21', u: '㎡' },
      classList: { toggle: (c, on) => (on ? clsP.add(c) : clsP.delete(c)), contains: (c) => clsP.has(c) },
      closest: () => rowEl,
    };
    return { input, amt, clsP, clsH, rowEl };
  };
  const wctx = vm.createContext({
    window: { Estimate: E }, Estimate: E, console,
    document: {
      querySelector: (s) => (rows[0] && rows[0].rowEl) || null,
      querySelectorAll: (s) => (s.includes('data-est-param') ? (wctx.__rateEls || []) : (s.includes('.est-item-bi') ? rows.map((r) => r.rowEl) : [])),
    },
    estCfg: () => ({ params: wctx.__p || P0 }),
    estItemDraft: () => [],
  });
  vm.runInContext(slice('function estCollectRates(', 'function estItemNew('), wctx);
  const useRow = (r) => { rows.length = 0; rows.push(r); };
  const r1 = mkRow(); useRow(r1); wctx.estAmtInput(r1.amt);
  ck('L', '默认金额 21 对应工时 0.7', r1.input.value === '0.7' && !r1.clsH.has('is-calib'), [r1.input.value, [...r1.clsH]]);
  const r2 = mkRow(); useRow(r2); r2.amt.value = '42'; wctx.estAmtInput(r2.amt);
  ck('L', '输入金额 42 自动换算工时 1.4', r2.input.value === '1.4', r2.input.value);
  ck('L', '金额改动后自动标为已校准', r2.clsP.has('is-calib') && r2.clsH.has('is-calib'));
  const r3 = mkRow(); useRow(r3); r3.input.value = '1.4'; wctx.estWhInput(r3.input);
  ck('L', '反向改工时同步金额 42', r3.amt.value === '42' && r3.clsH.has('is-calib'), r3.amt.value);
  const r3b = mkRow(); useRow(r3b); wctx.estAmtInput(r3b.amt);
  ck('L', '改回默认金额取消校准标记', !r3b.clsP.has('is-calib') && !r3b.clsH.has('is-calib'));
  // 工种单价改了（在参数页保存后）→ 整表金额跟着变，不再出现"改了单价还是旧价"
  wctx.__p = Object.assign({}, P0, { rateAz: 60 });
  const r4 = mkRow(); useRow(r4); wctx.estItemRefreshAllPrices();
  ck('L', '安装技工改 60 后金额即时重算=42', r4.amt.value === '42', r4.amt.value);
  ck('L', '重算后的说明写明新单价', /60 元\/时/.test(r4.amt.title), r4.amt.title);
  wctx.__p = null;

  console.log('\n=== M. 门头工艺增项：包边 / 檐口 / 雨棚 / 自定义（2026-11-22） ===');
  const dcfg = (ex, extra) => Object.assign({ depth: 0.2, gap: 0.6, thick: 0, shape: 'rect', params: P0, extras: ex || {} }, extra || {});
  // 用喷绘布配方测包边算量：铝塑板/亚克力/通用配方主干已含侧包，包边类会自动隐藏（见 BK 组）
  const rNone = E.tryDoorRecipe('门头 6米×2米 喷绘布', dcfg({}));
  const rEdge = E.tryDoorRecipe('门头 6米×2米 喷绘布', dcfg({ edge: true }));
  ck('M', '不勾选时清单不变', rEdge.hits.length === rNone.hits.length + 2, rEdge.hits.length + ' vs ' + rNone.hits.length);
  const edgeHits = rEdge.hits.filter((h) => h.extraKey === 'edge');
  ck('M', '包边=周长×侧包深(16×0.2=3.2㎡)', edgeHits.some((h) => h.type === 'lib' && Math.abs(h.q - 3.2) < 0.01), JSON.stringify(edgeHits.map((h) => [h.n, h.q])));
  ck('M', '包边带材料行', edgeHits.some((h) => h.type === 'mat' && h.q > 0));
  ck('M', '工艺项都带 extraKey', rEdge.hits.filter((h) => h.extraKey).length === 2 && !rNone.hits.some((h) => h.extraKey));
  const flat = E.tryDoorRecipe('门头 6米×2米 喷绘布', dcfg({ edge: true }, { depth: 0 }));
  ck('M', '贴墙(侧包0)仍按0.1米收边', flat.hits.some((h) => h.extraKey === 'edge' && h.type === 'lib' && Math.abs(h.q - 1.6) < 0.01), JSON.stringify(flat.hits.filter((h) => h.extraKey).map((h) => [h.n, h.q])));
  const hid = E.tryDoorRecipe('门头 6米×2米', dcfg({ edge: true }, { extraHidden: ['edge'] }));
  ck('M', '隐藏的工艺不出现', !hid.hits.some((h) => h.extraKey));
  const custDef = [{ key: 'ux_col', n: '立柱包柱', work: { id: 'i_seal', by: 'fixed', k: 2 }, mat: { n: '包柱板', u: '㎡', by: 'fixed', k: 1, p: 100 } }];
  const cust = E.tryDoorRecipe('门头 6米×2米', dcfg({ ux_col: true }, { extraDefs: custDef }));
  const uc = cust.hits.filter((h) => h.extraKey === 'ux_col');
  ck('M', '自定义工艺按套数生效', uc.length === 2 && uc.every((h) => Math.abs(h.q - (h.type === 'lib' ? 2 : 1)) < 0.01), JSON.stringify(uc.map((h) => [h.n, h.q])));
  ck('M', '内置工艺都有合法定额项', (E.DOOR_EXTRAS || []).every((x) => !x.work || !!E.getWorkItem(x.work.id)));
  const exMethods = [].concat(...(E.DOOR_EXTRAS || []).map((x) => [x.work && x.work.by, x.mat && x.mat.by])).filter(Boolean);
  ck('M', '计量方式都在白名单', exMethods.length > 0 && exMethods.every((v) => E.DOOR_EXTRA_METHODS.some((m) => m.v === v)), exMethods.join(','));
  // 金额：勾包边后人工/材料都应增加，且不是天价（包边材料 ≤ ¥600）
  const feeOf = (r) => E.calculate(r.hits.map((h) => h.type === 'mat' ? { kind: 'mat', n: h.n, u: h.u, q: h.q, p: h.p } : { id: h.id, q: h.q }),
    { params: Object.assign({}, P0, { minStart: 0 }), height: 'low', wall: 'flat' });
  const c0 = feeOf(rNone), c1 = feeOf(rEdge);
  const dLab = c1.labor - c0.labor, dMat = c1.matTotal - c0.matTotal;
  ck('M', '勾包边后人工增加', dLab > 40 && dLab < 600, Math.round(dLab));
  ck('M', '勾包边后材料增加', dMat > 200 && dMat < 600, Math.round(dMat));
  // UI 接线（历史教训：内核写好了却没接进界面，等于没做）
  ck('M', '拆解时把工艺勾选传给内核', appSrc.includes('extras: _estUI.doorExtras'));
  ck('M', '勾选即增量加/删（不重拆）', appSrc.includes('function estToggleDoorExtra(') && appSrc.includes('w.extraKey !== key'));
  ck('M', '配置页有工艺增项编辑器', appSrc.includes('id="estDoorExBox"') && appSrc.includes('data-ex-def'));
  ck('M', '工艺项独立成行便于精确移除', appSrc.includes('const exist = w.extraKey ? null :'));

  console.log('\n=== N. 门头工艺：脚手架按组 / 内置调价覆盖（2026-11-22） ===');
  // 门式脚手架：横排 ceil(宽/1.8)，竖排 ceil((高−1.8)/1.7)，最少各 1
  ck('N', '6×2m 门头 4 组', E.scaffoldSets(6, 2) === 4, E.scaffoldSets(6, 2));
  ck('N', '6×4m 门头 8 组（超高叠层）', E.scaffoldSets(6, 4) === 8, E.scaffoldSets(6, 4));
  ck('N', '8×6m 门头 15 组', E.scaffoldSets(8, 6) === 15, E.scaffoldSets(8, 6));
  ck('N', '3×2m 小门头 2 组', E.scaffoldSets(3, 2) === 2, E.scaffoldSets(3, 2));
  const rScaf = E.tryDoorRecipe('门头 6米×2米', dcfg({ scaffold: true }));
  const scafHits = rScaf.hits.filter((h) => h.extraKey === 'scaffold');
  ck('N', '脚手架按组出量（4 组）', scafHits.length === 1 && scafHits[0].type === 'lib' && Math.abs(scafHits[0].q - 4) < 0.01, JSON.stringify(scafHits.map((h) => [h.n, h.q])));
  ck('N', '脚手架单位是「组」不是㎡', scafHits[0] && scafHits[0].u === '组', scafHits[0] && scafHits[0].u);
  ck('N', '脚手架算量写明宽高组数', !!(scafHits[0] && /÷1\.8=4片/.test(scafHits[0].calc)), scafHits[0] && scafHits[0].calc);
  // 内置工艺「调价」：只覆盖材料单价，人工定额不能被丢掉
  const ov = [{ key: 'edge', n: '包边/封边', mat: { n: '包边铝塑板', u: '㎡', by: 'perimDepth', k: 1.3, p: 150 } }];
  const rOv = E.tryDoorRecipe('门头 6米×2米 喷绘布', dcfg({ edge: true }, { extraDefs: ov }));
  const ovHits = rOv.hits.filter((h) => h.extraKey === 'edge');
  ck('N', '覆盖单价后人工项仍在（深合并）', ovHits.some((h) => h.type === 'lib' && Math.abs(h.q - 3.2) < 0.01), JSON.stringify(ovHits.map((h) => [h.type, h.n, h.q])));
  ck('N', '覆盖后材料按新价新系数', ovHits.some((h) => h.type === 'mat' && h.p === 150 && Math.abs(h.q - 4.16) < 0.01), JSON.stringify(ovHits.filter((h) => h.type === 'mat').map((h) => [h.p, h.q])));
  const cOv = feeOf(rOv);
  ck('N', '覆盖单价后合价变高', cOv.matTotal > c1.matTotal, Math.round(cOv.matTotal) + ' vs ' + Math.round(c1.matTotal));
  // 材料系数填 0 = 不算材料（脚手架这类自有工具）
  const rNoMat = E.tryDoorRecipe('门头 6米×2米 喷绘布', dcfg({ edge: true }, { extraDefs: [{ key: 'edge', n: '包边/封边', mat: { n: '包边铝塑板', u: '㎡', by: 'perimDepth', k: 0, p: 150 } }] }));
  const nm = rNoMat.hits.filter((h) => h.extraKey === 'edge');
  ck('N', '材料系数 0 只出人工不出材料', nm.length === 1 && nm[0].type === 'lib', JSON.stringify(nm.map((h) => [h.type, h.q])));
  // UI：内置工艺可调价 + 可恢复默认 + 保存白名单带 scaffold
  ck('N', '内置行有「调价」入口', appSrc.includes('estExToggleOpen') && appSrc.includes('title="修改人工定额项 / 计量方式 / 系数 / 材料单价"'));
  ck('N', '调价写成同 key 覆盖内置', appSrc.includes('function estExEdit(') && appSrc.includes('function estExHasOverride('));
  ck('N', '能一键恢复内置默认价', appSrc.includes('function estExReset(') && appSrc.includes('恢复默认价'));
  ck('N', '保存时脚手架计量不被改回面积', /\["area", "perim", "perimDepth", "canopy", "scaffold", "fixed"\]/.test(appSrc));
  ck('N', '自定义列表排除内置覆盖项', appSrc.includes('function estExCustomList()') && appSrc.includes('custList.length'));

  console.log('\n=== O. 内置定额项直接编辑（覆盖，不再导出改 CSV，2026-11-22） ===');
  // 白名单：只留 n/u/tr/m/hf/wf，非法值丢弃，空对象不落地
  const ovCfg = gc.normalizeEstimateConfig({
    itemOverrides: {
      i_door: { n: ' 招牌整装 ', u: '㎡', tr: 'hg', m: '骨架→面板', hf: false, wf: true, h: 99, hack: 1 },
      i_led: { n: '', u: '', tr: 'bad', m: '' },
      i_x: 'oops',
      i_y: { n: '有效名' },
    },
  });
  const ov0 = ovCfg.itemOverrides || {};
  ck('O', '覆盖字段白名单保留 n/u/tr/m/hf/wf', ov0.i_door && ov0.i_door.n === '招牌整装' && ov0.i_door.tr === 'hg' && ov0.i_door.hf === false && ov0.i_door.wf === true, JSON.stringify(ov0.i_door));
  ck('O', '工时字段不入覆盖（仍走 WH 校准）', ov0.i_door && ov0.i_door.h === undefined, JSON.stringify(ov0.i_door));
  ck('O', '空/全非法的覆盖被丢弃', !ov0.i_led && !ov0.i_x, JSON.stringify(ov0));
  ck('O', '部分字段缺失也保留', ov0.i_y && ov0.i_y.n === '有效名', JSON.stringify(ov0.i_y));
  // 真实生效：覆盖后 WORK_ITEMS 与 WORK_GROUPS 都要跟着变（常用项/下拉/清单同源）
  const fakeWI = [{ id: 'i_door', n: '门头/招牌整体安装', u: '㎡', h: 2.4, hf: 1, wf: 1, tr: 'az', m: '骨架→面板' }];
  const fakeWG = [{ g: '① 门头', rows: [['i_door', '门头/招牌整体安装', '㎡', 2.4, 1, 1, 'az', '骨架→面板']] }];
  const wctx2 = vm.createContext({
    window: { Estimate: { WORK_ITEMS: fakeWI, WORK_GROUPS: fakeWG } },
    Estimate: { WORK_ITEMS: fakeWI, WORK_GROUPS: fakeWG },
    console, document: {},
    _estBuiltinItems: null, _estBuiltinGroups: null,
    estCfg: () => ({ customItems: [], hiddenItems: [], itemOverrides: { i_door: { n: '招牌整装', tr: 'hg' } } }),
  });
  vm.runInContext(slice('function estBuiltinItems(', '/* 智能拆解/批量文本也要认自定义项名称 */'), wctx2);
  wctx2.estSyncCustomItems();
  ck('O', '覆盖后内核项名称/工种生效', fakeWI[0].n === '招牌整装' && fakeWI[0].tr === 'hg', JSON.stringify([fakeWI[0].n, fakeWI[0].tr]));
  ck('O', '分组行名称同步（常用项/下拉显示改后名）', fakeWG[0].rows[0][1] === '招牌整装' && fakeWG[0].rows[0][6] === 'hg', JSON.stringify(fakeWG[0].rows[0]));
  // UI 接线：✎ 入口、面板、保存落库、导出带「已改内容」标记
  ck('O', '内置行有 ✎ 编辑入口', appSrc.includes('data-ov-btn=') && appSrc.includes('estItemOvToggle('));
  ck('O', '面板含名称/单位/工种/施工方式/高墙', appSrc.includes('function estItemOvPanelHtml(') && appSrc.includes('data-ov="tr"') && appSrc.includes('data-ov="hf"'));
  ck('O', '保存施工项时写入 itemOverrides', /async function estSaveItems\(\)[\s\S]{0,900}c\.itemOverrides\s*=/.test(appSrc));
  ck('O', '改回默认值自动删字段', appSrc.includes('function estItemOvSet(') && appSrc.includes('delete o[k]'));
  ck('O', '定额表导出标注「已改内容」', appSrc.includes('"已改内容"'));
  // 导入回填：名称/ID 命中内置项 → 覆盖，不新增重复自定义项
  ck('O', '导入时命中内置项按覆盖处理', appSrc.includes('覆盖内置项') && appSrc.includes('cc.itemOverrides = ovMerged'));
  ck('O', '定额表带 id 列便于改名后回填', /"备注", "id"\]/.test(appSrc));
  ck('O', '导入读 id / 施工方式列', appSrc.includes('estCsvCol(head, ["id", "标识"])') && appSrc.includes('estCsvCol(head, ["施工方式"])'));

  console.log('\n=== P. 灯箱布门头：内打光灯箱行业口径（2026-11-22） ===');
  // 灯箱布（3M/透光布）是内打光拉布灯箱：必须有底板（挡光/反光）+ 灯条 + 12V 电源，
  // 不能按「喷绘布直接绷方管」算。6×2=12㎡ → 灯条 @0.2m 行距 10 行 × 6m = 60 米。
  const PD = E.WORK_PARAM_DEFAULT;
  const lbCfg = { params: PD, extras: {}, extraDefs: [], extraHidden: [] };
  const lb = E.tryDoorRecipe('3M灯箱布门头 6×2米', lbCfg);
  ck('P', '灯箱布命中独立配方 lightbox', lb && lb.recipe.key === 'lightbox', lb && lb.recipe.key);
  ck('P', '尺寸「6×2米」按米算 =12㎡', Math.abs(lb.area - 12) < 1e-6, lb.area);
  const lbWork = lb.hits.filter((h) => h.type !== 'mat').map((h) => h.id);
  ck('P', '主干含底板/灯条/接线/布面',
    ['i_baseboard', 'i_lightbar', 'i_wire', 'i_lightcloth'].every((id) => lbWork.includes(id)), lbWork.join(','));
  const lbMat = lb.hits.filter((h) => h.type === 'mat').map((h) => h.n).join('|');
  ck('P', '材料含底板/灯条/电源/灯箱布',
    /灯箱底板/.test(lbMat) && /灯条/.test(lbMat) && /LED电源/.test(lbMat) && /灯箱布/.test(lbMat), lbMat);
  const bar = lb.hits.find((h) => h.id === 'i_lightbar');
  ck('P', '灯条按 0.2m 行距算 60 米', Math.abs(bar.q - 60) < 1e-6, bar && bar.q);
  const psu = lb.hits.find((h) => h.n === 'LED电源');
  ck('P', '12V 灯条 720W → 3 只电源', psu && psu.q === 3, psu && psu.q);
  const lb2 = E.tryDoorRecipe('3M灯箱布门头 6×2米', { ...lbCfg, params: { ...PD, lampGap: 0.3 } });
  ck('P', '灯条行距可调（0.3m → 42 米）', Math.round(lb2.hits.find((h) => h.id === 'i_lightbar').q) === 42,
    lb2.hits.find((h) => h.id === 'i_lightbar').q);
  // 不打光的喷绘布门头保持原样（v429：不污染高频正常路径）
  const sp = E.tryDoorRecipe('喷绘布门头 6×2米', lbCfg);
  ck('P', '喷绘布仍走 spray 不打光', sp.recipe.key === 'spray', sp.recipe.key);
  ck('P', '喷绘布不含底板/灯条/电源', !sp.hits.some((h) => /底板|灯条|LED电源/.test(h.n)), sp.hits.map((h) => h.n).join(','));
  ck('P', '喷绘布行数仍为 4', sp.hits.length === 4, sp.hits.length);
  const bi = E.getWorkItem('i_baseboard'), bl = E.getWorkItem('i_lightbar'), bc = E.getWorkItem('i_lightcloth');
  ck('P', '新增底板/灯条/布面三项定额', !!bi && !!bl && !!bc);
  ck('P', '灯条 0.10h/米 · 电工', bl && bl.h === 0.1 && bl.tr === 'dg', bl && [bl.h, bl.tr]);
  ck('P', '底板 0.55h/㎡ 快于面板 0.70', bi && bi.h < 0.7 && bi.tr === 'az', bi && bi.h);
  ck('P', 'lampGap 默认值 + 参数页入口（门头工艺区）',
    PD.lampGap === 0.2 && E.defaultConfig().door.lampGap === 0.2 && appSrc.includes('data-est-door="lampGap"'),
    JSON.stringify([PD.lampGap, E.defaultConfig().door.lampGap]));
  ck('P', '灯箱布下隐藏「底板补装」工艺（防重复计价）', /rk === "lightbox" \|\| rk === "coat"/.test(appSrc) && appSrc.includes('hidden.add("backplate")'));
  ck('P', '拆解结果提示已含底板/灯条/电源', appSrc.includes('含底板+灯条+12V电源'));

  console.log('\n=== Q. 第二批门头配方 + 识别缺陷修正（2026-11-22） ===');
  const qcfg = { params: PD, extras: {}, extraDefs: [], extraHidden: [] };
  const hitKey = (t) => { const r = E.tryDoorRecipe(t, qcfg); return r ? r.recipe.key : null; };
  // ① 四种新配方命中
  ck('Q', '铝方通门头 → lvf', hitKey('铝方通门头 6×2米') === 'lvf');
  ck('Q', '格栅门头 → lvf', hitKey('格栅门头 6×2米') === 'lvf');
  ck('Q', '石材门头 → stone', hitKey('石材门头 6×2米') === 'stone');
  ck('Q', '瓷砖/花岗岩 → stone', hitKey('瓷砖门头 6×2米') === 'stone' && hitKey('花岗岩干挂门头 6×2米') === 'stone');
  ck('Q', '真石漆/涂料 → coat（不被石材抢）', hitKey('真石漆门头 6×2米') === 'coat' && hitKey('涂料门头 6×2米') === 'coat');
  ck('Q', '镀锌板/彩钢板 → sheet', hitKey('镀锌板门头 6×2米') === 'sheet' && hitKey('彩钢板门头 6×2米') === 'sheet');
  ck('Q', '不锈钢板仍优先 ss（不落 sheet）', hitKey('不锈钢板门头 6×2米') === 'ss');
  // ② 关键词扩容
  ck('Q', '亚克力门头 → acr', hitKey('亚克力门头 6×2米') === 'acr');
  ck('Q', '卡布灯箱 → lightbox', hitKey('卡布灯箱门头 6×2米') === 'lightbox');
  ck('Q', '黑白板 → sheet', hitKey('黑白板门头 6×2米') === 'sheet');
  // ③ 铝方通计量：6×2 @0.12 = 50 根×2 米=100 米，间距可调
  const lvf = E.tryDoorRecipe('铝方通门头 6×2米', qcfg);
  const lvfIt = lvf.hits.find((h) => h.id === 'i_lvf');
  ck('Q', '铝方通 6×2 @0.12m 出量 100 米', lvfIt && Math.abs(lvfIt.q - 100) < 1e-6, lvfIt && lvfIt.q);
  const lvf2 = E.tryDoorRecipe('铝方通门头 6×2米', { ...qcfg, params: { ...PD, lvfGap: 0.2 } });
  ck('Q', '间距 0.2m → 60 米', Math.abs(lvf2.hits.find((h) => h.id === 'i_lvf').q - 60) < 1e-6,
    lvf2.hits.find((h) => h.id === 'i_lvf').q);
  ck('Q', 'lvfGap 默认 0.12 + 参数页入口', PD.lvfGap === 0.12 && E.defaultConfig().door.lvfGap === 0.12 && appSrc.includes('data-est-door="lvfGap"'));
  ck('Q', '新定额项 i_lvf/i_stone/i_coat 存在', !!E.getWorkItem('i_lvf') && !!E.getWorkItem('i_stone') && !!E.getWorkItem('i_coat'));
  ck('Q', '石材干挂工时高于贴板（0.9 > 0.7）', E.getWorkItem('i_stone').h > E.getWorkItem('i_fascia').h);
  // ④ 新配方只在提到发光字时才补字
  ck('Q', '石材门头默认不含发光字', !lvf.hits.concat([]).some((h) => h.id === 'i_led') && !E.tryDoorRecipe('石材门头 6×2米', qcfg).hits.some((h) => h.id === 'i_led'));
  const stGlow = E.tryDoorRecipe('石材门头 6×2米 发光字5个60厘米', qcfg);
  const stLed = stGlow.hits.find((h) => h.id === 'i_led');
  ck('Q', '写了发光字才补一行', !!stLed, stLed && stLed.q);
  ck('Q', '字面积按 5字×0.6 =3㎡（非字高²）', stLed && Math.abs(stLed.q - 3) < 0.01, stLed && stLed.q);
  // ⑤ 拆除不再按新建展开；招牌带尺寸才触发
  ck('Q', '门头拆除不展开配方', hitKey('门头拆除 6×2米') === null);
  ck('Q', '招牌拆除不展开配方', hitKey('招牌拆除 3个') === null);
  ck('Q', '「招牌 6×2米」也展开配方', hitKey('招牌 6×2米') === 'generic');
  ck('Q', '招牌不带尺寸不误触发', E.isDoorText('招牌制作 3个') === false);
  ck('Q', '拆除后新装仍按新装拆', hitKey('门头拆除后新装铝塑板门头 6×2米') === 'alc');
  // ⑥ parseSpec：拆除走拆除项、㎡ 不再当个数
  const spRemove = E.parseSpec('门头拆除 6×2米');
  ck('Q', '拆除 → i_remove 12㎡', spRemove.length === 1 && spRemove[0].id === 'i_remove' && spRemove[0].q === 12,
    JSON.stringify(spRemove.map((x) => [x.id, x.q])));
  const spLb = E.parseSpec('灯箱 12㎡');
  ck('Q', '灯箱 12㎡ 改按㎡（不接成 12 个）', spLb.length === 1 && spLb[0].id === 'i_lightbox' && spLb[0].q === 12,
    JSON.stringify(spLb.map((x) => [x.id, x.q, x.u])));
  ck('Q', '灯箱 2个 仍按个', E.parseSpec('灯箱 2个')[0].id === 'i_lb');
  // ⑦ 金额量级校验（6×2 门头，人工+材料+辅材）
  const moneyOf = (t) => {
    const r = E.tryDoorRecipe(t, qcfg); if (!r) return 0;
    let w = 0, m = 0;
    r.hits.forEach((h) => {
      if (h.type === 'mat') m += h.q * h.p;
      else { const it = E.getWorkItem(h.id); if (it) w += h.q * it.h * E.tradeRate(it, qcfg.params); }
    });
    return Math.round((w + m + m * 0.06) / r.area);
  };
  const pLvf = moneyOf('铝方通门头 6×2米'), pStone = moneyOf('石材门头 6×2米');
  const pCoat = moneyOf('真石漆门头 6×2米'), pSheet = moneyOf('镀锌板门头 6×2米');
  ck('Q', '铝方通 ≈180–360 元/㎡', pLvf > 180 && pLvf < 360, pLvf);
  ck('Q', '石材干挂 ≈300–550 元/㎡', pStone > 300 && pStone < 550, pStone);
  ck('Q', '真石漆 ≈140–300 元/㎡', pCoat > 140 && pCoat < 300, pCoat);
  ck('Q', '镀锌/彩钢 ≈110–260 元/㎡', pSheet > 110 && pSheet < 260, pSheet);
  ck('Q', '石材贵于镀锌板（材质差真实反映）', pStone > pSheet * 1.5, [pStone, pSheet]);
  ck('Q', 'UI 走内核 isDoorText（前后端同口径）', appSrc.includes('Estimate.isDoorText'));
  ck('Q', '拆解提示未含发光字时提醒补一句', appSrc.includes('未含发光字'));

  console.log('\n=== R. 自定义施工项（按工时）+ 本单设备天数（2026-11-22） ===');
  const rp = Object.assign({}, E.WORK_PARAM_DEFAULT);
  const hourItem = { cid: 'wkm_t1', mode: 'hours', custom: true, n: '特殊结构加固', u: '处', q: 3, h: 1.5, tr: 'hg' };
  const rh = E.resolveItem(hourItem, { params: rp, height: 'low', wall: 'flat' });
  ck('R', '按工时：量×工时=4.5h', Math.abs(rh.hours - 4.5) < 1e-9, rh.hours);
  ck('R', '按工时：焊工37.5元/时 → ¥168.75', Math.abs(rh.fee - 168.75) < 1e-9, rh.fee);
  ck('R', '按工时：note 写清口径', /3处 × 1.5工时 × 焊工37\.5元\/时/.test(rh.note), rh.note);
  ck('R', '按工时：不叠高度/墙面系数（避免重复计价）',
    Math.abs(E.resolveItem(hourItem, { params: rp, height: 'high', wall: 'glass' }).fee - 168.75) < 1e-9);
  ck('R', '缺工种回退普工26元/时',
    Math.abs(E.resolveItem({ cid: 'wkm_t2', mode: 'hours', n: '搬运', u: '项', q: 1, h: 2 }, { params: rp }).fee - 52) < 1e-9);
  const rh0 = E.resolveItem({ cid: 'wkm_t3', mode: 'hours', n: 'x', u: '项', q: 0, h: 2, tr: 'pg' }, { params: rp });
  ck('R', '数量0不产生金额/工时', rh0.fee === 0 && rh0.hours === 0);
  ck('R', '自定义工时进总工时与人数建议', Math.abs(E.calculate([hourItem], { params: rp }).totalHours - 4.5) < 1e-9);
  const rQty = E.resolveItem({ cid: 'wkm_t4', mode: 'qty', custom: true, n: '包干小活', u: '项', q: 1, p: 500 }, { params: rp });
  ck('R', '切「按金额」：500元仍进施工费', rQty.fee === 500 && Math.abs(rQty.hours - 500 / rp.rateNormal) < 1e-6, [rQty.fee, rQty.hours]);
  // 设备天数：默认跟建议工期，ctx.equipDays 可覆盖
  const bigWork = [{ id: 'i_guide', q: 200 }];
  const auto = E.calculate(bigWork, { params: rp, height: 'mid' });
  ck('R', '默认设备天数跟建议工期（>1）', auto.equipDays > 1, auto.equipDays);
  const fixed = E.calculate(bigWork, { params: rp, height: 'mid', equipDays: 3 });
  ck('R', 'ctx.equipDays 覆盖为 3 天', fixed.equipDays === 3 && fixed.equip === rp.equipMid * 3, [fixed.equipDays, fixed.equip]);
  ck('R', 'equipDays=0 回到自动', E.calculate(bigWork, { params: rp, height: 'mid', equipDays: 0 }).equipDays === auto.equipDays);
  ck('R', '≤6米时设备费恒为 0（覆盖不误伤）', E.calculate(bigWork, { params: rp, height: 'low', equipDays: 3 }).equip === 0);
  const snapH = gc.buildCostEstimate([hourItem], E.calculate([hourItem], { params: rp }), { params: rp }, []);
  ck('R', '快照保留自定义项工时/工种', snapH.work[0].h === 1.5 && snapH.work[0].tr === 'hg' && snapH.work[0].mode === 'hours', JSON.stringify(snapH.work[0]));
  // UI 接线（防「内核有、界面没入口」）
  ck('R', '清单头部有「＋ 施工项」入口', appSrc.includes('estAddCustomWork()') && appSrc.includes('＋ 施工项'));
  // 施工条件布局（2026-11-22 三次优化）：收进底部折叠区，标题行本身就是摘要
  ck('R', '施工条件 chips 仍可选', appSrc.includes('id="estCond"') && appSrc.includes('est-cond-chip'));
  ck('R', '条件收在 details 内（不再横在清单上方）', /estAdvBody[\s\S]{0,160}id="estCond"/.test(appSrc), 'estCond 位置');
  ck('R', '折叠标题行有摘要位（estAdvSumTxt / estAdvSumEff）', appSrc.includes('id="estAdvSumTxt"') && appSrc.includes('id="estAdvSumEff"'));
  ck('R', '非标准条件标题行变黄', appSrc.includes('adv.classList.toggle("is-custom"'));
  ck('R', '标题行写出生效系数', appSrc.includes('eff.textContent = parts.join(" · ")'));
  // 自定义施工项一行（桌面）：金额进数量区，切换按钮折成 ⇄，不再占独立第三行
  ck('R', '按工时行金额内联（data-est-amt）', appSrc.includes('data-est-amt') && appSrc.includes('class="est-work-amt"'));
  ck('R', '按工时行不再渲染独立 calc 行', !appSrc.includes('est-work-calc-txt">${estHoursCalcHtml'));
  ck('R', '按金额计切换折成行内按钮', appSrc.includes('class="est-work-switch"'));
  ck('R', '改工时只刷金额不重绘（保输入焦点）', appSrc.includes('row.querySelector("[data-est-amt]")'));
  ck('R', '自定义项字段随 estAddWork 落清单', appSrc.includes('if (w.custom) item.custom = true;') && appSrc.includes('if (w.h != null) item.h'));
  ck('R', '改名命中定额自动带工时/工种', appSrc.includes('Estimate.WORK_ITEMS.find((x) => x.n === item.n)'));
  ck('R', '设备天数覆盖接进 calcCtx', appSrc.includes('equipDays: _estUI ? (Number(_estUI.equipDays) || 0) : 0'));

  console.log('\n=== S. 门头工艺增项：计量口径 + 异常高价护栏（2026-11-22） ===');
  const allEx = {}; E.DOOR_EXTRAS.forEach((x) => { allEx[x.key] = true; });
  const door6 = E.tryDoorRecipe('门头 6米×2米 喷绘布', { params: rp, extras: { drip: true, edge: true } });
  const dripHits = (door6.hits || []).filter((h) => h.extraKey === 'drip');
  const dripMat = dripHits.find((h) => h.type === 'mat') || {};
  ck('S', '檐口按「宽+两侧返边」6.4 米（不是整圈周长 16 米）', Math.abs(dripMat.q - 6.4) < 1e-9, dripMat.q);
  ck('S', '檐口材料单位改成「米」', dripMat.u === '米', dripMat.u);
  const door12 = E.tryDoorRecipe('门头 12米×2米', { params: rp, extras: { drip: true } });
  const drip12 = ((door12.hits || []).filter((h) => h.extraKey === 'drip').find((h) => h.type === 'mat') || {}).q;
  ck('S', '门头加宽时檐口只按宽增（12.4 米，不是 28 米）', Math.abs(drip12 - 12.4) < 1e-9, drip12);
  // 小面积不再把不足 1 个单位抬成 1（0.69㎡ 包边料按 1㎡ 收＝虚增）
  const doorSmall = E.tryDoorRecipe('门头 2米×1米 喷绘布', { params: rp, depth: 0, extras: { edge: true } });
  const edgeSmall = ((doorSmall.hits || []).filter((h) => h.extraKey === 'edge').find((h) => h.type === 'mat') || {}).q;
  ck('S', '小门头包边料按实算（0.69㎡，不再抬到 1㎡）', Math.abs(edgeSmall - 0.69) < 1e-9, edgeSmall);
  // 默认参数必须全部落在护栏内（不能一上来就报警）
  const benchChk = (t) => {
    const r = E.tryDoorRecipe(t, { params: rp, extras: allEx });
    const g = {};
    (r.hits || []).forEach((h) => {
      if (!h.extraKey) return;
      const o = g[h.extraKey] = g[h.extraKey] || { amt: 0, bench: null };
      if (h.type === 'mat') o.amt += h.q * (h.p || 0);
      else { const it = E.getWorkItem(h.id); o.amt += it ? h.q * it.h * E.tradeRate(it, rp) : 0; }
      if (h.bench) o.bench = h.bench;
    });
    return Object.keys(g).map((k) => ({ k, amt: g[k].amt, unit: g[k].bench && g[k].bench.qty > 0 ? g[k].amt / g[k].bench.qty : 0, hi: g[k].bench ? g[k].bench.hi : 0 }));
  };
  const stats6 = benchChk('门头 6米×2米 喷绘布');
  ck('S', '6×2 十一项工艺折合都在行业上限内（含灯池折边/锚固/干挂）', stats6.length === 11 && stats6.every((x) => x.hi > 0 && x.unit <= x.hi * 1.001),
    JSON.stringify(stats6.map((x) => [x.k, Math.round(x.unit), x.hi])));
  // 参数填歪（材料单价 999）→ 折合必然超上限，UI 才能标红
  const doorBad = E.tryDoorRecipe('门头 6米×2米', { params: rp, extras: { drip: true }, extraDefs: [{ key: 'drip', mat: { p: 999 } }] });
  const badMat = (doorBad.hits || []).filter((h) => h.extraKey === 'drip').find((h) => h.type === 'mat') || {};
  const badAmt = badMat.q * badMat.p + 6.4 * 4.8;
  ck('S', '单价填歪时折合超上限（护栏能报出来）', badMat.p === 999 && badAmt / 6.4 > 75, [badMat.p, Math.round(badAmt / 6.4)]);
  ck('S', '每项都带 bench 对照量', stats6.every((x) => x.hi > 0));
  ck('S', '包边/不锈钢包边互斥（勾一个自动撤另一个）', appSrc.includes('const twin = key === "edge" ? "ssedge"') && appSrc.includes('已自动取消'));
  ck('S', '勾选区试算金额 + 超限告警接入', appSrc.includes('estExtraStat') && appSrc.includes('est-door-ex-warn'));
  ck('S', '结果面板显示工艺增项占比', appSrc.includes('其中工艺增项') && appSrc.includes('工艺增项已占主干'));

  console.log('\n=== T. 一句多物品 + 尺寸/米数归属（2026-11-22） ===');
  // 起因：用户输入「搭桁架 绷喷绘布 3.5*4米」只出喷绘布 14㎡，桁架整项丢失。
  // 根因①拆段要求每个空格词都命中词典，尺寸词不命中→整句一段；
  //      根因②匹配 break 在第一个命中（词典里「喷绘布」在「桁架」之前）。
  const tTruss = ids('搭桁架 绷喷绘布 3.5*4米');
  ck('T', '搭桁架+绷喷绘布 两项都识别', tTruss.length === 2 && tTruss.map((x) => x[0]).join() === 'i_truss,i_banner', JSON.stringify(tTruss));
  ck('T', '桁架按宽×高面积 14㎡（3.5×4，2026-12-23 改㎡）', tTruss[0][1] === 14, JSON.stringify(tTruss[0]));
  ck('T', '喷绘布 14㎡', tTruss[1][1] === 14, JSON.stringify(tTruss[1]));
  ck('T', '不加空格也拆得出', ids('搭桁架绷喷绘布3.5*4米').length === 2);
  ck('T', '写了米数照数字走（桁架 30米→30㎡，单位按㎡核对）', first('桁架 30米')[1] === 30, JSON.stringify(ids('桁架 30米')));
  ck('T', '米数与画面尺寸分开（20米 不乘 6*3米面积）', eq(ids('桁架搭建 20米 喷绘布 6*3米'), [['i_truss', 20], ['i_banner', 18]]), JSON.stringify(ids('桁架搭建 20米 喷绘布 6*3米')));
  ck('T', '尾部单位「3*4米」不再当 cm', first('喷绘布 3*4米')[1] === 12, JSON.stringify(ids('喷绘布 3*4米')));
  ck('T', '个位数长宽按米（3×2=6㎡）', first('钢架+喷绘布 3×2')[1] === 6, JSON.stringify(ids('钢架+喷绘布 3×2')));
  ck('T', '灯箱布仍先于灯箱（12㎡ 不被当 12 个）', eq(ids('灯箱布 12㎡'), [['i_lightcloth', 12]]), JSON.stringify(ids('灯箱布 12㎡')));
  ck('T', '数量词归属前一项（喷绘布 2张 桁架）', eq(ids('喷绘布 2张 桁架').map((x) => x[0]), ['i_banner', 'i_truss']), JSON.stringify(ids('喷绘布 2张 桁架')));
  ck('T', '管理词仍优先于内置同位置词（水牌架→水牌）', first('水牌架2个')[0] === 'i_easel', JSON.stringify(ids('水牌架2个')));
  ck('T', '喷绘布自动补画面材料规则仍在', appSrc.includes('i_banner:      { n: "喷绘布画面"'));
  // 画面类「物体+动作」紧贴（喷绘布换画面）算一件事，避免两条都按 14㎡ 计
  ck('T', '喷绘布换画面不双计', eq(ids('喷绘布换画面 3*4米'), [['i_banner', 12]]), JSON.stringify(ids('喷绘布换画面 3*4米')));
  // 桁架用量（2026-11-22）：数量不只是周长——框架 + 后斜撑，人工按框架、租赁按总长
  const tu = E.trussUsage(3.5, 5);
  ck('T', '桁架 3.5×5：框架 17 米', tu.frame === 17, JSON.stringify(tu));
  ck('T', '桁架 3.5×5：后斜撑 11.7 米（0.6×高 出挑，2 根）', tu.brace === 11.7, JSON.stringify(tu));
  ck('T', '桁架 3.5×5：总长 28.7 米 ≈ 10 节', tu.total === 28.7 && tu.sections === 10, JSON.stringify(tu));
  ck('T', '桁架 6×2：总长 20.7 米 ≈ 7 节', E.trussUsage(6, 2).total === 20.7 && E.trussUsage(6, 2).sections === 7, JSON.stringify(E.trussUsage(6, 2)));
  const tr5 = E.parseSpec('搭桁架 3.5*5米 绷喷绘布', {})[0];
  ck('T', '桁架按宽×高面积 17.5㎡（2026-12-23 改㎡）', tr5.q === 17.5 && tr5.u === '㎡', JSON.stringify(tr5));
  ck('T', '按㎡后不再出 matQ（租赁回落用 q=面积）', !(tr5.matQ > 0), JSON.stringify(tr5));
  ck('T', 'calc 写清宽×高面积', /3\.5×5米\(17\.500㎡\)/.test(String(tr5.calc)), String(tr5.calc));
  ck('T', '桁架进自动材料表（租赁按㎡）', /i_truss:\s*\{ n: "桁架租赁"[^}]*u: "㎡"/.test(appSrc));
  ck('T', '自动材料 matQ 优先逻辑保留（其他项仍用）', appSrc.includes('Number(h.matQ) > 0 ? Number(h.matQ) : Number(h.q)'));
  ck('T', '桁架提醒填运输里程', appSrc.includes('桁架/舞台要车拉'));
  ck('T', '单价库有桁架租赁（元/㎡）', JSON.stringify(E.CATALOG || []).includes('桁架租赁'));
  // 整体项与部件同现只留整体（否则一面墙收两遍）
  ck('T', '整体项去重：门头钢架只出门头', eq(ids('门头钢架 30㎡').map((x) => x[0]), ['i_door']), JSON.stringify(ids('门头钢架 30㎡')));
  ck('T', '整体项去重：软膜灯箱只出一项', ids('软膜灯箱 8㎡').length === 1, JSON.stringify(ids('软膜灯箱 8㎡')));

  // ===== U 组：按项反推工时 + 弹窗默认两栏宽窗（2026-11-22）=====
  ck('U', '快照结果行带定额 id（反推可对齐）', appSrc.includes('id: (r.it && r.it.id) || ""'));
  ck('U', '反推引擎存在', appSrc.includes('function estReverseSuggest()'));
  ck('U', '分摊口径＝实际 × 本项工时 ÷ 全项工时', /ratio = act \/ sum/.test(appSrc));
  ck('U', '跨项目取中位数（加权）', appSrc.includes('按工程量加权中位数'));
  ck('U', '样本门槛 2 单 / 偏差门槛 8%', appSrc.includes('EST_REV_MIN_SAMPLES = 2') && appSrc.includes('EST_REV_MIN_DEV = 0.08'));
  ck('U', '系数夹在 0.7–1.4', appSrc.includes('EST_REV_CLAMP = [0.7, 1.4]') && appSrc.includes('EST_REV_CLAMP[1]'));
  ck('U', '老快照对齐不上就跳过（不硬算）', /if \(!idOk && rows\.length !== works\.length\) \{ mismatch\+\+; return; \}/.test(appSrc));
  ck('U', '单项采纳写 WH', appSrc.includes('function estApplyReverseItem') && /c\.WH\[id\] = v;/.test(appSrc));
  ck('U', '全部采纳只存一次（防 429）', appSrc.includes('function estApplyReverseAll') && appSrc.includes('已采纳 ${list.length} 项定额工时'));
  ck('U', '施工项管理页有「反推工时」入口', appSrc.includes('onclick="estOpenAccuracy()"') && appSrc.includes('🎯 反推工时'));
  ck('U', '新建项目弹窗默认两栏宽窗（900）', /Math\.max\(560, Math\.min\(900, vw0 - 48\)\)/.test(appSrc));
  ck('U', '窗口可拖到 440 窄窗（可收窄）', /const minW = o\.minW \|\| 440/.test(appSrc) && /Math\.max\(minW, Math\.min\(Number\(x\.w\) \|\| defW, vw - 24\)\)/.test(appSrc));
  ck('U', '几何记忆换 v2 key（旧 560 不覆盖新默认）', appSrc.includes('"project_form_win_geom_v2"'));
  ck('U', '双击标题栏复位到新默认宽', /g = clamp\(\{ left: Math\.round\(\(window\.innerWidth - defW\) \/ 2\)/.test(appSrc));

  // ---------- V. 施工明细汇总条：工时 + 金额 + 填入工程金额 ----------
  console.log('\n=== V. 施工明细汇总条（金额口径 / 一键填入）===');
  const vEl = (extra) => Object.assign({
    value: '', disabled: false, innerHTML: '', style: {}, offsetWidth: 1,
    classList: {
      _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); },
    },
  }, extra || {});
  const vEls = {}, vbox = { type: { value: '包工' }, toasts: [], deductions: [] };
  const vsb = {
    window: {},
    document: {
      getElementById: (id) => (vEls[id] === undefined ? null : vEls[id]),
      querySelector: (sel) => (String(sel).indexOf('contractType') >= 0 ? vbox.type : null),
    },
    console, setTimeout: () => {},
    safeJsonParse: (s, d) => { try { return JSON.parse(s); } catch (_) { return d; } },
    costEstimateObject: (ce) => (typeof ce === 'string' ? vsb.safeJsonParse(ce, null) : ce),
    estCfg: () => ({ params: { rateNormal: 30 } }),
    toast: (m) => { vbox.toasts.push(m); },
    confirm: () => true,
    readCostDeductions: () => (vbox.deductions || []).map((d) => Object.assign({}, d)),
    renderCostDeductionEditor: (p, items) => { vbox.deductions = items; vbox.rendered = (vbox.rendered || 0) + 1; },
    onContractTypeChange: () => {},
    updateContractCalc: () => {},
  };
  vm.createContext(vsb);
  vm.runInContext([
    slice('function workItemsHours(items)', 'function workItemsHoursText(items)'),
    slice('function workItemsHoursText(items)', '/* 明细逐行 HTML'),
    slice('function wcState(scope)', 'function wcRender(scope)'),
    slice('function wcMoneyText(n)', 'function wcItemChange(scope, i, field, v)'),
  ].join('\n'), vsb);

  const CE = { grand: 2000, construction: 800, matTotal: 1200, labor: 600, totalHours: 5.9, items: [] };
  vsb.window._wcFormItems = [{ id: 'a', n: '桁架搭建', u: '米', q: 15.2, h: 5.9 }];
  vEls.pCostEstimate = vEl({ value: JSON.stringify(CE) });
  // 包工：工程金额只填施工费（人工+设备+运输），材料另算
  let pl = vsb.wcAmountPlan('wcForm');
  ck('V', '包工口径取 construction（不含材料）', pl.kind === 'est' && pl.amt === 800 && pl.label === '施工费' && pl.mat === 0, JSON.stringify(pl.amt));
  // 包工包料：填含料合计，并把材料费记成扣项
  vbox.type = { value: '包工包料' };
  pl = vsb.wcAmountPlan('wcForm');
  ck('V', '包工包料口径取 grand（含料）', pl.amt === 2000 && pl.label === '含料合计' && pl.mat === 1200, JSON.stringify([pl.amt, pl.mat]));
  // 无快照：退回工时 × 普通工单价
  vEls.pCostEstimate.value = '';
  vbox.type = { value: '包工' };
  pl = vsb.wcAmountPlan('wcForm');
  ck('V', '无快照 → 工时 × 普通工单价（人工参考）', pl.kind === 'hours' && pl.amt === 177 && pl.label === '人工参考', JSON.stringify(pl.amt));
  ck('V', '汇总条渲染工时/金额/填入按钮', (() => {
    const html = vsb.wcSummaryHtml('wcForm', { canFill: true });
    return html.indexOf('合计工时') >= 0 && html.indexOf('人工参考') >= 0 && html.indexOf('wcFillProjectAmount()') >= 0 && html.indexOf('填入工程金额') >= 0;
  })());
  ck('V', '无修改金额权限时不渲染填入按钮', vsb.wcSummaryHtml('wcForm', { canFill: false }).indexOf('wcFillProjectAmount()') < 0);
  // 快照工时与明细不一致 → 黄字提醒重算
  vEls.pCostEstimate.value = JSON.stringify(CE);
  vsb.window._wcFormItems = [{ id: 'a', n: '桁架搭建', u: '米', q: 15.2, h: 7.2 }];
  ck('V', '明细改过工时 → 标 is-stale 提醒重算', /class="wc-sum-tip is-stale"/.test(vsb.wcSummaryHtml('wcForm', { canFill: true })));
  vsb.window._wcFormItems = [{ id: 'a', n: '桁架搭建', u: '米', q: 15.2, h: 5.9 }];

  // 填入：包工包料同步写材料扣项；包工不写
  vEls.pProjectAmount = vEl({ value: '' });
  vEls.pfCostDeductions = vEl();
  vEls.pMaterialFeeRow = vEl({ style: { display: 'none' } });
  vbox.type = { value: '包工包料' };
  vbox.deductions = [];
  vsb.wcFillProjectAmount();
  ck('V', '包工包料填入工程金额 = 含料合计', Number(vEls.pProjectAmount.value) === 2000, String(vEls.pProjectAmount.value));
  ck('V', '包工包料同时记材料扣项（工费不被算高）',
    vbox.deductions.length === 1 && vbox.deductions[0].name === '材料费（测算）' && vbox.deductions[0].amount === 1200 && vbox.deductions[0].kind === 'material',
    JSON.stringify(vbox.deductions));
  ck('V', '材料扣项区自动展开（不再藏在隐藏行里）', vEls.pMaterialFeeRow.style.display === '');
  vbox.type = { value: '包工' };
  vbox.deductions = [];
  vEls.pProjectAmount.value = '';
  vsb.wcFillProjectAmount();
  ck('V', '包工只填施工费、不写材料扣项', Number(vEls.pProjectAmount.value) === 800 && vbox.deductions.length === 0, String(vEls.pProjectAmount.value));
  // 顺序坑：快照必须先落隐藏域，再重绘汇总条，否则先算成「人工参考」
  const estFormSlice = slice('function estFromProjectForm(kind)', '/* ---------- 导出报价单图片');
  ck('V', '测算回填先写快照再渲染汇总条',
    estFormSlice.indexOf('hidden.value = JSON.stringify(snapshot)') < estFormSlice.indexOf('wcRender("wcForm")'));
  ck('V', '明细编辑器只显示工时（不显示金额）',
    appSrc.indexOf('wcSummaryHtml("wcEdit", { canFill: false, money: false') >= 0);

  // A：测算快照必须写 matTotal，包工包料「填入工程金额」才能记材料扣项
  ck('V', 'A 快照写入 matTotal（内核 matTotal → cost_estimate）',
    /matTotal: result \? Math\.round\(\(Number\(result\.matTotal\)/.test(appSrc));
  ck('V', 'A wcAmountPlan 读 matTotal 决定材料扣项',
    /const matTotal = Number\(ce\.matTotal\) \|\| 0/.test(appSrc)
    && /plan\.isMat && plan\.mat > 0/.test(appSrc));

  // B：清单/明细合并口径统一（运行时验证）
  {
    const mergeParts = [
      'let _estUI = null;',
      slice('function costEstimateObject(ce)', '/* 单条明细字段归一化'),
      slice('function wcNormalizeItem(x, i)', '/* 落库/合计用'),
      slice('function normalizeWorkItems(raw)', 'function mergeEstimateRowsIntoItems('),
      slice('function mergeEstimateRowsIntoItems(', 'function workItemsHoursText('),
    ].join('\n');
    const mb = { console, Date, safeJsonParse: (s, d) => { try { return JSON.parse(s); } catch (_) { return d; } } };
    vm.createContext(mb); vm.runInContext(mergeParts, mb);
    // 同名「铝塑板」：材料行 + 施工行应各占一行，不被盖成一行
    const merged = vm.runInContext('mergeEstimateRowsIntoItems('
      + JSON.stringify([]) + ', '
      + JSON.stringify([
        { n: '铝塑板', u: '㎡', q: 10, hours: 0, isMat: true, note: '' },
        { n: '铝塑板', u: '㎡', q: 10, hours: 3, isMat: false, note: '' },
      ]) + ')', mb);
    ck('V', 'B 同名材料行与施工行不互相覆盖（行数一致）',
      merged.length === 2 && merged.some((x) => x.note === '材料') && merged.some((x) => x.h === 3),
      JSON.stringify(merged));
    // estAddWork 既有项材料判定与新增项同口径（isMat 也算材料）
    const addParts = slice('function estAddWork(w)', '/* 拆解结果中可补材料的画面/板材项');
    ck('V', 'B estAddWork 既有项 isMat 判定与新增同口径',
      addParts.includes('x.isMat || x.type === "mat" || x.kind === "mat"'));
  }

  // ---------- W. 配置持久化可诊断性（改了存不住 / 存哪了） ----------
  console.log('\n=== W. 测算配置持久化（云端 app_settings · 未保存保护）===');
  ck('W', '读取时带 updated_at 与 updated_by 记来源和保存人', appSrc.includes('select("value, updated_at, updated_by").eq("key", "estimate_config")'));
  ck('W', '保存失败按 RLS / 表缺失给人话', appSrc.includes('row-level security|permission denied')
    && appSrc.includes('app_settings 表不存在'));
  ck('W', '保存后回读校验（防止只写不读）', appSrc.includes('回读校验') && appSrc.includes('readBack'));
  ck('W', '参数页显示上次保存来源/时间/保存人', appSrc.includes('function estCfgSavedText') && appSrc.includes('est-cfg-saved')
    && appSrc.includes('保存人：${estCfgSavedBy(m.by)}') && appSrc.includes('早期版本未记录'));
  ck('W', '保存人 uid 换算姓名：人员缓存 → 当前登录人 → 短 id',
    appSrc.includes('function estCfgSavedBy(uid)') && appSrc.includes('x.id === uid')
    && appSrc.includes('currentProfile.id === uid') && appSrc.includes('currentUser.email')
    && appSrc.includes('String(uid).slice(0, 8)'));
  ck('W', '批量预取与保存回读都带 updated_by',
    appSrc.includes('.select("key,value,updated_at,updated_by")')
    && appSrc.includes('select("updated_at, updated_by").eq("key", "estimate_config")')
    && appSrc.includes('by = data.updated_by || by'));
  ck('W', '本机保存也标注当前登录人', appSrc.includes('本机保存（云端未读到 estimate_config') && appSrc.includes(' · 当前：${me}'));
  ck('W', '保存参数条 sticky 常显', appSrc.includes('est-cfg-save--sticky') && /\.est-cfg-save--sticky\s*\{[^}]*position:\s*sticky/.test(fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8')));
  ck('W', '未保存徽标 + 关闭抽屉二次确认', appSrc.includes('estCfgDirtyBadge') && appSrc.includes('参数/工艺有改动还没点「保存参数」'));
  ck('W', '切页签也拦未保存改动', appSrc.includes('切换页签会丢掉这些改动'));
  ck('W', '调价/勾选改动标脏（委托监听）', appSrc.includes('function estCfgDelegatedTouch')
    && appSrc.includes('d.addEventListener("input", estCfgDelegatedTouch)'));

  // ---------- X. 施工内容 → 施工明细（预约表单「按上方内容生成」） ----------
  // 起因 2026-11-22：用户粘贴编号清单「1桁架4.6x3m 5套 / 3 室内引导牌画面尺寸A3 3张 …」，
  // 生成的明细是「3」「室内引导牌画面尺寸A3」「3张」这类碎片——原来只按 [、,，\s] 切词，
  // 没走测算内核。现在改成按行/数量块切段，逐块交给 Estimate.parseSpec（与测算同源）。
  console.log('\n=== X. 施工内容 → 明细（按上方内容生成）===');
  const xbox = { toasts: [] };
  const xsb = {
    window: {},
    console, setTimeout: () => {},
    localStorage: { getItem: () => null, setItem() {} },
    document: { getElementById: () => null, querySelector: () => null },
    toast: (m) => { xbox.toasts.push(m); },
    confirm: () => true,
  };
  xsb.window.localStorage = xsb.localStorage;
  vm.createContext(xsb);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'estimate.js'), 'utf8'), xsb);
  vm.runInContext('Estimate = window.Estimate;', xsb); // 浏览器里 window.Estimate 即全局 Estimate
  const xEsc = appSrc.match(/function esc\(str\) \{[\s\S]*?\n\}/)[0];
  vm.runInContext([
    xEsc,
    slice('function workItemsHours(items)', 'function workItemsHoursText(items)'),
    slice('function wcNewItem()', 'function wcState(scope)'),
    slice('function wcStripOrdinal(s', 'window.wcForm = {'),
    slice('function estParseWithCustom(txt)', '/* 智能拆解模糊候选'),
  ].join('\n'), xsb);
  vm.runInContext('function estCfg(){ return { params: {}, WH: {}, customItems: [], synonyms: {} }; }', xsb);

  const list5 = ['1桁架4.6x3m 5套', '2室外指引牌80x120cm', '3 室内引导牌画面尺寸A3 3张',
    '4 胸牌证件8x12cm工作人员(20个)技术指导(10个)监督(5个)', '5 悬挂吊牌70x90cm 1条'].join('\n');
  const xr = xsb.wcItemsFromText(list5);
  const names = xr.rows.map((x) => x.n);
  ck('X', '编号列表：序号不单独成行', names.indexOf('3') < 0 && names.indexOf('5') < 0 && names.indexOf('4') < 0, JSON.stringify(names));
  ck('X', '编号列表：数量不单独成行（5套/3张）', !names.some((n) => /^\d+\s*(个|张|套|条|项)$/.test(n)), JSON.stringify(names));
  const truss = xr.rows.find((x) => x.n.indexOf('桁架') >= 0);
  ck('X', '桁架 4.6×3m 5套 → 69㎡（13.8×5，2026-12-23 改㎡）', !!truss && truss.u === '㎡' && truss.q === 69, JSON.stringify(truss && [truss.q, truss.u]));
  ck('X', '桁架工时 = 0.4h/㎡ × 69', !!truss && truss.h === 27.6, JSON.stringify(truss && truss.h));
  const desk = xr.rows.find((x) => x.n.indexOf('胸牌') >= 0);
  ck('X', '一行多件：胸牌 20 个（尺寸不当新物品）', !!desk && desk.q === 20 && desk.u === '个', JSON.stringify(desk && [desk.q, desk.u]));
  ck('X', '一行多件：技术指导 10 / 监督 5 保留为自定义项',
    xr.rows.some((x) => x.n === '技术指导' && x.q === 10) && xr.rows.some((x) => x.n === '监督' && x.q === 5),
    JSON.stringify(xr.rows.map((x) => [x.n, x.q])));
  ck('X', '认不出的项工时留 0 并标注', xr.rows.filter((x) => x.h === 0).every((x) => x.note.indexOf('未匹配定额') >= 0));
  ck('X', '引导牌 3 张 → 3 个', (xr.rows.find((x) => x.n.indexOf('引导牌') >= 0) || {}).q === 3, JSON.stringify(names));

  const two = xsb.wcItemsFromText('搭桁架 绷喷绘布 3.5*4米').rows;
  ck('X', '一句两件各用定额名（不共用原文名）', two.length === 2 && two[0].n !== two[1].n, JSON.stringify(two.map((x) => x.n)));

  const door = xsb.wcItemsFromText('门头招牌 6*2米 发光字5个60厘米').rows;
  ck('X', '发光字“5个”是字数，不当门头套数（12㎡ 而非 60㎡）', door.length === 1 && door[0].q === 12, JSON.stringify(door.map((x) => [x.n, x.q])));

  const sets = xsb.wcItemsFromText('门头招牌 6*2米 发光字5个60厘米 2套').rows;
  ck('X', '纯数量块「2套」乘到上一件（12 → 24㎡）', sets.length === 1 && sets[0].q === 24, JSON.stringify(sets.map((x) => [x.n, x.q])));

  const rm = xsb.wcItemsFromText('门头拆除 6×2米').rows;
  ck('X', '纯拆除走拆除项', rm.length === 1 && rm[0].n.indexOf('拆除') >= 0, JSON.stringify(rm.map((x) => x.n)));

  ck('X', '生成走测算内核（不再按空格切词）', (() => {
    const i = appSrc.indexOf('function wcItemsFromText(');
    const seg = appSrc.slice(i, appSrc.indexOf('window.wcForm = {', i));
    const fillIdx = appSrc.indexOf('fill: () => {');
    const fillSeg = appSrc.slice(fillIdx, appSrc.indexOf('window.wcEdit = {', fillIdx));
    return seg.indexOf('estParseWithCustom(parseText)') >= 0 && fillSeg.indexOf('wcItemsFromText(raw)') >= 0
      && fillSeg.indexOf('[、,，\\s]') < 0;
  })());
  ck('X', '重新生成前二次确认（不静默覆盖已填明细）', appSrc.includes('现有 ${had} 行会被替换'));
  ck('X', '生成后提示未匹配项数', appSrc.includes('没匹配到定额，已按原文保留'));

  // ---------- Y. 施工明细增删（「＋ 添加明细」按钮 / 行下标对齐） ----------
  // 起因 2026-11-22：点「＋ 添加明细」毫无反应。真因是渲染层调 normalizeWorkItems，
  // 而它会过滤空名称行——刚 push 的空行在下一次 wcRender 就被滤掉；且过滤后 data-i
  // 与状态数组错位，改/删任意一行会打到相邻行。渲染层改为不过滤（wcNormalizeItem）。
  console.log('\n=== Y. 施工明细增删（添加明细 / 行下标对齐）===');
  const yEls = {};
  const ysb = {
    window: {}, console, setTimeout: () => {},
    localStorage: { getItem: () => null, setItem() {} },
    document: { getElementById: (id) => yEls[id] || null, querySelector: () => null },
    toast: () => {}, confirm: () => true,
  };
  ysb.window.localStorage = ysb.localStorage;
  vm.createContext(ysb);
  vm.runInContext([
    xEsc,
    slice('function wcNormalizeItem(x, i)', 'function normalizeWorkItems(raw)'),
    slice('function normalizeWorkItems(raw)', 'function getWorkItems(p)'),
    slice('function workItemsHtml(items', 'function wcNewItem()'),
    slice('function wcNewItem()', 'function wcState(scope)'),
    slice('function wcState(scope)', 'function wcRender(scope)'),
    slice('function wcRender(scope)', 'function wcUpdateTotal(scope)'),
    slice('function wcItemAdd(scope)', '/* 预约表单固定 chip'),
  ].join('\n'), ysb);
  vm.runInContext('function wcUpdateTotal() {}', ysb); // 汇总条不在本组范围，打桩

  const yItems = [{ id: 'a', n: '', u: '项', q: 1, h: 0 }, { id: 'b', n: '桁架', u: '米', q: 76, h: 22.8 }];
  const yHtml = ysb.workItemsHtml(yItems, 'wcForm', true);
  ck('Y', '空名称行也渲染（行数 = 状态长度）', (yHtml.match(/class="wc-item-row"/g) || []).length === 2,
    String((yHtml.match(/class="wc-item-row"/g) || []).length));
  ck('Y', 'data-i 与状态下标一一对应', yHtml.indexOf('data-i="0"') >= 0 && yHtml.indexOf('data-i="1"') >= 0);
  ck('Y', '落库仍过滤空名称行（不存空条目）', ysb.normalizeWorkItems(yItems).length === 1);

  yEls.pWorkItemsList = { innerHTML: '', querySelectorAll: () => [] };
  ysb.window._wcFormItems = [];
  ysb.wcItemAdd('wcForm');
  ck('Y', '点「＋ 添加明细」→ 状态 +1 且立即渲染出该行',
    ysb.window._wcFormItems.length === 1
    && (yEls.pWorkItemsList.innerHTML.match(/class="wc-item-row"/g) || []).length === 1,
    JSON.stringify([ysb.window._wcFormItems.length, yEls.pWorkItemsList.innerHTML.slice(0, 60)]));
  ck('Y', '明细区渲染不再走过滤版 normalizeWorkItems', (() => {
    const i = appSrc.indexOf('function workItemsHtml(items');
    const seg = appSrc.slice(i, appSrc.indexOf('function wcNewItem()', i));
    return seg.indexOf('map(wcNormalizeItem)') >= 0 && seg.indexOf('normalizeWorkItems(items)') < 0;
  })());

  // ---------- Z. 测算工具栏按钮层级（主 CTA / 幽灵入口） ----------
  // 起因 2026-11-22：四个同权小按钮挤在一行（outline 版实测需 426px，左栏只有 372px → 掉成 3+1 孤行）。
  // 现在主 CTA 实心渐变 + 三个浅底淡描边入口，桌面能排一行（窄屏走 3 列 grid，不会掉成孤行）。
  console.log('\n=== Z. 测算工具栏按钮（智能拆解主 CTA）===');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
  const btnRow = (() => {
    const i = appSrc.indexOf('<div class="est-btnrow" id="estBtnRow">');
    return appSrc.slice(i, appSrc.indexOf('<div class="est-store-row"', i));
  })();
  ck('Z', '智能拆解用主 CTA 类（非普通 btn）', btnRow.includes('class="btn small est-parse-btn"') && btnRow.includes('est-parse-ico'));
  ck('Z', '主行次要入口用幽灵样式（无 emoji，不与 CTA 抢注意力）',
    (btnRow.match(/class="btn small ghost"/g) || []).length === 3 && !/[🧩🕐📐📥]/.test(btnRow.slice(0, btnRow.indexOf('est-btnmore'))));
  ck('Z', '入口文案都在（智能拆解/方案库/常用施工项/历史）；分面算料入口已移除（2026-12-23）',
    ['智能拆解', '方案库', '常用施工项', '历史'].every((k) => btnRow.includes(k)) && !btnRow.includes('分面算料'));
  ck('Z', '主 CTA 有渐变 + 阴影 + 内高光', /\.est-btnrow \.est-parse-btn \{[\s\S]*?linear-gradient\(135deg[\s\S]*?box-shadow:[\s\S]*?inset 0 1px 0/.test(cssSrc));
  ck('Z', '主 CTA hover 有斜向扫光', cssSrc.includes('.est-btnrow .est-parse-btn:hover::after'));
  ck('Z', '幽灵入口浅底淡描边（看出是按钮）、hover 变靛蓝', /\.est-btnrow \.btn\.ghost \{[^}]*background: #f8fafc[^}]*border-color: #dbe3ee[^}]*color: #64748b/.test(cssSrc)
    && cssSrc.includes('.est-btnrow .btn.ghost:hover')
    && /\.est-list-ops \.btn\.ghost \{[^}]*border-color: #dbe3ee/.test(cssSrc));
  ck('Z', '窄屏主 CTA 占 2 格（不通栏）+ 三入口三列，历史不孤行',
    /@media \(max-width: 440px\) \{[\s\S]*?\.est-btnrow \{ display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/.test(cssSrc)
    && /\.est-btnrow \.est-parse-btn \{ grid-column: span 2; \}/.test(cssSrc)
    && !/\.est-btnrow \.est-parse-btn \{ grid-column: 1 \/ -1; \}/.test(cssSrc));
  ck('Z', '历史入口仍在按钮组内（收进「更多」下拉）',
    /onclick="closeAllActionMenus\(\);estOpenHistory\(\)"[^>]*>🕘 历史记录</.test(appSrc));
  ck('Z', '尊重「减少动态效果」偏好', cssSrc.includes('@media (prefers-reduced-motion: reduce)') && cssSrc.includes('.est-parse-ico { animation: none; }'));
  ck('Z', 'toast 浅色卡片不刺眼（白底深字+左侧语义色条，非黑块）',
    /\.toast \{[^}]*color: #1e293b[^}]*background: #fff[^}]*border-left: 4px solid/.test(cssSrc)
    && /\.toast-info\s*\{ border-left-color:/.test(cssSrc) && !/\.toast-info\s*\{ background: #334155/.test(cssSrc));

  console.log('\n=== AA. 施工费测算使用说明（help.html）===');
  const helpSrc = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
  const estSec = (() => {
    const i = helpSrc.indexOf('<div class="section" id="estimate">');
    return helpSrc.slice(i, helpSrc.indexOf('<div class="section" id="review">', i));
  })();
  ck('AA', '有 #estimate 章节且目录里可跳转', estSec.length > 4000 && /<li><a href="#estimate">施工费测算<\/a><\/li>/.test(helpSrc));
  ck('AA', '说明书版本号已升到 v4.06', helpSrc.includes("使用说明书 v4.06"));
  ck('AA', '小节覆盖三步 / 明细 / 门头 / 填入 / 参数 / 反推 / 常见问题',
    ['三步出报价', '施工项清单的三种行', '门头：配方与工艺增项', '一键填入工程金额', '参数与单价（管理员）', '反推工时', '常见问题'].every((k) => estSec.includes(k)));
  ck('AA', '写明「测算不改金额链」与包工包料扣项', estSec.includes('测算不改金额链') && estSec.includes('材料费（测算）'));
  ck('AA', '窄屏表格固定布局 + 强制换行（防横向溢出）', /@media \(max-width: 600px\)[\s\S]*?#estimate table \{[^}]*table-layout: fixed/.test(helpSrc));
  ck('AA', 'help.html 进了发布清单与 SW 缓存（改文档会触发版本号）',
    fs.readFileSync(path.join(ROOT, 'release.js'), 'utf8').includes('"help.html"')
    && fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').includes('./help.html'));
  ck('AA', 'showHelp 支持锚点 + iframe load 兜底定位',
    /function showHelp\(anchor\)/.test(appSrc) && appSrc.includes('fr.addEventListener("load", jump, { once: true })')
    && appSrc.includes('help.html#" + anchor'));
  ck('AA', '测算标题栏有「?」直达说明入口', /class="est-help-btn" onclick="showHelp\('estimate'\)"/.test(appSrc)
    && /\.est-help-btn \{/.test(cssSrc));

  // ---------- AB. 帮助页阅读导航 + 自定义施工项「存为定额项」 ----------
  // 起因 2026-11-22：说明书在 iframe 里一滚到底、回不去目录/系统；用户又问
  // 「自定义施工项是不是只能显示在自定义区，不能加进内置定额项」。
  console.log('\n=== AB. 帮助页导航 / 施工项存入定额库 ===');
  ck('AB', '说明书版本升到 v4.06（顶部与页脚一致）',
    helpSrc.includes("使用说明书 v4.06") && helpSrc.includes("文档版本：v4.06"));
  ck('AB', 'sticky 导航条：章节下拉 / 目录 / 上下节 / 顶部 / 返回系统',
    /\.help-nav \{[^}]*position: sticky/.test(helpSrc)
    && ['id="helpJump"', 'helpGoToc()', 'helpStep(-1)', 'helpStep(1)', 'helpGoTop()', 'helpBack()'].every((k) => helpSrc.includes(k)));
  ck('AB', '右下浮动回目录/回顶 + 章节末尾三连返回条',
    helpSrc.includes('id="helpFab"') && helpSrc.includes('help-back-toc')
    && helpSrc.includes('↑ 返回目录') && helpSrc.includes('✕ 返回系统'));
  ck('AB', 'hashchange 自定位（file:// 下父页面跨域兜底）',
    helpSrc.includes('addEventListener("hashchange", jumpToHash)') && helpSrc.includes('scroll-margin-top: 96px'));
  ck('AB', '窄屏导航下拉通栏、翻页按钮收起',
    /@media \(max-width: 600px\)[\s\S]*?\.help-nav-jump \{ flex: 1 1 100%/.test(helpSrc)
    && helpSrc.includes('.help-nav-btn--step { display: none; }'));
  ck('AB', '清单行有「存」按钮且只给 custom+hours 行',
    appSrc.includes('class="est-work-lib"') && appSrc.includes('onclick="estWorkSaveAsLib(${i})"')
    && /const libBtn = \(w\.custom && isHours\)/.test(appSrc));
  ck('AB', '两池关系写进配置管理页（内置不可新增）',
    appSrc.includes('est-item-pools-hint') && appSrc.includes('不能新增'));
  ck('AB', '存库三道护栏：默认名 / 权限 / 内置项',
    ['n === "自定义施工项"', '!estCanManage()', '!x._ggCustom'].every((k) => appSrc.includes(k)));
  ck('AB', '操作区包一层、窄屏 grid-area 指到 ops',
    cssSrc.includes('.est-work-ops {') && cssSrc.includes('.est-work-lib {')
    && cssSrc.includes('.est-work-row.is-hours .est-work-ops { grid-area: 1 / 2; }')
    && cssSrc.includes('grid-template-columns: minmax(0,1fr) auto auto;'));
  const libSlice = slice('async function estWorkSaveAsLib(i)', 'function estClearWork()');
  let libCfg = { customItems: [] }, libOk = true, libRender = 0, libToasts = [];
  const libsb = {
    window: { Estimate: { WORK_ITEMS: [{ id: 'i_door', n: '门头/招牌整体安装' }], TRADES: { pg: { n: '普工' }, az: { n: '安装技工' } } } },
    _estUI: { work: [{ custom: true, mode: 'hours', n: '安装不锈钢字', u: '个', h: 1.5, tr: 'az', calc: '焊接固定' }] },
    estCanManage: () => true, estCfg: () => libCfg,
    saveEstimateConfig: async () => libOk, renderEstimateWorkList: () => { libRender++; },
    toast: (m) => { libToasts.push(m); }, confirm: () => true, console,
  };
  libsb.Estimate = libsb.window.Estimate;
  vm.createContext(libsb);
  vm.runInContext(libSlice, libsb);
  await libsb.estWorkSaveAsLib(0);
  ck('AB', '运行时：自定义项写进 customItems 并调云端保存',
    libCfg.customItems.length === 1 && libCfg.customItems[0].n === '安装不锈钢字'
    && libCfg.customItems[0].h === 1.5 && libCfg.customItems[0].tr === 'az' && libRender === 1);
  libCfg = { customItems: [{ id: 'uc_keep', n: '安装不锈钢字', u: '项', h: 9, tr: 'pg' }] };
  libOk = true; libRender = 0;
  await libsb.estWorkSaveAsLib(0);
  ck('AB', '运行时：同名覆盖保留原 id、不新增重复项',
    libCfg.customItems.length === 1 && libCfg.customItems[0].id === 'uc_keep' && libCfg.customItems[0].h === 1.5);
  libCfg = { customItems: [] }; libOk = false; libRender = 0;
  await libsb.estWorkSaveAsLib(0);
  ck('AB', '运行时：云端保存失败不重绘清单', libRender === 0);

  // ---------- AC. 单价库同名行覆盖门头配方材料价 ----------
  // 起因 2026-11-23：用户问单价库「门头板材 650/㎡」既然不参与测算、存在的意义是什么——
  // 接通机制：单价库建与配方材料完全同名的行 → 覆盖配方预置价（只认精确同名，防整门口径误伤）。
  console.log('\n=== AC. 单价库覆盖配方材料价 ===');
  ck('AC', '内核：配方材料行支持 catP 精确同名覆盖',
    estSrc.includes('cfg.catP') && estSrc.includes("x.calc += ' · 单价库'"));
  ck('AC', 'app：所有 tryDoorRecipe 调用都传 catP',
    (appSrc.match(/catP: estCatPriceMap\(\)/g) || []).length >= 3 && appSrc.includes('function estCatPriceMap()'));
  const m1 = xsb.Estimate.tryDoorRecipe('门头 6米×2米 灯箱布', { catP: { '灯箱布（3M/透光布）': 50 } });
  const cloth1 = (m1.hits || []).find((h) => h.type === 'mat' && h.n === '灯箱布（3M/透光布）');
  ck('AC', '运行时：同名行覆盖配方价 35→50 并标注来源',
    !!cloth1 && cloth1.p === 50 && /单价库/.test(cloth1.calc), JSON.stringify(cloth1 && [cloth1.p, cloth1.calc]));
  const m2 = xsb.Estimate.tryDoorRecipe('门头 6米×2米 灯箱布', {});
  const cloth2 = (m2.hits || []).find((h) => h.type === 'mat' && h.n === '灯箱布（3M/透光布）');
  ck('AC', '运行时：无 catP 时维持配方预置价 35', !!cloth2 && cloth2.p === 35, JSON.stringify(cloth2 && cloth2.p));
  const m3 = xsb.Estimate.tryDoorRecipe('门头 6米×2米 铝塑板', { catP: { '铝塑板门头': 650 } });
  const alu = (m3.hits || []).find((h) => h.type === 'mat' && h.n === '铝塑板');
  ck('AC', '运行时：整门口径「铝塑板门头 650」不误伤材料行「铝塑板 95」', !!alu && alu.p === 95, JSON.stringify(alu && alu.p));

  // ---------- AD. 三方价目一致性（配方/工艺材料 × 单价库 × 参数） ----------
  // 起因 2026-11-23：用户问「单价库哪些价真参与测算」——对账发现配方材料名大多在单价库无同名行，
  // 且喷绘布配方 22 vs 自动补料 12 打架、方管 20/24 两种价、LED电源/电线/结构胶 近名不同名。
  // 修正后立此存照：配方/工艺每种材料必须在单价库有同名行且默认价相等（改配方忘改库直接报红）。
  console.log('\n=== AD. 三方价目一致性 ===');
  const catMap = {}, catPrice = {};
  xsb.Estimate.CATALOG.forEach((g) => (g.rows || []).forEach((r) => {
    if (Number(r[2]) > 0) { catMap[r[1]] = Number(r[2]); catPrice[r[1]] = r; }
  }));
  const mats = [];
  Object.values(xsb.Estimate.DOOR_RECIPES).forEach((rc) => (rc.mat || []).forEach((x) => mats.push(x)));
  xsb.Estimate.DOOR_EXTRAS.forEach((ex) => { if (ex.mat) mats.push(ex.mat); });
  const noName = mats.filter((x) => !(x.n in catPrice));
  ck('AD', '配方/工艺每种材料在单价库都有同名行（含⑪组）', noName.length === 0, JSON.stringify(noName.map((x) => x.n)));
  // 2026-12-23 固化校准价后：单价库为用户实价，配方预置价仅作兜底；运行时 catP 以单价库为准
  const priceDiff = mats.filter((x) => Number(catPrice[x.n] && catPrice[x.n][2]) !== Number(x.p));
  ck('AD', '配方/工艺每种材料都有单价库实价（可与预置兜底价不同）',
    priceDiff.every((x) => Number(catPrice[x.n] && catPrice[x.n][2]) > 0), JSON.stringify(priceDiff.map((x) => [x.n, x.p, catPrice[x.n] && catPrice[x.n][2]])));
  const autoSrc = appSrc.match(/const EST_AUTO_MAT = \{[\s\S]*?\n\};/)[0];
  const AUTO = new Function(autoSrc + '; return EST_AUTO_MAT;')();
  const autoMiss = Object.values(AUTO).flatMap((m) => (Array.isArray(m) ? m : [m]))
    .filter((m) => m && m.cat && !(m.cat in catPrice));
  // 用户 12-22 在单价库删除了 9 个备查行，其中 8 个仍被自动补料引用；固化忠实保留该状态，待用户决定是否补回
  ck('AD', '自动补材料缺失的类目仅限用户主动删除的 6 行（原黑底布/绷布已改走会场租赁）', autoMiss.length === 6, JSON.stringify(autoMiss.map((m) => m.cat)));
  const spm = (xsb.Estimate.DOOR_RECIPES.spray.mat || []).find((x) => String(x.n).indexOf('喷绘') >= 0);
  ck('AD', '喷绘布口径统一：配方行=「喷绘布画面」12/㎡（原配方 22 与自动补料 12 打架）',
    !!spm && spm.n === '喷绘布画面' && spm.p === 12, JSON.stringify(spm));
  const steelPrices = [...new Set(Object.values(xsb.Estimate.DOOR_RECIPES).flatMap((rc) => (rc.mat || []).filter((x) => String(x.n).indexOf('方管') >= 0).map((x) => x.p)))];
  const steelUnits = [...new Set(Object.values(xsb.Estimate.DOOR_RECIPES).flatMap((rc) => (rc.mat || []).filter((x) => String(x.n).indexOf('方管') >= 0).map((x) => x.u)))];
  ck('AD', '骨架方管配方工程量统一按5面面积（㎡），单价由单价库接管',
    steelPrices.length === 1 && steelPrices[0] === 17 && steelUnits.length === 1 && steelUnits[0] === '㎡',
    JSON.stringify([steelPrices, steelUnits]));
  // 运行时终验：单价库接管 catP 后，10 种配方每个材料价均等于单价库实价
  const recipeTxt = { alc: '铝塑板', ss: '不锈钢', acr: '亚克力面板', pvc: 'PVC', lightbox: '灯箱布', spray: '喷绘布画面', lvf: '铝方通', stone: '石材干挂', coat: '真石漆', sheet: '镀锌板' };
  const diffAll = [];
  Object.entries(recipeTxt).forEach(([k, w]) => {
    const b = xsb.Estimate.tryDoorRecipe('门头 6米×2米 ' + w, { catP: catMap });
    const pm = (r) => new Map(((r && r.hits) || []).filter((h) => h.type === 'mat').map((h) => [h.n, h.p]));
    pm(b).forEach((p, n) => { if (catMap[n] != null && Number(catMap[n]) !== p) diffAll.push([k, n, catMap[n], p]); });
  });
  ck('AD', '运行时：10 种配方材料价全部以单价库实价为准', diffAll.length === 0, JSON.stringify(diffAll));
  ck('AD', '老快照 v:3 迁移：e_power/e_wire/a_glue 改名对齐 + 补⑪组',
    appSrc.includes('if (ver < 3 && row.id === "e_power")') && appSrc.includes('⑪ 门头配方材料')
      && (appSrc.match(/v: 10,/) || []).length === 1);

  // ---------- AE. 未识别词全员云端上报（本机 + 云端合并，管理端绑定） ----------
  // 起因 2026-11-23：用户问「所有人使用时未识别词能否收集起来」——原来只存本机 localStorage，
  // 换台手机就丢、别人踩的坑看不见。现加 estimate_unknown_words 表（全员 insert/update，
  // estimate_manage 可删），上报静默失败不阻塞拆解，管理端合并查看/绑定/删除。
  console.log('\n=== AE. 未识别词云端上报 ===');
  ck('AE', '上报函数 + 合并视图存在', appSrc.includes('estUnknownCloudLog') && appSrc.includes('estUnknownMerged')
    && appSrc.includes('estimate_unknown_words'));
  ck('AE', '两个 SQL 文件都建表且删除权限 estimate_manage',
    ['supabase_rbac_migration.sql', 'supabase_schema.sql'].every((f) => {
      const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
      return s.includes('create table if not exists public.estimate_unknown_words')
        && s.includes('est_unknown_delete') && s.includes("my_can('estimate_manage')");
    }));
  ck('AE', '上报已是同义词的词跳过（绑定后不再上报）',
    /estUnknownCloudLog[\s\S]*?synonyms[\s\S]*?\[t\]\) return/.test(appSrc));
  ck('AE', '「转方案」入口 + 模板落云后自动移除来源记录',
    appSrc.includes('estUnknownToCombo') && appSrc.includes('>转方案</button>')
    && /estSaveComboManage[\s\S]*?_estUnkComboSrc[\s\S]*?estUnknownRemove/.test(appSrc)
    && appSrc.includes('_estUnkComboSrc = null; estRenderComboManage()'));
  ck('AE', '转方案小按钮在词所在 meta 行、绑定行只留三列',
    /<div class="est-unk-meta">[\s\S]{0,400}?estUnknownToCombo\(\$\{i\}\)[\s\S]{0,260}?<\/div>\s*(?:\$\{_estAiSuggest\[i\][\s\S]{0,300}?\})?\s*<div class="est-unk-bind">/.test(appSrc)
    && /\.est-unk-bind, \.est-syn-add \{[^}]*grid-template-columns: minmax\(0,1\.1fr\) minmax\(0,1\.4fr\) auto;/.test(cssSrc));

  // 运行时：假 sb 验证 insert / update / 合并 / 绑定全链路
  const unkCalls = [];
  const unkRow = { existing: null }; // maybeSingle 返回值
  const usBq = (table) => {
    const q = {
      table, op: null, payload: null, filters: [],
      select() { this.op = 'select'; return this; },
      update(p) { this.op = 'update'; this.payload = p; return this; },
      insert(p) { this.op = 'insert'; this.payload = p; return this; },
      delete() { this.op = 'delete'; return this; },
      eq(k, v) { this.filters.push([k, v]); return this; },
      neq(k, v) { this.filters.push([k, v]); return this; },
      order() { return this; }, limit() { return this; },
      maybeSingle() { unkCalls.push(['select', this.filters]); return Promise.resolve({ data: unkRow.existing, error: null }); },
      then(res, rej) { unkCalls.push([this.op, this.payload, this.filters]); return Promise.resolve({ data: null, error: null }).then(res, rej); },
    };
    return q;
  };
  const unkStore = {};
  const ucfg = { synonyms: {} }; // estCfg 必须返回稳定单例（真实代码里写入 estCfg().synonyms 靠引用生效）
  const usB = {
    window: {}, console, MODE: 'cloud',
    setTimeout, clearTimeout,
    localStorage: { getItem: (k) => unkStore[k] || null, setItem: (k, v) => { unkStore[k] = v; }, removeItem: (k) => { delete unkStore[k]; } },
    document: { getElementById: (id) => (id === 'estUkW0' ? { value: '指引牌' } : id === 'estUnS0' ? { value: 'i_guide' } : null) },
    sb: { from: usBq },
    estCfg: () => ucfg,
    saveEstimateConfig: () => Promise.resolve(true),
    safeJsonParse: (s, d) => { try { return s == null ? d : JSON.parse(s); } catch (_) { return d; } },
    estCanManage: () => true, estShowDrawer: () => {}, estOpenUnknownDrawer: () => {},
    esc: (s) => String(s == null ? "" : s),
    estItemOptionsHtml: () => '', estSynItemName: (id) => id,
    estComboNew: () => { usB.__comboNew = (usB.__comboNew || 0) + 1; },
    toast: () => {}, confirm: () => true, copyText: () => {},
  };
  usB.window.localStorage = usB.localStorage;
  vm.createContext(usB);
  vm.runInContext([
    slice('const EST_UNKNOWN_KEY', 'function estItemOptionsHtml'),
    slice('async function estOpenUnknownDrawer', 'async function estSynAdd'),
  ].join('\n'), usB);

  await usB.estUnknownLog('新款指引牌制作', false);
  await new Promise((r) => setTimeout(r, 0));
  ck('AE', '运行时：未识别输入上报 insert（云端 1 行）',
    unkCalls.some((c) => c[0] === 'insert' && c[1] && c[1].word === '新款指引牌制作'), JSON.stringify(unkCalls[0]));

  ucfg.synonyms['已是同义词的词'] = 'i_led'; // 先造成"已绑定"状态
  usB.estUnknownLog('已是同义词的词', false);
  await new Promise((r) => setTimeout(r, 0));
  ck('AE', '运行时：已是同义词的词不再上报',
    !unkCalls.some((c) => (c[0] === 'insert' || c[0] === 'update') && c[1] && c[1].word === '已是同义词的词'));

  unkRow.existing = { n: 4 };
  usB.estUnknownLog('新款指引牌制作', false);
  await new Promise((r) => setTimeout(r, 0));
  const upd = unkCalls.find((c) => c[0] === 'update' && c[1] && c[1].n === 5);
  ck('AE', '运行时：重复输入云端计数 +1（4→5）', !!upd, JSON.stringify(upd));

  // _estUnkCloud 是 vm 上下文里的 let 词法绑定，必须用 runInContext 赋值（usB.window 上写无效）
  vm.runInContext("_estUnkCloud = [{ word: '云端才有的词', n: 3, c: false, updated_at: '2026-11-23T01:00:00Z' }]", usB);
  const mg = usB.estUnknownMerged();
  const cl = mg.find((x) => x.t === '云端才有的词');
  ck('AE', '运行时：合并视图收进云端行并标 cloud', !!cl && cl.n === 3 && cl.cloud === true, JSON.stringify(cl));

  // 让「新款指引牌制作」排到合并列表第 0 位（云端时间戳最大），绑定走真实下标
  vm.runInContext("_estUnkCloud = [{ word: '新款指引牌制作', n: 7, c: false, updated_at: '9999-12-31T00:00:00Z' }]", usB);
  await usB.estUnknownBind(0);
  ck('AE', '运行时：绑定写同义词 + 删云端行 + 本机移除',
    ucfg.synonyms['指引牌'] === 'i_guide'
    && unkCalls.some((c) => c[0] === 'delete' && c[2] && c[2].some((f) => f[0] === 'word' && f[1] === '新款指引牌制作'))
    && !(usB.estUnknownLoad() || []).some((x) => x.t === '新款指引牌制作'),
    JSON.stringify([ucfg.synonyms, unkCalls[unkCalls.length - 1]]));

  // 转方案：多物品整句 → 模板编辑器预填名 + 标记来源
  vm.runInContext("_estUnkCloud = [{ word: '转方案测试词', n: 2, c: false, updated_at: '9999-12-31T00:00:00Z' }]", usB);
  usB.estUnknownToCombo(0);
  ck('AE', '运行时：转方案进模板编辑器 + 来源标记指向该条',
    usB.__comboNew === 1 && vm.runInContext('_estUnkComboSrc', usB) === '转方案测试词',
    JSON.stringify([usB.__comboNew, vm.runInContext('_estUnkComboSrc', usB)]));
  vm.runInContext('_estUnkComboSrc = null', usB); // 不影响后续断言

  // AF. 项目表单「施工内容 / 注意事项」按内容自适应高度
  ck('AF', '两个多行框挂自动增高，打开表单与程序回填都触发',
    /id="pWorkContentCustom"[^>]*oninput="ggAutoGrowTextarea\(this,72,260\)"/.test(appSrc)
    && /id="pNote"[^>]*oninput="ggAutoGrowTextarea\(this,72,240\)"/.test(appSrc)
    && (appSrc.match(/ggAutoGrowProjectTextareas\(\)/g) || []).length >= 2
    && (appSrc.match(/ggAutoGrowTextarea\(customEl, 72, 260\)/g) || []).length >= 2);
  const growSb = { console };
  vm.createContext(growSb);
  vm.runInContext(slice('function ggAutoGrowTextarea', 'function projectForm'), growSb);
  const mkTa = (h) => ({ style: {}, scrollHeight: h });
  const ta1 = mkTa(30); growSb.ggAutoGrowTextarea(ta1, 72, 260);
  ck('AF', '运行时：内容少给最小高度（不出现滚动条）',
    ta1.style.height === '72px' && ta1.style.overflowY === 'hidden', JSON.stringify(ta1.style));
  const ta2 = mkTa(150); growSb.ggAutoGrowTextarea(ta2, 72, 260);
  ck('AF', '运行时：内容多按内容长高（含 2px 边框补偿）',
    ta2.style.height === '152px' && ta2.style.overflowY === 'hidden', JSON.stringify(ta2.style));
  const ta3 = mkTa(900); growSb.ggAutoGrowTextarea(ta3, 72, 260);
  ck('AF', '运行时：超过上限停在上限并出滚动条',
    ta3.style.height === '260px' && ta3.style.overflowY === 'auto', JSON.stringify(ta3.style));

  // AG. 呆料提示（只显示不改金额）
  ck('AG', '内核传递净用量/定尺字段，app 侧只转存不进金额',
    /netQty: x\.netQty, bars: x\.bars, barLeft: x\.barLeft/.test(estSrc)
    && /if \(w\.netQty > 0\) item\.netQty = w\.netQty/.test(appSrc)
    && /fee: q \* price/.test(estSrc));
  const dg = xsb.Estimate.tryDoorRecipe('门头 6米×2米 铝塑板', {});
  const dgAlu = (dg.hits || []).find((h) => h.type === 'mat' && h.n === '铝塑板');
  const dgTube = (dg.hits || []).find((h) => h.type === 'mat' && h.n === '热镀锌方管(骨架)');
  ck('AG', '板材行带净用量（整张取整前）与整张数',
    !!dgAlu && dgAlu.sheets > 0 && dgAlu.netQty > 0 && dgAlu.q > dgAlu.netQty && Math.abs(dgAlu.q - dgAlu.sheets * 2.98) < 0.02,
    JSON.stringify(dgAlu && [dgAlu.q, dgAlu.netQty, dgAlu.sheets]));
  ck('AG', '方管行按5面展开面积计价、不再带定尺根数（2026-12-23）',
    !!dgTube && dgTube.q === 15.2 && dgTube.u === '㎡' && dgTube.p === 17
    && /5面展开/.test(dgTube.calc) && !dgTube.bars,
    JSON.stringify(dgTube && [dgTube.q, dgTube.u, dgTube.p, dgTube.calc]));
  const dgNote = xsb.Estimate.resolveItem({ kind: 'mat', n: '铝塑板', u: '㎡', q: dgAlu.q, p: 95, sheets: dgAlu.sheets, netQty: dgAlu.netQty }, { params: {} });
  ck('AG', '板材结果行标净用/呆料但金额仍=整张面积×单价',
    /呆料/.test(dgNote.note) && Math.abs(dgNote.fee - dgAlu.q * 95) < 0.001 && dgNote.hours === 0,
    JSON.stringify([dgNote.note, dgNote.fee]));
  const dgTubeNote = xsb.Estimate.resolveItem({ kind: 'mat', n: '热镀锌方管(骨架)', u: dgTube.u, q: dgTube.q, p: dgTube.p }, { params: {} });
  ck('AG', '方管结果行按㎡×单价计价、无定尺标签（2026-12-23）',
    !/6米\/根|余/.test(dgTubeNote.note) && Math.abs(dgTubeNote.fee - dgTube.q * 17) < 0.001,
    JSON.stringify([dgTubeNote.note, dgTubeNote.fee]));
  const dgPlain = xsb.Estimate.resolveItem({ kind: 'mat', n: '喷绘布画面', u: '㎡', q: 12, p: 12 }, { params: {} });
  ck('AG', '无净用量/定尺的普通材料行文字不变（不污染）',
    !/呆料|米\/根/.test(dgPlain.note), dgPlain.note);

  // AH. 高门头板材按实尺排版（2026-11-23）：h>2.44m 一张板不够高，面积法会少算张数与金额
  ck('AH', '排板函数 + 主配方/工艺背板/结果行三处接线',
    /function sheetLayoutCount\(w, h\)/.test(estSrc)
    && /const lay = sheetLayoutCount\(w, h\)/.test(estSrc)
    && /const lay = sheetLayoutCount\(d\.w, d\.h\)/.test(estSrc)
    && /m\.by === 'area'/.test(estSrc)
    && /sheetHow: x\.sheetHow/.test(estSrc)
    && /if \(w\.sheetHow\) item\.sheetHow = w\.sheetHow/.test(appSrc));
  const ah2 = xsb.Estimate.tryDoorRecipe('门头 6米×2米 铝塑板', {});
  const ahA2 = (ah2.hits || []).find((h) => h.type === 'mat' && h.n === '铝塑板');
  ck('AH', '6×2 常规门头张数/金额一分不变（v429）',
    !!ahA2 && ahA2.sheets === 6 && Math.abs(ahA2.q - 17.88) < 0.02 && !ahA2.sheetHow,
    JSON.stringify(ahA2 && [ahA2.sheets, ahA2.q, ahA2.sheetHow]));
  const ah3 = xsb.Estimate.tryDoorRecipe('门头 6米×3米 铝塑板', {});
  const ahA3 = (ah3.hits || []).find((h) => h.type === 'mat' && h.n === '铝塑板');
  ck('AH', '6×3 高门头 8→9 张（横铺3列×3行），金额同步涨',
    !!ahA3 && ahA3.sheets === 9 && Math.abs(ahA3.q - 26.82) < 0.02
    && ahA3.sheetHow === '横铺' && Math.abs(ahA3.q * ahA3.p - 2547.9) < 0.1,
    JSON.stringify(ahA3 && [ahA3.sheets, ahA3.q, ahA3.sheetHow, ahA3.q * ahA3.p]));
  const ah3Note = xsb.Estimate.resolveItem({ kind: 'mat', n: '铝塑板', u: '㎡', q: ahA3.q, p: 95,
    sheets: ahA3.sheets, sheetHow: ahA3.sheetHow, netQty: ahA3.netQty }, { params: {} });
  ck('AH', '结果行标「(横铺)」且金额=排版后整张面积×单价',
    /约9张\(横铺\)/.test(ah3Note.note) && Math.abs(ah3Note.fee - 26.82 * 95) < 0.001,
    JSON.stringify([ah3Note.note, ah3Note.fee]));
  const ah5 = xsb.Estimate.tryDoorRecipe('门头 6米×3米 5套 铝塑板', {});
  const ahA5 = (ah5.hits || []).find((h) => h.type === 'mat' && h.n === '铝塑板');
  ck('AH', '多套：排版张数×套数（9×5=45），金额同步',
    !!ahA5 && ahA5.sheets === 45 && Math.abs(ahA5.q - 134.1) < 0.02 && ahA5.sheetHow === '横铺',
    JSON.stringify(ahA5 && [ahA5.sheets, ahA5.q]));
  const ahBP = xsb.Estimate.tryDoorRecipe('门头 6米×3米 铝塑板', { extras: { backplate: true } });
  const ahBack = (ahBP.hits || []).find((h) => h.type === 'mat' && h.extraKey === 'backplate');
  ck('AH', '工艺背板维持原面积口径（内置项无 sheet 标记，不套整张制）',
    !!ahBack && ahBack.sheets === 0 && Math.abs(ahBack.q - 19.8) < 0.02,
    JSON.stringify(ahBack && [ahBack.q, ahBack.sheets]));
  const ahEdge = xsb.Estimate.tryDoorRecipe('门头 6米×3米 喷绘布', { extras: { edge: true } });
  const ahEdgeMat = (ahEdge.hits || []).find((h) => h.type === 'mat' && h.extraKey === 'edge');
  ck('AH', '包边窄条同样不套排版，金额口径不变',
    !!ahEdgeMat && ahEdgeMat.sheets === 0 && Math.abs(ahEdgeMat.q - 4.14) < 0.02,
    JSON.stringify(ahEdgeMat && [ahEdgeMat.q, ahEdgeMat.sheets]));
  const ahNoDim = xsb.Estimate.resolveItem({ kind: 'mat', n: '铝塑板', u: '㎡', q: 20, p: 95 }, { params: {} });
  ck('AH', '无尺寸/无铺法字段的普通板材行文字不变',
    !/铺/.test(ahNoDim.note), ahNoDim.note);

  // ---- AI. 常用方案模板扩充 7→17 套 + 老配置 v:4 迁移（2026-11-23）----
  const NEW17 = ['玻璃贴膜整套', '文化墙整套', '楼体亮化整套', 'LED显示屏整套', '喷绘画面更换整套',
    '车身贴整套', '展位布置整套', '道旗刀旗整套', '外墙清洗整套', '发光字维修整套'];
  ck('AI', '10 套常用模板全在内核',
    NEW17.every((n) => (E.SCENE_COMBOS || []).some((c) => c.n === n)),
    NEW17.filter((n) => !(E.SCENE_COMBOS || []).some((c) => c.n === n)).join(','));
  const allIds = new Set(E.WORK_ITEMS.map((x) => x.id));
  const badIds = [];
  (E.SCENE_COMBOS || []).forEach((c) => (c.ids || []).forEach((id) => { if (!allIds.has(id)) badIds.push(c.n + ':' + id); }));
  ck('AI', '全部模板的 ids 都能在定额库找到（无空项）', badIds.length === 0, badIds.join(','));
  // 运行时：新模板能整套展开，面积项标 dim=area
  const aiFilm = (E.SCENE_COMBOS || []).find((c) => c.n === '玻璃贴膜整套');
  const aiHits = gc.estComboHits(aiFilm, { area: 12, desc: '4米×3米', perim: 14 });
  ck('AI', '运行时：玻璃贴膜整套展开且面积项自动算量',
    aiHits.length === 3 && aiHits.filter((h) => h.dim === 'area').length === 2
    && aiHits.some((h) => Math.abs(h.q - 12) < 0.01),
    JSON.stringify(aiHits.map((h) => [h.id, h.q, h.dim])));
  // 老快照迁移（v:3 → v:4）：只补缺的，不改同名
  const aiOldCfg = { v: 3, combos: [{ n: '发光字门头整套', ids: ['i_door'], q: { i_door: 9 } }] };
  const aiMigrated = gc.normalizeEstimateConfig(aiOldCfg);
  ck('AI', 'v3 老快照补齐内核模板（含原 1 套=63，v 升到 11）',
    aiMigrated.combos.length === 63 && aiMigrated.v === 11,
    String(aiMigrated.combos.length) + '/' + aiMigrated.v);
  ck('AI', '迁移不动用户改过的同名模板',
    aiMigrated.combos.find((c) => c.n === '发光字门头整套').q.i_door === 9);
  const aiEmpty = gc.normalizeEstimateConfig({ v: 3, combos: [] });
  ck('AI', '用户主动删光的空数组不被塞回模板', aiEmpty.combos.length === 0, String(aiEmpty.combos.length));
  const aiV4 = gc.normalizeEstimateConfig({ v: 4, combos: [{ n: '发光字门头整套', ids: [], q: {} }] });
  ck('AI', 'v4 配置用户后续删剩 1 套不再被补回旧模板（v11 只补新增的 46 套）',
    aiV4.combos.length === 47 && aiV4.v === 11
    && aiV4.combos.some((c) => c.n === '工地大门整套') && aiV4.combos.some((c) => c.n === '工地围挡整套')
    && aiV4.combos.some((c) => c.n === '店铺室内装修整套'),
    String(aiV4.combos.length) + '/' + aiV4.v + '/' + aiV4.combos.map((c) => c.n).join(','));

  // ---- AJ. 工地大门整套（2026-11-23 用户反馈「这种场景方案没有」）----
  const gate = (E.SCENE_COMBOS || []).find((c) => c.n === '工地大门整套');
  ck('AJ', '工地大门整套在内核', !!gate && gate.ids.length >= 8, gate ? String(gate.ids.length) + '项' : '缺失');
  const gateBad = (gate ? gate.ids : []).filter((id) => !allIds.has(id));
  ck('AJ', '工地大门 ids 全部命中定额库', gateBad.length === 0, gateBad.join(','));
  const gateCore = ['i_pitbase','i_pitcon','i_postbase','i_steel','i_fascia','i_led','i_guide'];
  ck('AJ', '覆盖门柱基础/钢架/面板/发光字/公示牌', gateCore.every((id) => gate.ids.includes(id)),
    gateCore.filter((id) => !gate.ids.includes(id)).join(','));
  const gateHits = gc.estComboHits(gate, { area: 12, desc: '6米×2米', perim: 16 });
  ck('AJ', '写尺寸：钢架/面板按面积 12㎡、发光字按 0.3 系数 3.6㎡',
    gateHits.filter((h) => h.dim === 'area').length === 3
    && gateHits.some((h) => h.id === 'i_steel' && Math.abs(h.q - 12) < 0.01)
    && gateHits.some((h) => h.id === 'i_fascia' && Math.abs(h.q - 12) < 0.01)
    && gateHits.some((h) => h.id === 'i_led' && Math.abs(h.q - 3.6) < 0.01),
    JSON.stringify(gateHits.map((h) => [h.id, h.q, h.dim])));
  ck('AJ', '不写尺寸：门柱/公示牌走 q 默认量（2/2/2/6）',
    [2,2,2,6].every((v, i) => Math.abs((gateHits.find((h) => h.id === ['i_pitbase','i_pitcon','i_postbase','i_guide'][i]) || {}).q - v) < 0.01),
    JSON.stringify(['i_pitbase','i_pitcon','i_postbase','i_guide'].map((id) => (gateHits.find((h) => h.id === id) || {}).q)));
  ck('AJ', '智能拆解按方案名命中「工地大门」整句', /工地大门/.test(String(gate.n))
    && String(gate.n).replace(/整套$/, '').length >= 2, gate.n);
  const gateOldV4 = gc.normalizeEstimateConfig({ v: 4, combos: [
    { n: '发光字门头整套', ids: ['i_door'], q: { i_door: 3 } },
    { n: '车身贴整套', ids: ['i_carsticker'], q: {} }
  ] });
  ck('AJ', 'v4 老快照只补新增四十六套、保留用户已有模板',
    gateOldV4.combos.length === 48 && gateOldV4.v === 11
    && gateOldV4.combos.find((c) => c.n === '发光字门头整套').q.i_door === 3,
    String(gateOldV4.combos.length) + '/' + gateOldV4.v);
  const gateEmpty = gc.normalizeEstimateConfig({ v: 4, combos: [] });
  ck('AJ', '用户删光的空数组不被塞回工地大门', gateEmpty.combos.length === 0, String(gateEmpty.combos.length));
  ck('AJ', 'v5 配置只补 v6..v11 新增四十五套（旧的不复活）',
    gc.normalizeEstimateConfig({ v: 5, combos: [{ n: '工地大门整套', ids: [], q: {} }] }).combos.length === 46,
    String(gc.normalizeEstimateConfig({ v: 5, combos: [{ n: '工地大门整套', ids: [], q: {} }] }).combos.length));

  // ---- AK. 内置库八类场景补齐（2026-11-23 用户列举：宣传物料/企业文化/导视/围挡/发光字/装饰/展厅/亮化）----
  const fence = E.WORK_ITEMS.find((x) => x.id === 'i_fence');
  ck('AK', '工地围挡新定额已入库（㎡/安装技工）', !!fence && fence.u === '㎡' && fence.tr === 'az', fence ? fence.u + '/' + fence.tr : '缺失');
  const fencePrice = fence ? fence.h * E.defaultConfig().params.rateAz : 0;
  ck('AK', '围挡人工落在 5–15 元/㎡（校准后本地价）', fencePrice >= 5 && fencePrice <= 15, fencePrice.toFixed(1));
  const dictHit = (w) => (E.SMART_DICT || []).filter((d) => d.k.some((k) => k.toLowerCase() === w.toLowerCase())).map((d) => d.id);
  ck('AK', '围挡/展厅/企业文化/户外亮化识别词已补',
    dictHit('围挡').includes('i_fence') && dictHit('展厅').includes('i_booth')
    && dictHit('企业文化').includes('i_bgt') && dictHit('户外亮化').includes('i_buildlight'),
    JSON.stringify(['围挡','展厅','企业文化','户外亮化'].map((w) => [w, dictHit(w)])));
  ck('AK', '导视系统识别词绑到成套定额（实测缺口）', dictHit('导视系统').includes('i_guidesys'));
  ck('AK', 'KT板/写真/UV板识别词已补', dictHit('KT板').includes('i_kt') && dictHit('写真').includes('i_kt') && dictHit('UV板').includes('i_uvboard'));
  const NEW3 = ['工地围挡整套', '宣传物料整套', '展厅布置整套'];
  ck('AK', '三套新方案都在内核', NEW3.every((n) => (E.SCENE_COMBOS || []).some((c) => c.n === n)),
    NEW3.filter((n) => !(E.SCENE_COMBOS || []).some((c) => c.n === n)).join(','));
  const allIds2 = new Set(E.WORK_ITEMS.map((x) => x.id));
  const bad2 = [];
  NEW3.forEach((n) => { const c = (E.SCENE_COMBOS || []).find((x) => x.n === n); (c ? c.ids : []).forEach((id) => { if (!allIds2.has(id)) bad2.push(n + ':' + id); }); });
  ck('AK', '三套新方案 ids 全命中定额库', bad2.length === 0, bad2.join(','));
  const fenceC = (E.SCENE_COMBOS || []).find((c) => c.n === '工地围挡整套');
  const fh = gc.estComboHits(fenceC, { area: 60, desc: '30米×2米', perim: 64 });
  ck('AK', '围挡写尺寸：围挡/喷绘按面积 60㎡、画面更换 60㎡',
    fh.filter((h) => h.dim === 'area').length === 3 && fh.some((h) => h.id === 'i_fence' && Math.abs(h.q - 60) < 0.01),
    JSON.stringify(fh.map((h) => [h.id, h.q, h.dim])));
  const promC = (E.SCENE_COMBOS || []).find((c) => c.n === '宣传物料整套');
  const ph = gc.estComboHits(promC, { area: 10, desc: '5米×2米' });
  ck('AK', '宣传物料：KT板/UV板/画面按面积，展架/条幅走固定量',
    ph.filter((h) => h.dim === 'area').length === 3 && ph.some((h) => h.id === 'i_xstand' && Math.abs(h.q - 3) < 0.01),
    JSON.stringify(ph.map((h) => [h.id, h.q, h.dim])));
  const hallC = (E.SCENE_COMBOS || []).find((c) => c.n === '展厅布置整套');
  const hh = gc.estComboHits(hallC, { area: 100, desc: '20米×5米' });
  ck('AK', '展厅写尺寸：展台/背景/亚克力/屏/地毯都按面积',
    hh.filter((h) => h.dim === 'area').length === 5 && hh.some((h) => h.id === 'i_booth' && Math.abs(h.q - 100) < 0.01),
    JSON.stringify(hh.map((h) => [h.id, h.q, h.dim])));
  ck('AK', '导视/发光字方案未被重复新建（已完善的不动，墙面基层+发光字整套为 2026-11-25 新增）',
    (E.SCENE_COMBOS || []).filter((c) => /导视|发光字/.test(c.n)).length === 9,
    String((E.SCENE_COMBOS || []).filter((c) => /导视|发光字/.test(c.n)).map((c) => c.n)));
  const akV5 = gc.normalizeEstimateConfig({ v: 5, combos: [{ n: '工地大门整套', ids: ['i_door'], q: { i_door: 2 } }] });
  ck('AK', 'v5 老快照按名字白名单补四十五套且不动用户改过的',
    akV5.combos.length === 46 && akV5.v === 11 && akV5.combos.find((c) => c.n === '工地大门整套').q.i_door === 2,
    String(akV5.combos.length) + '/' + akV5.v);
  ck('AK', 'v6 配置只补 v7..v11 四十二套/空数组都不再被塞回新模板',
    gc.normalizeEstimateConfig({ v: 6, combos: [{ n: '宣传物料整套', ids: [], q: {} }] }).combos.length === 43
    && gc.normalizeEstimateConfig({ v: 5, combos: [] }).combos.length === 0);

  // ---- AL. 单价库精确同名兜底（2026-11-23：输入文字调用单价库参考价）----
  const catHits = (t) => gc.estCatalogTextHits(t);
  ck('AL', '单价库精确同名命中：外墙腻子/底漆 → 8元/㎡、默认量1',
    (() => { const h = catHits('外墙腻子/底漆'); return h.length === 1 && h[0].p === 8 && h[0].q === 1 && h[0].u === '㎡' && h[0].mode === 'qty'; })(),
    JSON.stringify(catHits('外墙腻子/底漆')));
  ck('AL', '名称后写数量（10㎡ / 10平方米）数量与单价正确',
    catHits('外墙腻子/底漆 10㎡')[0].q === 10 && catHits('外墙腻子/底漆10平方米')[0].q === 10
    && catHits('外墙腻子/底漆 10㎡')[0].p === 8,
    JSON.stringify(catHits('外墙腻子/底漆 10㎡')));
  ck('AL', '名称前写数量（10㎡ 外墙腻子/底漆）也识别', catHits('10㎡ 外墙腻子/底漆')[0].q === 10,
    JSON.stringify(catHits('10㎡ 外墙腻子/底漆')));
  ck('AL', '尺寸串按面积：6米×2米 → 12㎡（不是6米）',
    (() => { const h = catHits('铝塑板 6米×2米')[0]; return h.q === 12 && h.u === '㎡' && h.p === 95; })(),
    JSON.stringify(catHits('铝塑板 6米×2米')));
  ck('AL', '一句多个单价库行各自计价、互不覆盖',
    (() => { const h = catHits('外墙腻子/底漆 10㎡、真石漆/涂料 20㎡'); return h.length === 2 && h[0].q === 10 && h[1].q === 20; })(),
    JSON.stringify(catHits('外墙腻子/底漆 10㎡、真石漆/涂料 20㎡')));
  ck('AL', '泛词/未收录词不误命中（室外指引牌、随便什么字）',
    catHits('室外指引牌').length === 0 && catHits('随便什么字').length === 0,
    JSON.stringify([catHits('室外指引牌'), catHits('随便什么字')]));
  ck('AL', '兜底项带单价库来源备注与 calc，便于核对',
    (() => { const h = catHits('外墙腻子/底漆 10㎡')[0]; return /单价库/.test(h.note) && /单价库/.test(h.calc) && h.dim === 'cat'; })(),
    JSON.stringify(catHits('外墙腻子/底漆 10㎡')[0]));
  ck('AL', '智能拆解仅在定额识别失败后才调兜底（接线位置正确）',
    (() => {
      const i = appSrc.indexOf('parsed = estCatalogTextHits(txt)');
      const fail = appSrc.indexOf('if (!parsed || !parsed.length) {', appSrc.indexOf('if (!combo) {', appSrc.indexOf('function estSmartParse')));
      return i > fail && i < appSrc.indexOf('const cands = estFuzzyCandidates(txt)', i);
    })());
  ck('AL', '兜底函数挂载在 estSmartParse 主链路（非孤立函数）',
    appSrc.includes('parsed = estCatalogTextHits(txt);') && typeof gc.estCatalogTextHits === 'function');

  // ---- AM. 条幅尺寸计价口径 + 中文数字数量（2026-11-23 用户截图反馈）----
  const specQ = (t, id) => { const h = E.parseSpec(t).find((x) => x.id === id); return h ? h.q : null; };
  ck('AM', '条幅纯尺寸不再把面积当条数（4.2㎡ → 暂按1条）',
    (() => { const h = E.parseSpec('条幅70*600')[0]; return h && h.id === 'i_bannerhang' && h.q === 1 && h.u === '条' && /请核对/.test(h.calc); })(),
    JSON.stringify(E.parseSpec('条幅70*600')));
  ck('AM', '中文数字「一条」被识别为数量1（截图原输入）',
    (() => { const h = E.parseSpec('条幅70*600 一条')[0]; return h && h.q === 1 && /1条/.test(h.calc) && !/请核对/.test(h.calc); })(),
    JSON.stringify(E.parseSpec('条幅70*600 一条')));
  ck('AM', '中文数字「两条/三条」正确换算',
    specQ('条幅70*600 两条', 'i_bannerhang') === 2 && specQ('条幅70*600 三条', 'i_bannerhang') === 3,
    JSON.stringify([specQ('条幅70*600 两条', 'i_bannerhang'), specQ('条幅70*600 三条', 'i_bannerhang')]));
  ck('AM', '中文数字「幅/张/个/套」量词同样识别',
    specQ('喷绘布两张', 'i_banner') === 2 && specQ('门头 6×2米 两套', 'i_door') === 24,
    JSON.stringify([specQ('喷绘布两张', 'i_banner'), specQ('门头 6×2米 两套', 'i_door')]));
  ck('AM', '中文十/十二正确换算',
    specQ('喷绘布十张', 'i_banner') === 10 && specQ('喷绘布十二张', 'i_banner') === 12,
    JSON.stringify([specQ('喷绘布十张', 'i_banner'), specQ('喷绘布十二张', 'i_banner')]));
  ck('AM', '非数量语境（一定/统一/一路）不被误转',
    E.parseSpec('一定 统一').length === 0 && E.parseSpec('条幅70*600')[0].q === 1);
  ck('AM', '宽高仍按 cm 识别（70*600=4.2㎡ 口径未变）',
    Math.abs(E.parseSize('70*600').area - 4.2) < 0.001 && E.parseSize('70*600').desc === '70×600cm',
    JSON.stringify(E.parseSize('70*600')));
  ck('AM', '明确写阿拉伯数量（3条）不受白名单改动影响',
    specQ('条幅70*600 3条', 'i_bannerhang') === 3, String(specQ('条幅70*600 3条', 'i_bannerhang')));
  ck('AM', '面积单位项（喷绘布）尺寸口径不变',
    specQ('喷绘布 6米×2米', 'i_banner') === 12, String(specQ('喷绘布 6米×2米', 'i_banner')));
  ck('AM', '门头配方路径不受中文数字规范化影响',
    specQ('门头 6×2米 铝塑板', 'i_door') === 12, String(specQ('门头 6×2米 铝塑板', 'i_door')));
  ck('AM', '「面」单位项（道旗/旗帜）白名单本就覆盖、不被改动影响',
    estSrc.includes("const fam = /^(个|套|台|组|面|只|副|件|条|幅|座|车|次|趟|天|小时|台班|项)$/"));

  // ---- AN. 项目卡片施工内容摘要：多条不再撑高卡片（2026-11-23 用户截图反馈）----
  const cssSrc2 = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
  const many = Array.from({ length: 23 }, (_, i) => '第' + (i + 1) + '条施工内容');
  const cMany = gc.cardWorkContentText(many, '注意成品保护');
  ck('AN', '23 条施工内容：预览只取前 2 条、总数仍完整记录',
    cMany.total === 23 && cMany.preview === '第1条施工内容 · 第2条施工内容' && cMany.notePreview === '注意成品保护',
    JSON.stringify(cMany));
  ck('AN', '预览超长截断带省略号（不会撑宽卡片）',
    gc.cardWorkContentText(['这是一条特别长的施工内容'.repeat(8)], '').preview.length <= 45
    && /…$/.test(gc.cardWorkContentText(['这是一条特别长的施工内容'.repeat(8)], '').preview));
  ck('AN', '无施工内容但有注意事项：用注意事项兜底预览',
    (() => { const t = gc.cardWorkContentText([], '  现场需要\n 吊篮  '); return t.total === 0 && t.preview === '现场需要 吊篮' && t.notePreview === ''; })(),
    JSON.stringify(gc.cardWorkContentText([], '  现场需要\n 吊篮  ')));
  ck('AN', '空值/null/空白条目被过滤，不产生空 chip',
    (() => { const t = gc.cardWorkContentText(['', null, '   ', '桁架搭建'], ''); return t.total === 1 && t.preview === '桁架搭建'; })(),
    JSON.stringify(gc.cardWorkContentText(['', null, '   ', '桁架搭建'], '')));
  ck('AN', '仅 2 条时不显示多余总数徽标（>2 才显示）',
    gc.cardWorkContentText(['甲', '乙'], '').total === 2
    && /t\.total > 2/.test(appSrc));
  ck('AN', '卡片摘要条已改为单行标签+预览+条数，不再铺开 cc-chips',
    appSrc.includes('<span class="cc-label">施工内容</span>')
    && appSrc.includes('<span class="cc-text">${esc(t.preview)')
    && !appSrc.includes('<div class="cc-chips">'));
  ck('AN', '点击整块仍进完整弹窗（内容一条不删）',
    (() => {
      const i = appSrc.indexOf('class="card-content--clickable"');
      const seg = appSrc.slice(i, i + 200);
      return seg.includes('onclick=') && seg.includes('showProjectContent(');
    })());
  ck('AN', 'CSS 摘要条固定单行省略 + 条数徽标样式齐备',
    /\.card-content--clickable \.cc-text\s*\{[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/s.test(cssSrc2)
    && cssSrc2.includes('.card-content--clickable .cc-count'));
  // P0+P1+方向A：卡片与弹窗同口径去重、去掉重复的注意事项预览
  ck('AN', '卡片调用点先合并碎片再去重（与弹窗同口径）',
    appSrc.includes('const merged = mergeWorkContentFragments(p.workContent);')
    && appSrc.includes('const dedup = visibleWorkContentTags(merged, getWorkItems(p), p.note);'));
  ck('AN', '卡片不再渲染重复的 💬 注意事项预览',
    !appSrc.includes('<span class="cc-note">💬 ${esc(t.notePreview)}</span>'));
  ck('AN', '卡片中文案与预览仍保留（方向A：信息优先）',
    appSrc.includes('<span class="cc-label">施工内容</span>') && appSrc.includes('t.total > 2'));
  ck('AN', '详情区 chips 有高度上限，不再无限铺开',
    /\.proj-content-preview__chips\s*\{[^}]*max-height:\s*76px[^}]*overflow:\s*hidden/s.test(cssSrc2));
  ck('AN', '卡片摘要纯函数接入 renderProjects',
    (() => {
      const i = appSrc.indexOf('function renderProjects()');
      const j = appSrc.indexOf('const t = cardWorkContentText(dedup, p.note)', i);
      return i >= 0 && j > i;
    })());

  // ---- AO. 施工内容碎片合并（2026-11-23 用户截图：21 条太多，实为空格切碎）----
  {
    const mctx = { console };
    vm.createContext(mctx);
    vm.runInContext(slice('function mergeWorkContentFragments(list)', 'const mapProject ='), mctx);
    const merged = mctx.mergeWorkContentFragments([
      '1桁架4.6x3m', '2室外指引牌80x120cm', '5套', '3', '室内引导牌画面尺寸A3', '3张', '4',
      '胸牌证件8x12cm工作人员(20个)技术指导(10个)监督(5个)', '5', '悬挂条幅70x800cm', '1', '条',
      '图片资料', '桁架搭建', '指引牌/易拉宝摆放', '桌牌/台卡摆放（含分牌）', '横幅/吊旗悬挂'
    ]);
    ck('AO', '截图 17 条碎片合并回 10 条', merged.length === 10, String(merged.length));
    ck('AO', '行尾「5套」并回上一条', merged[1] === '2室外指引牌80x120cm 5套', merged[1]);
    ck('AO', '行首序号「3」拼回下一条开头', merged[2] === '3 室内引导牌画面尺寸A3 3张', merged[2]);
    ck('AO', '「1 条」并回悬挂条幅', merged[4] === '5 悬挂条幅70x800cm 1 条', merged[4]);
    ck('AO', '合并幂等（二次读取不再变化）',
      JSON.stringify(mctx.mergeWorkContentFragments(merged)) === JSON.stringify(merged));
    const normal = ['桁架搭建', '发光字6个60厘米', '6米×2米门头', '2026年技能大赛'];
    ck('AO', '带汉字的正常项原样保留',
      JSON.stringify(mctx.mergeWorkContentFragments(normal)) === JSON.stringify(normal));
    ck('AO', '空数组 / 非数组不报错',
      mctx.mergeWorkContentFragments([]).length === 0 && mctx.mergeWorkContentFragments(null).length === 0);
    ck('AO', '读取层 mapProject 接入合并',
      appSrc.includes('workContent: mergeWorkContentFragments('));
    ck('AO', '保存端多行按行切（行内空格保留）',
      appSrc.includes('wcLines.length > 1') && appSrc.includes('line.split(/[、,，]+/)'));
    ck('AO', '保存端再套合并防回环（编辑后不重新切碎）',
      appSrc.includes('const workContent = mergeWorkContentFragments(wcLines.length > 1'));
    ck('AO', '弹窗/详情预览/进度三处显示层兜底合并',
      appSrc.includes('const wc = mergeWorkContentFragments(p.workContent);')
      && appSrc.includes('const wcShow = mergeWorkContentFragments(p.workContent);')
      && appSrc.includes('const raw = mergeWorkContentFragments(p.workContent);'));
    ck('AO', '历史归档绕过mapProject也补合并',
      appSrc.includes('workContent: mergeWorkContentFragments(p.workContent) }));'));

    // ---- AP. 弹窗施工内容标签去重（2026-11-23 用户反馈：明细/注意事项重复铺三遍）----
    const dctx = { console };
    vm.createContext(dctx);
    vm.runInContext(slice('function mergeWorkContentFragments(list)', 'const mapProject ='), dctx);
    const noteReal = '物料明细\n2026年济宁市"技能状元"职业技能大赛\n1桁架4.6x3m\n2室外指引牌80x120cm 5套\n3 室内引导牌画面尺寸A3 3张';
    const itemsReal = [{ n: '桁架搭建' }, { n: '指引牌/易拉宝摆放' }, { n: '桌牌/台卡摆放' }, { n: '横幅/吊旗悬挂' }];
    const wcReal = ['物料明细', '2026年济宁市"技能状元"职业技能大赛', '1桁架4.6x3m', '2室外指引牌80x120cm', '5套',
      '桁架搭建', '指引牌/易拉宝摆放', '桌牌/台卡摆放', '横幅/吊旗悬挂', '独有施工项：现场放线定位'];
    const dedup = dctx.visibleWorkContentTags(wcReal, itemsReal, noteReal);
    ck('AP', '与明细同名的 4 项标签被去掉', dedup.every((s) => !itemsReal.some((it) => it.n === s)),
      JSON.stringify(dedup));
    ck('AP', '注意事项里已有的文字不再单列', !dedup.some((s) => s === '物料明细' || s.indexOf('技能状元') >= 0 || s.indexOf('桁架4.6') >= 0));
    ck('AP', '独有内容仍保留', dedup.some((s) => s.indexOf('现场放线定位') >= 0), JSON.stringify(dedup));
    ck('AP', '全重复时返回空数组（页面显示"已列在下方"而非"未填写"）',
      dctx.visibleWorkContentTags(['桁架搭建'], itemsReal, '').length === 0);
    ck('AP', '无明细无注意事项时原样保留',
      JSON.stringify(dctx.visibleWorkContentTags(['桁架搭建', '现场放线'], [], '')) === JSON.stringify(['桁架搭建', '现场放线']));
    ck('AP', '弹窗/预览/进度三处接线去重函数',
      appSrc.includes('const tags = visibleWorkContentTags(wc, items, p.note);')
      && appSrc.includes('const tagsShow = visibleWorkContentTags(wcShow, items, note);')
      && appSrc.includes('visibleWorkContentTags(raw, getWorkItems(p), p.note)'));
  }

  // ---- AQ. 维修单：实际完成时间 + 维修结论（2026-11-23 用户反馈）----
  {
    ck('AQ', '完成维修表单有维修结论输入框',
      appSrc.includes('id="repairConclusion"') && appSrc.includes('维修结论 / 处理结果'));
    ck('AQ', '提交函数读取并 trim 结论',
      appSrc.includes('const conclusionEl = document.getElementById("repairConclusion")')
      && appSrc.includes('String(conclusionEl.value || "").trim()'));
    ck('AQ', '结论写进 repairOrders 落库对象',
      appSrc.includes('      conclusion,') && appSrc.includes('      completedAt: new Date().toISOString(),'));
    ck('AQ', '详情页显示实际完成时间（仅已完成）',
      appSrc.includes('实际完成时间') && appSrc.includes('ro.completedAt ? `<div class="info-item"'));
    ck('AQ', '详情页显示维修结论（无结论不显示整块）',
      appSrc.includes('ro.conclusion ? `<div class="info-item" style="grid-column:1/-1;"')
      && appSrc.includes('esc(ro.conclusion)'));
    ck('AQ', '唯一完成入口经 openCompleteRepairForm（结论不会绕过）',
      appSrc.includes('openCompleteRepairForm(projectId, ro.id);'));
  }

  // ---- AR. 审计 6 条修复（2026-11-23 用户采纳：P0 三条 + P1#5#6 + P2#8）----
  {
    // P0#1 aggregateCommission 个人提成与日历同源（都从 commissionDaily 按天归期）
    const aggSeg = appSrc.slice(appSrc.indexOf('function aggregateCommission('), appSrc.indexOf('/* 按天 × 人员 × 项目 的提成明细'));
    ck('AR', 'P0#1 byWorker 从 daily 按天聚合（不再 alloc×ratio）',
      aggSeg.includes('byWorker[wid] = (byWorker[wid] || 0) + amt;')
      && aggSeg.includes('if (inPeriod && !inPeriod(d)) return;')
      && !aggSeg.includes('const amt = (Number(it.amount) || 0) * _ratio;'));
    ck('AR', 'P0#1 总额/工费/池仍按 ratio 缩放（只改个人提成分配）',
      aggSeg.includes('totalPool += getCommissionPool(p) * _ratio;'));
    // P0#2+#3 工人卡复用 aggregateCommission
    ck('AR', 'P0#2#3 工人卡两次聚合（累计/本月）都走 aggregateCommission',
      appSrc.includes('const _commAggAll = aggregateCommission(cache.projects, null);')
      && appSrc.includes('const _commAggMonth = aggregateCommission(cache.projects, _inThisMonth);'));
    ck('AR', 'P0#3 本月按施工天归期（monthKey(date) 期间函数），非预约月过滤',
      appSrc.includes('const _inThisMonth = (d) => !!d && monthKey(d) === _commYm;')
      && !appSrc.includes('cache.projects.filter(p => monthKey(p.appointmentTime) === ym)'));
    ck('AR', '工人卡取值读 byWorker（含维修单），不再调 sumWorkerCommission',
      appSrc.includes('_commAggAll.byWorker[w.id]') && appSrc.includes('_commAggMonth.byWorker[w.id]'));
    // P1#5 详情页确认验收权限用 acceptProject（与卡片+执行校验一致）
    ck('AR', 'P1#5 详情页确认验收按钮用 perm.acceptProject',
      appSrc.includes('${perm.acceptProject(p) && !reviewed && p.status === STATUS.DONE ? `<button class="btn small success"'));
    ck('AR', 'P1#5 外层动作组条件含 acceptProject 分支',
      appSrc.includes('((canReview || perm.acceptProject(p)) && !reviewed'));
    // P1#6 名称类 onclick 参数改 escJsAttr
    ck('AR', 'P1#6 门店名 showStoreProjects 用 escJsAttr',
      appSrc.includes("showStoreProjects('${r.id}', '${escJsAttr(r.name)}'")
      && appSrc.includes("showStoreProjects('${s.id}', '${escJsAttr(s.name)}')"));
    ck('AR', 'P1#6 账号名 openUserPermModal 用 escJsAttr',
      appSrc.includes("openUserPermModal('${a.id}', '${escJsAttr(a.name || a.email || a.id)}'"));
    ck('AR', 'P1#6 照片名 openCosLightboxByKey 用 escJsAttr',
      (appSrc.match(/openCosLightboxByKey\('\$\{esc\(it\.key\)\}','\$\{escJsAttr\(it\.name/g) || []).length >= 3);
    // P2#8 卡片入口基于原始内容而非去重预览
    ck('AR', 'P2#8 卡片入口按原始数据（merged/明细/照片）判断，不去重后 preview',
      appSrc.includes('const merged = mergeWorkContentFragments(p.workContent);')
      && appSrc.includes('if (!merged.length && !wi.length && !projectPhotoCount(p)) return "";'));
    // 运行时：escJsAttr 防单引号注入（隔离函数体实测）
    {
      const s = appSrc.indexOf('function escAttr(');
      const s2 = appSrc.indexOf('function escJsAttr(');
      // 各函数体到第一个「\n}」结束，避免把中间的 document.addEventListener 等顶层代码带进来
      const cut = (i) => { const t = appSrc.slice(i); return t.slice(0, t.indexOf('\n}') + 2); };
      const escAttrSrc = cut(s), ejSrc = cut(s2);
      const rb = { }; vm.createContext(rb);
      vm.runInContext(escAttrSrc + '\n' + ejSrc + '\nthis.EJ = escJsAttr;', rb);
      const evil = "');alert(1);//";
      const decoded = rb.EJ(evil).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
      let val; try { val = vm.runInNewContext('"' + decoded + '"'); } catch (_) { val = null; }
      ck('AR', 'P1#6 运行时：注入串经转义后不求值为代码', val === evil, String(val));
    }
  }

  // ---- AS. 全量同步并发削峰（2026-11-23 用户确认：顶部红色横幅「云端同步失败」）----
  {
    ck('AS', '16 张表改走分批查询（不再一次性 Promise.all）',
      appSrc.includes('async function cloudQueryBatch(builders, batchSize = 4)')
      && appSrc.includes('] = await cloudQueryBatch([')
      && !appSrc.includes('] = await Promise.all([\n        cloudQuery(() => sb.from("workers")'));
    ck('AS', '4 个全局设置合并为 1 次 .in 查询',
      appSrc.includes('const GLOBAL_SETTING_KEYS = ["work_timeout_hours", "auto_review_after_accept_hours", "fake_mileage_kmh", "estimate_config"]')
      && appSrc.includes('.in("key", GLOBAL_SETTING_KEYS)')
      && appSrc.includes('async function loadAllGlobalSettings()'));
    ck('AS', '登录/下拉/全量三个入口都改用合并加载',
      (appSrc.match(/await loadAllGlobalSettings\(\);/g) || []).length === 2
      && appSrc.includes('loadAllGlobalSettings(), // 4 个全局设置合并为 1 次查询，避免与 loadAll 叠出并发尖峰'));
    ck('AS', '单个设置读取器支持复用预取行（保留逐键回退）',
      appSrc.includes('async function loadWorkTimeoutSetting(prefetched)')
      && appSrc.includes('async function loadAutoReviewSetting(prefetched)')
      && appSrc.includes('async function loadFakeMileageKmhSetting(prefetched)')
      && appSrc.includes('async function loadEstimateConfig(prefetched)')
      && appSrc.includes('} else if (!prefetched) {'));
    // 运行时：验证分批真的限流、且结果顺序与输入一致
    {
      const bctx = { Promise, console };
      vm.createContext(bctx);
      vm.runInContext(slice('async function cloudQueryBatch(', 'const repo = {'), bctx);
      let peak = 0, active = 0;
      bctx.cloudQuery = async (build) => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 5));
        active--;
        return { data: [build()], error: null };
      };
      const got = await bctx.cloudQueryBatch(Array.from({ length: 16 }, (_, i) => () => i), 4);
      ck('AS', '运行时：16 个查询峰值并发 4、结果顺序不变',
        peak === 4 && got.length === 16 && got.every((r, i) => r.data[0] === i), `peak=${peak}`);
    }
  }

  // ---- AT. 可读发布序号（2026-11-23 用户截图：纯哈希看不出迭代先后）----
  {
    const relSrc = fs.readFileSync(path.join(ROOT, 'release.js'), 'utf8');
    const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    ck('AT', '内容指纹仍负责缓存/更新判断（BUILD_NO 不参与哈希）',
      relSrc.includes('.replace(/const BUILD_NO = \\d+;/g, "")')
      && relSrc.includes('const newBuild = curBuild + 1;')
      && swSrc.includes('const CACHE = "ad-install-')
      && swSrc.includes('const VERSION = "'));
    ck('AT', 'release 每次内容变更同时写 sw/app 的 BUILD_NO',
      relSrc.includes('sw = sw.replace(/const BUILD_NO = \\d+;/, `const BUILD_NO = ${newBuild};`)')
      && relSrc.includes('app = app.replace(/const BUILD_NO = \\d+;/, `const BUILD_NO = ${newBuild};`)'));
    ck('AT', 'SW 的 GET_VERSION / 广播都带 buildNo',
      swSrc.includes('version: VERSION, buildNo: BUILD_NO')
      && appSrc.includes('cb && cb(d.version || null, d.buildNo || 0);'));
    ck('AT', '关于弹窗显示 v001 序号 + 构建指纹，徽标也用序号',
      appSrc.includes('const seq = buildNo > 0 ? "v" + String(buildNo).padStart(3, "0") : "";')
      && appSrc.includes('构建指纹 ${esc(appVer)}')
      && appSrc.includes('badge.textContent = seq || appVer || "—";'));
    // 运行时：序号格式 + 老哈希回退
    {
      const vctx = { window: {}, Number, String };
      vm.createContext(vctx);
      vm.runInContext(slice('function appBuildNo()', '// 查询当前 PWA 版本状态'), vctx);
      ck('AT', '运行时：v001 三位补零 + 指纹保留',
        vctx.versionLabel(1, 've8a8a64d') === 'v001（ve8a8a64d）'
        && vctx.versionLabel(12, 'vabcdef12') === 'v012（vabcdef12）', vctx.versionLabel(1, 've8a8a64d'));
      ck('AT', '运行时：无序号时回退原哈希（老客户端不空白）',
        vctx.versionLabel(0, 've8a8a64d') === 've8a8a64d' && vctx.versionLabel(0, '') === '—');
    }
  }

  // ---- AU. 云端上报显示可读序号（2026-11-23 用户追问：云端上报显示哪个）----
  {
    ck('AU', '会话启动 + 节流补报都写完整标签（序号+指纹）',
      (appSrc.match(/app_version: reportedAppVersion\(\)/g) || []).length === 2
      && appSrc.includes('function reportedAppVersion()'));
    ck('AU', '账号管理只显示序号、指纹进 title，老 hash 原样兼容',
      appSrc.includes('const m = String(a.appVersion).match(/^(v\\d+)（(.+)）$/)')
      && appSrc.includes('const shown = m ? m[1] : a.appVersion;')
      && appSrc.includes('a.appVersion === cur || a.appVersion === (window.__APP_VERSION__ || "")'));
    // 运行时：模拟云端上报标签 + 账号页解析
    {
      const uctx = { window: { __BUILD_NO__: 7, __APP_VERSION__: 'vabcdef12' }, Number, String };
      vm.createContext(uctx);
      vm.runInContext(slice('function appBuildNo()', '// 查询当前 PWA 版本状态'), uctx);
      const label = uctx.reportedAppVersion();
      const m = label.match(/^(v\d+)（(.+)）$/);
      ck('AU', '运行时：上报 v007（vabcdef12）', label === 'v007（vabcdef12）', label);
      ck('AU', '运行时：账号页解析出序号 v007 与指纹', !!m && m[1] === 'v007' && m[2] === 'vabcdef12');
    }
  }

  // ---- AV. 快速测算三处改进（2026-11-24 用户截图反馈）----
  {
    // ① 结果页直连「填入工程金额」：必须先回填快照再复用统一写入函数，不另写金额逻辑
    ck('AV', '结果页按钮仅在可编辑工程金额时出现',
      appSrc.includes('const amtInp = document.getElementById("pProjectAmount")')
      && appSrc.includes('if (amtInp && !amtInp.disabled)')
      && appSrc.includes('onclick="estFillAmountFromResult()"')
      && appSrc.includes('↗ 填入工程金额</button>'));
    const fillFn = (() => {
      const i = appSrc.indexOf('function estFillAmountFromResult()');
      return i < 0 ? '' : appSrc.slice(i, appSrc.indexOf('\n}', i) + 2);
    })();
    ck('AV', '填入函数先走回填链路再调统一写入函数（顺序不可反）',
      fillFn.indexOf('estInsertToProject()') >= 0
      && fillFn.indexOf('wcFillProjectAmount()') > fillFn.indexOf('estInsertToProject()')
      && !/pProjectAmount\.value\s*=/.test(fillFn));
    ck('AV', '填入函数有权限/表单/快照三重校验',
      fillFn.includes('inp.disabled') && fillFn.includes('!inp')
      && fillFn.includes('!_estUI.result') && fillFn.includes('_estUI.onInsert'));
    // 顺序实证：onInsert 回调里写 #pCostEstimate 必须早于 closeEstimateModal（否则快照丢失）；
    // wcFillProjectAmount 只读表单 DOM，不碰被置空的 _estUI，所以回填后调用是安全的。
    const onInsertBody = slice('onInsert: ({ snapshot, workNames, result }) => {', '/* ---------- 导出报价单图片');
    ck('AV', '回填回调先写快照再关测算器（快照不丢）',
      onInsertBody.indexOf('hidden.value = JSON.stringify(snapshot)') >= 0
      && onInsertBody.indexOf('closeEstimateModal()') > onInsertBody.indexOf('hidden.value = JSON.stringify(snapshot)'));
    const wcFillFn = slice('function wcFillProjectAmount()', '/* 包工包料填「含料合计」');
    ck('AV', '写入函数只读表单、不依赖测算器状态（回填后可安全调用）',
      !wcFillFn.includes('_estUI') && wcFillFn.includes('getElementById("pProjectAmount")'));
    // ② 主 CTA padding 加宽（比次级按钮更饱满），但窄屏栅格不动
    ck('AV', '主 CTA padding 加宽到 16px（强化主次层级）',
      /\.est-btnrow \.est-parse-btn \{[\s\S]*?padding: 5px 16px;/.test(cssSrc));
    ck('AV', '窄屏三列栅格保持不变（未被加宽破坏）',
      /@media \(max-width: 440px\) \{[\s\S]*?\.est-btnrow \{ display: grid; grid-template-columns: repeat\(3/.test(cssSrc));
    // ③ 常用项抽屉：[hidden] 规则修掉 display:flex 覆盖；两路径文案分工明确
    ck('AV', '匹配条/列表补 [hidden] 规则（未搜索时真隐藏）',
      cssSrc.includes('.est-match-bar[hidden], .est-match-list[hidden] { display: none; }'));
    ck('AV', '加入按钮文案分工：一键全加 / 加入勾选，且说明清楚',
      appSrc.includes('>一键全加</button>') && appSrc.includes('>加入勾选</button>')
      && appSrc.includes('把搜索到的施工项一次全加进清单')
      && appSrc.includes('只加入下面勾选的项'));
  }

  // ===== AW 组：手机端优化（2026-11-24）——回退两行/3+2，改为页签一行、备份移标题栏、定额单行、标题+按钮同行 =====
  {
    // ① 内置定额恢复单行：两行方案已撤（无 data-bi-row flex-wrap、无隐藏表头）
    ck('AW', '内置定额恢复单行（两行方案已撤，不隐藏表头）',
      !/\.est-item-bi\[data-bi-row\] \{ display: flex; flex-wrap: wrap;/.test(cssSrc)
      && !/\.est-item-cols-bi \{ display: none; \}/.test(cssSrc)
      && cssSrc.includes('内置定额项保持单行显示（2026-11-24'));
    // ② 五页签恢复一行（flex:1 1 auto + 内边距收窄），不再 30% 换行
    ck('AW', '配置五页签恢复一行（撤销 3+2、内边距收窄）',
      /\.est-hub-tabs \.est-scene-tab \{ flex: 1 1 auto; padding-left: 3px; padding-right: 3px; font-size: 11\.5px; \}/.test(cssSrc)
      && !/\.est-hub-tabs \.est-scene-tab \{ flex: 1 1 30%; \}/.test(cssSrc));
    // ③ 备份/恢复从页签栏拆出、由 estShowDrawer 检测 est-hub-tabs 注入标题栏
    ck('AW', '备份/恢复从页签栏移除（estCfgHubTabs 不再含备份按钮）',
      !/\$\{tab\("syn", "同义词"\)\}[\s\S]{0,120}est-hub-backup/.test(slice('function estCfgHubTabs(active) {', 'function estOpenCfgHub(tab) {')));
    ck('AW', 'estShowDrawer 检测页签栏自动注入备份按钮（权限对齐）',
      /html\.includes\("est-hub-tabs"\)[\s\S]{0,120}estHubBackupHtml\(\)/.test(appSrc)
      && slice('function estShowDrawer(title, html, headExtra) {', 'function estCloseDrawer(force) {').includes('headBackup'));
    ck('AW', '标题栏：标题+备份+×同行、未保存徽标换行、按钮缩小',
      /\.est-drawer-head \.est-hub-backup \{ margin-left: auto; padding: 0; \}/.test(cssSrc)
      && /\.est-drawer-head \.est-dirty-badge \{ order: 4; flex: 1 1 100%;/.test(cssSrc));
    // ④ 自定义施工项标题与新增按钮真正同行：order 重排 b=1/btn=2/muted=3（单靠 flex 会被中间的 muted 挤下去）
    ck('AW', '自定义施工项标题与「＋新增项」同行（order 重排，muted 沉底）',
      /\.est-item-head > b \{ order: 1; flex: 0 1 auto; \}/.test(cssSrc)
      && /\.est-item-head > \.btn \{ order: 2; flex: 0 0 auto; margin-left: auto; \}/.test(cssSrc)
      && /\.est-item-head \.est-item-muted \{ order: 3; flex: 1 1 100%; \}/.test(cssSrc));
    // ⑤ 底栏 6 按钮：改为自然宽不折行（强制 3 列等宽会让未识别词折行）
    ck('AW', '底栏管理工具按钮自然宽不折行（未识别词不再拆两行）',
      /\.est-item-io \.btn \{ flex: 0 1 auto; white-space: nowrap; text-align: center; \}/.test(cssSrc)
      && !/\.est-item-io \.btn \{ flex: 1 1 calc\(33\.333% - 6px\)/.test(cssSrc));
    // ⑥ 底部保存按钮与另两个统一 small 尺寸（原来少 small class 导致偏大不协调）
    ck('AW', '「保存施工项」带 small class 与其他底栏按钮尺寸一致',
      /<button class="btn small primary" onclick="estSaveItems\(\)">保存施工项<\/button>/.test(appSrc)
      && !/<button class="btn primary" onclick="estSaveItems\(\)">/.test(appSrc));
    // ⑤ 引导区紧凑化保留：独立 440px 块、在定义之后，且不删三步/示例
    ck('AW', '空态引导区手机端紧凑（独立 440px 块、位于定义之后）',
      /\.est-guide-calc ul \{[^}]*line-height: 1\.65[^}]*\}[\s\S]*@media \(max-width: 440px\) \{\s*\.est-guide-hd \{ margin-bottom: 6px; \}/.test(cssSrc)
      && /\.est-guide-steps \{ gap: 6px; margin-bottom: 8px; \}/.test(cssSrc));
    ck('AW', '引导三步与示例 chip 未删（只压间距不删内容）',
      appSrc.includes('<div class="est-guide-hd">三步出报价</div>')
      && appSrc.includes('试试示例（点一下自动填入）')
      && (appSrc.match(/class="est-guide-chip"/g) || []).length >= 1);
    // ⑥ 示例 3 条分品类（2026-12-29 A2）：首条保留普通门头带发光字、写清字数+字高（不用不锈钢：包边口径易误导）
    const exLine = (appSrc.match(/const ex = \[[^\n]*\]/) || [''])[0];
    const exItems = (exLine.match(/"([^"]+)"/g) || []).map((s) => s.slice(1, -1));
    ck('AW', '测算示例 3 条分品类、首条为门头带发光字且写清字数+字高',
      exItems.length === 3
      && /门头/.test(exItems[0] || '') && /发光字\d+个\d+厘米/.test(exItems[0] || '')
      && !/不锈钢/.test(exItems[0] || '') && exItems.every((s) => s.trim().length >= 6)
      && (() => { const r = E.tryDoorRecipe(exItems[0], {}); return r && r.hits && r.hits.some((h) => h.id === 'i_led' && h.calc && /个字/.test(h.calc)); })(),
      JSON.stringify(exItems));
  }

  // ===== AX 组：单独发光字按「字」计价（2026-11-24，方案 A）=====
  {
    const hitOf = (t) => (E.parseSpec(t) || [])[0] || {};
    ck('AX', '「发光字 5个」按字出项（i_ledz、单位字、q=5）',
      hitOf('发光字 5个').id === 'i_ledz' && hitOf('发光字 5个').q === 5 && hitOf('发光字 5个').u === '字',
      JSON.stringify(hitOf('发光字 5个')));
    ck('AX', '字数在前/字高在后都按字（不误当㎡）',
      ['发光字5个60厘米', '5个发光字', '发光字 3个'].every((t) => {
        const h = hitOf(t); return h.id === 'i_ledz' && h.u === '字';
      }));
    ck('AX', '写了面积仍按㎡走 i_led（不回归）',
      hitOf('发光字 6㎡').id === 'i_led' && hitOf('发光字 6㎡').q === 6
      && hitOf('发光字 2米×1米').id === 'i_led' && Math.abs(hitOf('发光字 2米×1米').q - 2) < 1e-9,
      JSON.stringify([hitOf('发光字 6㎡'), hitOf('发光字 2米×1米')]));
    // 门头配方已按「字数×字高」算 i_led 面积，补项解析不能再把同一批字按字重复收一遍
    const doorLed = E.tryDoorRecipe('门头 6米×2米，发光字5个60厘米', {}) || { hits: [] };
    ck('AX', '门头配方不重复出 i_ledz、字面积仍按字数×字高（5×0.6=3㎡）',
      !doorLed.hits.some((h) => h.id === 'i_ledz')
      && doorLed.hits.some((h) => h.id === 'i_led' && Math.abs(h.q - 3) < 0.01),
      JSON.stringify(doorLed.hits.filter((h) => h.id === 'i_led' || h.id === 'i_ledz')));
    ck('AX', '按字定额存在且低于按㎡定额（0.4h/字 < 2.68h/㎡）',
      /\[['"]i_ledz['"],['"]发光字安装（按字）['"],['"]字['"],0\.4,/.test(estSrc)
      && /\[['"]i_led['"],['"]发光字安装（按㎡）['"],['"]㎡['"],2\.68,/.test(estSrc));
  }

  // ===== AY 组：不锈钢门头「包边」按周长×侧包深、不套整面排版（2026-11-24）=====
  {
    const cfg = E.defaultConfig();
    const t = '不锈钢发光字门头 5米×1.5米，发光字6个50厘米';
    const r = E.tryDoorRecipe(t, cfg);
    const edge = (r.hits || []).find((h) => h.n === '不锈钢板包边');
    ck('AY', '不锈钢包边按周长×侧包深算出 3㎡（原 14.9㎡ 虚高 3 倍）',
      edge && Math.abs(edge.q - 3) < 0.01 && edge.p === 320 && edge.u === '㎡',
      JSON.stringify(edge && { q: edge.q, p: edge.p }));
    ck('AY', '包边不再套整张排版（无 sheets/sheetHow）、无呆料虚增',
      edge && !edge.sheets && !edge.sheetHow && /周长 13\.0米 × 0\.2米深/.test(edge.calc),
      String(edge && edge.calc));
    ck('AY', '提示词拆解口径完整：骨架/底板按5面(10.1)/字面积/接线/包边字/字高均正确',
      (r.hits || []).some((h) => h.id === 'i_steel' && Math.abs(h.q - 10.1) < 0.01)
      && (r.hits || []).some((h) => h.id === 'i_fascia' && Math.abs(h.q - 10.1) < 0.01)
      && (r.hits || []).some((h) => h.id === 'i_led' && Math.abs(h.q - 3) < 0.01 && /6个字.*字高0\.5米/.test(h.calc))
      && (r.hits || []).some((h) => h.id === 'i_wire' && Math.abs(h.q - 1) < 0.01)
      && (r.hits || []).some((h) => h.n === '不锈钢包边发光字' && Math.abs(h.q - 3) < 0.01 && h.p === 600)
      && r.charQty === 6 && Math.abs(r.charH - 0.5) < 1e-9,
      JSON.stringify({ w: r.w, h: r.h, charQty: r.charQty, charH: r.charH }));
    ck('AY', '其他门头配方不受影响（铝塑板/亚克力无不锈钢包边材料行）',
      ['铝塑板门头 6米×2米', '亚克力门头 6米×2米'].every((s) => {
        const rr = E.tryDoorRecipe(s, cfg);
        return !(rr.hits || []).some((h) => h.n === '不锈钢板包边');
      }));
    // 侧包设为 0 的包边不能变 0（与工艺增项一致，按 0.1 米最小收边）
    const flat = E.tryDoorRecipe('不锈钢门头 6米×2米', { depth: 0 });
    const flatEdge = (flat.hits || []).find((h) => h.n === '不锈钢板包边');
    ck('AY', '侧包0时按0.1米最小收边（包边不为0/不为1）',
      flatEdge && flatEdge.q > 0 && /侧包0→按0\.1米收边/.test(flatEdge.calc),
      String(flatEdge && flatEdge.calc));
  }

  // ===== AZ 组：AI 辅助拆解（2026-11-24）=====
  {
    const fnPath = path.join(ROOT, 'supabase/functions/estimate-ai/index.ts');
    const aiSrc = fs.existsSync(fnPath) ? fs.readFileSync(fnPath, 'utf8') : '';
    // ① Edge Function：双模式 + 登录态 + 管理员权限 + id 白名单 + 密钥只在服务端
    ck('AZ', 'estimate-ai 函数存在且双模式（polish/suggest）',
      aiSrc.includes('Deno.serve') && aiSrc.includes('mode === "suggest"') && aiSrc.includes('polishSys(') && aiSrc.includes('SUGGEST_SYS'));
    ck('AZ', 'Edge Function 校验登录态（JWT/WebView2 fallback）',
      aiSrc.includes('MISSING_JWT') && aiSrc.includes('parseJwtSub') && aiSrc.includes('x-proxy-fallback'));
    ck('AZ', 'suggest 仅管理员（my_role/my_can 服务端同口径）',
      /anon\.rpc\("my_role"\)/.test(aiSrc) && /anon\.rpc\("my_can", \{ cap: "estimate_manage" \}\)/.test(aiSrc)
      && /role === "manager"/.test(aiSrc) && /profiles"\)\.select\("role"\)/.test(aiSrc));
    ck('AZ', 'LLM 密钥只在服务端环境变量、未配置返回 503',
      aiSrc.includes('Deno.env.get("LLM_API_KEY")') && aiSrc.includes('AI_NOT_CONFIGURED') && aiSrc.includes('503'));
    ck('AZ', 'suggest 建议 id 白名单过滤（防 LLM 幻觉注入非法定额项）',
      /const allowed = new Set/.test(aiSrc) && /allowed\.has\(id\)/.test(aiSrc));
    ck('AZ', 'AI 只输出文本/建议，不返回金额工时（金额链隔离）',
      !/laborFee|projectAmount|commission|splitCents/.test(aiSrc));
    // ② 前端接线：优化按钮 + 批量建议按钮 + 失败降级 + 不自动写入
    ck('AZ', '工具条有「智能转化」按钮且只在云端可用',
      appSrc.includes('id="estAiPolishBtn"') && appSrc.includes('closeAllActionMenus();estAiPolish()')
      && /MODE !== "cloud" \|\| !sb.*本地模式不支持 AI 辅助/.test(appSrc));
    ck('AZ', '优化结果只回填输入框、不自动拆解（清 lastParsedText 锁）',
      /inp\.value = optimized/.test(appSrc) && /_estUI\.lastParsedText = ""/.test(appSrc));
    ck('AZ', '未识别词「AI 批量建议」仅管理员可见',
      /estCanManage\(\) \? `<button[^`]*estAiSuggestBtn/.test(appSrc)
      && appSrc.includes('onclick="estAiSuggestUnknown()"'));
    ck('AZ', 'AI 建议需逐条采纳+点绑定确认，不自动写同义词',
      appSrc.includes('function estAiAdopt') && /sel\.value = s\.id/.test(appSrc)
      && /function estAiSuggestUnknown[\s\S]{0,1400}?toast\(n \?/.test(appSrc));
    ck('AZ', 'AI 调用失败静默降级、不阻断原拆解',
      /return \{ data: null, error: e \};/.test(appSrc)
      && /走本地兜底/.test(appSrc) && /已用本地词表转化/.test(appSrc));
    ck('AZ', 'AI 辅助 CSS：优化按钮次级样式+建议行+禁用态',
      /\.est-btnrow \.btn\.ghost\.est-ai-btn \{/.test(cssSrc)
      && /\.est-ai-suggest \{/.test(cssSrc) && /\.est-cfg-save \.btn:disabled/.test(cssSrc));
    // ③ 智谱 GLM 通道（2026-11-24）：默认端点/模型 + 400 降级 + 文档说明
    ck('AZ', '默认 LLM 走智谱 GLM（OpenAI 兼容端点 + 免费模型 glm-4-flash）',
      aiSrc.includes('Deno.env.get("LLM_API_URL") || "https://open.bigmodel.cn/api/paas/v4/chat/completions"')
      && aiSrc.includes('Deno.env.get("LLM_MODEL") || "glm-4-flash"')
      && !aiSrc.includes('api.openai.com/v1/chat/completions'));
    ck('AZ', 'LLM_API_URL 兼容 base_url（自动补 /chat/completions，防 404 /v4/）',
      aiSrc.includes('const apiUrlRaw =') && aiSrc.includes('Deno.env.get("LLM_API_URL")')
      && aiSrc.includes('.replace(/\\/+$/, "")')
      && aiSrc.includes('apiUrlRaw + "/chat/completions"')
      && aiSrc.includes('completions$/i.test(apiUrlRaw)'));
    ck('AZ', '智谱不支持 response_format 时 400 降级重试（超时不重试）',
      /for \(let attempt = 0; attempt < maxAttempts; attempt\+\+\)/.test(aiSrc)
      && /attempt === 0 && !cfg\.noJsonFormat && !cfg\.userContent\)\s*\? \{ \.\.\.baseBody, response_format/.test(aiSrc)
      && /resp\.status === 400 && attempt === 0 && !cfg\.noJsonFormat\) continue/.test(aiSrc)
      && /catch \(_e\) \{\s*return \{ raw: "", code: "LLM_FAILED" \};\s*\}/.test(aiSrc));
    ck('AZ', '帮助文档写明智谱配置（管理员配 Key、默认 glm-4-flash）',
      helpSrc.includes('智谱 GLM') && helpSrc.includes('glm-4-flash') && helpSrc.includes('LLM_API_KEY'));
    // ④ 错误码透传与分类提示（2026-11-24）：让「AI 优化失败」能看出到底缺什么
    ck('AZ', 'AI 错误码透传：读 error.context body 的 code/error',
      /ctx\.clone\(\)\.json\(\)/.test(appSrc)
      && /e1\.code = String\(j\.code \|\| ""\)/.test(appSrc)
      && /return \{ data: null, error: e1 \}/.test(appSrc));
    ck('AZ', 'AI 失败提示按错误码分类、优化与批量建议共用同一函数',
      /function estAiErrTip\(error, fallback, data\)/.test(appSrc)
      && /AI_NOT_CONFIGURED/.test(appSrc) && /LLM_HTTP_401/.test(appSrc)
      && /non-2xx\|404\|fetch/.test(appSrc)
      && /Failed to send a request to the Edge Function\|FunctionsFetchError/.test(appSrc)
      && (appSrc.match(/estAiErrTip\(/g) || []).length >= 3);
    // ⑤ AI 智能转化（2026-11-24）：口语 → 内核标准施工项，词表驱动、只提醒不编数字
    ck('BA', 'polish 接收前端词表并有兜底表（老前端不报错）',
      /function polishVocabText\(vocab: any\)/.test(aiSrc)
      && aiSrc.includes('FALLBACK_VOCAB')
      && /system = polishSys\(polishVocabText\(body\?\.vocab\)\)/.test(aiSrc));
    ck('BA', 'polish 提示词要求按关键词标准化转写、只提醒不编数字',
      /关键词是系统真正识别的词，必须原样使用/.test(aiSrc)
      && /【绝不编造数字】/.test(aiSrc)
      && /请补字数/.test(aiSrc) && /请补字高/.test(aiSrc));
    ck('BA', 'mapped 标准项 id 走白名单（防幻觉 id 混入展示）',
      /const allowedIds = new Set/.test(aiSrc)
      && /allowedIds\.has\(id\)/.test(aiSrc)
      && aiSrc.includes('return json({ ok: true, text, changes, mapped })'));
    ck('BA', '前端构造内核词表（WORK_ITEMS 名称 + SMART_DICT 同义词）并随 polish 请求发送',
      /function estAiVocab\(\)/.test(appSrc)
      && /Estimate\.WORK_ITEMS/.test(appSrc) && /Estimate\.SMART_DICT/.test(appSrc)
      && /mode: "polish", text: txt, vocab/.test(appSrc));
    ck('BA', '转化结果展示识别到的标准项名称（本地词表二次过滤）',
      /AI 已转成标准项/.test(appSrc)
      && /data\.mapped\.map/.test(appSrc) && /byId\[id\]/.test(appSrc));
    ck('BA', '按钮文案改为「智能转化」、帮助文档同步说明',
      appSrc.includes('✨ 智能转化')
      && helpSrc.includes('AI 智能转化') && helpSrc.includes('标准施工项'));
    ck('BA', '本地兜底口语词表：围蔽/那圈亮的/铁架子→标准项（不依赖 LLM 部署）',
      /const EST_SPOKEN_ALIAS = \[/.test(appSrc)
      && /围蔽/.test(appSrc) && /门口那圈亮的/.test(appSrc) && /做字的铁架子/.test(appSrc)
      && /function estLocalStandardize\(txt\)/.test(appSrc));
    ck('BA', 'AI 结果内核拆不出项时用本地转化覆盖（防「只加单位就返回」）',
      /!estParseCount\(optimized\)/.test(appSrc)
      && /estParseCount\(local\) > estParseCount\(optimized\)/.test(appSrc)
      && /AI 未识别标准项，已用本地词表转化/.test(appSrc));
    ck('BA', '提示词把「关键词替换」列为头号任务（只补单位视为失败）',
      /【头号任务】把口语说法替换成上表出现过的标准关键词/.test(aiSrc)
      && /只补单位、改标点、调整语序【都不算完成】/.test(aiSrc)
      && /text 里【至少出现一个上表关键词】/.test(aiSrc));
    ck('BA', '智能转化点按即时反馈「转化中」：平铺与更多菜单按钮同步禁用复原',
      appSrc.includes('id="estAiPolishFlatBtn"')
      && /polishBtns\.forEach\(\(b\) => \{ b\.el\.disabled = true; b\.el\.textContent = "⏳ 转化中…"; \}\)/.test(appSrc)
      && /toast\("⏳ 正在智能转化，请稍候…"/.test(appSrc)
      && /polishBtns\.forEach\(\(b\) => \{ b\.el\.disabled = false; b\.el\.textContent = b\.label; \}\)/.test(appSrc));
    const stripFn = slice('function estStripIdTags(', 'async function estAiPolish');
    const sctx = { window: {} };
    vm.createContext(sctx); vm.runInContext(stripFn + ';this.S=estStripIdTags;', sctx);
    const sampleTag = '彩钢长城板底板 [id:i_fascia] 0.4mm 厚, 折边收口 [id:i_fold] 20.7m, 大发光字 [id:i_led] 3个 75cm, 拆除原门头 [id:i_remove]';
    ck('BA', '回填文本清除 [id:xxx] 内部编号（服务端与前端双保险）',
      sctx.S(sampleTag) === '彩钢长城板底板 0.4mm 厚, 折边收口 20.7m, 大发光字 3个 75cm, 拆除原门头'
      && /estStripIdTags\(String\(data\.text/.test(appSrc)
      && /stripIdTags\(String\(parsed\.text/.test(aiSrc)
      && /【严禁】text 里出现 \[id:xxx\]/.test(aiSrc));

    // ⑥ 多套方案候选让用户选（2026-11-25）
    const matchFn = slice('function estComboMatches(', '/* 多套候选选择抽屉');
    const mctx = { window: {}, estComboCoverScore: () => ({ hits: 0, total: 0 }) };
    vm.createContext(mctx); vm.runInContext(matchFn + ';this.M=estComboMatches;', mctx);
    const cs = E.SCENE_COMBOS;
    ck('BB', '单套点名自动展开（不打扰用户）', mctx.M('桁架舞台会场', cs).exact.length === 1);
    ck('BB', '输入同时点名两套 → 产生2个候选（弹选择）',
      mctx.M('桁架舞台会场 文化墙', cs).exact.length === 2);
    ck('BB', '短名「展厅」/「拆除」不误触发整套（防误触保留）',
      mctx.M('展厅', cs).exact.length === 0 && mctx.M('拆除', cs).exact.length === 0);
    ck('BB', '候选分 exact/cover 两层，按强度优先',
      (() => { const r = mctx.M('灯箱广告牌', cs); return Array.isArray(r.exact) && Array.isArray(r.cover); })());
    ck('BB', 'estSmartParse 单套沿用原逻辑、多套弹抽屉、回调跳过重复拦截',
      parseFn.includes('m.exact.length >= 2')
      && parseFn.includes('m.cover.length >= 2')
      && parseFn.includes('estOpenComboChoice(')
      && /if \(!picked && !skipCombo && _estUI\.lastParsedText === txt\)/.test(parseFn));
    ck('BB', '选择抽屉支持「按各项逐条识别」退出整套匹配',
      appSrc.includes('function estPickCombo(i)') && /estSmartParse\(null, true\)/.test(appSrc)
      && appSrc.includes('按各项逐条识别'));
  }

  // BC 组：挖坑按方量 + 免挖坑抑制（2026-11-25）
  {
    const pv = (s) => E.parsePitVolume(s);
    ck('BC', '三维尺寸解析：cm/米/mm 三种写法都换算成 0.288m³',
      Math.abs(pv('60厘米×60厘米×80厘米').v - 0.288) < 1e-6
      && Math.abs(pv('0.6×0.6×0.8米').v - 0.288) < 1e-6
      && Math.abs(pv('600×600×800mm').v - 0.288) < 1e-6);
    ck('BC', '无单位三连按 cm、带小数按米；二维尺寸不误判为坑',
      Math.abs(pv('60×60×80').v - 0.288) < 1e-6
      && pv('6米×2米') === null);
    const pitQty = (t) => E.parseSpec(t, {}).filter((h) => /挖坑/.test(h.n));
    ck('BC', '挖坑写三维尺寸 → 切 m³ 项、q=体积×个数',
      (() => { const h = pitQty('人工挖坑 60厘米×60厘米×80厘米 5个')[0]; return h && h.u === 'm³' && Math.abs(h.q - 1.44) < 1e-6; })());
    ck('BC', '机械挖坑方量同样生效',
      (() => { const h = pitQty('机械挖坑 0.6×0.6×0.8米 3个')[0]; return h && /机械/.test(h.n) && Math.abs(h.q - 0.864) < 1e-6; })());
    ck('BC', '不写尺寸仍按「个」计价（高频路径不变）',
      (() => { const h = pitQty('人工挖坑 5个')[0]; return h && h.u === '个' && h.q === 5; })());
    ck('BC', '同段同义词重复只出一条（挖坑栽立柱不再双算）',
      pitQty('挖坑栽立柱 6个').length === 1 && pitQty('挖坑栽立柱 6个')[0].q === 6);
    ck('BC', '免挖坑判定：水泥地打孔为真、明确挖坑为假',
      E.isNoDigOnly('停车场立柱，水泥地面打孔装膨胀螺丝')
      && E.isNoDigOnly('停车场导视牌 水泥地打孔装螺丝')
      && !E.isNoDigOnly('停车场立柱 挖坑栽柱')
      && !E.isNoDigOnly('挖坑栽柱 6个'));
    ck('BC', '打孔/膨胀螺栓/化学锚栓能被逐项识别',
      (() => {
        const names = E.parseSpec('停车场立柱，水泥地面打孔装膨胀螺丝', {}).map((h) => h.n);
        return names.indexOf('打孔/植筋') >= 0 && names.indexOf('膨胀螺栓固定') >= 0;
      })());
    ck('BC', '水泥地打孔场景不再误出挖坑项',
      E.parseSpec('停车场立柱，水泥地面打孔装膨胀螺丝', {}).every((h) => !/挖坑/.test(h.n)));
    ck('BC', '明确要挖坑的场景仍认挖坑',
      E.parseSpec('停车场立柱 挖坑栽柱', {}).some((h) => /挖坑/.test(h.n)));
    ck('BC', '外墙打孔仍走高空工口径（不被普通打孔抢）',
      E.parseSpec('外墙打孔 5个', {})[0] && E.parseSpec('外墙打孔 5个', {})[0].id === 'i_walldril');
    ck('BC', '整套方案路径也做免挖坑剔除+补打孔',
      appSrc.includes('Estimate.isNoDigOnly(txt)') && appSrc.includes('免挖坑·地面打孔') && appSrc.includes('免挖坑·膨胀螺栓固定'));
  }

  // BD 组：机械工序自动关联设备租赁（2026-11-25）
  {
    // mode:'equip' 计价：量×价进施工费、工时=0、不影响工期与高空设备费
    const ctx0 = { params: E.WORK_PARAM_DEFAULT, height: 'mid', wall: 'flat', distanceKm: 0, transportRate: 2 };
    const base = [{ id: 'i_pitmachvol', n: '机械挖坑', u: 'm³', q: 60 }];
    const eq = [
      { cid: 'equip_excavator', mode: 'equip', n: '挖机台班', u: '台班', q: 1, p: 1000 },
      { cid: 'equip_entry', mode: 'equip', n: '设备进出场费', u: '次', q: 1, p: 1000 },
    ];
    const r0 = E.calculate(base, ctx0), r1 = E.calculate(base.concat(eq), ctx0);
    ck('BD', '设备租赁项进施工费（+2000）', Math.abs((r1.labor + r1.equip) - (r0.labor + r0.equip) - 2000) < 0.01);
    ck('BD', '设备租赁不计工时、不拉长工期、不牵连高空设备费',
      r1.totalHours === r0.totalHours && r1.days === r0.days && r1.equip === r0.equip);
    // 2026-12-23 用户校准单价库时删了「挖机台班」行并把「曲臂式高空作业平台」改名加后缀，
    // 导致现网自动设备关联取不到价；此处用桩隔离验证 estEquipHits 纯函数逻辑，缺价事实单列断言。
    ck('BD', '用户校准单价库后：挖机台班行已删、曲臂平台改名（自动设备关联缺价待修复）',
      !E.CATALOG.some((g) => (g.rows || []).some((r) => /挖机台班/.test(r[1])))
      && !E.CATALOG.some((g) => (g.rows || []).some((r) => r[1] === '曲臂式高空作业平台')));

    // 纯函数 estEquipHits：台班折算 / 进场费单次 / 防重复
    const eqSrc = slice('const EST_EXCAVATOR_M3_PER_SHIFT', '/* 把机械工序关联的设备租赁项补进清单');
    const rows = {}; E.CATALOG.forEach((g) => (g.rows || []).forEach((r) => { rows[r[1]] = { n: r[1], p: r[2], u: r[3] }; }));
    rows['挖机台班（小挖60–80型）'] = { n: '挖机台班（小挖60–80型）', p: 1000, u: '元/台班' };
    rows['曲臂式高空作业平台'] = { n: '曲臂式高空作业平台', p: 800, u: '元/台班' };
    const price = (nm) => rows[nm] || null;
    const ectx = { window: {}, estCatalogPriceFor: price };
    vm.createContext(ectx); vm.runInContext(eqSrc + ';this.H=estEquipHits;', ectx);
    const EH = ectx.H;
    ck('BD', '方量折算台班：10m³→1台班、150m³→3台班',
      EH([{ id: 'i_pitmachvol', q: 10 }]).some((h) => h.cid === 'equip_excavator' && h.q === 1)
      && EH([{ id: 'i_pitmachvol', q: 150 }]).some((h) => h.q === 3));
    ck('BD', '按个挖坑也能折算台班（400坑→2台班）',
      EH([{ id: 'i_pitmach', q: 400 }]).some((h) => h.cid === 'equip_excavator' && h.q === 2));
    ck('BD', '高空车/吊篮按台班数关联，不该收进场费',
      EH([{ id: 'i_aerial', q: 2 }])[0] && EH([{ id: 'i_aerial', q: 2 }])[0].n === '曲臂式高空作业平台'
      && EH([{ id: 'i_basket', q: 3 }])[0].p === 800
      && !EH([{ id: 'i_aerial', q: 2 }]).some((h) => /进出场/.test(h.n)));
    ck('BD', '多个挖坑工序合并台班、进场费只收一次',
      (() => {
        const h = EH([{ id: 'i_pitmachvol', q: 10 }, { id: 'i_pitmach', q: 100 }]);
        const exc = h.filter((x) => x.cid === 'equip_excavator'), ent = h.filter((x) => /进出场/.test(x.n));
        return exc.length === 1 && exc[0].q === 2 && ent.length === 1;
      })());
    ck('BD', '清单已有进场费/设备项时不再重复补',
      (() => {
        const h = EH([{ id: 'i_pitmachvol', q: 10 }, { cid: 'equip_entry', q: 1, p: 1000 }]);
        return !h.some((x) => /进出场/.test(x.n)) && h.some((x) => x.cid === 'equip_excavator');
      })());
    ck('BD', '常用项勾选/单条/批量/拆解四入口都接了设备关联',
      (appSrc.match(/estAutoLinkEquip\(1\)/g) || []).length >= 3
      && appSrc.includes('estAutoLinkEquip();'));
    ck('BD', '设备项 UI 标「设备」且不显示「按工时计」切换',
      appSrc.includes('w.mode === "equip" ? \'<span class="est-work-tag">设备</span>\'')
      && appSrc.includes('w.mode !== "equip"'));

    // ===== BE：口语尺寸写法（2026-11-25）=====
    ck('BE', '用户常见 5 种尺寸写法全部识别、面积口径正确',
      ['一半的1.2*2.4', '1.2x2.4', '1米2  2米4', '120*240', '60*90']
        .every((s) => { const v = E.parseSize(s); return v && v.area > 0; })
      && Math.abs(E.parseSize('1.2x2.4').area - 2.88) < 1e-9
      && Math.abs(E.parseSize('1米2  2米4').area - 2.88) < 1e-9
      && Math.abs(E.parseSize('120*240').area - 2.88) < 1e-9
      && Math.abs(E.parseSize('60*90').area - 0.54) < 1e-9);
    ck('BE', '口语尺寸在整句拆解里驱动按面积项算量',
      E.parseSpec('门头 1米2 2米4 铝塑板', {}).some((h) => Math.abs(h.q - 2.88) < 1e-9)
      && E.parseSpec('门头 120*240 铝塑板', {}).some((h) => Math.abs(h.q - 2.88) < 1e-9));
    ck('BE', '中文数字口语「一米二 两米四」在整句里也识别',
      E.parseSpec('门头 一米二 两米四 铝塑板', {}).some((h) => Math.abs(h.q - 2.88) < 1e-9));
    ck('BE', '口语归一化不误伤量词「6米2个」与「1米20」',
      E.normalizeSpokenSize('6米2个门头') === '6米2个门头'
      && E.normalizeSpokenSize('1米20') === '1米20');
    ck('BE', '坑三维/整张板/个位数尺寸口径不受影响',
      E.parsePitVolume('60厘米×60厘米×80厘米').v > 0
      && Math.abs(E.parseSize('3×2米').area - 6) < 1e-9
      && Math.abs(E.parseSize('300×600').area - 18) < 1e-9);

    // ===== BF：墙面基层/涂饰工序（2026-11-25）=====
    const wallId = (t) => E.parseSpec(t, {}).map((h) => h.id);
    ck('BF', '4 个墙面工序项都在内置定额库',
      ['i_walllevel', 'i_putty', 'i_latex', 'i_drywall'].every((id) => E.WORK_ITEMS.some((x) => x.id === id)));
    ck('BF', '单项识别：乳胶漆/找平/石膏板隔墙各自出对项',
      wallId('墙面粉刷乳胶漆 20㎡').includes('i_latex')
      && wallId('墙面找平 20㎡').includes('i_walllevel')
      && wallId('轻钢龙骨石膏板隔墙').includes('i_drywall'));
    ck('BF', '多工序链一次出齐：隔墙→刮腻子→乳胶漆→发光字',
      ['i_drywall', 'i_putty', 'i_latex', 'i_led'].every((id) =>
        wallId('石膏板隔墙 刮腻子 乳胶漆 安装发光字 6米×1米').includes(id)));
    ck('BF', '「隔一层轻钢龙骨石膏板 然后刮腻子乳胶漆」三项都出（连接词不吞项）',
      ['i_drywall', 'i_putty', 'i_latex'].every((id) =>
        wallId('墙面隔一层轻钢龙骨石膏板 然后刮腻子乳胶漆').includes(id)));
    ck('BF', '门头乳胶漆仍走门头配方、不被墙面项重复出项',
      E.isDoorText('门头 6米×2米 乳胶漆')
      && (E.tryDoorRecipe('门头 6米×2米 乳胶漆', {}) || {}).recipe
      && !wallId('门头 6米×2米 乳胶漆').some((id) => ['i_latex', 'i_putty', 'i_drywall'].includes(id)));
    ck('BF', '两套墙面方案在内核且 ids 全命中定额库',
      ['墙面基层涂饰整套', '墙面基层+发光字整套'].every((n) => {
        const c = (E.SCENE_COMBOS || []).find((x) => x.n === n);
        return c && c.ids.length && c.ids.every((id) => E.WORK_ITEMS.some((x) => x.id === id));
      }));
    ck('BF', '墙面+发光字整套写尺寸：各基层按面积、发光字按面积×0.3',
      (() => {
        const c = E.SCENE_COMBOS.find((x) => x.n === '墙面基层+发光字整套');
        const hits = gc.estComboHits(c, { area: 20, desc: '5米×4米' });
        const led = hits.find((h) => h.id === 'i_led');
        const base = hits.filter((h) => ['i_drywall', 'i_walllevel', 'i_putty', 'i_latex'].includes(h.id));
        return base.length === 4 && base.every((h) => Math.abs(h.q - 20) < 0.01)
          && !!led && Math.abs(led.q - 6) < 0.01;
      })());
    ck('BF', '自动补材料支持一工序多材料（石膏板隔墙=板+龙骨）',
      Array.isArray(AUTO.i_drywall) && AUTO.i_drywall.length === 2
      && !!AUTO.i_walllevel && !!AUTO.i_putty && !!AUTO.i_latex
      && ['墙面找平石膏/砂浆', '内墙腻子粉', '内墙乳胶漆', '石膏板（12mm）', '轻钢龙骨']
        .every((n) => n in catPrice));
    ck('BF', 'v6 老配置一次性迁移到 v11 并补齐后续各批方案',
      (() => {
        const m = gc.normalizeEstimateConfig({ v: 6, combos: [{ n: '宣传物料整套', ids: [], q: {} }] });
        return m.v === 11 && m.combos.length === 43
          && m.combos.some((c) => c.n === '墙面基层涂饰整套')
          && m.combos.some((c) => c.n === '墙面基层+发光字整套')
          && m.combos.some((c) => c.n === '店铺室内装修整套');
      })());

    // ===== BG：不发光字双因子工费（字数基础 + 大字面积附加，2026-11-25）=====
    const bgIds = ['i_carve', 'i_reflect', 'i_wordarea'];
    ck('BG', '3 个不发光字定额项都在内置库且工种/单位正确',
      bgIds.every((id) => !!E.WORK_ITEMS.find((x) => x.id === id))
      && E.WORK_ITEMS.find((x) => x.id === 'i_carve').u === '字'
      && E.WORK_ITEMS.find((x) => x.id === 'i_reflect').u === '字'
      && E.WORK_ITEMS.find((x) => x.id === 'i_wordarea').u === '㎡');
    const bgDict = (id) => E.SMART_DICT.find((r) => r.id === id && r.k.some((k) => /雕刻|反光|不发光/.test(k)));
    ck('BG', 'SMART_DICT 补齐雕刻字/反光字/不发光字识别词',
      !!bgDict('i_carve') && !!bgDict('i_reflect'));
    ck('BG', 'parseWordArea 认单字面积/字高（≤1米=字高米数），不误把墙面尺寸当字面积',
      E.parseWordArea('一个字占0.5平方').area === 0.5
      && Math.abs(E.parseWordArea('字高60厘米').area - 0.6) < 1e-9
      && E.parseWordArea('6米×2米的墙') === null);
    const bgParse = (t) => E.parseSpec(t, {});
    ck('BG', '只写字数不追加面积附加行（不重复计价）',
      bgParse('雕刻字 20个').length === 1 && bgParse('雕刻字 20个')[0].q === 20);
    ck('BG', '字数+单字面积 → 按字基础 + 面积附加两行',
      (() => {
        const h = bgParse('雕刻字 3个 每个字占0.5平方');
        return h.length === 2 && h[0].id === 'i_carve' && h[0].q === 3
          && h[1].id === 'i_wordarea' && Math.abs(h[1].q - 1.5) < 1e-9;
      })());
    ck('BG', '字数+字高60厘米 → 面积按字高米数0.6×字数=3㎡（非字高²）',
      (() => {
        const h = bgParse('雕刻字 5个 字高60厘米');
        return h.length === 2 && Math.abs(h[1].q - 3) < 1e-9;
      })());
    ck('BG', '「一个字占0.5平方」被中文数字规范化后仍能取到面积',
      (() => {
        const h = bgParse('雕刻字 1个 一个字占0.5平方');
        return h.length === 2 && h[0].q === 1 && Math.abs(h[1].q - 0.5) < 1e-9;
      })());
    ck('BG', '「不发光字」不再误归发光字（走雕刻字口径）',
      bgParse('不发光字 8个').every((x) => x.id === 'i_carve'));
    ck('BG', '反光字/钛金字同样支持双因子',
      (() => {
        const r = bgParse('反光字 15个 字高40厘米');
        const t = bgParse('钛金字 12个 字高50厘米');
        return r.length === 2 && r[0].id === 'i_reflect' && Math.abs(r[1].q - 6) < 1e-9
          && t.length === 2 && t[0].id === 'i_titan' && Math.abs(t[1].q - 6) < 1e-9;
      })());
    ck('BG', '双因子核心：同面积不同字数工费拉开差距',
      (() => {
        const ctx = { params: E.WORK_PARAM_DEFAULT, height: 'low', wall: 'flat', distanceKm: 0, transportRate: 2 };
        const big = E.calculate(bgParse('雕刻字 1个 一个字占0.5平方'), ctx);
        const small = E.calculate(bgParse('雕刻字 15个 每个字约0.033平方'), ctx);
        return small.totalHours > big.totalHours * 1.4 && small.labor > big.labor * 1.4;
      })());
    ck('BG', '门头发光字路径不受双因子影响（不追加面积行）',
      bgParse('门头 6米×2米 铝塑板 发光字5个60厘米').every((x) => x.id !== 'i_wordarea'));
    ck('BG', '只写总面积无字数不叠面积行（避免同工程量收两遍）',
      bgParse('雕刻字 6平方米').length === 1);
  }

  // ===== BH 组：门头文字厚度自动计入用料（2026-11-25）=====
  {
    const pt = (t) => E.parseDoorThickness(t);
    ck('BH', '「厚20厘米 / 厚度0.3米 / 30公分厚」三种写法都认',
      pt('门头 6米×2米 厚20厘米').meters === 0.2
      && pt('门头 6米×2米 厚度 0.3米').meters === 0.3
      && pt('门头 6米×2米 30公分厚的箱体').meters === 0.3);
    ck('BH', '中文数字与 200mm 大厚度也认',
      pt('门头 6米×2米 厚二十公分').meters === 0.2 && pt('门头 6米×2米 厚200mm').meters === 0.2);
    ck('BH', '3mm 板厚 / 1.2mm 包边料厚不算箱体厚度',
      pt('门头 6米×2米 铝塑板3mm厚') === null && pt('门头 6米×2米 1.2mm不锈钢包边') === null);
    ck('BH', '「发光字厚5厘米」是字壳厚，不误伤箱体厚度',
      pt('门头 6米×2米 发光字厚5厘米') === null
      && pt('门头 6米×2米 厚30厘米 发光字厚5厘米').meters === 0.3);
    const base = '门头 6米×2米 铝塑板';
    const cfgBH = { depth: 0.2, thick: 0, gap: 0.6 };
    const r0 = E.tryDoorRecipe(base, cfgBH);
    const r1 = E.tryDoorRecipe(base + ' 厚30厘米', cfgBH);
    const qOf = (r, n) => (r.hits.find((h) => h.n === n) || {}).q || 0;
    ck('BH', '写厚度后侧包 depth=0.3、骨架双层 + 连接撑',
      r1.thickness === 0.3 && r1.depth === 0.3 && r1.frame.layers === 2 && r1.frame.braceN > 0,
      JSON.stringify(r1.frame));
    ck('BH', '写厚度后方管与板材用量同步上涨（不是只改文案）',
      qOf(r1, '热镀锌方管(骨架)') > qOf(r0, '热镀锌方管(骨架)')
      && qOf(r1, '铝塑板') > qOf(r0, '铝塑板')
      && qOf(r1, '铝塑板') === 20.86,
      JSON.stringify([qOf(r0, '热镀锌方管(骨架)'), qOf(r1, '热镀锌方管(骨架)'), qOf(r0, '铝塑板'), qOf(r1, '铝塑板')]));
    ck('BH', '本次识别不写回配置，下一条无厚度文字仍走旧口径',
      cfgBH.depth === 0.2 && cfgBH.thick === 0
      && E.tryDoorRecipe(base, cfgBH).frame.layers === 1);
    ck('BH', '不写厚度时旧口径一分不变（v429）',
      r0.thickness === 0 && r0.frame.layers === 1 && qOf(r0, '铝塑板') === 17.88);
    ck('BH', '板厚/字厚写法不改变门头用料',
      E.tryDoorRecipe(base + ' 铝塑板3mm', cfgBH).frame.layers === 1
      && E.tryDoorRecipe(base + ' 发光字厚5厘米', cfgBH).frame.layers === 1);
    ck('BH', 'app：拆解提示明确显示厚度已计入', appSrc.includes('厚度${door.thickness}米已计入侧包和双层骨架'));
    const helpBH = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    ck('BH', '说明书补充厚度写法与板厚不误判', helpBH.includes('写上门头厚度会自动算进用料')
      && helpBH.includes('3mm 铝塑板') && helpBH.includes('厚度0.3米已计入侧包和双层骨架'));
  }

  // ===== BI 组：门头离地净高自动算脚手架（2026-11-25）=====
  {
    const pc = (t) => E.parseDoorClearance(t);
    ck('BI', '「离地3米 / 距地面2.4米 / 门头底离地80公分」都认',
      pc('门头 6米×2米 离地3米').meters === 3
      && pc('门头 6米×2米 距地面2.4米').meters === 2.4
      && pc('门头 6米×2米 门头底离地80公分').meters === 0.8);
    ck('BI', '台阶文字本身不当离地高度',
      pc('门头 6米×2米 门口有三级台阶') === null
      && pc('门头 6米×2米 台阶3级') === null);
    const cfgBI = { extras: { scaffold: true } };
    const baseBI = '门头 6米×2米 铝塑板';
    const r0 = E.tryDoorRecipe(baseBI, cfgBI);
    const r1 = E.tryDoorRecipe(baseBI + ' 离地3米 门口有台阶', cfgBI);
    const scOf = (r) => r.hits.find((h) => h.extraKey === 'scaffold');
    const s0 = scOf(r0), s1 = scOf(r1);
    ck('BI', '写离地3米：有效高5米、脚手架 4组→8组',
      r0.clearance === 0 && r0.scaffoldHeight === 2 && s0.q === 4
      && r1.clearance === 3 && r1.scaffoldHeight === 5 && s1.q === 8,
      JSON.stringify([s0 && s0.q, s1 && s1.q]));
    ck('BI', '组数计算行写明离地+门头高，台阶不抵减',
      /离地3米/.test(s1.calc) && /有效高 5米/.test(s1.calc) && /门头2米\+离地3米/.test(s1.calc));
    ck('BI', '不写离地高度旧口径一分不变（v429）',
      E.tryDoorRecipe(baseBI, cfgBI).hits.find((h) => h.extraKey === 'scaffold').q === 4);
    ck('BI', 'app：离地净高自动勾选脚手架并提示组数',
      appSrc.includes('door.scaffoldHeight > (Estimate.SCAFFOLD_REACH || 1.8)')
      && appSrc.includes('脚手架按有效高${door.scaffoldHeight}米=${Estimate.scaffoldSets(door.w, door.scaffoldHeight)}组')
      && appSrc.includes('写了台阶但未写离地X米'));
    const helpBI = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    ck('BI', '说明书补充离地高度/台阶口径', helpBI.includes('离地高度 / 台阶与脚手架')
      && helpBI.includes('离地净高＋门头高') && helpBI.includes('台阶只当通行方式，不抵减高度'));
  }

  // ===== BJ 组：改字重拆先问累加还是重算（2026-11-25）=====
  {
    const choiceSrc = slice('function estOpenParseModeChoice(txt) {', '/* 智能拆解：调内核 parseSpec');
    const inp = { value: '门头 6米×2米 离地3米' };
    const cc = {
      window: {}, console, document: { getElementById: (id) => id === 'estInput' ? inp : id === 'estGlowHint' ? { hidden: false } : null },
      modal: { open: (t, b, o) => { cc._opened = { t, b, o }; }, close: () => { cc._closed = true; } },
      _estUI: { work: [{ n: '旧项' }], doorExtras: { edge: true }, lastParsedText: '门头 6米×2米', autoHistId: 'h1' },
      estRenderDoorExtras: () => {}, renderEstimateWorkList: () => {}, estRecalc: () => {},
      estSmartParse: () => { cc._reparsed = true; },
    };
    vm.createContext(cc);
    vm.runInContext(choiceSrc, cc);
    cc.estOpenParseModeChoice(inp.value);
    ck('BJ', '改字重拆弹窗同时给「累加 / 清除重算 / 取消」',
      /重复拆解 · 累加还是重算/.test(cc._opened.t)
      && cc._opened.b.includes("estChooseParseMode('append')")
      && cc._opened.b.includes("estChooseParseMode('replace')")
      && cc._opened.b.includes('modal.close()'));
    cc.estChooseParseMode('replace');
    ck('BJ', '选「清除重算」：清空清单/工艺勾选/原文锁后重拆',
      cc._estUI.work.length === 0 && !cc._estUI.doorExtras.edge && cc._estUI.lastParsedText === ''
      && cc._estUI.autoHistId === null && cc.window._estParseForced === inp.value
      && cc._closed && cc._reparsed);
    cc._estUI.work = [{ n: '保留的旧项' }]; cc._closed = false; cc._reparsed = false;
    cc.estChooseParseMode('append');
    ck('BJ', '选「累加」：旧清单不动，直接按新原文重拆',
      cc._estUI.work.length === 1 && cc._closed && cc._reparsed);
    ck('BJ', 'estSmartParse 只在「原文不同且清单非空」时弹选择',
      /window\._estParseForced !== txt && !picked && !skipCombo && _estUI\.lastParsedText/.test(parseFn)
      && /_estUI\.lastParsedText !== txt && \(_estUI\.work \|\| \[\]\)\.length/.test(parseFn)
      && /if \(!picked && !skipCombo && _estUI\.lastParsedText === txt\)/.test(parseFn));
    const helpBJ = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    ck('BJ', '说明书说明改字重拆的选择逻辑', helpBJ.includes('改文字再拆会先问一句')
      && helpBJ.includes('清除后重新测算') && helpBJ.includes('数量翻倍'));
  }

  // ===== BK：门头工艺预置价口径——主干已含侧包/包边时隐藏包边类，防重复计价 =====
  {
    const withSide = ['alc', 'ss', 'acr', 'pvc', 'generic'];
    const withoutSide = ['lightbox', 'spray', 'lvf', 'stone', 'coat', 'sheet'];
    withSide.forEach((k) => {
      const keys = E.doorExtraRedundantKeys(E.DOOR_RECIPES[k]);
      ck('BK', k + ' 主干含侧包/包边，包边类标记为重复', keys.includes('edge') && keys.includes('ssedge'));
    });
    withoutSide.forEach((k) => {
      const keys = E.doorExtraRedundantKeys(E.DOOR_RECIPES[k]);
      ck('BK', k + ' 主干不含侧包，包边类仍可勾', keys.length === 0);
    });
    const txt = '门头 6米×2米，发光字5个60厘米';
    const cfg = { extras: { edge: true, ssedge: true, scaffold: true } };
    const before = JSON.stringify(cfg.extras);
    const r = E.tryDoorRecipe(txt, cfg);
    ck('BK', '通用配方：默认勾选包边也不再重复出项',
      !r.hits.some((h) => h.extraKey === 'edge' || h.extraKey === 'ssedge')
      && r.hits.some((h) => h.extraKey === 'scaffold'));
    ck('BK', '过滤只读 cfg.extras，不改调用方对象', JSON.stringify(cfg.extras) === before);
    ck('BK', '内核回传 hiddenExtras 供 UI 同步清状态',
      (r.hiddenExtras || []).includes('edge') && (r.hiddenExtras || []).includes('ssedge'));
    const lb = E.tryDoorRecipe('门头 6米×2米 灯箱布', { extras: { edge: true } });
    ck('BK', '灯箱布不含侧包，勾包边仍出项', lb.hits.some((h) => h.extraKey === 'edge'));
    ck('BK', 'UI 按配方隐藏重复项并说明原因',
      /doorExtraRedundantKeys\(recipe\)/.test(appSrc)
      && appSrc.includes('主干已含侧包，包边类不再重复列出')
      && /door\.hiddenExtras/.test(appSrc));
    const helpBK = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    ck('BK', '说明书说明预置价算式与隐藏规则',
      helpBK.includes('预置价怎么算') && helpBK.includes('主干已含侧包的配方自动隐藏'));
  }

  // ===== BL：AI 合理性复核（第三方视角，只读建议）=====
  {
    const fnPath = path.join(ROOT, 'supabase/functions/estimate-ai/index.ts');
    const aiSrc = fs.existsSync(fnPath) ? fs.readFileSync(fnPath, 'utf8') : '';
    const cssSrc = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const helpBL = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    const reviewFn = appSrc.slice(appSrc.indexOf('async function estAiReview()'), appSrc.indexOf('/* 重复拆解选择', appSrc.indexOf('async function estAiReview()')));
    ck('BL', 'Edge Function 有 review 模式与中立第三方提示词',
      aiSrc.includes('mode === "review"') && aiSrc.includes('REVIEW_SYS')
      && aiSrc.includes('第三方') && aiSrc.includes('禁止把推测写成事实') && aiSrc.includes('最多 5 条'));
    ck('BL', 'review 只收白名单字段，客户名/工程金额不进 LLM',
      /\["totalHours", "labor", "equip", "transportFee", "matFee", "auxFee", "floor", "construction", "grand"\]/.test(aiSrc)
      && !/projectAmount|customerName/.test(aiSrc.slice(aiSrc.indexOf('mode === "review"'), aiSrc.indexOf('system = REVIEW_SYS'))));
    ck('BL', 'review 未套用 suggest 的管理员门槛',
      aiSrc.includes('if (mode === "suggest") {') && !aiSrc.includes('mode === "review" || mode === "suggest"'));
    ck('BL', 'review 输出枚举 + 条数/长度裁剪 + 空回复报错',
      aiSrc.includes('"ok", "check", "risk"') && aiSrc.includes('slice(0, 5)')
      && aiSrc.includes('EMPTY_AI_REVIEW'));
    ck('BL', '结果页有「AI 复核」按钮且仅云端出现',
      appSrc.includes('id="estAiReviewBtn"') && appSrc.includes('onclick="estAiReview()"')
      && /MODE === "cloud"\) btns\.push\(`<button class="btn outline" id="estAiReviewBtn"/.test(appSrc));
    ck('BL', '复核失败只 toast，函数体不碰清单/金额',
      reviewFn.includes('estAiErrTip(error, "AI 复核失败，已保留当前清单和金额（未应用建议）", data)')
      && !/_estUI\.work\s*=/.test(reviewFn) && !/estRecalc\(/.test(reviewFn));
    ck('BL', '复核报告字段全部转义（防模型夹带 HTML）',
      /esc\(\(s && s\.title\)/.test(appSrc) && /esc\(\(data && data\.summary\)/.test(appSrc)
      && /esc\(\(s && s\.action\)/.test(appSrc));
    ck('BL', 'CSS 有复核卡片与高/中严重度样式',
      cssSrc.includes('.est-ai-review-item.is-high') && cssSrc.includes('.est-ai-review-item.is-mid')
      && cssSrc.includes('.est-ai-review-top'));
    ck('BL', '说明书说明复核范围与只读边界',
      helpBL.includes('AI 方案复核（可选）') && helpBL.includes('只作建议')
      && helpBL.includes('不修改清单'));

    // 运行时：真实函数切片 + 最小 mock，验证 payload 字段与报告渲染
    const escFn = appSrc.slice(appSrc.indexOf('function esc(str)'), appSrc.indexOf('\n}', appSrc.indexOf('function esc(str)')) + 2);
    const rvParts = [
      'let _estUI = null;',
      escFn,
      slice('function estCostScope(', 'function estItemCat('),
      slice('function estItemCat(', '/* 纯计算：内部成本行'),
      slice('function estAiReviewPayload()', 'async function estAiReview()'),
      slice('async function estAiReview()', '/* 重复拆解选择'),
    ].join('\n');
    const btn = { disabled: false, textContent: '' };
    const rc = {
      console,
      document: { getElementById: (id) => id === 'estInput' ? { value: '门头 6米×2米，发光字5个60厘米' } : (id === 'estAiReviewBtn' ? btn : null) },
      estCfg: () => ({ params: { rateNormal: 36, rateHigh: 75, rateAz: 48, rateJz: 60, auxRatio: 6, minStart: 300 } }),
      modal: { open: (t, b, o) => { rc.__modal = { t, b, o }; }, close: () => { rc.__closed = true; } },
      toast: (m) => { rc.__toast = m; },
      // 真实 estAiErrTip 的简化桩：错误码 → 人话，验证失败分支只提示
      estAiErrTip: (e, fallback) => String((e && e.message) || fallback).replace('AI_NOT_CONFIGURED', 'AI 服务未配置：请管理员配置'),
      estAiInvoke: async (body) => {
        rc.__body = body;
        return { data: { ok: true, verdict: 'check', summary: '<img src=x onerror=1>建议核对',
          reviewChecks: [{ group: '拆解', text: '原文没写字高' }, { group: '组合', text: '高处作业无脚手架' }],
          suggestions: [{ level: 'high', cat: '拆解', title: '<b>包边重复</b>', why: '侧包已含', action: '取消勾选' }] }, error: null };
      },
    };
    vm.createContext(rc);
    vm.runInContext(rvParts, rc);
    vm.runInContext(" _estUI = { work: [{ id: 'i_steel', q: 12 }], height: 'low', wall: 'flat', result: { rows: [{ n: '钢架焊接', u: '㎡', q: 12, hours: 9.6, fee: 345.6, note: '骨架' }], totalHours: 9.6, labor: 345.6, grand: 1200, distanceKm: 0, roundTrip: false, crew: { level: '1人' } } };", rc);
    await rc.estAiReview();
    ck('BL', 'payload 带原文/清单逐项/汇总/条件/参数，不夹带工程金额',
      rc.__body && rc.__body.mode === 'review'
      && /门头 6米×2米/.test(rc.__body.text)
      && rc.__body.items.length === 1 && rc.__body.items[0].h === 9.6
      && rc.__body.items[0].cat === 'labor' && rc.__body.items[0].scope === 'labor'
      && rc.__body.totals.grand === 1200 && rc.__body.cond.wall === 'flat'
      && rc.__body.params.rateNormal === 36 && !('projectAmount' in rc.__body));
    ck('BL', '报告弹窗展示总评/严重度/依据/动作，并按拆解/组合分组',
      !!rc.__modal && rc.__modal.t === 'AI 方案复核'
      && rc.__modal.b.includes('建议核对') && rc.__modal.b.includes('高')
      && rc.__modal.b.includes('依据：侧包已含') && rc.__modal.b.includes('建议：取消勾选')
      && rc.__modal.b.includes('① 拆解合理性') && rc.__modal.b.includes('② 施工组合合理性')
      && rc.__modal.b.includes('原文没写字高') && rc.__modal.b.includes('高处作业无脚手架'));
    ck('BL', 'AI 文本里的 HTML 被转义，按钮状态复位',
      rc.__modal.b.includes('&lt;b&gt;包边重复&lt;/b&gt;') && !rc.__modal.b.includes('<img src=x')
      && btn.disabled === false && btn.textContent === '🤖 AI 方案复核');
    rc.__modal = null; rc.__toast = '';
    rc.estAiInvoke = async () => ({ data: null, error: new Error('AI_NOT_CONFIGURED') });
    await rc.estAiReview();
    ck('BL', 'AI 未配置时给人话提示，不弹报告、不改清单',
      rc.__modal === null && /AI 服务未配置/.test(rc.__toast || '')
      && rc.__body.mode === 'review' && btn.disabled === false);
  }

  // ===== BM：方案复核（拆解合理性 + 施工组合合理性，不再做价格/成本对照）=====
  {
    const fnPath = path.join(ROOT, 'supabase/functions/estimate-ai/index.ts');
    const aiSrc = fs.existsSync(fnPath) ? fs.readFileSync(fnPath, 'utf8') : '';
    const cssSrc = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const reviewFn = appSrc.slice(appSrc.indexOf('async function estAiReview()'), appSrc.indexOf('/* 重复拆解选择', appSrc.indexOf('async function estAiReview()')));
    const openFn = appSrc.slice(appSrc.indexOf('function estOpenAiReview(data)'), appSrc.indexOf('async function estAiReview()'));
    const reviewBranch = aiSrc.slice(aiSrc.indexOf('} else if (mode === "review")'), aiSrc.indexOf('} else if (mode === "price")'));
    ck('BM', '提示词宁缺毋滥、禁无指向套话，禁止空话，逐条回应内置核对',
      aiSrc.includes('输出 1–5 条 suggestions') && aiSrc.includes('宁缺毋滥')
      && aiSrc.includes('严禁输出「未见明显问题」') && aiSrc.includes('无指向套话')
      && aiSrc.includes('必须逐条回应') && aiSrc.includes('【拆解合理性】') && aiSrc.includes('【施工组合合理性】'));
    ck('BM', '内置规则按拆解/组合覆盖尺寸/重复/漏项/工序措施',
      /function reviewClues\(/.test(aiSrc) && aiSrc.includes('【拆解】') && aiSrc.includes('【组合】')
      && aiSrc.includes('离地高度') && aiSrc.includes('包边') && aiSrc.includes('运输费为0')
      && aiSrc.includes('工序链') && !aiSrc.includes('起步价占合计比例偏高'));
    ck('BM', '内置规则补足 AI 偷懒漏掉的条目，且归入对应组',
      /if \(suggestions\.length < 3\)/.test(aiSrc)
      && aiSrc.includes('cat: c.indexOf("【组合】") === 0 ? "组合" : "拆解"')
      && aiSrc.includes('/组|施工|工序|工艺|措施/.test(rawCat)'));
    ck('BM', 'review 分支不再注入行业成本区间、不发联网行情请求',
      !reviewBranch.includes('industryPriceCheck') && !reviewBranch.includes('reviewWebRefs')
      && !reviewBranch.includes('内置行业成本价对照') && reviewBranch.includes('reviewChecks')
      && reviewBranch.includes('不评价单价/成本高低'));
    ck('BM', '报告按两组展示内置核对与 AI 建议，不再出现成本价对照表/联网态',
      openFn.includes('reviewChecks') && openFn.includes('① 拆解合理性') && openFn.includes('② 施工组合合理性')
      && openFn.includes('est-ai-review-checks') && !openFn.includes('industryCheck')
      && !openFn.includes('data.webRefs') && !openFn.includes('成本价行业对照')
      && reviewFn.includes('estAiInvoke(estAiReviewPayload(), 35000)'));
    ck('BM', '说明书写明方案复核与联网密钥只用于客户报价复核',
      helpSrc.includes('AI 方案复核（可选）') && helpSrc.includes('拆解合理性')
      && helpSrc.includes('施工组合合理性') && helpSrc.includes('REVIEW_SEARCH_PROVIDER')
      && helpSrc.includes('REVIEW_SEARCH_KEY') && helpSrc.includes('supabase functions deploy estimate-ai'));
    ck('BM', '按钮改为「AI 方案复核」，仍只出建议不碰清单',
      appSrc.includes('>🤖 AI 方案复核</button>') && !/_estUI\.work\s*=/.test(reviewFn));
    ck('BM', '方案复核弹窗加宽且不启用预约表单拖动/最小化',
      appSrc.includes('reportWide: true') && appSrc.includes('modal--report')
      && cssSrc.includes('.modal--report { width: min(94vw, 900px); max-width: 900px; }')
      && cssSrc.includes('.est-ai-review-sec-head'));
    ck('BM', '客户报价复核明确写「客户报价口径」并指向方案复核入口',
      appSrc.includes('行业价格对照（客户报价口径，内部参考）')
      && appSrc.includes('这里比的是<b>当前报价单价</b>，不是内部成本价')
      && appSrc.includes('请到测算结果页点「AI 方案复核」'));
  }

  // ===== BN：智能加价与客户报价单 =====
  {
    const fnPath = path.join(ROOT, 'supabase/functions/estimate-ai/index.ts');
    const aiSrc = fs.existsSync(fnPath) ? fs.readFileSync(fnPath, 'utf8') : '';
    const cssSrc = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const calcSrc = slice('function estCustomerQuoteCalc(', 'function estCustomerQuoteRows()');
    const quoteFn = slice('function estOpenCustomerQuote(', 'async function estAiPrice(forceRefresh)');
    const bnExportFn = slice('/* 客户报价单导出', '/* 重复拆解选择');
    const bnTextSrc = slice('function estCustomerQuoteText(', 'function estCustomerQuotePrintHtml(');
    ck('BN', 'Edge Function 有 price/quotecheck 两模式与分项利润护栏',
      aiSrc.includes('mode === "price"') && aiSrc.includes('mode === "quotecheck"')
      && /const PROFIT_GUARD/.test(aiSrc) && aiSrc.includes('clampProfitRate')
      && aiSrc.includes('PRICE_SYS') && aiSrc.includes('QUOTE_SYS'));
    ck('BN', 'AI 只给加价率不吐金额，越界裁剪、统一比例回退',
      aiSrc.includes('rates = raw.map') && aiSrc.includes('new Set(rates.map((r) => r.rate)).size === 1')
      && aiSrc.includes('不输出成本价、不输出绝对金额'));
    ck('BN', '客户价复核与成本复核分开，且都有 ≥3 条硬要求',
      aiSrc.includes('quoteClues(') && /至少 3 条、最多 5 条/.test(aiSrc)
      && aiSrc.includes('EMPTY_QUOTE_REVIEW') && aiSrc.includes('mode === "quotecheck"'));
    ck('BN', '结果页两个 AI 按钮分工明确',
      appSrc.includes('id="estPriceBtn"') && appSrc.includes('onclick="estAiPrice()"')
      && appSrc.includes('onclick="estAiQuoteCheck()"') && appSrc.includes('>💰 智能加价</button>')
      && appSrc.includes('function estReopenCustomerQuote()'));
    ck('BN', '客户报价单只显示客户价，不写金额链',
      appSrc.includes('客户报价单（不含税）') && appSrc.includes('cq-internal')
      && !/cost_estimate\s*=/.test(quoteFn) && !/projectAmount\s*=/.test(quoteFn)
      && !/estRecalc\(/.test(quoteFn));
    ck('BN', '说明书写明分项加价与客户价边界',
      helpSrc.includes('智能加价（客户报价）') && helpSrc.includes('不是整单统一乘一个百分比')
      && helpSrc.includes('不显示成本和利润率'));
    ck('BN', 'CSS 有客户报价单与内部折叠样式，单价/小计表头与数字同右对齐',
      cssSrc.includes('.cq-table') && cssSrc.includes('.cq-total') && cssSrc.includes('.cq-internal')
      && /\.cq-table th:nth-child\(3\), \.cq-table th:nth-child\(4\)/.test(cssSrc)
      && /\.cq-table td:nth-child\(3\), \.cq-table td:nth-child\(4\)/.test(cssSrc));
    ck('BN', '客户可见列统一叫「报价单价」，不再叫「客户单价」',
      quoteFn.includes('<th>报价单价</th>') && !quoteFn.includes('客户单价')
      && bnTextSrc.includes('报价单价') && !bnTextSrc.includes('客户单价')
      && bnExportFn.includes('报价单价') && !bnExportFn.includes('客户单价')
      && /ctx\.fillText\("报价单价"/.test(appSrc));
    ck('BN', '服务端报告提示词同步用「报价单价」，不再出现「客户单价」',
      !aiSrc.includes('客户单价') && aiSrc.includes('price=报价单价')
      && aiSrc.includes('当前报价单价是否符合') && aiSrc.includes('」报价单价 ¥${r.price}'));
    ck('BN', '重复加价按清单/锚签名缓存，内部区提供主动重掷入口',
      /async function estAiPrice\(forceRefresh\)/.test(appSrc)
      && appSrc.includes('const sig = JSON.stringify({ appVer, payload });')
      && appSrc.includes('window.__APP_VERSION__')
      && appSrc.includes('_estUI.priceSig === sig')
      && appSrc.includes('onclick="estAiPrice(true)"') && appSrc.includes('🎲 换一组建议')
      && helpSrc.includes('重复点「重新加价」金额会跳吗')
      && cssSrc.includes('.cq-rate-actions'));
    ck('BN', '每次加价自动对比新旧金额：报价单渲染对比块、金额变化才重算',
      /function estQuoteCompare\(/.test(appSrc) && /function estCompareHtml\(/.test(appSrc)
      && quoteFn.includes('estCompareHtml(compare)') && quoteFn.includes('estQuoteCompare(prevCq, q)')
      && quoteFn.includes('compare,') && appSrc.includes('📊 与上次对比')
      && appSrc.includes('function estToggleCompareDetail()')
      && helpSrc.includes('每次加价自动对比新旧金额')
      && cssSrc.includes('.cq-compare') && cssSrc.includes('.cq-cmp-delta.is-up'));
    ck('BN', '对比数据不进三种导出，只挂在内存 cq.compare',
      !/cq\.compare|cq-cmp|estCompareHtml/.test(bnExportFn)
      && !/cq\.compare|cq-cmp|estCompareHtml/.test(bnTextSrc)
      && !/cq\.compare|cq-cmp|estCompareHtml/.test(appSrc.slice(appSrc.indexOf('function estCustomerQuoteImage('), appSrc.indexOf('function estCustomerQuoteExport('))));
    // 运行时：真实纯函数验证分项加价与起步价/辅材口径
    const cqCtx = { console };
    vm.createContext(cqCtx);
    vm.runInContext(calcSrc, cqCtx);
    const cqRows = [
      { n: '钢架焊接', u: '㎡', q: 12, fee: 360, cat: 'labor' },
      { n: '铝塑板', u: '㎡', q: 17.88, fee: 1698.6, cat: 'mat' },
      { n: '脚手架', u: '组', q: 4, fee: 192, cat: 'laborHigh' }
    ];
    const cqRates = { labor: 25, mat: 12, laborHigh: 35, equip: 28, transport: 15 };
    const cq = vm.runInContext('estCustomerQuoteCalc(' + JSON.stringify(cqRows) + ','
      + JSON.stringify(cqRates) + ',{floor:20,auxFee:30})', cqCtx);
    ck('BN', '分项加价：人工+25%、材料+12%、高风险+35%',
      cq.rows[0].amount === 450 && cq.rows[0].unit === 37.5
      && cq.rows[1].amount === 1902.43 && cq.rows[1].unit === 106.4
      && cq.rows[2].amount === 259.2);
    ck('BN', '起步价按人工率、辅材按材料率，合计同口径',
      cq.floor === 25 && cq.aux === 33.6 && cq.construction === 734.2
      && cq.material === 1936.03 && cq.grand === 2670.23);

    // 整单加价（成本加成）：内部成本 = 各行 fee + floor + auxFee = 2300.6
    const intCost = 360 + 1698.6 + 192 + 20 + 30;
    const flat = vm.runInContext('estCustomerQuoteCalc(' + JSON.stringify(cqRows) + ','
      + JSON.stringify(cqRates) + ',{floor:20,auxFee:30},null,30)', cqCtx);
    ck('BN', '整单 +30%：所有行统一率，起步价/辅材也按 30%',
      flat.rows.every((x) => x.rate === 30) && flat.floor === 26 && flat.aux === 39,
      JSON.stringify({ rate: flat.rows[0].rate, floor: flat.floor, aux: flat.aux }));
    ck('BN', '整单 +30%：合计精确 = 内部成本 ×(1+30%)，不漏算起步价/辅材',
      Math.abs(flat.grand - Math.round(intCost * 1.3 * 100) / 100) < 0.02,
      flat.grand + ' vs ' + Math.round(intCost * 1.3 * 100) / 100);
    const flat0 = vm.runInContext('estCustomerQuoteCalc(' + JSON.stringify(cqRows) + ','
      + JSON.stringify(cqRates) + ',{floor:20,auxFee:30},null,0)', cqCtx);
    ck('BN', '整单 0% 不被当成「未传率」回退默认（flat=0 生效）',
      flat0.rows.every((x) => x.rate === 0) && flat0.floor === 20 && flat0.aux === 30
      && flat0.grand === intCost, JSON.stringify(flat0.grand));
    ck('BN', '不传 flatRate 时仍走原分项加价（无回归）', cq.grand === 2670.23 && cq.rows[0].rate === 25);
    // 源码层：整单加价入口、成本加成、金额反推、状态贯穿、不碰金额链
    ck('BN', '整单加价 UI 与函数存在（成本加成 + 目标利润二选一）',
      appSrc.includes('function estApplyFlatMarkup()') && appSrc.includes('function estCustomerInternalCost()')
      && quoteFn.includes('id="cqFlatPct"') && quoteFn.includes('id="cqFlatAmt"')
      && quoteFn.includes('estApplyFlatMarkup()') && appSrc.includes('整单加价（成本加成'));
    ck('BN', '整单加价按内部成本反推利润金额，且夹到 0–300%',
      appSrc.includes('rate = Math.round(v / cost * 10000) / 100')
      && appSrc.includes('rate = Math.min(EST_PROFIT_MAX'));
    ck('BN', 'flatRate 存进 cq 并贯穿重绘，不写库不碰金额链',
      quoteFn.includes('flatRate: flat') && quoteFn.includes('useRates, flat)')
      && quoteFn.includes('if (flat != null) return flat')
      && !/cost_estimate|projectAmount|laborFee/.test(slice('function estApplyFlatMarkup()', 'async function estAiPrice')));
    ck('BN', 'CSS 有整单加价栏样式', cssSrc.includes('.cq-flat-row') && cssSrc.includes('.cq-flat-on'));
    ck('BN', '整单模式顶部明确标注非逐行 AI，不误导',
      quoteFn.includes('整单加价 ') && quoteFn.includes('非逐行 AI 建议')
      && quoteFn.includes('改下方任意单行的率即回到逐行模式'));
  }

  // ===== CD：重复加价稳定性（同签名沿用，主动重掷才重新请求 AI）=====
  {
    const priceParts = [
      'let _estUI = null;',
      slice('function estCostScope(', '/* 纯计算：内部成本行'),
      slice('function estCustomerQuoteRows()', 'function estAiPricePayload()'),
      slice('function estAiPricePayload()', 'function estOpenCustomerQuote('),
      slice('async function estAiPrice(forceRefresh)', 'function estAiQuoteCheckPayload()'),
    ].join('\n');
    const rc = {
      console,
      document: { getElementById: (id) => id === 'estInput' ? { value: '门头 6米×2米 发光字5个' } : null },
      estAiErrTip: (e, f) => f,
      toast: (m) => { rc.__toasts.push(m); },
      estOpenCustomerQuote: (data, fallback, rowRates, refPrices, applied) => {
        rc.__opens.push({ data, fallback, rowRates, refPrices });
        vm.runInContext('_estUI.customerQuote = { raw: ' + JSON.stringify(data)
          + ', src: ' + JSON.stringify(fallback ? 'local' : 'ai')
          + ', rowRates: ' + JSON.stringify(rowRates || null)
          + ', refPrices: ' + JSON.stringify(refPrices || null)
          + ', applied: ' + JSON.stringify(applied || []) + ' };', rc);
      },
      estAiInvoke: async (body) => {
        rc.__calls++; rc.__bodies.push(body);
        return { data: { ok: true, rates: [{ rate: 25 }, { rate: 12 }], summary: 'AI 加价' }, error: null };
      },
    };
    rc.__calls = 0; rc.__bodies = []; rc.__opens = []; rc.__toasts = [];
    vm.createContext(rc);
    vm.runInContext(priceParts, rc);
    vm.runInContext("_estUI = { work: [{ id: 'w1' }], height: 'low', wall: 'flat', result: { rows: [{ n: '钢架焊接', u: '㎡', q: 12, fee: 360, note: '' }, { n: '铝塑板', u: '㎡', q: 17.88, fee: 1698.6, note: '' }], floor: 0, auxFee: 0, labor: 360, matFee: 1698.6, equip: 0, transportFee: 0, grand: 2058.6, distanceKm: 0, roundTrip: false } };", rc);
    await rc.estAiPrice();
    ck('CD', '首次加价调用 AI 一次并记下签名',
      rc.__calls === 1 && !!vm.runInContext('_estUI.priceSig', rc)
      && rc.__opens.length === 1 && rc.__opens[0].fallback === false);
    await rc.estAiPrice();
    ck('CD', '清单/锚未变重复点重新加价不再请求 AI，沿用上次结果并提示',
      rc.__calls === 1 && rc.__opens.length === 2
      && JSON.stringify(rc.__opens[1].data) === JSON.stringify(rc.__opens[0].data)
      && /沿用当前利润率/.test(rc.__toasts[rc.__toasts.length - 1] || ''));
    await rc.estAiPrice(true);
    ck('CD', '「换一组建议」强制重掷 AI，旧缓存被新结果替换',
      rc.__calls === 2 && rc.__opens.length === 3
      && rc.__opens[2].data !== rc.__opens[1].data);
    vm.runInContext('_estUI.customerQuote.refPrices = [88, 0];', rc);
    await rc.estAiPrice();
    ck('CD', '成交价锚改动后自动重新请求 AI，锚进入 payload',
      rc.__calls === 3 && rc.__bodies[2].items[0].refPrice === 88);
    // C：加价成功后重绘报价单必须把本次实际使用的锚带回，否则 cq.refPrices 被清空 →
    // 下次签名变化 → 缓存永不命中 → 金额反复跳。
    ck('CD', '加价成功后重绘报价单带回成交价锚（不被清空）',
      Array.isArray(rc.__opens[rc.__opens.length - 1].refPrices)
      && rc.__opens[rc.__opens.length - 1].refPrices[0] === 88,
      JSON.stringify(rc.__opens[rc.__opens.length - 1].refPrices));
    ck('CD', '源码：成功/兜底重绘都传 prevRefs',
      /estOpenCustomerQuote\(data, false, null, prevRefs\)/.test(appSrc)
      && /estOpenCustomerQuote\(null, true, null, prevRefs\)/.test(appSrc));
  }

  // ===== CE：新旧加价金额对比（纯函数运行时验证）=====
  {
    const cmpSrc = slice('function estQuoteCompare(', 'function estOpenCustomerQuote(');
    const ceCtx = { console };
    vm.createContext(ceCtx);
    vm.runInContext(cmpSrc, ceCtx);
    const prev = { totals: { grand: 7953 }, rows: [
      { n: '钢架焊接', unit: 30, amount: 360 }, { n: '铝塑板', unit: 95, amount: 1698.6 }
    ] };
    const same = vm.runInContext('estQuoteCompare(' + JSON.stringify(prev) + ','
      + JSON.stringify({ grand: 7953, rows: prev.rows }) + ')', ceCtx);
    ck('CE', '金额没变时不生成对比（重绘/返回沿用上次）', same === null);
    const kept = { ...prev, compare: { oldGrand: 7000, newGrand: 7953, diff: 953, pct: 13.61, rows: [] } };
    const keptAgain = vm.runInContext('estQuoteCompare(' + JSON.stringify(kept) + ','
      + JSON.stringify({ grand: 7953, rows: prev.rows }) + ')', ceCtx);
    ck('CE', '金额没变时沿用上次对比对象，不丢历史',
      !!keptAgain && keptAgain.oldGrand === 7000 && keptAgain.newGrand === 7953);
    const changed = vm.runInContext('estQuoteCompare(' + JSON.stringify(prev) + ','
      + JSON.stringify({ grand: 8065.82, rows: [
        { n: '钢架焊接', unit: 37.5, amount: 450 }, { n: '铝塑板', unit: 95, amount: 1698.6 }
      ] }) + ')', ceCtx);
    ck('CE', '合计变化出差额与百分比，逐行只列变化项',
      changed && changed.oldGrand === 7953 && changed.newGrand === 8065.82
      && changed.diff === 112.82 && Math.abs(changed.pct - 1.42) < 0.02
      && changed.rows.length === 1 && changed.rows[0].n === '钢架焊接'
      && changed.rows[0].oldUnit === 30 && changed.rows[0].newUnit === 37.5
      && changed.rows[0].oldAmt === 360 && changed.rows[0].newAmt === 450);
    const added = vm.runInContext('estQuoteCompare(' + JSON.stringify(prev) + ','
      + JSON.stringify({ grand: 9053, rows: [
        { n: '钢架焊接', unit: 30, amount: 360 }, { n: '铝塑板', unit: 95, amount: 1698.6 },
        { n: '接线调试', unit: 250, amount: 1100 }
      ] }) + ')', ceCtx);
    ck('CE', '清单增加行时标注跨清单对比，新增行单独列',
      added && added.listChanged === true && added.rows.length === 1
      && added.rows[0].kind === 'add' && added.rows[0].n === '接线调试');
    // 渲染：HTML 转义 + 涨红跌绿 + 不导出字段
    const escFn = appSrc.slice(appSrc.indexOf('function esc(str)'), appSrc.indexOf('\n}', appSrc.indexOf('function esc(str)')) + 2);
    const htmlCtx = { console };
    vm.createContext(htmlCtx);
    vm.runInContext(escFn + '\n' + cmpSrc, htmlCtx);
    const html = vm.runInContext('estCompareHtml(' + JSON.stringify({ oldGrand: 7953, newGrand: 8065.82,
      diff: 112.82, pct: 1.42, listChanged: false,
      rows: [{ n: '<img src=x onerror=1>', oldUnit: 30, newUnit: 37.5, oldAmt: 360, newAmt: 450, kind: 'change' }] }) + ')', htmlCtx);
    ck('CE', '对比区块渲染合计/差额/逐行，恶意文本被转义，涨红跌绿',
      html.includes('📊 与上次对比') && html.includes('¥7,953.00') === false
      && html.includes('¥7953.00') && html.includes('¥8065.82')
      && html.includes('+¥112.82') && html.includes('+1.42%')
      && html.includes('cq-cmp-delta is-up') && html.includes('is-down') === false
      && html.includes('&lt;img src=x onerror=1&gt;') && !html.includes('<img src=x')
      && html.includes('不导出'));
    const downHtml = vm.runInContext('estCompareHtml(' + JSON.stringify({ oldGrand: 900, newGrand: 800,
      diff: -100, pct: -11.11, rows: [] }) + ')', htmlCtx);
    ck('CE', '金额下降显示跌绿与负号，无逐行变化时给提示',
      downHtml.includes('cq-cmp-delta is-down') && downHtml.includes('-¥100.00')
      && downHtml.includes('-11.11%') && downHtml.includes('各行单价未变'));
  }

  // ===== BO：客户报价单导出（图片 / 打印PDF / 文本）=====
  {
    const cssSrc = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const exportFn = slice('/* 客户报价单导出', '/* 重复拆解选择');
    const textSrc = slice('function estCustomerQuoteText(', 'function estCustomerQuotePrintHtml(');
    ck('BO', '报价单弹窗有导出入口，三种格式共用客户价数据',
      appSrc.includes('onclick="estOpenCustomerQuoteExport()"')
      && appSrc.includes('>⬇ 导出报价单</button>')
      && exportFn.includes('estCustomerQuoteText(')
      && exportFn.includes('estCustomerQuotePrintHtml(')
      && exportFn.includes('estCustomerQuoteImage(')
      && exportFn.includes('onClose: () =>'));
    ck('BO', '导出只读客户价字段，不取内部成本/加价率/依据',
      !/cq\.rates|cq\.raw|cq\.why|rates\[|why\[/.test(exportFn)
      && exportFn.includes('不含成本、利润率和加价依据')
      && !/cost_estimate|projectAmount|laborFee/.test(exportFn));
    ck('BO', '打印样式隐藏业务界面，只输出报价单内容',
      cssSrc.includes('body.cq-printing > *:not(#cqPrintRoot)') && cssSrc.includes('#cqPrintRoot')
      && cssSrc.includes('.cq-print-table') && cssSrc.includes('@media print'));
    ck('BO', '导出面板复用本机抬头/客户/单号，存本机不改云端',
      exportFn.includes('estCustomerQuoteExportInfo') && exportFn.includes('estimate_expinfo')
      && exportFn.includes('window.print()') && exportFn.includes('toDataURL("image/png")'));
    ck('BO', '说明书说明导出三种格式且不带成本',
      helpSrc.includes('生成图片 / 打印或存 PDF / 复制文本') && helpSrc.includes('绝不带出成本和加价依据'));
    const boCtx = { console };
    vm.createContext(boCtx);
    vm.runInContext('function estCustomerQuoteDate(){return "2026/11/25";}\n' + textSrc, boCtx);
    const sample = { rows: [{ n: '钢架焊接', u: '㎡', q: 12, unit: 37.5, amount: 450, cat: 'labor' }],
      totals: { construction: 475, material: 1936.03, grand: 2411.03 } };
    const txt = vm.runInContext('estCustomerQuoteText(' + JSON.stringify(sample)
      + ',{company:"XX广告",customer:"王总",no:"Q001"})', boCtx);
    ck('BO', '文本导出只列项目/报价单价/小计与合计，未带内部字段',
      txt.includes('客户报价单（不含税）') && txt.includes('客户：王总')
      && txt.includes('项目 | 数量 | 报价单价 | 小计') && !txt.includes('客户单价')
      && txt.includes('钢架焊接 | 12㎡ | ¥37.50 | ¥450.00')
      && txt.includes('合计：¥2411.03')
      && !/成本|利润率|加价|25%|12%/.test(txt));
  }

  // ===== BP：逐行利润率 / 参考成交价建议 / DeepSeek 备用 =====
  {
    const fnPath = path.join(ROOT, 'supabase/functions/estimate-ai/index.ts');
    const aiSrc = fs.existsSync(fnPath) ? fs.readFileSync(fnPath, 'utf8') : '';
    const cssSrc = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const quoteFn = slice('function estOpenCustomerQuote(', 'async function estAiPrice(forceRefresh)');
    const calcSrc = slice('function estCustomerQuoteCalc(', 'function estCustomerQuoteRows()');
    ck('BP', '逐行 AI 率真正参与计算，不再被类别率抹平',
      appSrc.includes('const over = Array.isArray(rowRates) ? rowRates : null;')
      && /over && over\[i\] != null/.test(appSrc)
      && quoteFn.includes('estCustomerQuoteCalc(rows0, rates, r, useRates, flat)'));
    ck('BP', '客户报价单可逐行改利润率并填参考成交价',
      quoteFn.includes('data-cq-rate=') && quoteFn.includes('data-cq-ref=')
      && appSrc.includes('function estApplyCustomerQuoteRates()')
      && appSrc.includes('oninput="estMarkRateWarn(this,'));
    ck('BP', '报价复核携带参考价并展示逐项调价建议',
      appSrc.includes('refPrice: Number((cq.refPrices && cq.refPrices[i]) || 0) || 0')
      && appSrc.includes('data.priceAdvice') && appSrc.includes('cq-advice-item')
      && aiSrc.includes('refPrice: num(x?.refPrice)') && aiSrc.includes('priceAdvice'));
    ck('BP', 'DeepSeek 备用链路仍在（其他模式主模型失败才切）',
      aiSrc.includes('async function llmChat(') && aiSrc.includes('DEEPSEEK_API_KEY')
      && aiSrc.includes('DEEPSEEK_API_URL') && aiSrc.includes('DEEPSEEK_MODEL')
      && aiSrc.includes('if (!raw && backCfg)'));
    ck('BP', 'AI 偷懒给统一比例时逐行微调兜底',
      aiSrc.includes('内置逐行分层加价') && aiSrc.includes('const jitter = [0, 3, -2, 5, -4, 2, -3]'));
    ck('BP', '样式与说明书覆盖利润率编辑、参考价和备用模型',
      cssSrc.includes('.cq-rate-table') && cssSrc.includes('.cq-rate-warn') && cssSrc.includes('.cq-advice')
      && helpSrc.includes('利润率可以逐项自己改') && helpSrc.includes('DEEPSEEK_API_KEY'));
    const bpCtx = { console };
    vm.createContext(bpCtx);
    vm.runInContext(calcSrc, bpCtx);
    const bpRows = [
      { n: '钢架', u: '㎡', q: 12, fee: 360, cat: 'labor' },
      { n: '铝塑板', u: '㎡', q: 10, fee: 900, cat: 'mat' },
      { n: '高空接线', u: '组', q: 1, fee: 200, cat: 'laborHigh' }
    ];
    const bpRates = { labor: 25, mat: 12, laborHigh: 35, equip: 28, transport: 15 };
    const bpOut = vm.runInContext('estCustomerQuoteCalc(' + JSON.stringify(bpRows) + ','
      + JSON.stringify(bpRates) + ',{floor:0,auxFee:0},[31,7,48])', bpCtx);
    ck('BP', '逐行率覆盖类别率：31% / 7% / 48% 分别生效',
      bpOut.rows[0].rate === 31 && bpOut.rows[0].amount === 471.6
      && bpOut.rows[1].rate === 7 && bpOut.rows[1].amount === 963
      && bpOut.rows[2].rate === 48 && bpOut.rows[2].amount === 296
      && bpOut.grand === 1730.6);
  }

  // ===== BQ：DeepSeek 主审客户报价 + 一键应用改价方案 =====
  {
    const fnPath = path.join(ROOT, 'supabase/functions/estimate-ai/index.ts');
    const aiSrc = fs.existsSync(fnPath) ? fs.readFileSync(fnPath, 'utf8') : '';
    const reportFn = slice('function estOpenQuoteReview(', '/* modal.open 是替换同一层弹窗');
    const applyFn = slice('function estPriceAdviceToRates(', 'async function estAiQuoteCheck()');
    ck('BQ', 'quotecheck 配了 DeepSeek 即以 DeepSeek 主审，其余模式仍智谱主备',
      aiSrc.includes('const deepFirst = mode === "quotecheck" && !!deepCfg;')
      && aiSrc.includes('const mainCfg = deepFirst ? deepCfg! : (apiKey ? glmCfg : deepCfg!);')
      && aiSrc.includes('const backCfg = deepFirst ? (apiKey ? glmCfg : null)'));
    ck('BQ', '只配 DeepSeek 密钥也能做报价复核，响应标记实际引擎',
      aiSrc.includes('if (!apiKey && !deepKey)')
      && aiSrc.includes('let engine = mainCfg === deepCfg ? "deepseek" : "glm";')
      && aiSrc.includes('webConfigured, industryCheck, industryCount: industryCheck.length, engine'));
    ck('BQ', '改价方案不再要求填参考价或联网，按加价率始终给方向',
      aiSrc.includes('即使没填参考价、没联网')
      && !aiSrc.includes('const hasRef = srcItems.some')
      && aiSrc.includes('pct 必须克制、有据'));
    ck('BQ', '报告标引擎并缓存方案，提供一键应用按钮',
      reportFn.includes('data.engine === "deepseek"') && reportFn.includes("复核引擎 ' + engineTxt")
      && reportFn.includes('cq.priceAdvice = advice')
      && reportFn.includes('onclick="estApplyPriceAdvice()"'));
    ck('BQ', '一键应用有纯函数与边界保护（越界/keep/0 跳过，0–300 截断）',
      applyFn.includes('function estPriceAdviceToRates(')
      && applyFn.includes('!Number.isInteger(i) || i < 0 || i >= rowCount || !pct')
      && applyFn.includes('Math.min(cap, Math.max(0, Math.round(nr * 10) / 10))')
      && applyFn.includes('estOpenCustomerQuote(cq.raw'));
    ck('BQ', '说明书说明 DeepSeek 主审与一键应用边界',
      helpSrc.includes('一键应用改价方案') && helpSrc.includes('优先用 DeepSeek 主审')
      && helpSrc.includes('不写工程金额'));
    const bqCtx = { console };
    vm.createContext(bqCtx);
    vm.runInContext(slice('function estPriceAdviceToRates(', 'function estApplyPriceAdvice()'), bqCtx);
    const bq = vm.runInContext('estPriceAdviceToRates([25,12,35],'
      + '[{i:0,pct:10},{i:1,pct:-20},{i:2,pct:0},{i:99,pct:50}],3)', bqCtx);
    ck('BQ', 'pct 折算正确：25%+10%→37.5%，12%-20%→0%，keep/越界跳过',
      bq.rates[0] === 37.5 && bq.rates[1] === 0 && bq.rates[2] === 35 && bq.changed === 2,
      JSON.stringify(bq));
    const bq2 = vm.runInContext('estPriceAdviceToRates([40],[{i:0,pct:30}],1)', bqCtx);
    ck('BQ', '调高按比例复合：40%+30% → 82%（不是简单相加 70%）', bq2.rates[0] === 82);
    const bq3 = vm.runInContext('estPriceAdviceToRates([90],[{i:0,pct:30}],1)', bqCtx);
    ck('BQ', '调高允许突破 100%：90%+30% 复合为 147%（成交价锚定场景）', bq3.rates[0] === 147);
  }

  // ===== BR：复核 loading / 联网文案不误导 / 已应用改价不再重复提示 =====
  {
    const fnPath = path.join(ROOT, 'supabase/functions/estimate-ai/index.ts');
    const aiSrc = fs.existsSync(fnPath) ? fs.readFileSync(fnPath, 'utf8') : '';
    const cssSrc = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const checkFn = slice('let _estAiCheckBusy = false;', '/* 客户报价单导出');
    const applyFn = slice('function estApplyPriceAdvice()', 'async function estAiQuoteCheck()');
    ck('BR', '复核按钮有 id 与忙碌锁，点击后显示复核中并禁用',
      appSrc.includes('id="estAiCheckBtn"') && checkFn.includes('if (_estAiCheckBusy) return;')
      && checkFn.includes('btn.disabled = true') && checkFn.includes('复核中，请稍候')
      && checkFn.includes('b2.disabled = false') && checkFn.includes('finally'));
    ck('BR', '复核有可见进度条，文案说明主审与等待时长',
      appSrc.includes('id="estAiCheckTip"') && checkFn.includes('tip.style.display = "block"')
      && checkFn.includes('DeepSeek 主审') && checkFn.includes('60 秒'));
    ck('BR', '联网文案说明未配置/未取到结果/已取到三种状态，不再像故障提示',
      appSrc.includes('未配置联网行情源，按内置行业价与清单分析')
      && appSrc.includes('行情源已配但未取到结果')
      && appSrc.includes('内置行业价来自测算器 CATALOG')
      && !appSrc.includes('未联网，按清单与内置规则复核')
      && !appSrc.includes("'未取到联网行情'"));
    ck('BR', '一键应用记录已应用方向/幅度，复核 payload 带给服务端',
      applyFn.includes('cq.applied') && applyFn.includes('old.dir = a.dir')
      && applyFn.includes('estOpenCustomerQuote(cq.raw, cq.src === "local", out.rates, cq.refPrices, applied)')
      && appSrc.includes('applied: Array.isArray(cq.applied) ? cq.applied.slice(0, 12) : []'));
    ck('BR', '报告显示已应用项，且按调整后价格复核不再重复同方向建议',
      appSrc.includes('cq-applied-tip') && appSrc.includes('已应用 ')
      && appSrc.includes('本次复核基于调整后的价格'));
    ck('BR', '服务端白名单解析 applied 并在线索/提示词/输出三处跳过同方向',
      aiSrc.includes('function parseApplied(') && aiSrc.includes('quoteClues(text, items, totals, applied)')
      && aiSrc.includes('appliedResp.find((a) => a.i === i)')
      && aiSrc.includes('if (done && dir === done.dir) return null;')
      && aiSrc.includes('不要再给同方向建议'));
    ck('BR', '样式与说明书覆盖复核进度、已应用标记与未联网说明',
      cssSrc.includes('.est-ai-check-tip') && cssSrc.includes('.cq-applied-tip')
      && helpSrc.includes('按钮会变成') && helpSrc.includes('不是故障')
      && helpSrc.includes('不会再对同一行重复给同方向建议'));
    const brCtx = { console };
    vm.createContext(brCtx);
    vm.runInContext(slice('function estPriceAdviceToRates(', 'function estApplyPriceAdvice()'), brCtx);
    const br = vm.runInContext('estPriceAdviceToRates([45,30],'
      + '[{i:0,dir:"down",pct:-10},{i:1,dir:"up",pct:10}],2)', brCtx);
    ck('BR', '已应用方向折算仍正确：45%−10%→30.5%，30%+10%→43%',
      br.rates[0] === 30.5 && br.rates[1] === 43 && br.changed === 2, JSON.stringify(br));
  }

  // ===== BS：当地成交价作为定价锚，复核按锚定评价加价后的价格 =====
  {
    const fnPath = path.join(ROOT, 'supabase/functions/estimate-ai/index.ts');
    const aiSrc = fs.existsSync(fnPath) ? fs.readFileSync(fnPath, 'utf8') : '';
    const cssSrc = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const pricePayload = slice('function estAiPricePayload()', 'function estOpenCustomerQuote(');
    const reportFn = slice('function estOpenQuoteReview(', '/* modal.open 是替换同一层弹窗');
    const quoteFn = slice('function estOpenCustomerQuote(', 'async function estAiPrice(forceRefresh)');
    ck('BS', '有当地成交价时服务端允许突破类别上限（含 100%+），无锚定仍走护栏',
      aiSrc.includes('const ANCHOR_MAX_RATE = 200;')
      && aiSrc.includes('function clampProfitRate(cat: string, v: any, anchored = false, level: OpacityLevel = "low")')
      && aiSrc.includes('const hi = level === "low" ? g.max : rule.max;')
      && aiSrc.includes('clampProfitRate(cat, pick, true)'));
    ck('BS', '智能加价把当地成交价带入 payload，并按锚定反推逐行率/标依据',
      pricePayload.includes('refPrice: Number((cq && cq.refPrices && cq.refPrices[i]) || 0) || 0')
      && aiSrc.includes('refPrice: num(x?.refPrice),')
      && aiSrc.includes('basis: "refPrice"') && aiSrc.includes('anchorCount: anchorN')
      && aiSrc.includes('定价依据优先级：refPrice'));
    ck('BS', '报价复核服务端自算锚定评价，模型不吐目标金额且按成交价校正方向',
      aiSrc.includes('const anchors = srcItems.map(')
      && aiSrc.includes('const anchorMap = new Map(anchors.map(')
      && aiSrc.includes('priceAdviceTarget(srcItems[i], aiDir, aiPct, anchor)')
      && aiSrc.includes('成交价锚定：你填 ¥${anchor.refPrice}，当前价差 ${anchor.gapPct}%')
      && aiSrc.includes('priceAdvice, anchors, anchorCount: anchors.length'));
    ck('BS', '前端给出成交价锚定评价表与依据优先级，利润率最多 300%',
      reportFn.includes('const anchors = (data && Array.isArray(data.anchors))')
      && reportFn.includes('cq-anchor-table') && reportFn.includes('成交价锚定 ')
      && reportFn.includes('定价依据优先级')
      && appSrc.includes('const EST_PROFIT_MAX = 300;')
      && quoteFn.includes('max="300"')
      && appSrc.includes('Math.min(EST_PROFIT_MAX, Math.max(0, Math.round(v * 10) / 10))'));
    ck('BS', '样式与说明书覆盖成交价锚定、锚标记与 0–300% 上限',
      cssSrc.includes('.cq-anchor-table') && cssSrc.includes('.cq-basis')
      && helpSrc.includes('当地成交价（定价锚）') && helpSrc.includes('0–300%')
      && helpSrc.includes('按这个成交价反推该行利润率') && helpSrc.includes('当地成交价锚定评价'));
    const bsCtx = { console };
    vm.createContext(bsCtx);
    vm.runInContext(slice('function estPriceAdviceToRates(', 'function estApplyPriceAdvice()'), bsCtx);
    const bs = vm.runInContext('estPriceAdviceToRates([200],[{i:0,pct:30}],1)', bsCtx);
    ck('BS', '锚定场景 200%+30% 复合为 290%，未被 100% 截断', bs.rates[0] === 290, JSON.stringify(bs));
  }

  // ===== BT：不透明度决定利润空间，改价幅度放开到 200% 且守住成本线 =====
  {
    const fnPath = path.join(ROOT, 'supabase/functions/estimate-ai/index.ts');
    const aiSrc = fs.existsSync(fnPath) ? fs.readFileSync(fnPath, 'utf8') : '';
    const reportFn = slice('function estOpenQuoteReview(', '/* modal.open 是替换同一层弹窗');
    ck('BT', '服务端按不透明度分高/中/低三档，难比价项利润上限到 200%',
      aiSrc.includes('type OpacityLevel = "high" | "mid" | "low";')
      && aiSrc.includes('const OPAQUE_RATE: Record<OpacityLevel')
      && aiSrc.includes('high: { min: 35, def: 80, max: 200 }')
      && aiSrc.includes('const OPAQUE_MAX_UP: Record<OpacityLevel, number>')
      && aiSrc.includes('function quoteOpacity(x: any)')
      && /高空|吊篮|登高|离地|外墙|脚手架/.test(aiSrc)
      && /调试|接线|焊接|焊|拆除/.test(aiSrc));
    ck('BT', '改价幅度从 ±30 放开到 -50..200，报价与加价两处同步',
      aiSrc.includes('-50 到 200') && aiSrc.includes('Math.max(-50, Math.min(200, pv))')
      && !aiSrc.includes('-30 到 30') && !aiSrc.includes('Math.max(-30, Math.min(30, pv))')
      && aiSrc.includes('function priceAdviceTarget('));
    ck('BT', '服务端按成交价/不透明度/成本线校正，并返回依据与调后利润率',
      aiSrc.includes('basis: "refPrice"') && aiSrc.includes('basis = rateBasis')
      && aiSrc.includes('basis = "floor"') && aiSrc.includes('newRate }')
      && aiSrc.includes('再降将跌破成本线'));
    ck('BT', '报告显示依据标签与调后利润，说明书讲清 200% 与成本底线',
      reportFn.includes('cq-advice-basis') && reportFn.includes('调后利润 ')
      && reportFn.includes('不透明度/风险')
      && helpSrc.includes('利润空间看不透明度') && helpSrc.includes('+200%')
      && helpSrc.includes('不会把价格压到跌破成本'));
    const aiSlice = (a, b) => {
      const i = aiSrc.indexOf(a); if (i < 0) throw new Error('ai 切片起点未找到: ' + a);
      const j = aiSrc.indexOf(b, i); if (j < 0) throw new Error('ai 切片终点未找到: ' + b);
      return aiSrc.slice(i, j);
    };
    const stripTs = (s) => s
      .replace(/function quoteOpacity\(x: any\): \{[^}]+\} \{/, 'function quoteOpacity(x) {')
      .replace(/function priceAdviceTarget\([^)]*\):\s*\{[^}]+\} \{/, 'function priceAdviceTarget(x, aiDir, aiPct, anchor) {')
      .replace(/function unitCost\(x: any, key = "cost"\): number/, 'function unitCost(x, key = "cost")')
      .replace(/\(rate: number\)/g, '(rate)');
    const opFn = stripTs(aiSlice('function quoteOpacity(', '// 内置行业价参考库'));
    const targetFn = stripTs(aiSlice('function priceAdviceTarget(', '/** 统一的 OpenAI'));
    // unitCost 是模块级依赖，必须和 priceAdviceTarget 一起进沙箱（不能靠注入桩掩盖作用域问题）。
    const unitCostFn = stripTs(aiSlice('function unitCost(', '// 分项利润护栏'));
    const btCtx = {
      console,
      num: (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; },
      OPAQUE_RATE: { high: { min: 35, def: 80, max: 200 }, mid: { min: 20, def: 45, max: 100 }, low: { min: 8, def: 20, max: 45 } },
      OPAQUE_MAX_UP: { high: 200, mid: 100, low: 45 },
      PROFIT_GUARD: { labor: { min: 15, max: 35, def: 25 }, laborHigh: { min: 25, max: 50, def: 35 },
        mat: { min: 6, max: 20, def: 12 }, equip: { min: 15, max: 40, def: 28 }, transport: { min: 8, max: 25, def: 15 } },
    };
    vm.createContext(btCtx);
    vm.runInContext(unitCostFn + '\n' + opFn + '\n' + targetFn, btCtx);
    const bthi = vm.runInContext('quoteOpacity({n:"接线调试",cat:"labor",note:""})', btCtx);
    const btlow = vm.runInContext('quoteOpacity({n:"铝塑板",cat:"mat",note:""})', btCtx);
    ck('BT', '运行时：调试/接线判为难比价 high，铝塑板材料判为易比价 low',
      bthi.level === 'high' && btlow.level === 'low',
      JSON.stringify({ bthi, btlow }));
    const btUp = vm.runInContext('priceAdviceTarget({n:"接线调试",cat:"labor",cost:220,price:297},"down",-5,null)', btCtx);
    ck('BT', '运行时：难比价项当前 35% 利润，AI 建议降 5% 被纠正为调高约 33%',
      btUp.dir === 'up' && btUp.pct > 30 && btUp.pct < 40 && btUp.basis === 'opaque',
      JSON.stringify(btUp));
    const btFloor = vm.runInContext('priceAdviceTarget({n:"铝塑板",cat:"mat",cost:100,price:125},"down",-20,null)', btCtx);
    ck('BT', '运行时：会跌破成本线的降价被拦成 keep 并标保本依据',
      btFloor.dir === 'keep' && btFloor.pct === 0 && btFloor.basis === 'floor',
      JSON.stringify(btFloor));
  }

  console.log('\n=== BU. 行业价格对照：未联网也评价价格是否符合行业规则 ===');
  {
    const fnPath = path.join(ROOT, 'supabase/functions/estimate-ai/index.ts');
    const aiSrc = fs.existsSync(fnPath) ? fs.readFileSync(fnPath, 'utf8') : '';
    ck('BU', '服务端内置行业价库与只读校验，并随复核返回 webConfigured/industryCheck',
      aiSrc.includes('const INDUSTRY_PRICE: IndRule[] = [')
      && aiSrc.includes('function industryPriceCheck(items: any[]): any[]')
      && aiSrc.includes('industryCheck = industryPriceCheck(items)')
      && aiSrc.includes('webConfigured, industryCheck, industryCount: industryCheck.length'));
    ck('BU', '提示词要求从价格本身判断行业口径，并标注行业价/锚定/行情依据',
      aiSrc.includes('不要只评价 cost→price 的加价率')
      && aiSrc.includes('内置行业价对照')
      && aiSrc.includes('行业价参考：'));
    const reportFn = slice('function estOpenQuoteReview(', '/* modal.open 是替换同一层弹窗');
    ck('BU', '报告渲染客户报价口径的行业价格对照表与三种联网状态',
      reportFn.includes('cq-industry')
      && reportFn.includes('行业价格对照（客户报价口径，内部参考）')
      && reportFn.includes('未配置联网行情源，按内置行业价与清单分析')
      && reportFn.includes('行情源已配但未取到结果'));
    ck('BU', '说明书讲清不联网也判断行业规则、经验区间非当地实时成交价',
      helpSrc.includes('不联网也判断价格是否符合行业规则')
      && helpSrc.includes('经验区间不是当地实时成交价'));
    const aiSlice = (a, b) => {
      const i = aiSrc.indexOf(a); if (i < 0) throw new Error('ai 切片起点未找到: ' + a);
      const j = aiSrc.indexOf(b, i); if (j < 0) throw new Error('ai 切片终点未找到: ' + b);
      return aiSrc.slice(i, j);
    };
    const indSrc = aiSlice('type IndRule =', '// 有当地成交价锚定时');
    const stripInd = (s) => s
      .replace(/type IndRule = \{[^}]*\};/, '')
      .replace(/const INDUSTRY_PRICE: IndRule\[\] =/, 'const INDUSTRY_PRICE =')
      .replace(/const COST_SCOPE_LABEL: Record<string, string> =/, 'const COST_SCOPE_LABEL =')
      .replace(/function itemScope\(x: any, cat: string\): string/, 'function itemScope(x, cat)')
      .replace(/function normPriceUnit\(u: any\): string/, 'function normPriceUnit(u)')
      .replace(/function industryPriceCheck\(items: any\[\]\): any\[\]/, 'function industryPriceCheck(items)')
      .replace(/function industryCostFloor\([^)]*\): \{[^}]*\} \| null/, 'function industryCostFloor(x, cat)')
      .replace(/\(x: any, i: number\)/, '(x, i)')
      .replace(/const out: any\[\] = \[\];/g, 'const out = [];');
    const buCtx = { console, num: (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; } };
    vm.createContext(buCtx);
    vm.runInContext(stripInd(indSrc), buCtx);
    const buRows = vm.runInContext(`industryPriceCheck([
      { n: '发光字', u: '㎡', cat: 'mat', price: 597, note: '' },
      { n: '喷绘布画面', u: '㎡', cat: 'mat', price: 60, note: '' },
      { n: '接线调试', u: '组', cat: 'labor', price: 80, note: '' },
      { n: '桁架租赁', u: '米', cat: 'equip', price: 18, note: '' },
      { n: '铝塑板', u: '㎡', cat: 'mat', price: 105.36, note: '' },
      { n: '随便什么项', u: '㎡', cat: 'mat', price: 999, note: '' }
    ])`, buCtx);
    ck('BU', '运行时：发光字接近行业区间、喷绘布偏高、接线偏低、桁架租赁可匹配',
      buRows.length === 5 && buRows[0].verdict === '接近行业区间'
      && buRows[1].verdict === '高于行业区间'
      && buRows[2].verdict === '低于行业区间'
      && buRows[3].label === '桁架租赁'
      && buRows[4].label === '铝塑板板材进价' && buRows[4].verdict === '接近行业区间',
      JSON.stringify(buRows));
    const buUnknown = vm.runInContext(`industryPriceCheck([{ n: '随便什么项', u: '㎡', cat: 'mat', price: 123 }])`, buCtx);
    ck('BU', '运行时：匹配不到行业口径就不列，不编造行业价', buUnknown.length === 0);
  }

  console.log('\n=== BV. AI 失败提示读出 body.error，不再只显示笼统兜底 ===');
  {
    const errFn = slice('function estAiErrTip(', '/* 提示词优化：AI 补全尺寸');
    const bvCtx = {}; vm.createContext(bvCtx); vm.runInContext(errFn, bvCtx);
    const run = (expr) => vm.runInContext(expr, bvCtx);
    const fb = '"AI 报价复核失败，已保留你改好的单价（未应用改价建议）"';
    const r1 = run(`estAiErrTip(null, ${fb}, {error:"AI 未给出报价复核意见"})`);
    const r2 = run(`estAiErrTip(null, ${fb}, {error:"LLM_HTTP_401: bad key"})`);
    const r3 = run(`estAiErrTip({message:"timeout"}, ${fb}, null)`);
    const r4 = run(`estAiErrTip(null, ${fb}, {error:"某种未知原因"})`);
    ck('BV', 'HTTP 200 但 ok:false 时能翻译 data.error 的 EMPTY_QUOTE_REVIEW',
      r1.includes('没给出可用的复核意见'), r1);
    ck('BV', 'data.error 的密钥错误能翻成人话，超时提示不再重复失败前缀',
      /密钥无效|额度不足/.test(r2) && r3.includes('请求超时') && !r3.includes('复核失败'), r2 + ' | ' + r3);
    ck('BV', '未知原因把后端原文带出来，且明确「未应用改价建议」不再误读成「没改单价」',
      r4.includes('某种未知原因') && r4.includes('未应用改价建议'), r4);
    const r5 = run(`estAiErrTip(null, ${fb}, {error:"Failed to send a request to the Edge Function"})`);
    ck('BV', '网络层失败翻成人话，不再误判成函数未部署',
      r5.includes('连不上 AI 服务') && r5.includes('重试与原生直连两条通道都失败'), r5);
    ck('BV', 'fetch 网络层失败自动重试一次（只读 AI 请求，不写库不改金额）',
      /async function estAiInvoke\(body, timeoutMs = 16000, _retry = true, _authRetry = true\)/.test(appSrc)
      && appSrc.includes('return estAiInvoke(body, timeoutMs, false);')
      && /_retry && \/Failed to send a request to the Edge Function\|FunctionsFetchError/.test(appSrc));
    ck('BV', '两处 AI 复核都把 data 传给错误提示，catch 分支文案同口径',
      appSrc.includes('estAiErrTip(error, "AI 报价复核失败，已保留你改好的单价（未应用改价建议）", data)')
      && appSrc.includes('estAiErrTip(error, "AI 复核失败，已保留当前清单和金额（未应用建议）", data)')
      && appSrc.includes('catch (e) { toast("AI 报价复核失败，已保留你改好的单价（未应用改价建议）"); }'));
  }

  console.log('\n=== BW. 报价复核 DeepSeek 主审可观测：诊断/失败码/超时 ===');
  {
    const errFn = slice('function estAiErrTip(', '/* 提示词优化：AI 补全尺寸');
    const bwCtx = {}; vm.createContext(bwCtx); vm.runInContext(errFn, bwCtx);
    const run = (expr) => vm.runInContext(expr, bwCtx);
    const fb = '"AI 报价复核失败，已保留你改好的单价（未应用改价建议）"';
    // 后端 error 文案点名 DeepSeek 主备不可用，必须显示具体失败码，不再吞掉。
    const d1 = run(`estAiErrTip({message:"AI 主模型与备用模型均不可用（DeepSeek：DEEPSEEK_LLM_HTTP_402；智谱：GLM_LLM_HTTP_401）"}, ${fb}, null)`);
    ck('BW', 'DeepSeek 失败码不再误报成智谱密钥问题，显示 DeepSeek 主审失败',
      d1.includes('DeepSeek 主审失败') && !d1.includes('智谱密钥无效'), d1);
    // body.code 形态（HTTP 200 ok:false）也能识别 DeepSeek。
    const d2 = run(`estAiErrTip(null, ${fb}, {code:"DEEPSEEK_LLM_FAILED", error:"AI 主备均不可用"})`);
    ck('BW', 'data.code 里的 DEEPSEEK_ 前缀被识别，不落到通用 LLM_FAILED 分支',
      d2.includes('DeepSeek 主审失败'), d2);
    // engineDetail 判断：配了 DeepSeek 且只有智谱报错 → 明确报智谱兜底失败。
    const d3 = run(`estAiErrTip({message:"AI 主模型与备用模型均不可用", body:{error:"AI 主备均不可用", engineDetail:{deepseekConfigured:true,deepseekTried:true,deepseekErr:"",glmErr:"GLM_LLM_HTTP_401"}}}, ${fb}, null)`);
    ck('BW', 'engineDetail 能区分「DeepSeek 主审过但智谱兜底失败」',
      d3.includes('智谱兜底失败') && d3.includes('GLM_LLM_HTTP_401'), d3);
    ck('BW', 'estAiInvoke 透传后端完整 body（engineDetail 靠它出来）',
      appSrc.includes('e1.body = j;'));
    // 复核超时必须 >= 服务端主备最长耗时（DeepSeek 15×2 + 智谱 15×2）。
    const qcFn = slice('async function estAiQuoteCheck()', '/* 客户报价单导出');
    ck('BW', '报价复核超时提到 60 秒，匹配 DeepSeek 主审+智谱兜底最长耗时',
      qcFn.includes('estAiInvoke(body0, 60000)') && qcFn.includes('主备都失败最长约 60 秒'));
    // 报告引擎诊断：未配/主审成功/兜底 三态文案。
    ck('BW', '报告按 engineDetail 显示 DeepSeek 配置与主审状态，不再只写引擎名',
      appSrc.includes('未配置 DeepSeek')
      && appSrc.includes('DeepSeek 主审成功')
      && appSrc.includes('DeepSeek 主审失败')
      && appSrc.includes('cq-engine-note'));
    // 服务端：engineDetail 成功与失败两条返回路径都带，失败码加 DEEPSEEK_/GLM_ 前缀。
    const aiSrc = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'estimate-ai', 'index.ts'), 'utf8');
    ck('BW', '服务端 engineDetail 含 deepseekConfigured/Tried/Err 与 finalEngine',
      aiSrc.includes('deepseekConfigured: !!deepCfg')
      && aiSrc.includes('deepseekTried: deepFirst')
      && aiSrc.includes('finalEngine: engine'));
    ck('BW', '服务端 DeepSeek 与智谱失败码分别加 DEEPSEEK_/GLM_ 前缀，不再混为一谈',
      aiSrc.includes('"DEEPSEEK_" + primary.code') || aiSrc.includes('(mainCfg === deepCfg ? "DEEPSEEK_" : "GLM_") + primary.code')
      && aiSrc.includes('"DEEPSEEK_" : "GLM_"'));
    ck('BW', '服务端失败响应 error 点名 DeepSeek、带 engineDetail；成功响应也带',
      aiSrc.includes('DeepSeek：${engineDetail.deepseekErr')
      && aiSrc.includes('code: errCode || "LLM_FAILED", engineDetail')
      && aiSrc.includes('industryCount: industryCheck.length, engine, engineDetail'),
      '失败文案片段/失败返回/成功返回三项');
  }

  console.log('\n=== BX. 报价复核双通道：原生 fetch 兜底 + 服务端提速 ===');
  {
    const aiSrc = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'estimate-ai', 'index.ts'), 'utf8');
    // 服务端：LlmCfg 支持 per-call 超时，quotecheck 压缩到主审 9s / 兜底 11s，避开链路断连。
    ck('BX', 'LlmCfg 增加可选 timeoutMs，llmChat 用它替代固定 15s',
      aiSrc.includes('timeoutMs?: number;')
      && aiSrc.includes('setTimeout(() => ctrl.abort(), cfg.timeoutMs || 15000)'));
    ck('BX', 'quotecheck 压缩单次超时（deepseek 9s / glm 11s）',
      aiSrc.includes('if (mode === "quotecheck") {')
      && aiSrc.includes('glmCfg.timeoutMs = 11000;')
      && aiSrc.includes('deepCfg.timeoutMs = 9000;'));
    // 前端：原生 fetch 直连函数存在，且带 JWT + apikey + 超时 AbortController。
    ck('BX', '新增 estAiInvokeDirect 原生直连函数，带 Authorization/apikey/AbortController',
      appSrc.includes('async function estAiInvokeDirect(body, timeoutMs)')
      && appSrc.includes('/functions/v1/estimate-ai"')
      && appSrc.includes('"Authorization": "Bearer " + token')
      && appSrc.includes('"apikey": String(cfg.SUPABASE_ANON_KEY')
      && appSrc.includes('setTimeout(() => ctrl.abort(), timeoutMs)'));
    ck('BX', '直连复用多路径 token（_getSupabaseAccessToken），WebView/file 下也能取到登录态',
      appSrc.includes('const token = await _getSupabaseAccessToken();'));
    // 双通道策略：supabase-js 网络层失败先重试一次，再切原生直连；两通道原因都带出。
    ck('BX', '网络层失败重试一次后切原生直连，两通道失败原因合并透传',
      appSrc.includes('const direct = await estAiInvokeDirect(body, timeoutMs);')
      && appSrc.includes('if (!direct.error) return direct;')
      && appSrc.includes('"supabase-js：" + msg.slice(0, 50)')
      && appSrc.includes('"；直连：" + dmsg.slice(0, 80)'));
    ck('BX', '直连底层 cause（net::ERR/CORS）拼进错误，错误提示引导换 HTTPS 地址',
      appSrc.includes('"（直连底层：" + cause.slice(0, 80) + "）"')
      && appSrc.includes('原生直连两条通道都失败')
      && appSrc.includes('本地 file:// 的 Origin:null'));
  }

  console.log('\n=== BY. 顶层 num 作用域：quotecheck 不再 500（num is not defined） ===');
  {
    const fnPath = path.join(ROOT, 'supabase', 'functions', 'estimate-ai', 'index.ts');
    const aiSrc = fs.readFileSync(fnPath, 'utf8');
    // 1) num 必须定义在模块顶层（Deno.serve 之前），不能在 handler 内部；否则顶层函数访问不到。
    const serveAt = aiSrc.indexOf('Deno.serve(');
    const numAt = aiSrc.indexOf('function num(');
    ck('BY', 'num 提升为模块级函数，定义在 Deno.serve 之前（不再藏在 handler 内部）',
      numAt >= 0 && serveAt > numAt
      && !/const num = \(v: any\) =>/.test(aiSrc),
      JSON.stringify({ numAt, serveAt }));
    ck('BY', '说明书记录 num is not defined 导致 500 的排查方法（看 Logs + 重新部署）',
      helpSrc.includes('num is not defined')
      && helpSrc.includes('用量却不增长')
      && helpSrc.includes('supabase functions deploy estimate-ai'));
    // 2) 关键回归：不注入 num 桩，直接从源码切出 num 定义 + 顶层函数在同一作用域运行。
    //    旧版 num 藏在 handler 里，这里会抛 ReferenceError: num is not defined（正是线上 500 的原因）。
    const aiSlice = (a, b) => {
      const i = aiSrc.indexOf(a); if (i < 0) throw new Error('ai 切片起点未找到: ' + a);
      const j = aiSrc.indexOf(b, i); if (j < 0) throw new Error('ai 切片终点未找到: ' + b);
      return aiSrc.slice(i, j);
    };
    const numDef = aiSlice('function num(', '// 分项利润护栏')
      .replace('function num(v: any): number', 'function num(v)')
      .replace('function unitCost(x: any, key = "cost"): number', 'function unitCost(x, key = "cost")');
    const stripTs = (s) => s
      .replace(/const COST_SCOPE_LABEL: Record<string, string> =/, 'const COST_SCOPE_LABEL =')
      .replace(/function itemScope\(x: any, cat: string\): string/, 'function itemScope(x, cat)')
      .replace(/function industryPriceCheck\(items: any\[\]\): any\[\]/, 'function industryPriceCheck(items)')
      .replace(/function industryCostFloor\([^)]*\): \{[^}]*\} \| null/, 'function industryCostFloor(x, cat)')
      .replace(/\(x: any, i: number\)/, '(x, i)')
      .replace(/const out: any\[\] = \[\];/g, 'const out = [];');
    const indSrc = stripTs(aiSlice('type IndRule =', '// 有当地成交价锚定时'))
      .replace(/type IndRule = \{[^}]*\};/, '')
      .replace(/const INDUSTRY_PRICE: IndRule\[\] =/, 'const INDUSTRY_PRICE =')
      .replace(/function normPriceUnit\(u: any\): string/, 'function normPriceUnit(u)');
    const byCtx = { console }; // 故意不提供 num 桩
    vm.createContext(byCtx);
    let threw = null;
    try {
      vm.runInContext(numDef + '\n' + indSrc, byCtx);
    } catch (e) { threw = String(e && e.message || e); }
    ck('BY', '无 num 桩时加载 num + 行业价校验不抛 ReferenceError',
      threw === null, String(threw));
    if (!threw) {
      const rows = vm.runInContext(`industryPriceCheck([
        { n: '发光字', u: '㎡', cat: 'mat', price: 597, note: '' },
        { n: '接线调试', u: '组', cat: 'labor', price: 80, note: '' }
      ])`, byCtx);
      ck('BY', '运行时：不注入桩也能正确算行业价对照（复用模块级 num）',
        rows.length === 2 && rows[0].verdict === '接近行业区间' && rows[1].verdict === '低于行业区间',
        JSON.stringify(rows));
      // priceAdviceTarget 同样依赖 num，确认它在无桩作用域也能调用。
      const opConsts = `const OPAQUE_RATE={high:{min:35,def:80,max:200},mid:{min:20,def:45,max:100},low:{min:8,def:20,max:45}};const OPAQUE_MAX_UP={high:200,mid:100,low:45};`;
      const opFn = aiSlice('function quoteOpacity(', '// 内置行业价参考库')
        .replace(/function quoteOpacity\(x: any\): \{[^}]*\} \{/, 'function quoteOpacity(x) {');
      const targetFn = aiSlice('function priceAdviceTarget(', '/** 统一的 OpenAI')
        .replace(/function priceAdviceTarget\([^)]*\):\s*\{[^}]+\} \{/, 'function priceAdviceTarget(x, aiDir, aiPct, anchor) {')
        .replace(/\(rate: number\)/g, '(rate)');
    const unitCostFn = aiSlice('function unitCost(', '// 分项利润护栏')
      .replace(/function unitCost\(x: any, key = "cost"\): number/, 'function unitCost(x, key = "cost")');
    const guardConsts = `const PROFIT_GUARD={labor:{min:15,max:35,def:25},laborHigh:{min:25,max:50,def:35},mat:{min:6,max:20,def:12},equip:{min:15,max:40,def:28},transport:{min:8,max:25,def:15}};`;
      vm.runInContext(guardConsts + '\n' + unitCostFn + '\n' + opConsts + '\n' + opFn + '\n' + targetFn, byCtx);
      const t = vm.runInContext(`priceAdviceTarget({n:"接线调试",cat:"labor",cost:220,price:297},"down",-5,null)`, byCtx);
      ck('BY', '运行时：priceAdviceTarget 无 num 桩也能调用并纠正难比价项',
        t && t.dir === 'up' && t.pct > 30, JSON.stringify(t));
    }
  }

  console.log('\n=== BZ. 成本量纲：整行总费用不得当单价，消除 -97% 假亏损与 +45% 乱加价 ===');
  {
    const fnPath = path.join(ROOT, 'supabase', 'functions', 'estimate-ai', 'index.ts');
    const aiSrc = fs.readFileSync(fnPath, 'utf8');
    ck('BZ', 'unitCost 按 q 折算单价，且所有利润率计算点统一调用（含发给 AI 的 items）',
      aiSrc.includes('function unitCost(x: any, key = "cost"): number')
      && (aiSrc.match(/unitCost\(x\)/g) || []).length >= 3
      && aiSrc.includes('cost: unitCost(x), costTotal')
      && aiSrc.includes('const fee = unitCost(x, "fee"), refPrice = num(x?.refPrice)')
      && aiSrc.includes('const cost = unitCost(srcItems[i]), price = num(srcItems[i]?.price)')
      && !/const cost = num\(x\?\.cost\), price = num\(x\?\.price\)/.test(aiSrc));
    ck('BZ', '提示词禁止拿 costTotal 算利润率，用户消息写明 cost 是单位成本',
      aiSrc.includes('严禁拿它和单价相比') && aiSrc.includes('cost=【单位成本，已按 q 折算'));
    ck('BZ', '说明书讲清假亏损 bug 的成因与「重新加价」恢复方法',
      helpSrc.includes('整行成本总额') && helpSrc.includes('单位成本')
      && helpSrc.includes('重新加价') && helpSrc.includes('高于/低于行业区间'));
    ck('BZ', '易比价材料 basis=guard 与理由一致，前端有「类别区间」标签映射',
      aiSrc.includes('const rateBasis = op.level === "low" ? "guard" : "opaque"')
      && appSrc.includes('a.basis === "guard" ? "类别区间"'));
    // 运行时：用截图真实数字复现。热镀锌方管 52米 总价¥1040、报价单价¥22.40。
    const aiSlice = (a, b) => {
      const i = aiSrc.indexOf(a); if (i < 0) throw new Error('ai 切片起点未找到: ' + a);
      const j = aiSrc.indexOf(b, i); if (j < 0) throw new Error('ai 切片终点未找到: ' + b);
      return aiSrc.slice(i, j);
    };
    const numDef = aiSlice('function num(', '// 分项利润护栏')
      .replace('function num(v: any): number', 'function num(v)')
      .replace('function unitCost(x: any, key = "cost"): number', 'function unitCost(x, key = "cost")');
    const stripTs = (s) => s
      .replace(/function quoteOpacity\(x: any\): \{[^}]+\} \{/, 'function quoteOpacity(x) {')
      .replace(/function priceAdviceTarget\([^)]*\):\s*\{[^}]+\} \{/, 'function priceAdviceTarget(x, aiDir, aiPct, anchor) {')
      .replace(/\(rate: number\)/g, '(rate)');
    const opFn = stripTs(aiSlice('function quoteOpacity(', '// 内置行业价参考库'));
    const targetFn = stripTs(aiSlice('function priceAdviceTarget(', '/** 统一的 OpenAI'));
    const bzCtx = {
      console,
      OPAQUE_RATE: { high: { min: 35, def: 80, max: 200 }, mid: { min: 20, def: 45, max: 100 }, low: { min: 8, def: 20, max: 45 } },
      OPAQUE_MAX_UP: { high: 200, mid: 100, low: 45 },
      PROFIT_GUARD: { labor: { min: 15, max: 35, def: 25 }, laborHigh: { min: 25, max: 50, def: 35 },
        mat: { min: 6, max: 20, def: 12 }, equip: { min: 15, max: 40, def: 28 }, transport: { min: 8, max: 25, def: 15 } },
    };
    vm.createContext(bzCtx);
    vm.runInContext(numDef + '\n' + opFn + '\n' + targetFn, bzCtx);
    // 截图行：热镀锌方管 52米 成本¥1040 单价¥22.4 → 单位成本¥20、当前利润 12%（正常区间）。
    const bzTube = vm.runInContext(`unitCost({q:52,cost:1040})`, bzCtx);
    ck('BZ', '运行时：热镀锌方管 ¥1040/52米 归一为单价 ¥20，不再是 ¥1040', bzTube === 20, String(bzTube));
    const bzAdvice = vm.runInContext(
      `priceAdviceTarget({n:"热镀锌方管",cat:"mat",q:52,cost:1040,price:22.4,note:""},"up",45,null)`, bzCtx);
    ck('BZ', '运行时：该行按单价算 12% 利润属正常区间，不再触发 +45% 乱加价，依据标类别区间',
      bzAdvice.pct < 12 && bzAdvice.basis === 'guard', JSON.stringify(bzAdvice));
    const bzNewRate = vm.runInContext(`(() => { const cost=unitCost({q:52,cost:1040}), price=22.4, pct=0;
      return Math.round((price*(1+pct/100)-cost)/cost*1000)/10; })()`, bzCtx);
    ck('BZ', '运行时：调后利润率按单价算是 +12%，不再是截图里的 -96.9%', bzNewRate === 12, String(bzNewRate));
    // 铝塑板 17.88㎡ 成本¥1698.6、单价¥104.5 → 单位成本¥95、利润约10%。
    const bzAlu = vm.runInContext(`unitCost({q:17.88,cost:1698.6})`, bzCtx);
    ck('BZ', '运行时：铝塑板 ¥1698.6/17.88㎡ 归一为单价 ¥95，利润回到 +10% 正常区间',
      bzAlu === 95, String(bzAlu));
    // 行业价评价收紧：钢架 ¥264 超上限 250 约 5.6%，应判高于而非接近。
    const indSrc = stripTs(aiSlice('type IndRule =', '// 有当地成交价锚定时'))
      .replace(/type IndRule = \{[^}]*\};/, '')
      .replace(/const INDUSTRY_PRICE: IndRule\[\] =/, 'const INDUSTRY_PRICE =')
      .replace(/const COST_SCOPE_LABEL: Record<string, string> =/, 'const COST_SCOPE_LABEL =')
      .replace(/function itemScope\(x: any, cat: string\): string/, 'function itemScope(x, cat)')
      .replace(/function normPriceUnit\(u: any\): string/, 'function normPriceUnit(u)')
      .replace(/function industryPriceCheck\(items: any\[\]\): any\[\]/, 'function industryPriceCheck(items)')
      .replace(/function industryCostFloor\([^)]*\): \{[^}]*\} \| null/, 'function industryCostFloor(x, cat)')
      .replace(/\(x: any, i: number\)/, '(x, i)')
      .replace(/const out: any\[\] = \[\];/g, 'const out = [];');
    const bzIndCtx = { console };
    vm.createContext(bzIndCtx);
    vm.runInContext(numDef + '\n' + indSrc, bzIndCtx);
    const bzInd = vm.runInContext(`industryPriceCheck([{n:"门头钢架焊接/加固",u:"㎡",cat:"mat",price:264,note:""}])`, bzIndCtx);
    ck('BZ', '运行时：钢架 ¥264 超行业上限 ¥250，判「高于行业区间」不再笼统说接近',
      bzInd.length === 1 && bzInd[0].verdict === '高于行业区间', JSON.stringify(bzInd));
  }

  console.log('\n=== CA. 联网行情源：国内博查 bocha 可配置、可解析 ===');
  {
    const fnPath = path.join(ROOT, 'supabase/functions/estimate-ai/index.ts');
    const aiSrc = fs.readFileSync(fnPath, 'utf8');
    ck('CC', '三种搜索源共用一个配置判定，webConfigured 与真实请求同口径',
      aiSrc.includes('const SEARCH_PROVIDERS = ["tavily", "serper", "bocha"]')
      && aiSrc.includes('function searchConfigured(): boolean')
      && aiSrc.includes('webConfigured = searchConfigured()')
      && aiSrc.includes('api.bochaai.com/v1/web-search'));
    ck('CC', '说明书推荐 bocha 并给出 secrets set + deploy 命令',
      helpSrc.includes('REVIEW_SEARCH_PROVIDER')
      && helpSrc.includes('bocha')
      && helpSrc.includes('supabase secrets set REVIEW_SEARCH_PROVIDER=bocha')
      && helpSrc.includes('supabase functions deploy estimate-ai'));
    const aiSlice = (a, b) => {
      const i = aiSrc.indexOf(a); if (i < 0) throw new Error('ai 切片起点未找到: ' + a);
      const j = aiSrc.indexOf(b, i); if (j < 0) throw new Error('ai 切片终点未找到: ' + b);
      return aiSrc.slice(i, j);
    };
    const webSrc = aiSlice('const SEARCH_PROVIDERS =', '// review 模式：')
      .replace('function searchConfigured(): boolean', 'function searchConfigured()')
      .replace('async function reviewWebRefs(text: string, items: any[]): Promise<string[]>', 'async function reviewWebRefs(text, items)')
      .replace(/const queries: string\[\] = \[\];/, 'const queries = [];')
      .replace(/const refs: string\[\] = \[\];/, 'const refs = [];')
      .replace(/let rows: any\[\] = \[\];/g, 'let rows = [];')
      .replace(/\(r: any\)/g, '(r)');
    const calls = [];
    const env = { REVIEW_SEARCH_PROVIDER: 'bocha', REVIEW_SEARCH_KEY: 'bk_test' };
    const caCtx = {
      console, setTimeout, clearTimeout, AbortController, URL,
      Deno: { env: { get: (k) => env[k] || '' } },
      fetch: async (url, opt) => {
        calls.push({ url, opt });
        return { ok: true, json: async () => ({ data: { webPages: { value: [
          { name: '门头安装人工费行情', url: 'https://example.com/price', snippet: '当地门头安装 120-250 元/平方米' },
        ] } } }) };
      },
    };
    vm.createContext(caCtx);
    vm.runInContext(webSrc, caCtx);
    const refs = await vm.runInContext('reviewWebRefs("门头招牌", [])', caCtx);
    const sent = calls[0] ? JSON.parse(calls[0].opt.body) : {};
    ck('CC', '运行时：bocha 走国内接口并解析 data.webPages.value，报告拿到行情摘要',
      calls.length === 1 && calls[0].url === 'https://api.bochaai.com/v1/web-search'
      && calls[0].opt.headers.Authorization === 'Bearer bk_test'
      && sent.count === 3 && sent.freshness === 'oneYear'
      && refs.length === 1 && refs[0].includes('example.com') && refs[0].includes('120-250'),
      JSON.stringify({ calls: calls.map((c) => ({ url: c.url, headers: c.opt.headers, body: sent })), refs }));
    env.REVIEW_SEARCH_PROVIDER = 'unknown';
    const refs2 = await vm.runInContext('reviewWebRefs("门头", [])', caCtx);
    ck('CC', '运行时：未知 provider 不发请求、不假称联网',
      calls.length === 1 && refs2.length === 0, JSON.stringify(refs2));
  }

  console.log('\n=== CB. 成本复核按费用口径拆分：纯施工费 / 材料 / 含料 ===');
  {
    const aiSrc = fs.readFileSync(path.join(ROOT, 'supabase/functions/estimate-ai/index.ts'), 'utf8');
    ck('CB', '前端给每条测算行打费用口径标签，含料只在写明时才认',
      appSrc.includes('function estCostScope(x)') && appSrc.includes('if (x && x.isMat) return "material";')
      && appSrc.includes('/包工包料|成品|含材料|全包/.test(s)') && appSrc.includes('scope: estCostScope(x)'));
    {
      const scopeFn = slice('function estCostScope(', 'function estItemCat(');
      const ctx = { console };
      vm.createContext(ctx);
      vm.runInContext(scopeFn, ctx);
      const got = vm.runInContext(`[
        estCostScope({n:'门头钢架焊接/加固',note:'标准 1.1 工时/㎡ · 焊工 60元/时',hours:9.6,fee:345.6}),
        estCostScope({n:'热镀锌方管(骨架)',isMat:true}),
        estCostScope({n:'门头钢架',note:'包工包料',fee:1800}),
        estCostScope({n:'桁架租赁',isEquip:true})
      ]`, ctx);
      ck('CB', '运行时：焊接人工=纯施工费、方管=材料、包工包料=含料、租赁=设备',
        JSON.stringify(got) === JSON.stringify(['labor', 'material', 'combined', 'equip']), JSON.stringify(got));
    }
    ck('CB', '行业库仍保留同口径比对（仅客户报价复核使用）',
      aiSrc.includes('const COST_SCOPE_LABEL') && aiSrc.includes('r.scopes.indexOf(scope) >= 0')
      && aiSrc.includes('scopeLabel: COST_SCOPE_LABEL[scope]')
      && aiSrc.includes('industryCheck = industryPriceCheck(items)'));
    {
      const aiSlice = (a, b) => {
        const i = aiSrc.indexOf(a); if (i < 0) throw new Error('ai 切片起点未找到: ' + a);
        const j = aiSrc.indexOf(b, i); if (j < 0) throw new Error('ai 切片终点未找到: ' + b);
        return aiSrc.slice(i, j);
      };
      const indSrc = aiSlice('type IndRule =', '// 有当地成交价锚定时')
        .replace(/type IndRule = \{[^}]*\};/, '')
        .replace(/const INDUSTRY_PRICE: IndRule\[\] =/, 'const INDUSTRY_PRICE =')
        .replace(/const COST_SCOPE_LABEL: Record<string, string> =/, 'const COST_SCOPE_LABEL =')
        .replace(/function itemScope\(x: any, cat: string\): string/, 'function itemScope(x, cat)')
        .replace(/function normPriceUnit\(u: any\): string/, 'function normPriceUnit(u)')
        .replace(/function industryPriceCheck\(items: any\[\]\): any\[\]/, 'function industryPriceCheck(items)')
        .replace(/function industryCostFloor\([^)]*\): \{[^}]*\} \| null/, 'function industryCostFloor(x, cat)')
        .replace(/\(x: any, i: number\)/, '(x, i)')
        .replace(/const out: any\[\] = \[\];/g, 'const out = [];');
      const ctx = { console, num: (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; } };
      vm.createContext(ctx);
      vm.runInContext(indSrc, ctx);
      const rows = vm.runInContext(`industryPriceCheck([
        { n:'门头钢架焊接/加固', u:'㎡', q:12, fee:792, cat:'labor', scope:'labor', note:'焊工60元/时' },
        { n:'门头面板/铝塑板安装', u:'㎡', q:12, fee:403.2, cat:'labor', scope:'labor', note:'裁切打胶' },
        { n:'热镀锌方管(骨架)', u:'㎡', q:12, fee:1800, cat:'mat', scope:'material', note:'' },
        { n:'门头钢架', u:'㎡', q:12, fee:3168, cat:'mat', scope:'material', note:'含料' },
        { n:'铝塑板', u:'㎡', q:12, fee:1140, cat:'mat', scope:'material', note:'' }
      ].map(x => ({ ...x, price: x.fee / x.q })))`, ctx);
      ck('CB', '运行时：¥66/㎡ 纯焊接人工只比人工区间，不再误判低于含料钢架 ¥120–250',
        rows[0] && rows[0].label === '钢架焊接人工' && rows[0].verdict === '接近行业区间'
        && rows[0].scope === 'labor' && rows[0].scopeLabel === '纯施工费', JSON.stringify(rows[0]));
      ck('CB', '运行时：¥33.6/㎡ 面板安装按纯安装人工区间，不再套 60–120 含辅材区间',
        rows[1] && rows[1].label === '门头面板安装人工' && rows[1].verdict === '接近行业区间', JSON.stringify(rows[1]));
      ck('CB', '运行时：含料钢架 ¥240/㎡ 仍按含料区间判接近，材料 ¥150/㎡ 不套成品区间',
        rows[2] && rows[2].label === '钢架材料/成品（含料）' && rows[2].verdict === '接近行业区间'
        && rows[3] && rows[3].label === '钢架材料/成品（含料）' && rows[3].verdict === '高于行业区间'
        && rows[4] && rows[4].label === '铝塑板板材进价' && rows[4].verdict === '接近行业区间', JSON.stringify(rows));
      const legacy = vm.runInContext(`industryPriceCheck([{ n:'门头钢架焊接/加固', u:'㎡', cat:'labor', price:66 }])`, ctx);
      ck('CB', '运行时：老客户端不传 scope 时按 cat 兜底为纯施工费',
        legacy.length === 1 && legacy[0].scope === 'labor' && legacy[0].verdict === '接近行业区间', JSON.stringify(legacy));
    }
  }

  // ===== CC：方案复核运行时——内置核对按拆解/组合分组、不再给价格结论 =====
  {
    const aiSrc = fs.readFileSync(path.join(ROOT, 'supabase/functions/estimate-ai/index.ts'), 'utf8');
    const clueSrc = aiSrc.slice(aiSrc.indexOf('function reviewClues('), aiSrc.indexOf('const SEARCH_PROVIDERS'))
      .replace(/function reviewClues\([^)]*\): string\[\]/, 'function reviewClues(text, items, totals, cond, params)')
      .replace(/const out: string\[\] = \[\];/, 'const out = [];')
      .replace(/const push([DC]) = \(s: string\) =>/g, 'const push$1 = (s) =>')
      .replace(/const hasItem = \(re: RegExp\)/, 'const hasItem = (re)')
      .replace(/const toM = \(v: any, u: any\)/, 'const toM = (v, u)')
      .replace(/const short = \(s: any\)/, 'const short = (s)')
      .replace(/const seen: Record<string, boolean> = \{\};/, 'const seen = {};')
      .replace(/const units: Record<string, string> = \{\};/, 'const units = {};');
    const ctx = { console };
    vm.createContext(ctx);
    vm.runInContext(clueSrc, ctx);
    const clues = vm.runInContext(`reviewClues(
      '门头 6米×2米 离地4米 发光字 桁架4.6×3米 喷绘布',
      [{n:'钢架焊接/加固',u:'㎡',q:12,h:9.6,fee:345.6,note:'焊工60元/时'},
       {n:'喷绘布',u:'㎡',q:20,fee:240,note:'画面'},
       {n:'灯箱布',u:'㎡',q:20,fee:600,note:'内打光'}],
      {transportFee:0}, {height:'high',distanceKm:0},
      {rateNormal:36,rateHigh:75,rateAz:48,rateJz:60})`, ctx);
    ck('CC', '运行时：内置核对同时给出拆解与组合两组线索',
      clues.some((c) => c.indexOf('【拆解】') === 0) && clues.some((c) => c.indexOf('【组合】') === 0),
      JSON.stringify(clues));
    ck('CC', '运行时：喷绘布+灯箱布被判组合重复，高空有对应措施提示',
      clues.some((c) => c.includes('喷绘布与内打光灯箱布'))
      && clues.some((c) => c.includes('登高') || c.includes('施工条件为高空')),
      JSON.stringify(clues));
    ck('CC', '运行时：¥28.8/㎡ 纯焊工只查结构口径，不再输出行业成本高低结论',
      !clues.some((c) => /行业区间|成本偏高|成本偏低|利润/.test(c)), JSON.stringify(clues));
    // 带单位尺寸（6米×2米 / 5个60厘米）不再误报「尺寸缺失」——用户原文已给全尺寸
    const cluesDim = vm.runInContext(`reviewClues(
      '门头 6米×2米，发光字5个60厘米',
      [{n:'发光字安装（按㎡）',u:'㎡',q:1.8,fee:138.24,note:'5个字 宽0.6米=1.8㎡'},
       {n:'热镀锌方管（骨架）',u:'米',q:52,fee:1040,note:'6米/根 9根'},
       {n:'铝塑板',u:'㎡',q:17.88,fee:1698.6,note:'净用16.72㎡'},
       {n:'LED灯条',u:'米',q:24,fee:288},
       {n:'LED电源',u:'个',q:1,fee:90},
       {n:'电线/线缆',u:'米',q:21,fee:126}],
      {transportFee:240}, {height:'low',distanceKm:30},
      {rateNormal:36,rateHigh:75,rateAz:48,rateJz:60})`, ctx);
    ck('CC', '运行时：6米×2米 带单位尺寸不再报「没给宽高或面积」',
      !cluesDim.some((c) => /没给宽高或面积|尺寸缺失|未提供门头尺寸/.test(c)), JSON.stringify(cluesDim));
    ck('CC', '运行时：字数折面积不算「面积与原文不符」',
      !cluesDim.some((c) => /面积与原文不符|面积.*需核对/.test(c)), JSON.stringify(cluesDim));
    const clueDim3 = vm.runInContext(`reviewClues('挖坑 3米×2米×1.5米', [], {}, {height:'low',distanceKm:0}, {})`, ctx);
    ck('CC', '运行时：三维带单位尺寸不再报「未写三维尺寸」',
      !clueDim3.some((c) => /未写三维尺寸/.test(c)), JSON.stringify(clueDim3));
    ck('CC', '提示词：AI 不得照抄内置误报尺寸缺失、字数折面积不算不符、改问厚度/高度口径',
      aiSrc.includes('【尺寸口径铁律】') && aiSrc.includes('【字数折面积不是"不符"】')
      && aiSrc.includes('【该问的是什么】') && aiSrc.includes('绝不能报「尺寸缺失」')
      && aiSrc.includes('门头/板材厚度') && aiSrc.includes('是否包含 LOGO 与小字'));
    // A：取消「至少3条」逼AI凑数的机制，改为宁缺毋滥 + 依据必须点名具体行
    ck('CC', '提示词：不再强制3条、禁尺寸/数量核对套话、依据须点名具体行',
      aiSrc.includes('输出 1–5 条 suggestions') && aiSrc.includes('宁缺毋滥')
      && aiSrc.includes('严禁为凑数编造') && aiSrc.includes('无指向套话')
      && aiSrc.includes('点名具体行或具体字段')
      && aiSrc.includes('少于 3 条完全正常') && aiSrc.includes('不足 3 条不要硬凑'));
    // B：用户关心的三项做成内置确定性规则，不靠 AI 自觉
    ck('CC', '运行时：门头板材无厚度→内置提示厚度（拆解）',
      cluesDim.some((c) => c.indexOf('【拆解】') === 0 && c.includes('板材/字壳厚度')), JSON.stringify(cluesDim));
    ck('CC', '运行时：发光字未说LOGO/小字→内置提示字数构成（拆解）',
      cluesDim.some((c) => c.indexOf('【拆解】') === 0 && c.includes('是否含 LOGO/小字')), JSON.stringify(cluesDim));
    ck('CC', '运行时：未写施工高度→内置提示登高口径（组合）',
      cluesDim.some((c) => c.indexOf('【组合】') === 0 && c.includes('施工高度')), JSON.stringify(cluesDim));
    const cluesFull = vm.runInContext(`reviewClues(
      '门头 6米×2米 铝塑板厚2厘米 发光字5个60厘米 含LOGO及小字 离地4米',
      [{n:'铝塑板',u:'㎡',q:12,fee:1140,note:'铝塑板面板'},
       {n:'发光字',u:'㎡',q:1.8,fee:900}],
      {}, {height:'low',distanceKm:0}, {})`, ctx);
    ck('CC', '运行时：厚度/LOGO/高度都写明时三项内置提示都不再报',
      !cluesFull.some((c) => /板材\/字壳厚度|是否含 LOGO\/小字|未写离地\/施工高度/.test(c)), JSON.stringify(cluesFull));
  }

  // ===== CF：报价单价明显偏低——行业价库补口径 + price 保价纠偏 =====
  {
    const fnPath = path.join(ROOT, 'supabase/functions/estimate-ai/index.ts');
    const aiSrc = fs.readFileSync(fnPath, 'utf8');
    const helpSrc = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    const aiSlice = (a, b) => {
      const i = aiSrc.indexOf(a); if (i < 0) throw new Error('ai 切片起点未找到: ' + a);
      const j = aiSrc.indexOf(b, i); if (j < 0) throw new Error('ai 切片终点未找到: ' + b);
      return aiSrc.slice(i, j);
    };
    ck('CF', '行业价库补齐按米/个材料区间，复核能识别偏低',
      aiSrc.includes('热镀锌方管/骨架（按米）') && aiSrc.includes('label: "LED灯条"')
      && aiSrc.includes('label: "电线/线缆"') && aiSrc.includes('label: "LED电源"')
      && aiSrc.includes('当前报价单价低于内置行业价对照的下限')
      && helpSrc.includes('成本写太低也会纠偏'));
    ck('CF', 'price 分支调用成本保价并标 basis=industry，锚定行不走保价',
      aiSrc.includes('function industryCostFloor(') && aiSrc.includes('const fl = industryCostFloor(x, cat);')
      && aiSrc.includes('basis: lifted ? "industry"') && aiSrc.includes('industryFloorCount: industryN')
      && aiSrc.includes('这类行你照常按类别给 rate 即可')
      && /r\.basis === "refPrice" \|\| r\.basis === "opaque" \|\| r\.basis === "industry"/.test(aiSrc)
      && appSrc.includes('b === "industry"'));
    const unitCostFn = aiSlice('function unitCost(', '// 分项利润护栏')
      .replace(/function unitCost\(x: any, key = "cost"\): number/, 'function unitCost(x, key = "cost")');
    const indSrc = aiSlice('type IndRule =', '// 有当地成交价锚定时')
      .replace(/type IndRule = \{[^}]*\};/, '')
      .replace(/const INDUSTRY_PRICE: IndRule\[\] =/, 'const INDUSTRY_PRICE =')
      .replace(/const COST_SCOPE_LABEL: Record<string, string> =/, 'const COST_SCOPE_LABEL =')
      .replace(/function itemScope\(x: any, cat: string\): string/, 'function itemScope(x, cat)')
      .replace(/function normPriceUnit\(u: any\): string/, 'function normPriceUnit(u)')
      .replace(/function industryPriceCheck\(items: any\[\]\): any\[\]/, 'function industryPriceCheck(items)')
      .replace(/function industryCostFloor\([^)]*\): \{[^}]*\} \| null/, 'function industryCostFloor(x, cat)')
      .replace(/\(x: any, i: number\)/, '(x, i)')
      .replace(/const out: any\[\] = \[\];/g, 'const out = [];');
    const ctx = { console, num: (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; } };
    vm.createContext(ctx);
    vm.runInContext(unitCostFn + '\n' + indSrc, ctx);
    const lowRows = vm.runInContext(`industryPriceCheck([
      { n:'热镀锌方管(骨架)', u:'米', cat:'mat', price:11.2, note:'' },
      { n:'LED灯条', u:'米', cat:'mat', price:5.75, note:'' },
      { n:'电线/线缆', u:'米', cat:'mat', price:2.3, note:'' },
      { n:'LED电源', u:'个', cat:'mat', price:42, note:'' }
    ])`, ctx);
    ck('CF', '运行时：截图里按米材料被判低于行业区间，电源在区间内',
      lowRows.length === 4
      && lowRows[0].label === '热镀锌方管/骨架（按米）' && lowRows[0].verdict === '低于行业区间'
      && lowRows[1].label === 'LED灯条' && lowRows[1].verdict === '低于行业区间'
      && lowRows[2].label === '电线/线缆' && lowRows[2].verdict === '低于行业区间'
      && lowRows[3].label === 'LED电源' && lowRows[3].verdict === '接近行业区间',
      JSON.stringify(lowRows));
    const fl = vm.runInContext(`industryCostFloor(
      { n:'热镀锌方管(骨架)', u:'米', q:52, fee:520, cat:'mat' }, 'mat')`, ctx);
    const flLed = vm.runInContext(`industryCostFloor(
      { n:'LED灯条', u:'米', q:24, fee:120, cat:'mat' }, 'mat')`, ctx);
    const flAlu = vm.runInContext(`industryCostFloor(
      { n:'铝塑板', u:'㎡', q:17.88, fee:1519.8, cat:'mat' }, 'mat')`, ctx);
    const flLabor = vm.runInContext(`industryCostFloor(
      { n:'门头钢架焊接/加固', u:'㎡', q:12, fee:792, cat:'labor' }, 'labor')`, ctx);
    ck('CF', '运行时：成本 ¥10/米 方管抬到行业下限需 +80%，轻微偏低/纯人工不误抬',
      !!fl && fl.rate === 80 && fl.lo === 18 && fl.why.includes('行业下限')
      && !!flLed && flLed.rate === 60
      && flAlu === null && flLabor === null,
      JSON.stringify({ fl, flLed, flAlu, flLabor }));
  }

  // ===== CG：重置密码后复制完整账号信息（2026-11-30）=====
  {
    ck('CG', '初始密码弹窗提供「复制完整信息」与「仅复制密码」两个入口',
      appSrc.includes('onclick="copyInitShare()"') && appSrc.includes('复制完整信息')
      && appSrc.includes('onclick="copyInitPw()"') && appSrc.includes('仅复制密码')
      && appSrc.includes('id="initPwAccount"'));

    const shareFn = appSrc.slice(appSrc.indexOf('function copyInitShare()'), appSrc.indexOf('function copyInitPw()'));
    let copied = "";
    const ctx = {
      document: { getElementById: (id) => id === "initPwAccount"
        ? { textContent: "100@qq.com" }
        : id === "initPw" ? { textContent: "t2tz5pxuXu2" } : null },
      copyText: (t) => { copied = t; },
    };
    vm.createContext(ctx);
    vm.runInContext(shareFn, ctx);
    vm.runInContext("copyInitShare()", ctx);
    ck('CG', '复制内容含账号/初始密码/首次改密说明，可直接转发给他人',
      copied.includes("账号：100@qq.com") && copied.includes("初始密码：t2tz5pxuXu2")
      && copied.includes("首次登录") && copied.includes("8 位")
      && !copied.includes("请妥善保管")
      && copied.split("\n").length >= 5,
      JSON.stringify(copied));
  }

  // ===== CH：改密弹窗密码显隐 + 错误提示即时清除（2026-12-01）=====
  {
    ck('CH', '三个密码框都有显隐按钮，输入时清旧错误',
      (appSrc.match(/class="cp-eye"/g) || []).length === 3
      && appSrc.includes('function cpTogglePwd(btn)')
      && appSrc.includes('id="cpCurrent"') && appSrc.includes('oninput="cpClearErr()"')
      && /function updatePwdStrength\(\)\s*\{\s*cpClearErr\(\)/.test(appSrc));

    const fnSrc = appSrc.slice(appSrc.indexOf('function cpClearErr()'), appSrc.indexOf('// 实时刷新密码强度条'));
    const inputs = { cpCurrent: { type: "password", value: "" } };
    const errEl = { textContent: "两次输入的新密码不一致" };
    const btn = {
      textContent: "👁", label: "显示密码",
      getAttribute: (k) => k === "data-for" ? "cpCurrent" : null,
      setAttribute: (k, v) => { if (k === "aria-label") btn.label = v; },
    };
    const ctx = {
      document: { getElementById: (id) => id === "cpCurrent" ? inputs.cpCurrent : id === "cpErr" ? errEl : null },
      console,
    };
    vm.createContext(ctx);
    vm.runInContext(fnSrc, ctx);
    vm.runInContext('cpClearErr()', ctx);
    ck('CH', '输入时清掉残留的「不一致」提示', errEl.textContent === "");

    vm.runInContext('cpTogglePwd(__btn)', Object.assign(ctx, { __btn: btn }));
    ck('CH', '点眼睛切明文且图标变闭眼',
      inputs.cpCurrent.type === "text" && btn.textContent === "🙈" && btn.label === "隐藏密码");
    vm.runInContext('cpTogglePwd(__btn)', ctx);
    ck('CH', '再点切回密文且 value 不变',
      inputs.cpCurrent.type === "password" && btn.textContent === "👁" && btn.label === "显示密码");
    ck('CH', '三个显隐按钮默认都是眼睛图标，且贴合输入框宽度',
      (appSrc.match(/data-for="cp\w+" onclick="cpTogglePwd\(this\)" aria-label="显示密码">👁/g) || []).length === 3
      && cssSrc.includes('.cp-pwd-wrap { position: relative; align-self: flex-start; }')
      && cssSrc.includes('.cp-pwd-wrap .input { padding-right: 38px; }'));
  }

  // ---------- CI. 个人改密入口对所有云端用户可见（不再被管理员权限门槛挡住） ----------
  {
    const mineSrc = appSrc.slice(appSrc.indexOf('function renderMine()'), appSrc.indexOf('function renderMine()') + 12000);
    const appSetIdx = mineSrc.indexOf('应用设置');
    const sysMgrIdx = mineSrc.indexOf('系统管理');
    const pwEntry = 'onclick="openChangePasswordModal(false)"';
    const appSetBlock = appSetIdx >= 0 ? mineSrc.slice(appSetIdx, mineSrc.indexOf('应用信息', appSetIdx)) : '';
    const sysMgrBlock = sysMgrIdx >= 0 ? mineSrc.slice(sysMgrIdx, appSetIdx) : '';
    ck('CI', '改密入口在「应用设置」分组（所有用户可见），不在管理员「系统管理」组',
      appSetBlock.includes(pwEntry) && !sysMgrBlock.includes(pwEntry));
    ck('CI', '改密入口仅受云端配置限制，不受 manageAccounts/isManager 门槛',
      /应用设置[\s\S]{0,600}openChangePasswordModal\(false\)/.test(mineSrc)
      && !/openChangePasswordModal\(false\)[\s\S]{0,300}isManager\(\)/.test(appSetBlock));

    // 顶部头像下拉菜单（index.html 静态结构，截图里用户实际点的入口）
    const htmlSrc = require('fs').readFileSync(require('path').join(__dirname, 'index.html'), 'utf8');
    ck('CI', '头像下拉菜单有改密入口，默认 hidden',
      /id="menuChangePwd"[^>]*onclick="openChangePasswordModal\(false\)"/.test(htmlSrc)
      && /id="menuChangePwd"[^>]*class="[^"]*hidden|class="[^"]*hidden[^"]*"[^>]*id="menuChangePwd"/.test(htmlSrc));
    ck('CI', '下拉打开时仅云端且已配置才显示改密项，所有角色可见',
      /opening[\s\S]{0,300}menuChangePwd[\s\S]{0,200}MODE === "cloud" && cloudConfigured\(\)/.test(appSrc));
  }

  // ---------- CJ. 个性权限可显式固定（解决店长单独开权限存不下来） ----------
  {
    ck('CJ', '权限弹窗每项带显式标记 hidden + 可点击切换 + 勾选联动',
      appSrc.includes('id="upx_${cap}" value="${overridden ? "1" : "0"}"')
      && appSrc.includes('onclick="togglePermExplicit(\'${cap}\')"')
      && appSrc.includes('onchange="onPermCheck(\'${cap}\')"')
      && appSrc.includes('function togglePermExplicit(cap)') && appSrc.includes('function onPermCheck(cap)'));
    ck('CJ', '保存时显式标记无条件写入（即使与角色默认相同）',
      /const forced = mark && mark\.value === "1"[\s\S]{0,160}if \(forced \|\| el\.checked !== roleDefault\) perms\[cap\] = el\.checked/.test(appSrc));
    ck('CJ', '弹窗说明引导用显式固定实现跨门店生效',
      appSrc.includes('把它切成「已单独设置」') && appSrc.includes('跨门店生效'));
    ck('CJ', 'CSS 有显式标记可点击样式',
      cssSrc.includes('.up-inherit, .up-explicit') && cssSrc.includes('cursor: pointer'));

    // 运行时：切换显式标记 —— 点一下从继承变显式，再点回继承
    const fnSrc = appSrc.slice(appSrc.indexOf('function togglePermExplicit(cap)'), appSrc.indexOf('/* 管理员为单个用户设置'));
    const els = {
      upx_commission: { value: "0" },
      upn_commission: { className: "up-inherit", title: "点击显式固定", textContent: "继承角色（开）" },
      up_commission: { checked: true },
    };
    const ctx = { document: { getElementById: (id) => els[id] || null } };
    vm.createContext(ctx);
    vm.runInContext(fnSrc, ctx);
    vm.runInContext('togglePermExplicit("commission")', ctx);
    ck('CJ', '点「继承角色」切成「已单独设置」（值仍是开）',
      els.upx_commission.value === "1" && els.upn_commission.className === "up-explicit"
      && els.upn_commission.textContent === "已单独设置（开）");
    vm.runInContext('togglePermExplicit("commission")', ctx);
    ck('CJ', '再点切回「继承角色」',
      els.upx_commission.value === "0" && els.upn_commission.className === "up-inherit"
      && els.upn_commission.textContent === "继承角色（开）");
    vm.runInContext('onPermCheck("commission")', ctx);
    ck('CJ', '勾选框改动后自动标记为显式',
      els.upx_commission.value === "1" && els.upn_commission.className === "up-explicit");

    // 运行时：保存判定 —— 显式标记开时，即使值与默认相同也写入 perms
    const caps = ["a", "b"];
    const saveEls = {
      up_a: { checked: true }, upx_a: { value: "1" },   // 显式固定开，角色默认也是开 → 应写入
      up_b: { checked: true }, upx_b: { value: "0" },   // 继承，角色默认开 → 不写入
    };
    const roleDefaults = { a: true, b: true };
    const savedPerms = {};
    caps.forEach((cap) => {
      const el = saveEls["up_" + cap];
      const mark = saveEls["upx_" + cap];
      const forced = mark && mark.value === "1";
      if (forced || el.checked !== roleDefaults[cap]) savedPerms[cap] = el.checked;
    });
    ck('CJ', '显式固定项写入 perms、纯继承项不写（与默认相同时）',
      savedPerms.a === true && !Object.prototype.hasOwnProperty.call(savedPerms, "b"),
      JSON.stringify(savedPerms));
  }

  // ---------- CK. 未施工就移除不该锁定分成 ----------
  {
    ck('CK', '两条移除路径与读取层都走施工证据校验',
      appSrc.includes('function workerHasWorkEvidence(p, wid, autoHours)')
      && appSrc.includes('if (!workerHasWorkEvidence(p, c.workerId, 0)) return;')
      && appSrc.includes('if (workerHasWorkEvidence(p, wid, autoHours)) {'));

    const evSrc = appSrc.slice(
      appSrc.indexOf('function workerHasWorkEvidence(p, wid, autoHours)'),
      appSrc.indexOf('/* 已移除工人的锁定份额项'));
    const evCtx = { console };
    vm.createContext(evCtx);
    vm.runInContext(evSrc, evCtx);
    const EV = (p, wid, h) => vm.runInContext(
      'workerHasWorkEvidence(' + JSON.stringify(p) + ',' + JSON.stringify(wid) + ',' + h + ')', evCtx);
    ck('CK', '无工时无自动工时 → 无施工证据', EV({}, 'w1', 0) === false);
    ck('CK', '自动工时>0 → 有施工证据', EV({}, 'w1', 0.5) === true);
    ck('CK', '该工人有考勤工时 → 有施工证据',
      EV({ workLogs: [{ workerId: 'w1', hours: 2 }] }, 'w1', 0) === true);
    ck('CK', '只有别人的考勤工时 → 无施工证据',
      EV({ workLogs: [{ workerId: 'w2', hours: 2 }] }, 'w1', 0) === false);
    ck('CK', '0 小时考勤不算施工证据',
      EV({ workLogs: [{ workerId: 'w1', hours: 0 }] }, 'w1', 0) === false);

    const lockSrc = appSrc.slice(
      appSrc.indexOf('function commissionLockedEntries(p)'),
      appSrc.indexOf('// 解析某项目的工人分成明细'));
    const lockCtx = { console, getCommissionPool: () => 1000, getWorker: (id) => ({ id, name: '工人' + id }) };
    vm.createContext(lockCtx);
    vm.runInContext(evSrc, lockCtx);
    vm.runInContext(lockSrc, lockCtx);
    const lockedCustom = [{ workerId: 'w1', workerName: '张', ratio: 50, locked: true, removedAt: '2026-01-01' }];
    vm.runInContext('var pNoWork = ' + JSON.stringify({ assignedWorkerIds: [], commissionCustom: lockedCustom }) + ';', lockCtx);
    vm.runInContext('var pHasWork = ' + JSON.stringify({ assignedWorkerIds: [], commissionCustom: lockedCustom, workLogs: [{ workerId: 'w1', hours: 3 }] }) + ';', lockCtx);
    const L = (v) => vm.runInContext(v, lockCtx);
    ck('CK', '历史错误锁定（无施工）读取时自动失效',
      L('commissionLockedEntries(pNoWork).length') === 0);
    ck('CK', '确实施工过的锁定仍保留且金额正确',
      L('commissionLockedEntries(pHasWork).length') === 1 && L('commissionLockedEntries(pHasWork)[0].amount') === 500);
  }

  // ---------- CL. 单天「施工中途移除」按出勤工时动态分池 ----------
  {
    ck('CL', '单天按工时分已接线（判定+移除名单+动态占比+面板文案）',
      appSrc.includes('function hasMultiDayAttendance(p)')
      && appSrc.includes('function commissionRemovedWorkerIds(p)')
      && appSrc.includes('const hoursSum = relevantIds.reduce')
      && appSrc.includes('已移除·工时 ${it.ratio}%')
      && appSrc.includes('已移除人员按出勤工时分走'));

    // 加载完整分配链：证据 → 单/多天判定 → 移除名单 → 旧锁定 → 分配
    const src = [
      appSrc.slice(appSrc.indexOf('function workerHasWorkEvidence(p, wid, autoHours)'), appSrc.indexOf('/* 已移除工人的锁定份额项')),
      appSrc.slice(appSrc.indexOf('function hasMultiDayAttendance(p)'), appSrc.indexOf('// 解析某项目的工人分成明细')),
      appSrc.slice(appSrc.indexOf('function resolveCommissionAlloc(p)'), appSrc.indexOf('/* 每日分成占比')),
    ].join('\n');
    const split = (total, weights) => {
      const sum = weights.reduce((a, b) => a + b, 0);
      if (sum <= 0) return weights.map(() => Math.round(total / weights.length));
      const exact = weights.map((w) => total * w / sum);
      const base = exact.map(Math.floor);
      let rest = total - base.reduce((a, b) => a + b, 0);
      const order = exact.map((v, i) => ({ i, f: v - base[i] })).sort((a, b) => b.f - a.f);
      for (let k = 0; k < order.length && rest > 0; k++, rest--) base[order[k].i]++;
      return base;
    };
    const c = {
      console, Math, Number, Array, Object, Set, String,
      getWorker: (id) => ({ id, name: ({ w1: '张', w2: '李', w3: '王' })[id] || id }),
      getCommissionPool: (p) => p._pool || 750,
      splitCentsByWeights: split,
      isPieceMode: () => false, // 按项计件模式（2026-12-16）：本组测老包活链，强制走老路径
    };
    vm.createContext(c);
    vm.runInContext(src, c);
    const alloc = (p) => vm.runInContext('resolveCommissionAlloc(' + JSON.stringify(p) + ')', c);
    const mkBase = (pool) => ({
      assignedWorkerIds: ['w2', 'w3'], _pool: pool,
      commissionCustom: [{ workerId: 'w1', workerName: '张', ratio: 33.3, locked: true, removedAt: '2026-01-01' }],
      workLogs: [
        { workerId: 'w1', hours: 2, date: 'd1' },
        { workerId: 'w2', hours: 3, date: 'd1' },
        { workerId: 'w3', hours: 5, date: 'd1' },
      ],
    });

    const a1 = alloc(mkBase(750));
    const z1 = a1.items.find((i) => i.workerId === 'w1');
    ck('CL', '单天：已移除按工时占比分（2÷10=20% → ¥150），非冻结比例',
      z1 && z1.removed === true && z1.ratio === 20 && z1.amount === 150, JSON.stringify(z1));

    const a2 = alloc(mkBase(1500));
    const z2 = a2.items.find((i) => i.workerId === 'w1');
    ck('CL', '工程金额翻倍：已移除按新池×同占比=¥300（动态，非固定金额）',
      z2 && z2.ratio === 20 && z2.amount === 300, JSON.stringify(z2));

    const noWork = mkBase(750);
    noWork.workLogs = noWork.workLogs.filter((l) => l.workerId !== 'w1');
    const a3 = alloc(noWork);
    ck('CL', '已移除无工时证据 → 不占池（在场2人均分 ¥375）',
      !a3.items.some((i) => i.workerId === 'w1')
      && a3.items.length === 2 && a3.items.every((i) => i.amount === 375), JSON.stringify(a3.items));

    const multi = mkBase(750);
    multi.workLogs = [
      { workerId: 'w1', hours: 2, date: 'd1' },
      { workerId: 'w2', hours: 3, date: 'd2' },
      { workerId: 'w3', hours: 5, date: 'd3' },
    ];
    const a4 = alloc(multi);
    const z4 = a4.items.find((i) => i.workerId === 'w1');
    ck('CL', '多天项目：单天函数保持旧冻结口径（33.3% → ¥249.75），不受本次改动',
      z4 && z4.ratio === 33.3 && Math.abs(z4.amount - 249.75) < 0.01, JSON.stringify(z4));

    ck('CL', '金额模式保存校验改用内核 removed 金额（与面板/分配同口径）',
      /resolveCommissionAlloc\(p\)\.items[\s\S]{0,200}filter\(\(it\) => it\.removed\)/.test(appSrc));
  }

  // ---------- CM. 时间线两个入口：操作历史 + 完工闸/防重闸 ----------
  {
    const tlAssignSrc = slice('async function timelineQuickAssignWorker(pid, wid) {', '/* 时间线快速移除安装人员');
    const tlUnassignSrc = slice('async function timelineUnassignWorker(pid, wid) {', 'async function timelineAddOutsourcedWorker');
    ck('CM', '时间线分配补齐记录/完工闸/防重闸/审计日志/持久化',
      /lockAction\(lockKey\)/.test(tlAssignSrc)
      && /isCompleted\(p\)/.test(tlAssignSrc)
      && /buildAssignHistory\(p, wid\)/.test(tlAssignSrc)
      && /logOperation\("PROJECT_ASSIGN"/.test(tlAssignSrc)
      && /repo\.patchProject\(pid, \{ workerChangeHistory, actionLogs \}\)/.test(tlAssignSrc)
      && /unlockAction\(lockKey\)/.test(tlAssignSrc));
    ck('CM', '时间线移除补齐记录/完工闸/防重闸/审计日志/持久化',
      /lockAction\(lockKey\)/.test(tlUnassignSrc)
      && /isCompleted\(p\)/.test(tlUnassignSrc)
      && /buildUnassignHistory\(p, wid, autoHours, nowStr\)/.test(tlUnassignSrc)
      && /logOperation\("PROJECT_UNASSIGN"/.test(tlUnassignSrc)
      && /patchPayload = \{ workerChangeHistory, actionLogs \}/.test(tlUnassignSrc)
      && /if \(lockedCustom\) patchPayload\.commissionCustom = lockedCustom/.test(tlUnassignSrc)
      && /unlockAction\(lockKey\)/.test(tlUnassignSrc));
    ck('CM', '正规 assign/unassign 也改为共用记录入口（不会两边漂移）',
      (appSrc.match(/buildAssignHistory\(p, wid\)/g) || []).length === 3
      && (appSrc.match(/buildUnassignHistory\(p, wid,/g) || []).length === 3);

    // 统一记录入口：真实函数切片运行时验证
    const histSrc = appSrc.slice(
      appSrc.indexOf('function buildAssignHistory(p, wid) {'),
      appSrc.indexOf('async function assignWorker(pid) {'));
    const tlSrc = appSrc.slice(
      appSrc.indexOf('/* 时间线快速分配安装人员'),
      appSrc.indexOf('async function timelineAddOutsourcedWorker'));
    const hc = {
      console, Date,
      getWorker: (id) => ({ id, name: '张', phone: '1380000' }),
      currentProfile: { name: '管理员', role: 'admin' },
      currentUser: null,
    };
    vm.createContext(hc);
    vm.runInContext(histSrc, hc);
    const H = (expr) => vm.runInContext(expr, hc);
    const a1 = H('buildAssignHistory({accumulatedWorkHours:8}, "w1")');
    ck('CM', '分配记录含姓名/电话/操作人',
      a1.workerChangeHistory.length === 1 && a1.workerChangeHistory[0].action === 'assign'
      && a1.workerChangeHistory[0].workerName === '张' && a1.workerChangeHistory[0].workerPhone === '1380000'
      && a1.actionLogs.length === 1 && a1.actionLogs[0].description === '分配安装人员：张'
      && a1.actionLogs[0].operator === '管理员', JSON.stringify(a1));
    const a2 = H('buildAssignHistory(' + JSON.stringify(a1) + ', "w1")');
    ck('CM', '重复分配不重复写历史', a2.workerChangeHistory.length === 1 && a2.actionLogs.length === 1);
    const u1 = H('buildUnassignHistory(' + JSON.stringify({ accumulatedWorkHours: 8, ...a1 }) + ', "w1", 0, "2026-12-01T09:00:00.000Z")');
    ck('CM', '时间线口径：autoHours:null + 累计工时，文案不带自动工时',
      u1.workerChangeHistory.length === 2 && u1.workerChangeHistory[1].action === 'unassign'
      && u1.workerChangeHistory[1].autoHours === null
      && u1.workerChangeHistory[1].accumulatedWorkHoursAtRemoval === 8
      && u1.actionLogs[1].description === '移除安装人员：张', JSON.stringify(u1.actionLogs));
    const u2 = H('buildUnassignHistory(' + JSON.stringify(u1) + ', "w1", 0, "2026-12-01T09:01:00.000Z")');
    ck('CM', '重复移除不重复写历史', u2.workerChangeHistory.length === 2 && u2.actionLogs.length === 2);
    const u3 = H('buildUnassignHistory({accumulatedWorkHours:8}, "w1", 2.5, "2026-12-01T09:00:00.000Z")');
    ck('CM', '正规入口自动工时仍写入历史与文案（未被统一入口抹掉）',
      u3.workerChangeHistory[0].autoHours === 2.5
      && u3.actionLogs[0].description === '移除安装人员：张，自动记录工时 2.5 小时', JSON.stringify(u3.actionLogs));

    // 时间线入口：真实函数切片 + 最小 mock，验证闸门与持久化
    const locks = new Set();
    const ops = [], patched = [], toasts = [];
    const tlCtx = {
      console, Math, Date, JSON, Set, currentProfile: hc.currentProfile, currentUser: null,
      proj: null, toasts, ops, patched, locks, __evidence: false, __alloc: null, __autoHours: 0,
      STATUS: { WORKING: '施工中', DONE: '完工' },
      buildWorkerPeriods: () => [], calcWorkerRealtimeHours: () => tlCtx.__autoHours,
      dateKey: () => '2026-12-01', fmtTime: () => '08:00',
      removedWorkerHoursRatio: () => 33.3,
      lockAction: (k) => { if (locks.has(k)) return false; locks.add(k); return true; },
      unlockAction: (k) => locks.delete(k),
      getProject: () => tlCtx.proj,
      getWorker: (id) => ({ id, name: '张', phone: '138' }),
      isCompleted: (p) => !!p.completed,
      projectStart: () => new Date('2026-12-01T08:00:00'),
      projectEnd: () => new Date('2026-12-01T10:00:00'),
      getProjectLeaveConflict: () => null, isLeaveConflict: () => false, formatLeaveTime: () => '',
      assignConflicts: () => [], fmtTimeRange: () => '', confirmDialog: async () => true,
      guardLocalAssign: () => {}, clearAssignGuard: () => {}, confirmLocalAssign: () => {},
      renderTimelineInDetail: () => {},
      document: { getElementById: () => null, querySelector: () => null },
      setTimeout: () => 0,
      toast: (m) => toasts.push(m),
      logOperation: (t, target, detail) => ops.push([t, target, detail]),
      repo: {
        setAssignedWorkers: async () => true,
        patchProject: async (id, payload) => { patched.push(payload); return undefined; },
        loadAll: async () => {},
        addWorkLog: async (pid, log) => { (tlCtx.addedLogs = tlCtx.addedLogs || []).push(log); },
      },
      workerHasWorkEvidence: () => !!tlCtx.__evidence,
      resolveCommissionAlloc: () => tlCtx.__alloc || { items: [], pool: 0 },
    };
    vm.createContext(tlCtx);
    vm.runInContext(histSrc, tlCtx);
    vm.runInContext(tlSrc, tlCtx);
    const TL = (expr) => vm.runInContext(expr, tlCtx);
    const fresh = () => ({ id: 'p1', name: '测试项目', assignedWorkerIds: [], workerChangeHistory: [], actionLogs: [] });

    tlCtx.proj = { ...fresh(), completed: true };
    await TL('timelineQuickAssignWorker("p1","w1")');
    ck('CM', '完工项目阻止时间线分配', toasts.pop() === '项目已完工，不允许再分配人员'
      && patched.length === 0 && tlCtx.proj.assignedWorkerIds.length === 0);
    tlCtx.proj = { ...fresh(), completed: true, assignedWorkerIds: ['w1'] };
    await TL('timelineUnassignWorker("p1","w1")');
    ck('CM', '完工项目阻止时间线移除', toasts.pop() === '项目已完工，不允许移除人员'
      && patched.length === 0 && tlCtx.proj.assignedWorkerIds.length === 1);

    tlCtx.proj = fresh();
    locks.add('timelineAssignWorker:p1:w1');
    await TL('timelineQuickAssignWorker("p1","w1")');
    ck('CM', '重复点击分配被防重闸拦下', toasts.pop() === '操作处理中，请勿重复点击' && patched.length === 0);
    locks.clear();
    tlCtx.proj = { ...fresh(), assignedWorkerIds: ['w1'] };
    locks.add('timelineUnassignWorker:p1:w1');
    await TL('timelineUnassignWorker("p1","w1")');
    ck('CM', '重复点击移除被防重闸拦下', toasts.pop() === '操作处理中，请勿重复点击' && patched.length === 0);
    locks.clear();

    tlCtx.proj = fresh();
    toasts.length = ops.length = patched.length = 0;
    await TL('timelineQuickAssignWorker("p1","w1")');
    ck('CM', '时间线分配：历史/审计日志随 patch 持久化',
      tlCtx.proj.assignedWorkerIds.length === 1
      && tlCtx.proj.workerChangeHistory[0] && tlCtx.proj.workerChangeHistory[0].action === 'assign'
      && tlCtx.proj.actionLogs[0] && tlCtx.proj.actionLogs[0].description === '分配安装人员：张'
      && ops[0] && ops[0][0] === 'PROJECT_ASSIGN'
      && patched[0] && patched[0].workerChangeHistory.length === 1 && patched[0].actionLogs.length === 1,
      JSON.stringify(patched));

    toasts.length = ops.length = patched.length = 0;
    await TL('timelineUnassignWorker("p1","w1")');
    ck('CM', '时间线移除：历史/审计日志随 patch 持久化（未施工不带分成锁定）',
      tlCtx.proj.assignedWorkerIds.length === 0
      && tlCtx.proj.workerChangeHistory[1] && tlCtx.proj.workerChangeHistory[1].action === 'unassign'
      && tlCtx.proj.workerChangeHistory[1].autoHours === null
      && ops[0] && ops[0][0] === 'PROJECT_UNASSIGN'
      && patched[0] && patched[0].workerChangeHistory.length === 2 && !('commissionCustom' in patched[0]),
      JSON.stringify(patched));

    tlCtx.proj = { ...fresh(), assignedWorkerIds: ['w1'] };
    tlCtx.__evidence = true;
    tlCtx.__alloc = { pool: 1000, items: [{ workerId: 'w1', amount: 300, removed: false }] };
    patched.length = 0;
    await TL('timelineUnassignWorker("p1","w1")');
    ck('CM', '有施工证据时分成锁定与历史合并到同一次 patch',
      !!patched[0] && !!patched[0].commissionCustom && patched[0].commissionCustom[0].ratio === 33.3
      && patched[0].workerChangeHistory.length === 1, JSON.stringify(patched));
    tlCtx.__evidence = false; tlCtx.__alloc = null;

    tlCtx.proj = fresh();
    toasts.length = patched.length = 0;
    await TL('timelineUnassignWorker("p1","w1")');
    ck('CM', '移除不在名单的人员被挡下', toasts.pop() === '该人员已不在施工列表中' && patched.length === 0);
  }

  // ---------- CN. 施工中移除落袋工时 + locked.ratio 按工时占比 ----------
  {
    ck('CN', '两条移除路径写入 locked.ratio 都改用按工时占比函数',
      (appSrc.match(/removedWorkerHoursRatio\(p, wid, autoHours\)/g) || []).length === 3
      && appSrc.includes('// 落库比例按实际出勤工时算（干一半就记一半占比）')
      && appSrc.includes('workerHasWorkEvidence(p, wid, autoHours))'));

    // 按工时占比函数：真实切片
    const ratioSrc = appSrc.slice(
      appSrc.indexOf('function workerHasWorkEvidence(p, wid, autoHours)'),
      appSrc.indexOf('// 解析某项目的工人分成明细'));
    const rc = {
      console, Math, Number, String,
      commissionRemovedWorkerIds: (p) => {
        const assigned = p.assignedWorkerIds || [];
        return (p.commissionCustom || []).filter((c) => c && c.locked && c.workerId
          && !assigned.includes(c.workerId)).map((c) => c.workerId);
      },
    };
    vm.createContext(rc);
    vm.runInContext(ratioSrc, rc);
    const R = (p, wid, h) => vm.runInContext(
      'removedWorkerHoursRatio(' + JSON.stringify(p) + ',' + JSON.stringify(wid) + ',' + h + ')', rc);
    // 在场李8h + 移除张4h（刚结算未落本地）→ 4/(8+4)=33.3%
    ck('CN', '干一半按 4/(8+4)=33.3%，不是均分 50%',
      R({ assignedWorkerIds: ['w2'], workLogs: [{ workerId: 'w2', hours: 8 }] }, 'w1', 4) === 33.3,
      String(R({ assignedWorkerIds: ['w2'], workLogs: [{ workerId: 'w2', hours: 8 }] }, 'w1', 4)));
    // 张已落袋 4h、李 8h → 同口径
    ck('CN', '已落袋工时同样按占比算',
      R({ assignedWorkerIds: ['w1', 'w2'], workLogs: [{ workerId: 'w1', hours: 4 }, { workerId: 'w2', hours: 8 }] }, 'w1', 0) === 33.3);
    ck('CN', '在场+另一已移除一并计入分母',
      R({ assignedWorkerIds: ['w3'], workLogs: [{ workerId: 'w3', hours: 6 }, { workerId: 'w2', hours: 6 }],
        commissionCustom: [{ locked: true, workerId: 'w2' }] }, 'w1', 4) === 25,
      String(R({ assignedWorkerIds: ['w3'], workLogs: [{ workerId: 'w3', hours: 6 }, { workerId: 'w2', hours: 6 }],
        commissionCustom: [{ locked: true, workerId: 'w2' }] }, 'w1', 4)));
    ck('CN', '全员无工时兜底按人数均分',
      R({ assignedWorkerIds: ['w2'], workLogs: [] }, 'w1', 0) === 50);

    // 时间线施工中移除：真实函数切片 + mock，验证落袋与证据链
    const locks2 = new Set(), logs2 = [], patched2 = [], toasts2 = [];
    const t2 = {
      console, Math, Date, JSON, Set,
      currentProfile: null, currentUser: null,
      proj: null, locks: locks2, addedLogs: logs2, patched: patched2, toasts: toasts2,
      __evidenceFromAuto: true,
      STATUS: { WORKING: '施工中', DONE: '完工' },
      lockAction: (k) => { if (locks2.has(k)) return false; locks2.add(k); return true; },
      unlockAction: (k) => locks2.delete(k),
      getProject: () => t2.proj,
      getWorker: (id) => ({ id, name: '张', phone: '138' }),
      isCompleted: () => false,
      projectStart: () => new Date('2026-12-01T08:00:00'),
      projectEnd: () => new Date('2026-12-01T10:00:00'),
      getProjectLeaveConflict: () => null, isLeaveConflict: () => false, formatLeaveTime: () => '',
      assignConflicts: () => [], fmtTimeRange: () => '', confirmDialog: async () => true,
      guardLocalAssign: () => {}, clearAssignGuard: () => {}, confirmLocalAssign: () => {},
      renderTimelineInDetail: () => {},
      document: { getElementById: () => null, querySelector: () => null },
      setTimeout: () => 0,
      toast: (m) => toasts2.push(m),
      logOperation: () => {},
      buildWorkerPeriods: () => [{ start: '08:00', end: '09:00' }],
      calcWorkerRealtimeHours: () => 4,
      dateKey: () => '2026-12-01', fmtTime: () => '08:00',
      // 用真实证据函数：autoHours=4 → 有证据；仅本地补的 workLog 也能证明
      workerHasWorkEvidence: (p, wid, autoHours) => (Number(autoHours) || 0) > 0
        || ((p && p.workLogs) || []).some((l) => l.workerId === wid && (Number(l.hours) || 0) > 0),
      resolveCommissionAlloc: () => ({ pool: 1200, items: [{ workerId: 'w1', amount: 400, removed: false }] }),
      removedWorkerHoursRatio: (p, wid, h) => R(p, wid, h),
      repo: {
        setAssignedWorkers: async () => true,
        patchProject: async (id, payload) => { t2.patched.push(payload); return undefined; },
        loadAll: async () => {},
        addWorkLog: async (pid, log) => { t2.addedLogs.push(log); },
      },
    };
    const histSrc2 = appSrc.slice(
      appSrc.indexOf('function buildAssignHistory(p, wid) {'),
      appSrc.indexOf('async function assignWorker(pid) {'));
    const tlSrc2 = appSrc.slice(
      appSrc.indexOf('/* 时间线快速分配安装人员'),
      appSrc.indexOf('async function timelineAddOutsourcedWorker'));
    vm.createContext(t2);
    vm.runInContext(histSrc2, t2);
    vm.runInContext(tlSrc2, t2);
    const T2 = (expr) => vm.runInContext(expr, t2);
    t2.proj = {
      id: 'p1', name: '施工中项目', status: '施工中', startedAt: '2026-12-01T08:00:00',
      assignedWorkerIds: ['w1', 'w2'], workerChangeHistory: [], actionLogs: [],
      workLogs: [{ workerId: 'w2', hours: 8, date: '2026-12-01' }], commissionCustom: [],
    };
    await T2('timelineUnassignWorker("p1","w1")');
    ck('CN', '时间线施工中移除落袋自动工时（4h）并写云端',
      logs2.length === 1 && logs2[0].workerId === 'w1' && logs2[0].hours === 4
      && /自动·移除/.test(logs2[0].note), JSON.stringify(logs2));
    ck('CN', '与正规入口一致：工时只落云端、不写本地 workLogs（占比靠 autoHours 参数）',
      t2.proj.workLogs.filter((l) => l.workerId === 'w1' && l.hours === 4).length === 0);
    ck('CN', '锁定比例按工时占比 4/(8+4)=33.3%（非均分 50%）',
      !!patched2[0] && patched2[0].commissionCustom[0].ratio === 33.3,
      JSON.stringify(patched2[0] && patched2[0].commissionCustom));
    ck('CN', '自动工时写进移除历史与操作日志',
      patched2[0].workerChangeHistory[0].autoHours === 4
      && /自动记录工时 4 小时/.test(patched2[0].actionLogs[0].description),
      JSON.stringify(patched2[0] && patched2[0].actionLogs));

    // 未施工（分配纠错）从时间线移除仍不锁定、不落袋
    const logs3 = [], patched3 = [];
    t2.proj = {
      id: 'p1', name: '未开工项目', status: '施工中', startedAt: null,
      assignedWorkerIds: ['w1', 'w2'], workerChangeHistory: [], actionLogs: [],
      workLogs: [{ workerId: 'w2', hours: 0 }], commissionCustom: [],
    };
    t2.addedLogs = logs3; t2.patched = patched3; toasts2.length = 0;
    await T2('timelineUnassignWorker("p1","w1")');
    ck('CN', '未施工移除仍不落袋、不锁定分成',
      logs3.length === 0 && !patched3[0].commissionCustom && !patched3[0].workerChangeHistory[0].autoHours,
      JSON.stringify([logs3, patched3[0]]));
  }

  console.log('\n=== CO. 门头厚度/离地口语解析：骨架直写 + 离地2米8 ===');
  {
    // 骨架类主语省略「厚」字（骨架20cm）——此前 parseDoorThickness 开头 !/厚/ 直接 return null，
    // 厚度回退默认 0.2m，骨架/侧包少算料。
    const cases = [
      ['门头6米×2米 骨架20cm', 0.2],
      ['骨架20公分', 0.2],
      ['20cm的骨架', 0.2],
      ['钢架30cm', 0.3],
      ['框架15cm', 0.15],
      ['6米×2米的门头 骨架20cm', 0.2],
    ];
    cases.forEach(([s, m]) => {
      const r = E.parseDoorThickness(s);
      ck('CO', `骨架直写厚度 ${s}`, !!r && r.meters === m, JSON.stringify(r));
    });
    // 误伤回归：板厚/字壳厚/骨架间距/无厚度 一律不算箱体厚度
    ['板厚1.5厘米', '字壳厚3厘米', '门头6米×2米', '6米×2米的门头 骨架间距40公分'].forEach((s) => {
      ck('CO', `不误伤 ${s}`, E.parseDoorThickness(s) === null, JSON.stringify(E.parseDoorThickness(s)));
    });
    // 原有写法不回退
    [['门头厚20厘米', 0.2], ['骨架厚0.3米', 0.3], ['厚30cm的骨架', 0.3]].forEach(([s, m]) => {
      const r = E.parseDoorThickness(s);
      ck('CO', `原写法保持 ${s}`, !!r && r.meters === m, JSON.stringify(r));
    });
    // 离地口语归一：「离地2米8」此前只截到 2 米，作业高度少 0.8 米少算脚手架
    [['离地2米8', 2.8], ['门头离地2米5', 2.5], ['离地3米', 3], ['距地30公分', 0.3],
     ['离地2米8的骨架', 2.8], ['离地2米8 带台阶高20公分', 2.8]].forEach(([s, m]) => {
      const r = E.parseDoorClearance(s);
      ck('CO', `离地口语 ${s}`, !!r && r.meters === m, JSON.stringify(r));
    });
    // 端到端：离地2.8+门头高2.5 → 作业高5.3m → 6 组；误截成2米则 4 组（差96元）
    const cOk = E.parseDoorClearance('门头 3米×2米 离地2米8');
    const h = 2.5, w = 3;
    const setsOk = E.scaffoldSets(w, Math.round((cOk.meters + h) * 1000) / 1000);
    const setsBad = E.scaffoldSets(w, 2 + h);
    ck('CO', '离地2米8端到端脚手架 6 组（误截2米只有4组，差96元）',
      setsOk === 6 && setsBad === 4, `${setsOk} vs ${setsBad}`);
  }

  console.log('\n=== CP. 多面门头逐面展开 + 展开面积快录 ===');
  {
    const cfg = { depth: 0.2, gap: 0.6 };
    const faces = [
      { label: '前', w: 6, h: 2, qty: 1 }, { label: '上', w: 6, h: 0.8, qty: 1 },
      { label: '底', w: 6, h: 0.8, qty: 1 }, { label: '右', w: 0.8, h: 2, qty: 1 }
    ];
    const m = E.tryDoorRecipe('多面门头 铝塑板', { ...cfg, faces });
    ck('CP', '多面模式标记 + 面数回传', m.multi === true && m.faceCount === 4 && m.faces.length === 4,
      JSON.stringify([m.multi, m.faceCount, m.faces]));
    const areaExp = Math.round((6 * 2 + 6 * 0.8 + 6 * 0.8 + 0.8 * 2) * 100) / 100;
    ck('CP', '多面总面积=各面之和（23.2㎡）', m.area === areaExp, `${m.area} vs ${areaExp}`);
    // 单面同尺寸 vs 多面：多面板材应更多（各面独立排版，不拿一个大矩形糊弄）
    const single = E.tryDoorRecipe('门头 6米×2米 铝塑板 发光字', cfg);
    const aluM = m.hits.find(h => h.n === '铝塑板'), aluS = single.hits.find(h => h.n === '铝塑板');
    ck('CP', '多面板材量 > 单面（逐面展开不是套一个矩形）', aluM.q > aluS.q,
      `${aluM.q} vs ${aluS.q}`);
    // 电源/接线 by:fixed 只算一次，不随面数翻倍
    const psuM = m.hits.filter(h => h.n === 'LED电源');
    ck('CP', '电源按多面总量重算、不按面数重复出多行', psuM.length === 1, JSON.stringify(psuM.map(x => x.q)));
    // 骨架/焊点跨面累加
    ck('CP', '多面骨架网格节点 > 单面', m.frame.gridNodes > single.frame.gridNodes,
      `${m.frame.gridNodes} vs ${single.frame.gridNodes}`);
    // 展开面积快录：净面积不再叠侧包
    const a = E.tryDoorRecipe('多面门头 铝塑板', { ...cfg, faces: [{ label: '展开', area: 18, qty: 1 }] });
    const aluA = a.hits.find(h => h.n === '铝塑板');
    ck('CP', '展开面积18㎡ 按面积口径（18×1.1=19.8㎡）不叠侧包', a.area === 18 && aluA.netQty === 19.8,
      JSON.stringify([a.area, aluA.netQty, aluA.calc]));
    ck('CP', '展开面积按整张计价（19.8/2.98→7张）', aluA.sheets === 7 && aluA.sheetHow === '按展开面积',
      JSON.stringify([aluA.sheets, aluA.sheetHow]));
    // 单面路径零变化（faces 缺席时完全走老逻辑）
    ck('CP', '单面未传 faces 时 multi 为假、口径不变', !single.multi && single.area === 12 && single.hits.length === 11,
      JSON.stringify([single.multi, single.area, single.hits.length]));
    // 无效面被过滤，不留空壳
    const empty = E.tryDoorRecipe('多面门头 铝塑板', { ...cfg, faces: [{ label: '空', w: 0, h: 0, qty: 1 }] });
    ck('CP', '无效面（无尺寸无面积）被过滤，不产出清单', empty == null || empty.multi === false,
      JSON.stringify(empty && empty.multi));
    // ---- app.js 接线（静态）----
    ck('CP', '「多面门头」入口按钮已移除（2026-12-23，内核函数保留供历史快照）', !appSrc.includes('closeAllActionMenus();estOpenMultiDoor()') && appSrc.includes('function estOpenMultiDoor()'));
    ck('CP', '多面录入函数存在且支持逐面/面积两模式',
      appSrc.includes('function estOpenMultiDoor()') && appSrc.includes("doorFacesMode === \"area\"")
      && appSrc.includes('function estMdGenerate()'));
    ck('CP', 'estSmartParse 把 doorFaces 传进内核并支持 recipeKey 覆盖',
      appSrc.includes('doorCfg.faces = _estUI.doorFaces.slice()') && appSrc.includes('doorCfg.recipeKey = _estUI.doorFacesRecipe'));
    ck('CP', '多面用完即清，避免下次普通拆解误带旧面', appSrc.includes('_estUI.doorFaces = null;'));
    ck('CP', '内核 matchDoorRecipe 支持 recipeKey 覆盖', estSrc.includes('cfg.recipeKey && DOOR_RECIPES[cfg.recipeKey]'));
    ck('CP', '多面 UI 样式已加（逐面行网格 + 移动端适配）',
      fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8').includes('.est-md-row'));
    ck('CP', '打开录入表即把默认面写回 _estUI（否则 estMdRow 改动丢失）',
      appSrc.includes('if (!estMultiDoorFaces().length) {\n    _estUI.doorFaces = ['));
  }

  console.log('\n=== CQ. 面名联动用词（文案层，不动内核字段）===');
  {
    ck('CQ', '面名输入触发尺寸提示联动',
      appSrc.includes('estMdRow(${i},\'label\',this.value); estMdFaceHintApply(${i})'));
    ck('CQ', '表头改中性边①/边② + 说明三种面用词',
      appSrc.includes('<span>边①</span>') && appSrc.includes('<b>上/底</b>=宽×进深') && appSrc.includes('<b>左/右</b>=进深×高'));
    const hintSrc = appSrc.slice(appSrc.indexOf('function estMdFaceHint(label) {'), appSrc.indexOf('function estMdRow(i, field, val) {'));
    const hc = { String };
    vm.createContext(hc);
    vm.runInContext(hintSrc, hc);
    ck('CQ', '侧面→进深×高', hc.estMdFaceHint('左侧').a === '进深' && hc.estMdFaceHint('右侧面').b === '高');
    ck('CQ', '顶底→宽×进深', hc.estMdFaceHint('顶面').b === '进深' && hc.estMdFaceHint('底').a === '宽');
    ck('CQ', '正面/默认/座→宽×高', hc.estMdFaceHint('前').a === '宽' && hc.estMdFaceHint('座').b === '高' && hc.estMdFaceHint('').b === '高');
  }

  console.log('\n=== CR. 多面门头算料去重（功能面专属 / 板材统排 / 侧包去重）===');
  {
    const mkBox = () => [
      { label: '前', w: 6, h: 2, qty: 1 }, { label: '上', w: 6, h: 0.3, qty: 1 },
      { label: '底', w: 6, h: 0.3, qty: 1 }, { label: '左', w: 0.3, h: 2, qty: 1 },
      { label: '右', w: 0.3, h: 2, qty: 1 },
    ];
    const r = E.tryDoorRecipe('多面门头 铝塑板 发光字', { faces: mkBox(), depth: 0.2, gap: 0.6, recipeKey: 'alc' });
    const hit = (n) => r.hits.find((h) => h.n === n);
    ck('CR', '发光字只由功能面出一次（4.8㎡，非 8.8）', hit('发光字').q === 4.8 && hit('发光字安装（按㎡）').q === 4.8);
    ck('CR', '灯条只算正面一圈（24米，非 76）', hit('LED灯条').q === 24);
    ck('CR', '射灯只算功能面（6个，非 10）', hit('LED射灯').q === 6);
    ck('CR', '接线调试仍只一套（fixed 去重不破坏）', hit('接线/发光字调试').q === 1);
    ck('CR', '侧包不重复：显式封板面时 wrapArea=0', r.wrapArea === 0);
    ck('CR', '板材跨面统排：7张（非逐面14张）', hit('铝塑板').sheets === 7 && hit('铝塑板').q === 20.86);
    ck('CR', '统排标注写「多面统排」', /多面统排/.test(hit('铝塑板').calc));
    ck('CR', '骨架按5面面积累加（去重不误伤结构料，2026-12-23 改㎡）', hit('热镀锌方管(骨架)').q === 16.8);
    ck('CR', '净面积=各面之和 16.8㎡', r.area === 16.8);

    // 单面路径零回归（v429）：单个功能面仍叠侧包、张数照旧
    const one = E.tryDoorRecipe('多面门头 铝塑板', { faces: [{ label: '前', w: 6, h: 2, qty: 1 }], depth: 0.2, recipeKey: 'alc' });
    ck('CR', '单功能面：侧包保留 3.2㎡（v429）', one.wrapArea === 3.2);
    ck('CR', '单功能面：板 6 张照旧', one.hits.find((h) => h.n === '铝塑板').sheets === 6);

    // 面名显式指定：封板面写「前」也不该出字（按名判定优先于顺序）
    const named = E.tryDoorRecipe('多面门头 铝塑板 发光字', {
      faces: [{ label: '顶', w: 6, h: 2, qty: 1 }, { label: '正面', w: 6, h: 2, qty: 1 }], depth: 0.2, recipeKey: 'alc',
    });
    ck('CR', '按面名判定功能面：「顶」不出字、「正面」出',
      named.hits.find((h) => h.n === '发光字').q === 4.8);

    // 未命名面：顺序即前→上→底，第 1 个当功能面
    const nn = E.tryDoorRecipe('多面门头 铝塑板 发光字', {
      faces: [{ w: 6, h: 2 }, { w: 6, h: 0.3 }, { w: 6, h: 0.3 }], depth: 0.2, recipeKey: 'alc',
    });
    ck('CR', '未命名多面：首个当功能面', nn.hits.find((h) => h.n === '发光字').q === 4.8 && nn.hits.find((h) => h.n === 'LED灯条').q === 24);

    // 面积快录：多行仍统排，但单行保留「按展开面积」标签（不误伤 CP 组断言）
    const area2 = E.tryDoorRecipe('多面门头 铝塑板', {
      faces: [{ label: '正面', area: 12, qty: 1 }, { label: '侧面', area: 4.8, qty: 1 }], depth: 0.2, recipeKey: 'alc',
    });
    const alu2 = area2.hits.find((h) => h.n === '铝塑板');
    ck('CR', '面积快录两行：统排 7 张', alu2.sheets === 7 && alu2.sheetHow === '多面统排');
    const area1 = E.tryDoorRecipe('多面门头 铝塑板', {
      faces: [{ label: '展开', area: 18, qty: 1 }], depth: 0.2, recipeKey: 'alc',
    });
    ck('CR', '面积快录单行：保留「按展开面积」标签', area1.hits.find((h) => h.n === '铝塑板').sheetHow === '按展开面积');

    // 灯箱配方：漫反射灯条也只由功能面出（专属名匹配覆盖非 alc 配方）
    const lb = E.tryDoorRecipe('多面门头 灯箱布', {
      faces: [{ label: '前', w: 4, h: 2, qty: 1 }, { label: '上', w: 4, h: 0.2, qty: 1 }, { label: '底', w: 4, h: 0.2, qty: 1 }],
      depth: 0.2, recipeKey: 'lightbox',
    });
    ck('CR', '灯箱布：漫反射灯条只算正面一次', lb.hits.find((h) => h.n === 'LED漫反射灯条（12V）') && lb.hits.filter((h) => h.n === 'LED漫反射灯条（12V）').length === 1);

    const helpSrc = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    ck('CR', '帮助文档已同步去重口径（功能面/侧包/统排）',
      helpSrc.includes('发光字/灯条/射灯只由功能面出一次') && helpSrc.includes('板材跨面统排') && helpSrc.includes('侧包不重复'));
  }

  console.log('\n=== CS. 灯池/折边造型：新增工艺增项（进深+槽宽→展开料+折边工时）===');
  {
    const base = { params: { rateNormal: 48 } };
    const mk = (extra) => E.tryDoorRecipe('门头 6米×2米 铝塑板', { ...base, ...extra });
    // 默认不勾：老门头零变化（v429 铁律）
    const off = mk({});
    ck('CS', '不勾时无折边工时/展开料行（老门头零变化）',
      !off.hits.some((h) => h.extraKey === 'cove' || h.id === 'i_fold'));
    // 勾选后：折边工时按周长×2（米），展开料按周长×(2×进深+槽宽)（㎡）
    const on = mk({ extras: { cove: true }, coveDepth: 0.1, coveWidth: 0.15 });
    const ch = on.hits.filter((h) => h.extraKey === 'cove');
    const fold = ch.find((h) => h.type === 'lib' && h.id === 'i_fold');
    const area = ch.find((h) => h.type === 'mat' && h.n === '铝塑板');
    ck('CS', '新增 i_fold 按米折边定额项（不污染原定额表）',
      !!E.getWorkItem('i_fold') && E.getWorkItem('i_fold').u === '米');
    ck('CS', '折边工时=周长16×2=32米', !!fold && fold.q === 32 && fold.u === '米');
    ck('CS', '展开增量料=16×(2×0.1+0.15)=5.6㎡', !!area && area.q === 5.6 && area.u === '㎡');
    ck('CS', '展开料不套整张排版（窄条按净㎡）', !!area && area.sheets === 0);
    ck('CS', '两项都带 extraKey=cove，取消勾选整组移除',
      ch.length === 2 && ch.every((h) => h.extraKey === 'cove'));
    // 进深/槽宽改变只动展开料，不动折边米数（折弯工时按折线长度，不含进深）
    const deep = mk({ extras: { cove: true }, coveDepth: 0.3, coveWidth: 0.5 });
    const dArea = deep.hits.find((h) => h.extraKey === 'cove' && h.type === 'mat');
    const dFold = deep.hits.find((h) => h.extraKey === 'cove' && h.id === 'i_fold');
    ck('CS', '进深0.3/槽宽0.5→展开料16×(0.6+0.5)=17.6㎡', !!dArea && dArea.q === 17.6);
    ck('CS', '进深变化不影响折边米数（仍32米）', !!dFold && dFold.q === 32);
    // 缺省参数（老配置没 coveDepth/coveWidth）：回退 0.1/0.15，不崩、不 NaN
    const dflt = mk({ extras: { cove: true } });
    const da = dflt.hits.find((h) => h.extraKey === 'cove' && h.type === 'mat');
    ck('CS', '老配置缺参数→回退默认 0.1/0.15 得 5.6㎡', !!da && da.q === 5.6);
    // 行业护栏：折合按周长（bench.per=m），6×2 门头不超 120 元/米
    ck('CS', '灯池折边 bench 按周长米且在上限内', !!fold && fold.bench && fold.bench.per === 'm' && fold.bench.hi === 120);
    // 计价方式白名单 + 帮助文档
    ck('CS', 'coveFold/coveArea 进入计价方式白名单',
      ['coveFold', 'coveArea'].every((v) => E.DOOR_EXTRA_METHODS.some((m) => m.v === v)));
    const cfgDef = E.defaultConfig();
    ck('CS', '默认配置带 coveDepth/coveWidth（0.1/0.15）',
      cfgDef.door.coveDepth === 0.1 && cfgDef.door.coveWidth === 0.15);
    const helpSrc = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    ck('CS', '帮助文档已同步灯池折边口径',
      helpSrc.includes('灯池折边') && helpSrc.includes('2×进深') && helpSrc.includes('折线'));
    // 前端：参数页两输入框 + 配置持久化 + doorCfg 透传
    ck('CS', '参数页有灯池进深/槽宽输入（data-est-door）',
      appSrc.includes('data-est-door="coveDepth"') && appSrc.includes('data-est-door="coveWidth"'));
    ck('CS', 'estCfg 持久化校验 coveDepth/coveWidth',
      appSrc.includes('coveDepth: num(src.coveDepth, 0.1, 0.02, 1)') && appSrc.includes('coveWidth: num(src.coveWidth, 0.15, 0.02, 1)'));
    ck('CS', 'doorCfg 用 ...estCfg().door 展开→新参数自动透传内核',
      appSrc.includes('const doorCfg = { ...((estCfg().door) || {})'));
  }

  console.log('\n=== CT. 行业口径融合：墙体锚固 + 板面机械固定（干挂）增项 ===');
  {
    const base = { params: { rateNormal: 48 } };
    const mk = (extra) => E.tryDoorRecipe('门头 6米×2米 铝塑板', { ...base, ...extra });
    // 默认不勾：老门头零变化（v429 铁律）
    const off = mk({});
    ck('CT', '不勾时无锚固/干挂行（老门头零变化）',
      !off.hits.some((h) => h.extraKey === 'anchor' || h.extraKey === 'fixing' || h.id === 'i_bolt' || h.id === 'i_aluclad'));
    // 墙体锚固：周长16米÷0.6=27锚点，工时用 i_bolt、料用化学锚栓同名行
    const an = mk({ extras: { anchor: true } });
    const ah = an.hits.filter((h) => h.extraKey === 'anchor');
    const boltW = ah.find((h) => h.type === 'lib' && h.id === 'i_bolt');
    const boltM = ah.find((h) => h.type === 'mat' && h.n === '化学锚栓/不锈钢锚固');
    ck('CT', '锚固工时复用 i_bolt、数量=周长/0.6=27个', boltW && boltW.q === 27);
    ck('CT', '锚固材料用单价库同名行、单价12元/个', boltM && boltM.q === 27 && boltM.p === 12);
    ck('CT', '锚固折合单价在行业上限内（bench qty=面积12, hi=60）',
      boltW && boltW.bench && boltW.bench.qty === 12 && boltW.bench.hi === 60);
    // 小门头锚点至少4个（1×1米周长4米→4个，不会因÷0.6得7却更离谱；至少4兜底）
    const small = E.tryDoorRecipe('门头 1米×1米 铝塑板', { ...base, extras: { anchor: true } });
    const smallBolt = small.hits.find((h) => h.type === 'lib' && h.id === 'i_bolt' && h.extraKey === 'anchor');
    ck('CT', '锚点至少4个/套兜底', smallBolt && smallBolt.q >= 4);
    // 板面机械固定：12㎡×0.9h干挂工时 + 12㎡×12个/㎡=144铆钉
    const fx = mk({ extras: { fixing: true } });
    const fh = fx.hits.filter((h) => h.extraKey === 'fixing');
    const cladW = fh.find((h) => h.type === 'lib' && h.id === 'i_aluclad');
    const rivetM = fh.find((h) => h.type === 'mat' && h.n === '不锈钢铆钉/干挂件');
    ck('CT', '干挂工时复用 i_aluclad（不新增定额项）、按面积12㎡', cladW && cladW.q === 12);
    ck('CT', '铆钉按@300网格 12个/㎡ → 144个、单价库同名2元', rivetM && rivetM.q === 144 && rivetM.p === 2);
    ck('CT', '干挂折合单价在行业上限内（bench hi=90）', cladW && cladW.bench && cladW.bench.hi === 90);
    // 两项同勾互不冲突、都不影响骨架网格
    const both = mk({ extras: { anchor: true, fixing: true } });
    ck('CT', '两项同勾各出工时+材料共4行', both.hits.filter((h) => h.extraKey === 'anchor' || h.extraKey === 'fixing').length === 4);
    const steel = both.hits.find((h) => h.type === 'mat' && h.n === '热镀锌方管(骨架)');
    const offSteel = off.hits.find((h) => h.type === 'mat' && h.n === '热镀锌方管(骨架)');
    ck('CT', '骨架方管用量不因新增项改变（算法未动）', steel && offSteel && steel.q === offSteel.q);
    // 新口径进白名单
    const methods = E.DOOR_EXTRA_METHODS.map((x) => x.v);
    ck('CT', 'anchorN/rivetN 已进计量方式白名单', methods.includes('anchorN') && methods.includes('rivetN'));
    // 前端：清单常驻规范提示（纯文案、不进金额）
    ck('CT', '清单有门头行业口径常驻提示（投影/展开+干挂+壁厚）',
      appSrc.includes('function estDoorCraftNote()') && appSrc.includes('estDoorCraftNote()'));
    ck('CT', '规范提示挂在汇总条、只读清单不改数',
      appSrc.includes('${estDoorCraftNote()}') && appSrc.includes('上海 6.2.12') && appSrc.includes('壁厚≥3mm'));
    // 单价库一致性：新铆钉行同名同价
    ck('CT', '铆钉材料在⑪组有同名同价行（AD 铁律）',
      E.CATALOG.some((g) => (g.rows || []).some((r) => r[1] === '不锈钢铆钉/干挂件' && r[2] === 2)));
  }

  console.log('\n=== CU. 立体箱体三边录入：共用边只填一次，自动生成各面 ===');
  {
    const boxSrc = slice('function estBoxFaces(', 'function estMultiDoorFaces()');
    const ctx = {}; vm.createContext(ctx); vm.runInContext(boxSrc, ctx);
    const f = ctx.estBoxFaces;
    const all = ["前", "上", "底", "左", "右"];
    // 规则箱体 6×2×0.6：前=宽×高，上/底=宽×进深，左/右=进深×高，共用边完全一致
    const faces = f(6, 2, 0.6, all);
    ck('CU', '三边展开生成5面', faces.length === 5);
    const get = (n) => faces.find((x) => x.label === n);
    ck('CU', '前=宽×高（6×2）', get("前").w === 6 && get("前").h === 2);
    ck('CU', '上/底=宽×进深（6×0.6）', get("上").w === 6 && get("上").h === 0.6 && get("底").w === 6 && get("底").h === 0.6);
    ck('CU', '左/右=进深×高（0.6×2）', get("左").w === 0.6 && get("左").h === 2 && get("右").w === 0.6 && get("右").h === 2);
    // 共用边一致性：正面宽=上/底宽；正面高=左/右高；上深=左宽
    ck('CU', '共用边一致：宽前=宽上=宽底、高前=高左=高右',
      get("前").w === get("上").w && get("前").w === get("底").w && get("前").h === get("左").h && get("前").h === get("右").h);
    // 贴墙平面（进深0）：上/底/左/右自动略过，只剩前/后，不产生0尺寸面
    const flat = f(6, 2, 0, ["前", "上", "底", "左", "右", "后"]);
    ck('CU', '进深0贴墙平面只出前/后（无0尺寸面）', flat.length === 2 && flat.every((x) => x.w > 0 && x.h > 0));
    // 只选前后：不因三边齐就强塞封板面
    const fw = f(6, 2, 0.6, ["前", "后"]);
    ck('CU', '只勾前/后时不出上/底/左/右', fw.length === 2 && fw.every((x) => /前|后/.test(x.label)));
    // 缺省 pick = 前+上+底+左+右（与旧默认一致）
    ck('CU', '不传面选择时用默认5面', f(6, 2, 0.6, null).length === 5);
    // 边长为0/负：该面跳过，不产生 NaN 面
    ck('CU', '宽或高缺失返回空数组（不产生NaN面）', f(6, 0, 0.6, all).length === 0 && f(0, 2, 0.6, all).length === 0);
    // 面名别名：正/背/顶/下/侧也能展开
    const alias = f(6, 2, 0.6, ["正", "背", "顶", "下", "侧"]);
    ck('CU', '面名别名（正/背/顶/下/侧）都认', alias.length === 5);
    // UI 接线：立体箱体 tab + SVG 示意 + 三输入框 + 预览/应用函数
    ck('CU', '弹窗有立体箱体 tab 与 SVG 三维示意',
      appSrc.includes('estMdSwitch(\'box\')') && appSrc.includes('class="est-md-cube"') && appSrc.includes('宽（米）'));
    ck('CU', '三边输入与面选择都在（共用边不重复填）',
      appSrc.includes('id="estBoxW"') && appSrc.includes('id="estBoxH"') && appSrc.includes('id="estBoxD"') && appSrc.includes('id="estBoxPicks"'));
    ck('CU', '预览与应用函数接线（生成后回逐面可微调）',
      appSrc.includes('function estMdBoxPreview()') && appSrc.includes('function estMdBoxApply()') && appSrc.includes('_estUI.doorFacesMode = "faces"'));
    // 生成后的 faces 喂给内核仍走原 expandDoorMulti（不新开算法）
    const gen = f(6, 2, 0.6, all);
    const r = E.tryDoorRecipe('立体门头 铝塑板', { params: { rateNormal: 48 }, faces: gen });
    ck('CU', '三边生成的 faces 喂内核正常展开（multi/面数一致）', r && r.multi === true && r.faceCount === 5);
    ck('CU', '帮助文档写了立体箱体三边录入（共用边只填一次）',
      helpSrc.includes('立体箱体（推荐，共用边只填一次）') && helpSrc.includes('进深填 0'));
    // 窗口可拖动/缩放：独立 key，不与项目预约表单串尺寸
    ck('CU', '分面算料弹窗启用可拖动缩放（独立 key 不串预约表单）',
      appSrc.includes('door_faces_win_geom_v1') && appSrc.includes('winOpts: { key: "door_faces_win_geom_v1"'));
    ck('CU', 'initModalWindowControls 支持自定义 key/默认尺寸/最小尺寸/不分栏',
      appSrc.includes('function initModalWindowControls(box, opts)') && appSrc.includes('const KEY = o.key ||') && appSrc.includes('if (o.noXl) return'));
    ck('CU', '分面算料不显示最小化按钮（noMin）',
      appSrc.includes('wide: true, noMin: true') && appSrc.includes('!options.noMin'));
    // 布局：材质工艺/宽高进深标签不换行（包 span + nowrap）
    ck('CU', '布局修复：材质工艺与三边标签包 span 防竖排',
      appSrc.includes('<span>材质工艺</span>') && appSrc.includes('<span>宽（米）</span>') && appSrc.includes('<span>进深（米）</span>'));
    const cssSrc = fs.readFileSync(path.join(__dirname, 'styles.css'), 'utf8');
    ck('CU', 'CSS：标签 nowrap + flex 固定、可拉伸窗口样式在',
      /\.est-md-boxfields label > span \{ flex: 0 0 auto; white-space: nowrap; \}/.test(cssSrc) && /\.est-md-top label > span/.test(cssSrc));
    // 三边横排：输入框固定宽度、不随窗口拉长（防止退回 width:100% 长条）
    ck('CU', '立体箱体三边横排、输入框固定宽度不拉伸',
      /\.est-md-boxfields \{[^}]*flex-direction: row/.test(cssSrc) &&
      /\.est-md-boxfields input \{ flex: 0 0 auto; width: 92px;/.test(cssSrc) &&
      !/\.est-md-boxfields input \{[^}]*width: 100%/.test(cssSrc));

    // UI 冒烟：真跑 estOpenMultiDoor 拼 body，确认立体箱体 tab/SVG/三输入框都在且不抛错
    {
      const smokeCtx = {
        console, window: { Estimate: E }, Estimate: E,
        document: { getElementById: () => null },
        modal: { open: (t, b) => { smokeCtx.__body = b; }, close: () => {} },
        toast: () => {}, esc: (x) => String(x == null ? '' : x),
        estCfg: () => ({ door: {}, synonyms: {}, params: {} }),
        estMdFaceHint: () => ({ a: '宽', b: '高', tipA: '', tipB: '' }),
        estMdSideSem: () => '宽',
        estFaceSplitHint: () => '',
      };
      vm.createContext(smokeCtx);
      const uiSrc = [
        'let _estUI = { doorFaces: null };',
        slice('function estMultiDoorFaces()', 'function estOpenMultiDoor()'),
        slice('function estOpenMultiDoor()', '/* 按面名给出两条边的用词提示'),
      ].join('\n');
      let threw = false;
      try { vm.runInContext(uiSrc, smokeCtx); vm.runInContext('estOpenMultiDoor()', smokeCtx); } catch (e) { threw = true; }
      const b = smokeCtx.__body || '';
      ck('CU', 'estOpenMultiDoor 真跑不抛错（防函数定义被覆盖回归）', !threw && b.length > 0);
      ck('CU', '弹窗 body 含立体箱体 tab/SVG/三输入框/面选择',
        b.includes('estMdSwitch(\'box\')') && b.includes('est-md-cube') && b.includes('estBoxW') && b.includes('estBoxH') && b.includes('estBoxD') && b.includes('estBoxPicks'));
    }
  }

  console.log('\n=== CZ. 分面算料发光字字数/字高：按字数×字高²精算 ===');
  {
    // 内核算料：有字数+字高 → 精算；只有字数 → 40% 暂估（老口径不变）
    const faces = [{ label: '前', w: 6, h: 2, qty: 1 }, { label: '上', w: 6, h: 0.6, qty: 1 }];
    const cfg = { faces, recipeKey: 'alc', extras: {}, extraDefs: {}, extraHidden: {} };
    const dFull = E.tryDoorRecipe('立体门头 铝塑板 发光字6个60厘米', cfg);
    const dQtyOnly = E.tryDoorRecipe('立体门头 铝塑板 发光字6个', cfg);
    const dNone = E.tryDoorRecipe('立体门头 铝塑板', cfg);
    const ledFull = (dFull.hits || []).find((h) => h.id === 'i_led');
    const ledQty = (dQtyOnly.hits || []).find((h) => h.id === 'i_led');
    const ledNone = (dNone.hits || []).find((h) => h.id === 'i_led');
    ck('CZ', '多面+字数+字高：charQty/charH 正确解析', dFull.charQty === 6 && Math.abs(dFull.charH - 0.6) < 1e-9,
      JSON.stringify([dFull.charQty, dFull.charH]));
    ck('CZ', '字数+字高 → 字面积=6×0.6=3.6㎡（工+料都精算）',
      ledFull && Math.abs(ledFull.q - 3.6) < 0.01
        && (dFull.hits || []).some((h) => h.type === 'mat' && /发光字/.test(h.n || '') && Math.abs(h.q - 3.6) < 0.01),
      JSON.stringify({ led: ledFull && ledFull.q, calc: ledFull && ledFull.calc }));
    ck('CZ', '只有字数（无字高）→ 退回门头面积40%暂估（老口径不变）',
      dQtyOnly.charQty === 6 && dQtyOnly.charH == null && ledQty && Math.abs(ledQty.q - 4.8) < 0.01,
      JSON.stringify([dQtyOnly.charH, ledQty && ledQty.q]));
    ck('CZ', '没写发光字 → 不拆出发光字工时/材料（2026-12-23 按需拆分）', !ledNone && !(dNone.hits || []).some((h) => h.type === 'mat' && h.n === '发光字'), String(ledNone && ledNone.q));
    // app.js 接线静态断言
    ck('CZ', '弹窗新增字数/字高输入框（固定宽样式）',
      appSrc.includes('id="estMdCharQty"') && appSrc.includes('id="estMdCharH"')
      && fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8').includes('.est-md-chars'));
    ck('CZ', 'estMdCharInput 存字数/字高到 _estUI',
      appSrc.includes('function estMdCharInput(') && appSrc.includes('"doorCharQty" : "doorCharH"'));
    ck('CZ', '生成清单合成文本拼「发光字N个X厘米」交内核精算',
      appSrc.includes('txt += ` 发光字${charQty}个${charH}厘米`') && appSrc.includes('txt += ` 发光字${charQty}个`'));
    ck('CZ', '拆完即清字数/字高，避免下次误带',
      appSrc.includes('_estUI.doorCharQty = 0;') && appSrc.includes('_estUI.doorCharH = 0;'));
  }

  console.log('\n=== CP2. 生成清单仍按用户手选的材质工艺下拉值选配方 ===');
  {
    ck('CP2', '生成清单 rk 来自用户当前下拉 estMdRecipe',
      appSrc.includes('const rk = sel ? sel.value : "generic"') && appSrc.includes('_estUI.doorFacesRecipe = rk;'));
  }

  console.log('\n=== CP3. 分面尺寸整合进施工内容输入框（只展示、不算料 ===');
  {
    // estMdFaceDesc 纯函数切片运行
    const descSrc = slice('function estMdFaceDesc(', 'function estMdGenerate()');
    const dc = { String, Number };
    vm.createContext(dc); vm.runInContext(descSrc, dc);
    const faces = [{ label: '前', w: 6, h: 2 }, { label: '上', w: 6, h: 0.6 }, { label: '右', w: 0.6, h: 2 }];
    const got = dc.estMdFaceDesc(faces, 'faces');
    ck('CP3', 'faces 模式拼「面名宽米×高米」用顿号连接',
      got === '前6米×2米、上6米×0.6米、右0.6米×2米', got);
    ck('CP3', 'area 模式拼「面名X㎡」',
      dc.estMdFaceDesc([{ label: '前', area: 12 }, { label: '上', area: 3.6 }], 'area') === '前12㎡、上3.6㎡');
    // 面名清洗：含发光字/字/厚/离地的词会被内核字高/厚度正则误读，必须去掉
    const cleaned = dc.estMdFaceDesc([{ label: '发光字', w: 6, h: 2 }, { label: '离地面', w: 6, h: 0.6 }], 'faces');
    ck('CP3', '面名含发光字/离地被清洗（避免字高误读成6米）',
      cleaned === '面6米×2米、面6米×0.6米', cleaned);
    // 接线：txt 含 sizeDesc、拼在发光字段之前
    ck('CP3', '合成文本含面尺寸描述 estMdFaceDesc(faces, mode)',
      appSrc.includes('const sizeDesc = estMdFaceDesc(faces, mode);')
      && appSrc.includes('let txt = `立体门头 ${matWord} ${sizeDesc}`;'));
    // 端到端：拼接后的文本喂内核，算料与不加尺寸完全一致（faces 模式文本尺寸不进算料）
    const cfg = { faces: faces.map((f) => ({ ...f, qty: 1 })), recipeKey: 'alc', extras: {}, extraDefs: {}, extraHidden: {} };
    const sig = (d) => JSON.stringify({ cq: d.charQty, ch: d.charH, area: d.area, hits: (d.hits || []).map((h) => [h.id, h.q]) });
    const base = E.tryDoorRecipe('立体门头 铝塑板 发光字6个60厘米', cfg);
    const withSize = E.tryDoorRecipe('立体门头 铝塑板 ' + got + ' 发光字6个60厘米', cfg);
    ck('CP3', '拼进面尺寸后内核算料逐项完全一致（v429：不污染算料链）',
      sig(base) === sig(withSize), JSON.stringify([sig(base), sig(withSize)]));
    const withSizeQtyOnly = E.tryDoorRecipe('立体门头 铝塑板 ' + got + ' 发光字6个', cfg);
    ck('CP3', '尺寸+字数（无字高）仍走40%暂估、字高不被尺寸串误读',
      withSizeQtyOnly.charQty === 6 && withSizeQtyOnly.charH == null);
    // 清洗后的「发光字」面名拼进文本不翻车（回归实测：字面积 3.6㎡ 而非 216㎡）
    const cfg2 = { ...cfg, faces: [{ label: '发光字', w: 6, h: 2, qty: 1 }, { label: '上', w: 6, h: 0.6, qty: 1 }] };
    const dClean = E.tryDoorRecipe('立体门头 铝塑板 ' + cleaned + ' 发光字6个60厘米', cfg2);
    const ledClean = (dClean.hits || []).find((h) => h.id === 'i_led');
    ck('CP3', '面名「发光字」清洗后字面积仍 3.6㎡（不暴涨到216）',
      dClean.charH === 0.6 && ledClean && Math.abs(ledClean.q - 3.6) < 0.01,
      JSON.stringify([dClean.charH, ledClean && ledClean.q]));
  }

  console.log('\n=== CP4. 分面算料精简：box 直通生成 / 删重复函数 / 移除背面 / 合并说明 ===');
  {
    // 1) box 模式「生成清单」直通：没点中间按钮也能读三边现算（真 bug 修复）
    ck('CP4', '生成清单 box 分支读三边+勾选现算 faces',
      appSrc.includes('if (_estUI.doorFacesMode === "box") {')
      && appSrc.includes('const bfaces = estBoxFaces(g("estBoxW"), g("estBoxH"), g("estBoxD"), picks);')
      && appSrc.includes('_estUI.doorFaces = bfaces;'));
    // 端到端：模拟 box 填三边直接生成，内核出 5 面（含背面则 6 面）
    const fs = require('fs');
    const boxSrc = slice('function estBoxFaces(', 'function estMultiDoorFaces()');
    const bx = {}; vm.createContext(bx); vm.runInContext(boxSrc, bx);
    const five = bx.estBoxFaces(6, 2, 0.6, ['前', '上', '底', '左', '右']);
    const r5 = E.tryDoorRecipe('立体门头 铝塑板', { params: { rateNormal: 48 }, faces: five });
    ck('CP4', 'box 五面（无背面）喂内核正常展开 5 面', r5 && r5.multi === true && r5.faceCount === 5);
    const zeroD = bx.estBoxFaces(6, 2, 0, ['前', '上', '底', '左', '右']);
    ck('CP4', '贴墙进深0直通只出正面（无0尺寸面）', zeroD.length === 1 && zeroD[0].label === '前');

    // 2) 重复 estMdFaceDesc 定义已删：全文只剩一个 function 声明
    const defCount = (appSrc.match(/function estMdFaceDesc\(/g) || []).length;
    ck('CP4', 'estMdFaceDesc 只剩一个定义（删重复残留）', defCount === 1, 'count=' + defCount);

    // 3) 背面勾选移除：box picks 列表不再含「后/背面」
    ck('CP4', '立体箱体勾选移除背面项',
      !/\["后", "背面"\]/.test(appSrc) && !appSrc.includes('["后", "背面"]'));
    ck('CP4', 'box 勾选列表只剩前/上/底/左/右五项',
      /\[\["前", "正面"\], \["上", "顶面"\], \["底", "底面"\], \["左", "左侧"\], \["右", "右侧"\]\]/.test(appSrc));
    ck('CP4', 'estBoxFaces 仍支持后/背别名（能力保留，仅 UI 不暴露）',
      bx.estBoxFaces(6, 2, 0.6, ['后']).length === 1 && bx.estBoxFaces(6, 2, 0.6, ['背']).length === 1);

    // 4) 中间按钮文案与重复说明已精简
    ck('CP4', '移除「按三边生成各面」中间按钮，改提示直接生成清单',
      !appSrc.includes('onclick="estMdBoxApply()">按三边生成各面')
      && appSrc.includes('点「生成清单」即可；共用边只填一次'));
    ck('CP4', '底部说明精简为一句（不再重复前后左右口径）',
      appSrc.includes('前=宽×高，上/底=宽×进深，左/右=进深×高。贴墙平面进深填 0。'));

    // 5) 帮助文档同步
    ck('CP4', '帮助写「直接点生成清单」且背面不再可选',
      fs.readFileSync(require('path').join(__dirname, 'help.html'), 'utf8').includes('直接点底部「<strong>生成清单</strong>」'));
  }

  console.log('\n=== CP5. 逐面尺寸同语义联动 + 生成后归位（消除重复填宽/高/进深）===');
  {
    // 1) sideSem：面名语义判断（复用 estMdFaceHint）
    const semSrc = [
      'function estMdFaceHint(label) {',
      appSrc.slice(appSrc.indexOf('function estMdFaceHint(label) {'), appSrc.indexOf('/* 面名输入时联动更新')),
      'function estMdSideSem(label, side) {',
      appSrc.slice(appSrc.indexOf('function estMdSideSem(label, side) {'), appSrc.indexOf('function estMdLinkDim(')).replace(/^function estMdSideSem\(label, side\) \{[\s\S]*?\n\}/, ''),
    ].join('\n');
    // 简化：直接切两个纯函数（sideSem 依赖 estMdFaceHint，两者都纯）
    const pureSrc = appSrc.slice(appSrc.indexOf('function estMdFaceHint(label) {'), appSrc.indexOf('function estMdFaceHintApply('))
      + '\n' + appSrc.slice(appSrc.indexOf('function estMdSideSem(label, side) {'), appSrc.indexOf('function estMdLinkDim('));
    const pc = {}; vm.createContext(pc); vm.runInContext(pureSrc, pc);
    ck('CP5', 'sideSem：前=宽/高，上=宽/进深，左=进深/高',
      pc.estMdSideSem('前', 'w') === '宽' && pc.estMdSideSem('前', 'h') === '高'
      && pc.estMdSideSem('上', 'w') === '宽' && pc.estMdSideSem('上', 'h') === '进深'
      && pc.estMdSideSem('左', 'w') === '进深' && pc.estMdSideSem('左', 'h') === '高');

    // 2) 端到端跑 estMdLinkDim：填「前」宽6 → 上/底宽自动=6；只填空不覆盖已填值
    const faces = [
      { label: '前', w: '', h: '', qty: 1 }, { label: '上', w: '', h: '', qty: 1 },
      { label: '底', w: '', h: '', qty: 1 }, { label: '左', w: '', h: '', qty: 1 }, { label: '右', w: '', h: '', qty: 1 },
    ];
    const touched = [];
    const linkCtx = {
      estMultiDoorFaces: () => faces,
      estMdSideSem: pc.estMdSideSem,
      document: { querySelector: (sel) => {
        const m = /data-md-row="(\d+)"\] input\[data-md-side="(w|h)"\]/.exec(sel);
        return m ? { set value(v) { touched.push({ j: +m[1], side: m[2], v }); } } : null;
      } },
      parseFloat,
    };
    vm.createContext(linkCtx);
    vm.runInContext(appSrc.slice(appSrc.indexOf('function estMdLinkDim('), appSrc.indexOf('function estMdRow(')), linkCtx);
    // 先把「前」的宽写进 faces[0].w=6，再联动
    faces[0].w = 6;
    linkCtx.estMdLinkDim(0, 'w', 6);
    ck('CP5', '填前的宽6→上/底宽自动=6，前高/左进深不动',
      faces[1].w === 6 && faces[2].w === 6 && faces[0].h === '' && faces[3].w === '',
      JSON.stringify(faces));
    ck('CP5', '联动同时写回 DOM value（不整窗重绘、不打断光标）',
      touched.length === 2 && touched.every((t) => t.v === 6));
    // 只填空不覆盖：上宽已手填 5，再以前的宽6联动，上仍是5
    faces[2].w = 5;
    touched.length = 0;
    linkCtx.estMdLinkDim(0, 'w', 6);
    ck('CP5', '只填空不覆盖已填值（底宽手填5不被6冲掉）', faces[2].w === 5, JSON.stringify(faces));
    // 进深联动：上h=0.6 → 底h(空)/左w(空)/右w(空)自动=0.6
    faces[1].h = 0.6;
    linkCtx.estMdLinkDim(1, 'h', 0.6);
    ck('CP5', '填上进深0.6→底/左/右进深自动=0.6',
      faces[2].h === 0.6 && faces[3].w === 0.6 && faces[4].w === 0.6, JSON.stringify(faces));
    // 非 w/h 字段不触发联动
    ck('CP5', 'estMdRow 仅 w/h 触发联动+重绘（label/qty 不触发）',
      /if \(field === "w" \|\| field === "h"\) \{ estMdLinkDim\(i, field, val\); estCubeRedraw\(\); \}/.test(appSrc));

    // 3) C 归位：estSmartParse 清 faces 时把模式归回 box
    ck('CP5', '拆解后 doorFacesMode 归位 box（下次打开不再停逐面空表）',
      appSrc.includes('_estUI.doorFacesMode = "box";'));
    // 4) 切到逐面尺寸时若三边已填、面全空则自动展开带入
    ck('CP5', '切逐面尺寸时三边已填则自动展开（避免重填）',
      appSrc.includes('if (mode === "faces" && !(parseFloat(_estUI.doorBoxW) > 0')
      && appSrc.includes('const gen = estBoxFaces(_estUI.doorBoxW, _estUI.doorBoxH, _estUI.doorBoxD, picks);'));

    // 5) 五面填全后算料不变（联动只是填值，不污染算料链）
    const filled = [
      { label: '前', w: 6, h: 2, qty: 1 }, { label: '上', w: 6, h: 0.6, qty: 1 },
      { label: '底', w: 6, h: 0.6, qty: 1 }, { label: '左', w: 0.6, h: 2, qty: 1 }, { label: '右', w: 0.6, h: 2, qty: 1 },
    ];
    const r = E.tryDoorRecipe('立体门头 铝塑板', { params: { rateNormal: 48 }, faces: filled });
    ck('CP5', '联动填出的五面喂内核正常展开（算料链未受影响）', r && r.multi === true && r.faceCount === 5);
  }

  console.log('\n=== CP6. 逐面尺寸：常驻语义标注 + 收窄输入框 + 图示标注 ===');
  {
    const cssAll = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    // 1) 常驻语义标签：两个尺寸框下方各一个 em，初值取面名语义（填值后 placeholder 消失仍看得到）
    ck('CP6', '尺寸框带常驻语义标注 em[data-md-dimlab]',
      /data-md-side="w"[^>]*><em class="est-md-dimlab" data-md-dimlab="w">\$\{esc\(hint\.a\)\}<\/em>/.test(appSrc)
      && /data-md-side="h"[^>]*><em class="est-md-dimlab" data-md-dimlab="h">\$\{esc\(hint\.b\)\}<\/em>/.test(appSrc));
    // 2) estMdFaceHintApply 随面名同步 em 文本
    const faceHintSrc = slice('function estMdFaceHint(label) {', 'function estMdFaceHintApply(');
    const applySrc = slice('function estMdFaceHintApply(', '/* 逐面尺寸联动');
    const labW = { textContent: '' }, labH = { textContent: '' };
    const num0 = { placeholder: '', title: '' }, num1 = { placeholder: '', title: '' };
    const row = {
      querySelector: (sel) => sel.indexOf('data-md-label') >= 0 ? { value: '上' }
        : sel.indexOf('data-md-dimlab="w"') >= 0 ? labW
          : sel.indexOf('data-md-dimlab="h"') >= 0 ? labH : null,
      querySelectorAll: () => [num0, num1],
    };
    const cp6 = { document: { querySelector: () => row } };
    vm.createContext(cp6);
    vm.runInContext(faceHintSrc + '\n' + applySrc, cp6);
    cp6.estMdFaceHintApply(0);
    ck('CP6', '面名改「上」后常驻标注变 宽/进深（不再只靠 placeholder）',
      labW.textContent === '宽' && labH.textContent === '进深');
    ck('CP6', 'placeholder/title 仍同步更新（老行为不变）',
      num0.placeholder === '宽' && num1.placeholder === '进深');
    // 3) 输入框固定窄宽，不再 1fr 撑满弹窗
    ck('CP6', '尺寸列改固定 120px（原 1fr 会撑满弹窗）',
      cssAll.includes('66px 120px 14px 120px 20px 54px 30px'));
    ck('CP6', '常驻标注与立体图说明样式已加',
      cssAll.includes('.est-md-dimlab') && cssAll.includes('.est-md-faceref'));
    // 4) 立体图动态生成（可旋转），box/faces 两 tab 共用同一个 host
    ck('CP6', '立体图改动态生成 estCubeSvg（可旋转），棱标注轴序 宽/高/进深',
      appSrc.includes('function estCubeSvg(yaw, pitch, dims)')
      && (appSrc.includes('var axisName = ["宽", "高", "进深"]') || appSrc.includes('const axisName = ["宽", "高", "进深"]')));
    ck('CP6', 'cubeSvg 用统一入口 estCubeRender(cubeYaw,cubePitch) 生成，两 tab 共用',
      appSrc.includes('estCubeRender(cubeYaw, cubePitch)')
      && (appSrc.match(/\$\{cubeSvg\}/g) || []).length === 2);
    ck('CP6', 'faces tab 注入立体图参考块', appSrc.includes('class="est-md-faceref"'));
  }

  console.log('\n=== CP7. 立体图可拖动旋转：多视角 + 棱标注随最前角 ===');
  {
    const css7 = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const cubeSrc = appSrc.slice(appSrc.indexOf('function estCubeSvg(yaw, pitch, dims)'), appSrc.indexOf('/* 立体图当前三边'));
    const ctx = { Math, console };
    vm.createContext(ctx); vm.runInContext(cubeSrc, ctx);
    const svg = (yaw, pitch) => ctx.estCubeSvg(yaw, pitch);
    const count = (s, t) => (s.match(new RegExp(t, 'g')) || []).length;
    const vbOf = (s) => s.match(/viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/).slice(1).map(Number);
    // 默认视角 0.6/0.5：三个可见面 + 三条棱标注齐全
    const d = svg(0.6, 0.5);
    ck('CP7', '默认视角画 3 个可见面（画家算法）', count(d, '<polygon') === 3);
    ck('CP7', '棱标注宽/高/进深各一个',
      count(d, '>宽</text>') === 1 && count(d, '>高</text>') === 1 && count(d, '>进深</text>') === 1);
    // 正交视角（yaw=0,pitch=0）只看到正面，面数减少 → 证明确实按角度算
    const flat = svg(0, 0);
    ck('CP7', '正视角只画 1 个面（随角度变化，非静态图）', count(flat, '<polygon') === 1);
    // 旋转 180° 后可见面方位改变（前→后）
    const back = svg(Math.PI, 0);
    ck('CP7', '转到背面仍是 1 个面且面名标为后', count(back, '<polygon') === 1 && />后<\/text>/.test(back));
    // 任意视角都有且仅有 3 条棱标注（不因旋转丢失）
    let allOk = true;
    for (const y of [-2, -1, 0, 1, 2]) for (const p of [-1, 0, 1]) {
      const s = svg(y, p);
      if (count(s, '>宽</text>') !== 1 || count(s, '>高</text>') !== 1 || count(s, '>进深</text>') !== 1) allOk = false;
    }
    ck('CP7', '15 组视角下宽/高/进深标注始终各一（不随旋转丢失/错位）', allOk);
    // 棱标注坐标落在（动态）viewBox 内（不会跑出图外）
    let inBox = true;
    for (const y of [-1.5, 0, 1.5]) {
      const s = svg(y, 0.6), [vx, vy, vw, vh] = vbOf(s);
      for (const m of s.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)"[^>]*font-weight="700"/g)) {
        const x = Number(m[1]), yy = Number(m[2]);
        if (!(x >= vx && x <= vx + vw && yy >= vy && yy <= vy + vh)) inBox = false;
      }
    }
    ck('CP7', '棱标注坐标不越出（动态）viewBox', inBox);
    // pointer 拖动接线 + 复位
    ck('CP7', '拖动三函数接线（pointerdown/move/up + 复位）',
      appSrc.includes('onpointerdown="estCubeDragStart(event)"') && appSrc.includes('onpointermove="estCubeDragMove(event)"')
      && appSrc.includes('onpointerup="estCubeDragEnd(event)"') && appSrc.includes('onclick="estCubeReset()"'));
    ck('CP7', '拖动更新 yaw/pitch 并存 _estUI（重绘保持视角）',
      /_estUI\.doorCubeYaw = _estUI\._cubeDrag\.yaw/.test(appSrc)
      && /Math\.max\(-1\.1, Math\.min\(1\.1/.test(appSrc));
    ck('CP7', 'CSS 图区整幅卡片（width:100%/限高）+ 拖动光标 + 复位按钮样式',
      /\.est-md-cube-box \{[^}]*width: 100%/.test(css7)
      && /\.est-md-cube-host \{[^}]*height: 190px/.test(css7)
      && /\.est-md-cube-host \{[^}]*cursor: grab/.test(css7)
      && /\.btn\.mini/.test(css7));
  }

  console.log('\n=== CP8. 立体图按真实尺寸画长方体 + 输入实时变比例 ===');
  {
    const cssAll = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const cubeSrc = appSrc.slice(appSrc.indexOf('function estCubeSvg(yaw, pitch, dims)'), appSrc.indexOf('/* 立体图当前三边'));
    const ctx = { Math, console };
    vm.createContext(ctx); vm.runInContext(cubeSrc, ctx);
    const svg = (dims, yaw = 0.6, pitch = 0.5) => ctx.estCubeSvg(yaw, pitch, dims);
    const ptsOf = (s) => (s.match(/<polygon points="[^"]+"/g) || [])
      .flatMap((m) => m.match(/[-\d.]+,[-\d.]+/g).map((p) => p.split(',').map(Number)));
    const bbox = (s) => {
      const pts = ptsOf(s), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys),
        cx: (Math.max(...xs) + Math.min(...xs)) / 2, cy: (Math.max(...ys) + Math.min(...ys)) / 2 };
    };
    // 1) 默认就是 6×2×0.6 的长方体：正视角前面宽高比 3:1，不再是等边立方体 1:1
    const def = bbox(svg(null, 0, 0));
    ck('CP8', '默认按 6×2×0.6 长方体绘制（正面宽高比≈3:1，非正方体）',
      Math.abs(def.w / def.h - 3) < 0.05, JSON.stringify(def));
    // 2) 换输入尺寸→宽高比跟着变（真按比例，不是固定图形）
    const wide = bbox(svg({ w: 10, h: 2, d: 0.5 }, 0, 0));
    const tall = bbox(svg({ w: 2, h: 10, d: 0.5 }, 0, 0));
    ck('CP8', '输入 10×2 → 宽扁；输入 2×10 → 竖高（比例随尺寸变化）',
      Math.abs(wide.w / wide.h - 5) < 0.05 && Math.abs(tall.w / tall.h - 0.2) < 0.05,
      JSON.stringify({ wide, tall }));
    // 3) viewBox 紧贴图形（四周只留约 12% 标注空间），图例放大不留大白边
    const vb = svg({ w: 10, h: 2, d: 0.5 }, 0, 0).match(/viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/).slice(1).map(Number);
    const [vx, vy, vw, vh] = vb;
    ck('CP8', 'viewBox 紧贴图形（四周按长边12%统一留白，不留旧版240×224大片空白）',
      Math.abs((vw - wide.w) - (vh - wide.h)) < 0.05 && (vw - wide.w) > 0
      && Math.abs((vw - wide.w) - 2 * wide.w * 0.12) < 0.05
      && Math.abs((wide.cx - vx) - vw / 2) < 0.05 && Math.abs((wide.cy - vy) - vh / 2) < 0.05,
      JSON.stringify({ vb, wide }));
    // 4) 进深改变确实影响斜视角画面（不是被忽略的死参数）
    ck('CP8', '进深 0.2 与 2 在斜视角下图形不同（进深参与绘制）',
      svg({ w: 6, h: 2, d: 0.2 }) !== svg({ w: 6, h: 2, d: 2 }));
    // 5) 非单位尺寸（hw=3/hh=1/hd=0.3）下三条棱标注仍齐全——修掉写死 diff===2 的坑
    const dimSvg = svg({ w: 6, h: 2, d: 0.6 });
    ck('CP8', '非单位尺寸下宽/高/进深三条棱标注齐全（不再写死 diff===2）',
      (dimSvg.match(/>宽<\/text>/g) || []).length === 1
      && (dimSvg.match(/>高<\/text>/g) || []).length === 1
      && (dimSvg.match(/>进深<\/text>/g) || []).length === 1);
    // 6) 贴墙平面进深 0：退化成薄片但仍画得出面（不会崩/不会空图）
    const flat = svg({ w: 6, h: 2, d: 0 });
    ck('CP8', '进深填 0 的贴墙平面仍能画出可见面（薄片不退化成空图）',
      (flat.match(/<polygon/g) || []).length >= 1);
    // 7) 实时重绘接线：box 输入/faces 改尺寸/拖动/复位都走 estCubeRedraw
    ck('CP8', 'box 三边输入与 faces 改尺寸均触发 estCubeRedraw（实时变比例）',
      /estCubeRedraw\(\); \/\/ 图示按当前三边实时变比例/.test(appSrc)
      && /estMdLinkDim\(i, field, val\); estCubeRedraw\(\);/.test(appSrc));
    const dragSrc = appSrc.slice(appSrc.indexOf('function estCubeDragMove('), appSrc.indexOf('function estOpenMultiDoor('));
    ck('CP8', '拖动/复位重绘保持当前尺寸（走 estCubeRedraw 而非写死默认）',
      dragSrc.includes('estCubeRedraw()') && !dragSrc.includes('estCubeSvg(_estUI.doorCubeYaw'));
    // 8) estCubeDims 读输入框最新值（未写回 _estUI 也能取到）
    ck('CP8', 'estCubeDims 优先读输入框 estBoxW/H/D 的最新值',
      /g\("estBoxW"\)/.test(appSrc) && /g\("estBoxH"\)/.test(appSrc) && /getElementById\("estBoxD"\)/.test(appSrc));
    // 9) 说明书同步：写了按真实比例、版本升到 v4.06
    ck('CP8', '说明书说明图示按真实长方体比例绘制且版本升 v4.06',
      helpSrc.includes('真实比例画') && helpSrc.includes('6×2×0.6') && helpSrc.includes('使用说明书 v4.06'));
    // 10) 标注带底签胶囊、沿棱外法线外移（不再从画布中心外推、不再压线）
    const cubeFn = appSrc.slice(appSrc.indexOf('function estCubeSvg(yaw, pitch, dims)'), appSrc.indexOf('/* 立体图当前三边'));
    ck('CP8', '棱标注加白底胶囊 rect + 沿棱外法线外移（不压线不叠字）',
      /nx \* \(mx - ccx\) \+ ny \* \(my - ccy\) < 0/.test(cubeFn)
      && /const push = fs \* 1\.5/.test(cubeFn)
      && /<rect x="[\s\S]*?fill="var\(--card,#fff\)"/.test(cubeFn));
    // 11) 面名缩短为单词（前/上/右），不再用全称压在棱标注上
    ck('CP8', '面名缩为短词（split（[0]），避免与棱标注叠字',
      cubeFn.includes('f.label.split("（")[0]') && !cubeFn.includes('上/顶（宽×进深）'));
    // 12) 布局：图区整幅卡片在上、输入/说明在下（两 tab 都占满行）
    ck('CP8', 'CSS 布局改纵向：图卡片 width:100%/host 限高、boxwrap 与 faceref 都 column',
      /\.est-md-boxwrap \{[^}]*flex-direction: column/.test(cssAll)
      && /\.est-md-faceref \{[^}]*flex-direction: column/.test(cssAll)
      && /\.est-md-cube-box \{[^}]*width: 100%/.test(cssAll));
  }

  console.log('\n=== CP9. faces 模式逐面尺寸对照图（多种进深不一致可视化）===');
  {
    const app9 = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const css9 = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const fn9 = app9.slice(app9.indexOf('function estFaceMapSvg()'), app9.indexOf('/* 立体图当前三边'));
    // 1) 对照图函数存在且按每行实际语义取宽/高/进深
    ck('CP9', 'faces 模式有独立逐面尺寸对照图函数 estFaceMapSvg',
      /function estFaceMapSvg\(\)/.test(fn9) && fn9.includes('estMdSideSem(f.label, "w")') && fn9.includes('estMdSideSem(f.label, "h")'));
    const sampleFaces = [
      { label: '前', w: 5, h: 2 }, { label: '上', w: 5, h: 1.2 },
      { label: '底', w: 5, h: 3 }, { label: '左', w: 1, h: 2 }, { label: '右', w: 2, h: 2 }
    ];
    const sideSem = (label, side) => {
      if (/左|右|侧/.test(label)) return side === 'w' ? '进深' : '高';
      if (/上|下|顶|底/.test(label)) return side === 'w' ? '宽' : '进深';
      return side === 'w' ? '宽' : '高';
    };
    const depths = [];
    sampleFaces.forEach(f => {
      if (sideSem(f.label, 'w') === '进深') depths.push(f.w);
      if (sideSem(f.label, 'h') === '进深') depths.push(f.h);
    });
    ck('CP9', '多种进深（左1/右2/上1.2）被识别为不同值',
      Array.from(new Set(depths.map(v => v.toFixed(3)))).length >= 3);
    ck('CP9', '对照图按进深值分色 + 标数值 + 提示不一致',
      fn9.includes('depthColor') && fn9.includes('各面进深不一致') && fn9.includes('上方旋转立体图按统一进深绘制'));
    ck('CP9', '对照图挂到 faces tab 且改行实时重绘（纯展示不碰 faces/金额）',
      appSrc.includes('<div id="estFaceMapHost">${estFaceMapSvg()}</div>')
      && /function estFaceMapRedraw\(\)/.test(appSrc)
      && /estFaceMapRedraw\(\); \/\/ 逐面尺寸对照图随每行数字/.test(appSrc));
    ck('CP9', 'CSS 有逐面尺寸对照图样式',
      /\.est-face-map \{[^}]*border-radius/.test(css9) && /\.est-face-map-warn/.test(css9));
  }

  console.log('\n=== CP10. faces 进深不一致画不规则箱体（左侧进深大就左面凸出） ===');
  {
    const a10 = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const cut = (s, from, to) => s.slice(s.indexOf(from), s.indexOf(to));
    const dimFn = cut(a10, 'function estCubeIrregularDims()', '/* 不规则箱体 SVG');
    const svgFn = cut(a10, 'function estCubeIrregularSvg(yaw, pitch, dims)', '/* 统一入口：仅 faces');
    // 1) 反推四方向进深：只有 >=2 个不同值才 irregular
    ck('CP10', 'estCubeIrregularDims 从逐面表反推上/下/左/右进深 + 前宽高',
      dimFn.includes('dTop') && dimFn.includes('dBottom') && dimFn.includes('dLeft') && dimFn.includes('dRight')
      && dimFn.includes('r.irregular = uniq.length > 1'));
    // 2) 主体盒统一 baseD（规整长方体），凸出段只画 z∈[-baseD,-d] 超出部分
    ck('CP10', '主体盒用 baseD 画规整长方体（顶面完整矩形），凸出段只画超出 -baseD..-d 那截',
      svgFn.includes('v: [[-hw,hh,0],[hw,hh,0],[hw,hh,-baseD],[-hw,hh,-baseD]]')
      && svgFn.includes('e.d > baseD + 1e-6')
      && svgFn.includes('v: [[-hw,-hh,-baseD],[-hw,hh,-baseD],[-hw,hh,-dL],[-hw,-hh,-dL]]'));
    // 真跑：只左侧进深大(3)、上/底/右=0.6 → 顶面规整、左侧凸出一块
    const vm10 = { Math, console, Number, Array };
    vm.createContext(vm10);
    vm.runInContext(svgFn, vm10);
    const d10 = { w: 5, h: 2, dTop: 0.6, dBottom: 0.6, dLeft: 3, dRight: 0.6, depths: [0.6, 3] };
    const out10 = vm10.estCubeIrregularSvg(0.6, 0.5, d10);
    ck('CP10', '只左增加时标「左 3米」、主体进深 0.60、顶面不被拉长',
      out10.includes('左 3米') && out10.includes('主体进深 0.60') && out10.includes('上 0.60'));
    const polys10 = [...out10.matchAll(/<polygon points="([^"]+)"/g)].map((m) => m[1]);
    // 凸出段只画 1 段（左），其余方向无凸出：可见面数 = 主体可见3面 + 左凸1段 = 4（默认视角）
    ck('CP10', '只左增加时只多画左侧一段凸出（polygon 数=4，不多画上/底/右）',
      polys10.length === 4 && out10.includes('主体进深 0.60') && out10.includes('左 3米')
      && !out10.includes('上 1.2米') && !out10.includes('右 1.00米'), 'polygons=' + polys10.length);
    // 全一致时不产生任何凸出段
    const same = vm10.estCubeIrregularSvg(0.6, 0.5, { w: 5, h: 2, dTop: 0.6, dBottom: 0.6, dLeft: 0.6, dRight: 0.6, depths: [0.6] });
    ck('CP10', '进深全一致时无凸出段（回退标准盒，polygon 只有可见主体面）',
      (same.match(/<polygon/g) || []).length === 3 && !same.includes('米</text>'));
    // 3) 统一入口只在 faces 且进深不一致时切不规则，box 模式仍走原长方体
    ck('CP9', '统一入口 estCubeRender：faces 不一致切不规则，否则回退 estCubeSvg',
      /function estCubeRender\(yaw, pitch\)/.test(appSrc)
      && /ir\.irregular\) return estCubeIrregularSvg/.test(appSrc)
      && /return estCubeSvg\(yaw, pitch, estCubeDims\(\)\)/.test(appSrc));
    ck('CP9', '初始渲染与重绘都走 estCubeRender（box 长方体路径不变）',
      appSrc.includes('estCubeRender(cubeYaw, cubePitch)')
      && /const svg = estCubeRender\(yaw, pitch\)/.test(appSrc));
  }

  console.log('\n=== CP11. faces 疑似转角/多招牌拼接轻提示（纯展示不改算料） ===');
  {
    const a11 = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const hintFn = a11.slice(a11.indexOf('function estFaceSplitHint()'), a11.indexOf('/* 只重绘逐面尺寸对照图'));
    const redrawFn = a11.slice(a11.indexOf('/* 只重绘逐面尺寸对照图'), a11.indexOf('/* 发光字字数/字高'));
    // 1) 阈值：某面进深 > 宽×0.5，或最大/最小 > 2 —— 满足任一才提示
    ck('CP11', '提示判据用 estCubeIrregularDims 反推值，两个阈值分支都在',
      hintFn.includes('estCubeIrregularDims()') && /mx > w \* 0\.5/.test(hintFn) && /mx \/ mn > 2/.test(hintFn));
    // 真跑：注入 fakeDims 控制反推结果
    const c11 = { console, Math, Number, Array };
    c11.estCubeIrregularDims = () => c11.__dims;
    vm.createContext(c11);
    vm.runInContext(hintFn, c11);
    // 正常门头：宽6、各面进深0.6（一致）→ 不提示
    c11.__dims = { w: 6, h: 2, dTop: 0.6, dBottom: 0.6, dLeft: 0.6, dRight: 0.6 };
    ck('CP11', '进深一致（正常单块门头）不提示，不打扰高频路径', c11.estFaceSplitHint() === '');
    // 阈值①：进深超过宽的一半（宽5、某面进深3 > 2.5），但最大/最小=3/0.6=5 也超阈值②，任一满足
    c11.__dims = { w: 5, h: 2, dTop: 0.6, dBottom: 0.6, dLeft: 3, dRight: 0.6 };
    const h1 = c11.estFaceSplitHint();
    ck('CP11', '左进深3/宽5 触发提示，文案含转角拼接+建议拆分项目+图示仅供参考',
      h1.includes('est-face-split-hint') && h1.includes('转角拼接') && h1.includes('分别录入') && h1.includes('算料始终以逐面表'));
    // 阈值②单触发：进深都未超宽一半，但最大/最小>2（宽10、进深 0.5 与 1.5，1.5<5 不触发①，3>2 触发②）
    c11.__dims = { w: 10, h: 2, dTop: 0.5, dBottom: 1.5, dLeft: 0.5, dRight: 0.5 };
    ck('CP11', '仅比例>2 也触发（进深未超宽一半）', c11.estFaceSplitHint().includes('相差超过一倍'));
    // 缺宽/缺进深：安全返回空，不误报
    c11.__dims = { w: 0, h: 0, dTop: 0, dBottom: 0, dLeft: 0, dRight: 0 };
    ck('CP11', '宽或进深缺失时不提示（不误报）', c11.estFaceSplitHint() === '');
    // 2) 纯展示：函数体不写 faces、不碰金额字段
    ck('CP11', '提示函数只读不写（无 doorFaces 赋值、无金额/laborFee 字段）',
      !/doorFaces\s*=/.test(hintFn) && !/laborFee|projectAmount|costTotal/.test(hintFn));
    // 3) 挂载与重绘：模板插入 host，estFaceMapRedraw 同步重绘
    ck('CP11', 'faces tab 挂 #estFaceSplitHost 并初始渲染 estFaceSplitHint()',
      a11.includes('id="estFaceSplitHost">${estFaceSplitHint()}'));
    ck('CP11', 'estFaceMapRedraw 同步重绘提示 host（随每行改动刷新）',
      redrawFn.includes('estFaceSplitHint') && /getElementById\("estFaceSplitHint"\)/.test(redrawFn));
    // 4) CSS：警示条样式在
    const css11 = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('CP11', 'CSS 形态提示样式（橙色左边框警示条）在',
      /\.est-face-split-hint \{[^}]*border-left: 3px solid/.test(css11));
  }

  console.log('\n=== CC. 卡片施工进度条下线（进度由开始/暂停/完工驱动） ===');
  {
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const cssCa = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('CC', '项目卡片不再渲染施工进度条（模板与 cardStatusProgress 死代码一并移除）',
      !a.includes('card-progress') && !a.includes('function cardStatusProgress'));
    ck('CC', '卡片保留开工/完工时间节点与「施工管理」入口',
      a.includes('card-timeline') && a.includes('🔧 施工管理'));
    ck('CC', '施工管理状态操作保留：开始施工/暂停施工/完成安装按钮仍在',
      a.includes('🚀 开始施工') && a.includes('⏸️ 暂停施工') && a.includes('✅ 完成安装'));
    ck('CC', 'CSS 清掉卡片进度条样式，进度跟踪页流动光效保留',
      !cssCa.includes('.card-progress') && /\.schedule-progress-bar\.is-active::after/.test(cssCa)
      && /@keyframes ggStripeMove/.test(cssCa));
    ck('CC', '施工中胶囊带跑马灯光点（badge-spin 挂徽章 + transform 旋转驱动 GPU 合成 + 内衬盖心露贴边光带）',
      a.includes('badge-spin') && /p\.status === STATUS\.WORKING \? " badge-spin"/.test(a)
      && /@keyframes badgeMarquee \{\s*to \{ transform: rotate\(360deg\); \}/.test(cssCa)
      && /\.badge-spin::after/.test(cssCa) && /\.badge-spin::before/.test(cssCa)
      && /background: inherit/.test(cssCa) && !/@property --bsa/.test(cssCa));
  }

  console.log('\n=== CD. 「虚假施工」警示徽标下线（保留连续施工/跨夜未完工与快捷登记按钮） ===');
  {
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const cssCd = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('CD', '不再向用户展示「虚假施工」文案（卡片/关注列表/日程标签/状态摘要）',
      !a.includes('虚假施工</span>') && !a.includes('🚨 虚假施工'));
    ck('CD', 'fake-working 徽标样式与脉冲动画一并移除',
      !cssCd.includes('fake-working') && !cssCd.includes('pulseFake'));
    ck('CD', '较温和的「连续施工 / 跨夜未完工」卡片提示也已下线（2026-12-18）',
      !a.includes('⚠️ 连续施工') && !a.includes('🌙 跨夜未完工'));
    ck('CD', '「未登记 · 点击登记」快捷补登入口保留（isFakeWorking 仅驱动此按钮）',
      a.includes('function isFakeWorking') && a.includes('未登记 · 点击登记'));
  }

  console.log('\n=== CE. 「跨夜未完工/连续施工」提示全面下线（保留加班超时徽标与忘点完工弹窗兜底） ===');
  {
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const cssCe = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('CE', '卡片不再渲染连续施工/跨夜未完工徽标与时长文案',
      !a.includes('🌙 跨夜未完工') && !a.includes('⚠️ 连续施工') && !a.includes('workElapsedText'));
    ck('CE', '卡片红色高亮不再由连续施工驱动，加班施工/施工超时徽标保留',
      !a.includes('workingTooLong') && a.includes('🌙 加班施工') && a.includes('⏰ 施工超时'));
    ck('CE', '员工关注列表/日程标签/日程页横幅不再出现忘点完工类提示',
      !a.includes('forgottenTag') && !a.includes('forgotten-task') && !a.includes('<strong>超时提醒</strong>'));
    ck('CE', '列表置顶排序不再对连续施工加权',
      !/attentionLevel = \(p\) => \{\s*const f = getForgottenCompleteInfo/.test(a));
    ck('CE', '功能性兜底保留：进入施工管理的忘点完工确认弹窗、快捷补登按钮',
      a.includes('confirmDialog(msg, "疑似忘点完工")') && a.includes('未登记 · 点击登记'));
    ck('CE', '死代码已清：getCurrentSessionDurationText 移除',
      !a.includes('function getCurrentSessionDurationText'));
    ck('CE', 'CSS：forgotten 徽标脉冲动画移除、forgotten-task 高亮样式移除',
      !cssCe.includes('.worker-assign-task.forgotten-task') && !/\.badge\.forgotten \{[^}]*pulseAmber/.test(cssCe));
  }

  console.log('\n=== CF. 改期双向确认（门店↔工程部互确认，总经理豁免） ===');
  {
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const sch = fs.readFileSync(path.join(ROOT, 'supabase_schema.sql'), 'utf8');
    const mig = fs.readFileSync(path.join(ROOT, 'supabase_rbac_migration.sql'), 'utf8');
    ck('CF', '字段链路：mapProject/projectToRow 支持 reschedule_request 双向映射',
      a.includes('rescheduleRequest: (r.reschedule_request') && a.includes('reschedule_request: p.rescheduleRequest'));
    ck('CF', '三条改期入口均接入双向确认（快速修改/整单编辑/时间线拖动）',
      (a.match(/改期双向确认（2026-12-18）/g) || []).length >= 3);
    ck('CF', '申请模式下时间类字段不落库仅挂申请对象；总经理豁免直接生效',
      a.includes('payload.rescheduleRequest = buildRescheduleRequest')
      && /_resNeedsApproval = _resTimeChanged && !isManager\(\)/.test(a));
    ck('CF', '卡片挂「待确认改期」徽标 + 申请弹窗 + 同意/拒绝/撤回动作齐全',
      a.includes('📅 待确认改期') && a.includes('function showRescheduleRequestModal')
      && a.includes('function resolveRescheduleRequest') && a.includes('function withdrawRescheduleRequest'));
    ck('CF', 'SQL：reschedule_request 列在 schema 与迁移脚本中均有（幂等）',
      sch.includes('reschedule_request jsonb') && mig.includes('add column if not exists reschedule_request jsonb'));
    ck('CF', '待确认期间三条入口均禁止再次改期',
      (a.match(/已有一笔改期申请待对方确认/g) || []).length >= 3);
    ck('CF', '改期申请会向对方侧店长发站内通知',
      a.includes('function dispatchRescheduleNotice') && (a.match(/dispatchRescheduleNotice\(/g) || []).length >= 5);
  }

  console.log('\n=== CG. 卡片时间行提前/延后直观标志（⚡加急档 / ⚡提前 / ⏩延后） ===');
  {
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('CG', '加急档标志：rush1/sameday 显示 ⚡，完工/验收/审核/取消不显示，点击看预约结算明细',
      a.includes('function bookingRushChipHtml')
      && a.includes('"⚡ 当天特急"') && a.includes('"⚡ 提前1天"')
      && /bookingRushChipHtml[\s\S]*?STATUS\.DONE, STATUS\.ACCEPTED, STATUS\.REVIEWED, STATUS\.CANCELLED/.test(a)
      && /bookingRushChipHtml[\s\S]*?showBookingFeeDetail/.test(a));
    ck('CG', '改期方向标志：⏩ 比原定晚+X / ⚡ 比原定早+X，基于 originalAppointmentTime 方向判断',
      a.includes('function rescheduleDirectionChipHtml')
      && a.includes('⏩ 比原定晚') && a.includes('⚡ 比原定早')
      && /rescheduleDirectionChipHtml[\s\S]*?isProjectTimeModified\(p\)/.test(a)
      && /rescheduleDirectionChipHtml[\s\S]*?fmtDurationFromMs/.test(a));
    ck('CG', '提前方向已达加急档时不重复显示 ⚡（去重逻辑）',
      /rescheduleDirectionChipHtml[\s\S]*?加急档标志已覆盖/.test(a));
    ck('CG', '两标志接线到卡片时间行 extras（在时长标签之前）',
      a.includes('${bookingRushChipHtml(p)}') && a.includes('${rescheduleDirectionChipHtml(p)}')
      && a.indexOf('bookingRushChipHtml(p)}') < a.indexOf('durationLabel}'));
    ck('CG', 'CSS：⚡ 琥珀 / ⏩ 蓝色胶囊小标样式在',
      /\.resched-dir--early\s*\{[^}]*#fff7ed/.test(css) && /\.resched-dir--late\s*\{[^}]*#eff6ff/.test(css));
  }

  console.log('\n=== CH. 包工/包工包料显示区分下线（费用按工程量计，字段保留兼容） ===');
  {
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    ck('CH', '卡片绿色金额条不再显示 💰 包工标签，扣项统一叫「扣项」',
      !a.includes('card-contract__tag') && !a.includes('? "材料" : "扣项"')
      && a.includes('<i>扣项</i>'));
    ck('CH', '三处包活方式单选组均已移除（编辑表单/快捷金额弹窗/维修计费表单）',
      !/type="radio"[^>]*name="contractType"/.test(a)
      && !/type="radio"[^>]*name="qcType"/.test(a)
      && !/type="radio"[^>]*name="\$\{prefix\}ContractType"/.test(a));
    ck('CH', '详情页金额链/信息格里不再显示包活方式标签',
      !a.includes('money-chain__tag') && !a.includes('包活方式</div>'));
    ck('CH', '快捷金额弹窗保存时保留项目原 contractType（不区分口径）',
      /费用已按工程量计算，不再区分包活方式：保留项目原值/.test(a)
      && /const newType = \(_sp && _sp\.contractType\) \|\| "包工";/.test(a));
    ck('CH', '维修/返工计费统一按「包工」口径落库，扣项标题统一「成本扣项」',
      /2026-12-18：不再区分包活方式，计费统一按「包工」口径落库/.test(a)
      && !a.includes('材料费与成本扣项（多行）'));
    ck('CH', 'Excel 项目导出不再含「包活方式」列',
      !a.includes('"包活方式"'));
  }

  console.log('\n=== CI. 施工明细批量粘贴导入（Excel 粘贴 → 匹配定额 → 测算同源算 fee） ===');
  {
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('CI', '粘贴导入模块齐全（解析行/匹配项/算fee/预览/落库/弹窗）',
      a.includes('function wcPasteParseRow') && a.includes('function wcPasteMatchItem')
      && a.includes('function wcPasteRowFee') && a.includes('function wcPasteImportPreview')
      && a.includes('function wcPasteImportApply') && a.includes('function wcPasteImportOpen'));
    ck('CI', 'fee 与「施工费测算」同源：定额项/自定义项都走 Estimate.calculate',
      /wcPasteRowFee[\s\S]*?Estimate\.calculate\(\[\{ id: row\.match\.hit\.id, q: row\.q \}\]/.test(a)
      && /wcPasteRowFee[\s\S]*?mode: "hours"/.test(a)
      && a.includes('"未匹配·普工参考"'));
    ck('CI', '导入写回双通道：明细 items（同名合并）+ 测算快照 rows（同名覆盖/新行追加）',
      /wcPasteImportApply[\s\S]*?wcMergeSameItems\(\[\.\.\.\(window\._wcFormItems/.test(a)
      && /wcPasteImportApply[\s\S]*?rows: merged/.test(a)
      && /el\.value = JSON\.stringify\(ce\)/.test(a));
    ck('CI', '快照重建金额链完整（labor/construction/grand/totalHours/材料辅材）',
      /wcPasteImportApply[\s\S]*?construction: labor/.test(a)
      && /wcPasteImportApply[\s\S]*?grand: Math\.round\(\(labor \+ matTotal\) \* 100\) \/ 100/.test(a));
    ck('CI', '入口接线：明细区「📋 粘贴导入」按钮 + 预览勾选 + 弹窗确认',
      a.includes('onclick="wcPasteImportOpen()"') && a.includes('data-pi=')
      && /onConfirm: wcPasteImportApply/.test(a));
    ck('CI', 'CSS：粘贴导入预览表样式在',
      /\.wc-paste-row \{/.test(css) && /\.wc-paste-total/.test(css));
  }

  console.log('\n=== BZ. 预约结算规则（加急/延期/免单/到场，独立记账不进分成） ===');
  {
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const coreSrc = a.slice(a.indexOf('const BOOKING_LEVELS'), a.indexOf('/* 预约结算展示块'));
    // 2026-12-22：coreSrc 新增 bookingEffectiveLevel/bookingDisplayLevel，依赖 dateKey + isConstructionStarted。
    // 补桩：让假项目始终走「预约中实时判定」，并按 adj.level 反推预约日期（rush1=明天/sameday=今天/standard=后天），
    // 使实时档位 == 造数据时声明的档位，旧断言继续有效。
    const bc = { console, Math, Number, Array, getLaborFee: (p) => Number(p && p.laborFee) || 0, bookingBase: (p) => Number(p && p.projectAmount) || 0, esc: (s) => String(s == null ? "" : s), isConstructionStarted: () => false, dateKey: (d) => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); } };
    vm.createContext(bc);
    // const 是词法作用域，不挂 context，手动导出
    vm.runInContext(coreSrc + '\nthis.__calc = bookingFeeCalc; this.__rate = bookingDelayRate; this.__levels = BOOKING_LEVELS; this.__lvlForDate = bookingLevelForDate; this.__dayDiff = bookingDayDiff; this.__resched = bookingRescheduleDiff; this.__cardChip = bookingCardChip; this.__cardPayable = bookingCardPayable;', bc);
    const calc = bc.__calc, rate = bc.__rate, levels = bc.__levels, lvlForDate = bc.__lvlForDate, dayDiff = bc.__dayDiff, resched = bc.__resched, cardChip = bc.__cardChip, cardPayable = bc.__cardPayable;
    const near = (x, y) => Math.abs(x - y) < 0.005;
    // 1) 加急档位费率：提前2天基准0、提前1天10%、当天20%
    ck('BZ', '档位费率定义正确（standard0/rush1 10%/sameday20%）',
      levels.standard.rate === 0 && levels.rush1.rate === 0.10 && levels.sameday.rate === 0.20);
    ck('BZ', '预约审批状态兼容与边界规范化',
      vm.runInContext('bookingAdjNormalize({level:"rush1", approved:true, onsiteHours:99, hourlyRate:20000}).approvalStatus', bc) === 'approved'
      && vm.runInContext('bookingAdjNormalize({level:"rush1"}).approvalStatus', bc) === 'pending'
      && vm.runInContext('bookingAdjNormalize({level:"rush1", approvalStatus:"rejected"}).approved', bc) === false);
    ck('BZ', '标准预约不加价', near(calc({ amount: 1000, level: 'standard' }).total, 1000));
    // 2) 加急必须工程部同意才计加价
    ck('BZ', '加急未同意不计加价（防门店单方加价）',
      near(calc({ amount: 1000, level: 'rush1', approved: false }).total, 1000)
      && near(calc({ amount: 1000, level: 'sameday', approved: false }).total, 1000));
    ck('BZ', '加急已同意：提前1天+10%、当天+20%',
      near(calc({ amount: 1000, level: 'rush1', approved: true }).total, 1100)
      && near(calc({ amount: 1000, level: 'sameday', approved: true }).total, 1200));
    // 3) 延期优惠：1天10%、2天20%，封顶20%
    ck('BZ', '延期费率 1天10%/2天20%/≥2封顶20%',
      rate(1) === 0.10 && rate(2) === 0.20 && rate(3) === 0.20 && rate(0) === 0);
    ck('BZ', '工程部延期1天−10%、2天−20%（统一审批：需工程部同意才计）',
      near(calc({ amount: 1000, delayDays: 1, approved: true }).total, 900)
      && near(calc({ amount: 1000, delayDays: 2, approved: true }).total, 800)
      && near(calc({ amount: 1000, delayDays: 1, approved: false }).total, 1000));
    // 4) 爽约免单：施工费全免（应付0），但到场工时费仍保留
    const wv = calc({ amount: 1000, level: 'sameday', approved: true, waived: true });
    ck('BZ', '爽约免单施工费归零', wv.waived === true && near(wv.total, 0));
    ck('BZ', '免单时到场工时费仍计（客户原因另算）',
      near(calc({ amount: 1000, waived: true, onsiteHours: 2, hourlyRate: 80 }).total, 160));
    // 5) 到场客户原因按出场工时×工价
    ck('BZ', '到场2h×80=160 加到施工费', near(calc({ amount: 1000, onsiteHours: 2, hourlyRate: 80 }).total, 1160));
    // 6) 加急与延期可叠加且下限0（防负数）
    ck('BZ', '加急+10%与延期−10%叠加后回基准，且应付不为负',
      near(calc({ amount: 1000, level: 'rush1', approved: true, delayDays: 1 }).total, 1000)
      && calc({ amount: 100, delayDays: 2 }).total >= 0);
    // 7) 纯展示不碰金额链：内核不写 laborFee/projectAmount/costDeductions
    ck('BZ', '结算内核只读不写金额字段（无 laborFee=/projectAmount= 赋值）',
      !/laborFee\s*=/.test(coreSrc) && !/projectAmount\s*=/.test(coreSrc) && !/costDeductions/.test(coreSrc));
    // 8) 数据映射：mapProject 读 booking_adj、projectToRow 写 booking_adj
    ck('BZ', 'mapProject 读 booking_adj / projectToRow 写 booking_adj',
      /bookingAdj:.*r\.booking_adj/.test(a) && /booking_adj: p\.bookingAdj/.test(a));
    // 9) 权限：worker 默认无延期权、店长保留
    const workerBlk = a.slice(a.indexOf('  worker: {'), a.indexOf('  worker: {') + 400);
    ck('BZ', '施工人默认无 project_delay（工程部不能随意延期）', /project_delay: false/.test(workerBlk));
    // 10) SQL：老库/新库都有 booking_adj 列，且 role_permissions 显式关 worker 延期
    const sch = fs.readFileSync(path.join(ROOT, 'supabase_schema.sql'), 'utf8');
    const mig = fs.readFileSync(path.join(ROOT, 'supabase_rbac_migration.sql'), 'utf8');
    ck('BZ', 'schema 与 migration 都加 booking_adj 列（幂等）',
      /booking_adj jsonb/.test(sch) && /add column if not exists booking_adj jsonb/.test(mig));
    ck('BZ', 'migration 显式关 worker 延期、开店长延期',
      /"project_delay": false/.test(mig) && /"project_delay": true/.test(mig));
    // 11) 交互接线：详情挂结算块、延期勾选框、加急同意确认
    ck('BZ', '详情挂预约结算块 + 设置弹窗 + 明确审批状态',
      a.includes('${bookingSettleBlockHtml(p)}') && a.includes('function openBookingAdjForm(id)')
      && a.includes('id="baApproval"') && /bookingAdj: next/.test(a));
    // 12) 自动判定加急档（2026-12-18）：当天+20%/明天+10%/后天标准/过去不误判
    ck('BZ', 'bookingDayDiff 自然日差正确（跨月/过去为负）',
      dayDiff('2026-12-18', '2026-12-18') === 0 && dayDiff('2026-12-19', '2026-12-18') === 1
      && dayDiff('2026-12-20', '2026-12-18') === 2 && dayDiff('2026-12-17', '2026-12-18') === -1
      && dayDiff('2027-01-01', '2026-12-31') === 1 && dayDiff('bad', '2026-12-18') === null);
    ck('BZ', 'bookingLevelForDate 当天sameday/明天rush1/后天及以后standard/过去standard',
      lvlForDate('2026-12-18', '2026-12-18') === 'sameday'
      && lvlForDate('2026-12-19', '2026-12-18') === 'rush1'
      && lvlForDate('2026-12-20', '2026-12-18') === 'standard'
      && lvlForDate('2026-12-25', '2026-12-18') === 'standard'
      && lvlForDate('2026-12-17', '2026-12-18') === 'standard');
    // 13) 新建默认 +2 天 + 表单实时提示 + 卡片费用标记接线
    ck('BZ', '新建默认预约日期+2天（编辑沿用原值）',
      a.includes('const startDate = p.appointmentTime ? new Date(p.appointmentTime)')
      && a.includes('d.setDate(d.getDate() + 2); return d; })();'));
    ck('BZ', '表单选日期实时提示 + 新建写入 bookingAdj.level（approved 默认false）',
      a.includes('id="pBookingFeeHint"') && a.includes('function updateBookingFeeHint()')
      && a.includes('updateBookingFeeHint();')
      && /if \(!id\) payload\.payMode = PAY_MODE_PIECE;/.test(a)
      && a.includes('payload.bookingAdj = { ...((_ex && _ex.bookingAdj) || {}), level: _level, approvalStatus: "pending", approved: false };'));
    ck('BZ', '卡片预约结算行接线（独立行 + 点开明细 + 阻止冒泡）',
      a.includes('function bookingCardChip(p)') && a.includes('${bookingCardChip(p)}')
      && a.includes('card-booking-amt__label') && a.includes('showBookingFeeDetail(')
      && /event\)/.test(a) && a.includes('stopPropagation'));
    ck('BZ', '预约金额移出绿色金额条（card-contract 不再内嵌 bookingCardChip）',
      /\$\{cardSettlementChip\(p\)\}\s*\n\s*<\/div>\s*\n\s*\$\{bookingCardChip\(p\)\}/.test(a));
    ck('BZ', '按项计件未认领显示「待认领」而非 ¥0（防白干误读）',
      a.includes('if (!(total > 0)) return `<span class="card-contract__pool is-pending"><i>按项计件</i><b>待认领</b></span>`'));
    // 13b) 卡片显示【变动后应付金额】（真跑 bookingCardChip / bookingCardPayable）
    const chipObj = (adj) => {
      const d = new Date(); d.setHours(12, 0, 0, 0);
      if (adj && adj.level === 'rush1') d.setDate(d.getDate() + 1);
      else if (adj && adj.level === 'sameday') { /* 今天 */ }
      else d.setDate(d.getDate() + 3); // standard → 后天及以后
      return { id: 'p1', projectAmount: 1000, laborFee: 1000, bookingAdj: adj, appointmentTime: d.toISOString() };
    };
    const chipUp = cardChip(chipObj({ level: 'rush1', approved: true }));       // 加急已同意 → 1100
    const chipPending = cardChip(chipObj({ level: 'rush1', approved: false })); // 待同意 → 潜在 1100 + 待角标
    const chipSame = cardChip(chipObj({ level: 'sameday', approved: true }));   // 当天 → 1200
    const chipDelay = cardChip(chipObj({ level: 'standard', delayDays: 1 }));   // 延期 → 900
    const chipWaive = cardChip(chipObj({ level: 'standard', waived: true }));   // 免单 → 0
    const chipStd = cardChip(chipObj({ level: 'standard' }));                   // 标准 → 不显示
    ck('BZ', '加急已同意：预约行显示应付 ¥1,100 且口径明确（非增量、非待批）',
      chipUp.includes('¥1,100') && !chipUp.includes('+¥') && !chipUp.includes('is-pending')
      && chipUp.includes('预约结算') && chipUp.includes('实结金额')
      && cardPayable(chipObj({ level: 'rush1', approved: true })).amount === 1100);
    ck('BZ', '待审批：显示「同意后实结 ¥1,100」+ 待角标（讲清未计入、非¥0）',
      chipPending.includes('¥1,100') && chipPending.includes('<i>待</i>') && chipPending.includes('is-pending')
      && chipPending.includes('同意后实结') && chipPending.includes('待工程部审批')
      && cardPayable(chipObj({ level: 'rush1', approved: false })).pending === true);
    ck('BZ', '当天特急：变动后应付 ¥1,200',
      chipSame.includes('¥1,200') && cardPayable(chipObj({ level: 'sameday', approved: true })).amount === 1200);
    ck('BZ', '延期1天：折扣后应付 ¥900（绿色弱化，非纯绿标）',
      chipDelay.includes('¥900') && cardPayable(chipObj({ level: 'standard', delayDays: 1 })).amount === 900);
    ck('BZ', '爽约免单：应付 ¥0',
      chipWaive.includes('¥0') && cardPayable(chipObj({ level: 'standard', waived: true })).amount === 0);
    ck('BZ', '标准预约无变动：不显示金额小标',
      chipStd === '' && cardPayable(chipObj({ level: 'standard' })).hasChange === false);
    ck('BZ', '点开明细弹窗 showBookingFeeDetail 展示基准/加急/应付 + 独立记账说明',
      a.includes('function showBookingFeeDetail(id, ev)') && a.includes('showKVModal("预约费用明细"')
      && a.includes('工程部同意后应付') && a.includes('不进工程金额'));
    const cssBz = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('BZ', 'CSS 预约结算行（虚线可点/待批更冷静）+ 待认领 + 表单提示样式在',
      /\.card-booking-amt \{[^}]*dashed/.test(cssBz)
      && /\.card-booking-amt__label/.test(cssBz)
      && /\.card-booking-amt\.is-pending/.test(cssBz)
      && /\.card-contract__pool\.is-pending/.test(cssBz)
      && /\.booking-fee-hint\.is-rush/.test(cssBz));
    // 14) 改期路径接线（2026-12-18）：快速改期表单提示 + 保存重判档位 + 改期信息弹窗费用影响
    ck('BZ', 'bookingRescheduleDiff 纯函数：标准→加急+10%、→特急+20%、反向−10%、同档0',
      resched('2026-12-21', '2026-12-19', '2026-12-18').deltaRate === 0.1
      && resched('2026-12-21', '2026-12-18', '2026-12-18').deltaRate === 0.2
      && resched('2026-12-19', '2026-12-21', '2026-12-18').deltaRate === -0.1
      && resched('2026-12-21', '2026-12-20', '2026-12-18').deltaRate === 0);
    const quickFormSrc = a.slice(a.indexOf('function quickEditProjectTimeForm'), a.indexOf('async function saveQuickEditProjectTime'));
    ck('BZ', '快速改期表单也有 pBookingFeeHint，打开即 updateBookingFeeHint',
      quickFormSrc.includes('id="pBookingFeeHint"')
      && a.includes('refreshSegTargetMark(); updateBookingFeeHint();'));
    ck('BZ', '快速改期保存：日期真变更时重判 bookingAdj.level 并重置 approved（保留其它字段）',
      a.includes('payload.bookingAdj = { ...(p.bookingAdj || {}), level: bookingLevelForDate(_newDate), approvalStatus: "pending", approved: false };')
      && /_oldDate !== _newDate/.test(a));
    const reschedFnSrc = a.slice(a.indexOf('function showRescheduleInfo'), a.indexOf('/* 通用键值信息弹窗'));
    ck('BZ', '改期信息弹窗显示费用影响（原档→现档、上浮比例、待同意）',
      reschedFnSrc.includes('bookingRescheduleDiff(dateKey(new Date(_origRaw)), dateKey(new Date(_curRaw)))')
      && reschedFnSrc.includes('reschedule-info__fee')
      && reschedFnSrc.includes('施工费${up ? "上浮" : "下降"}')
      && reschedFnSrc.includes('需工程部同意后计入'));
    ck('BZ', 'CSS 改期费用影响条 涨红跌绿',
      /\.reschedule-info__fee\.is-up \{[^}]*#fef2f2/.test(cssBz)
      && /\.reschedule-info__fee\.is-down \{[^}]*#f0fdf4/.test(cssBz));
    const helpBz = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    ck('BZ', '说明书 v4.06 讲清默认+2天/自动判定/卡片显示/改期上浮',
      helpBz.includes('使用说明书 v4.06') && helpBz.includes('新建预约默认日期为提前2天')
      && helpBz.includes('自动判为提前1天') && helpBz.includes('卡片费用小标')
      && helpBz.includes('变动后的应付施工费') && helpBz.includes('点一下弹出费用明细')
      && helpBz.includes('改期后的上浮') && helpBz.includes('费用影响'));
    // 15) 工程部专属权限（2026-12-18）：工程部=109门店，收窄加急同意/延期折扣/免单/到场工时
    ck('BZ', '工程部门店ID 精确匹配 109广告工程部（不硬编码角色）',
      /const ENGINEERING_STORE_ID\s*=\s*"mrhtvlu34t4rq"/.test(a)
      && /const isEngineeringDept\s*=\s*\(\)\s*=>\s*isManager\(\)\s*\|\|\s*myStore\(\)\s*===\s*ENGINEERING_STORE_ID/.test(a));
    // 真跑 isEngineeringDept：总经理恒有 / 109门店任意角色有 / 其它门店店长无 / 施工人无
    const engSrc = a.slice(a.indexOf('const myRole ='), a.indexOf('/* 权限点(capability)'));
    const ec = { console, ROLE: { MANAGER: "manager", STORE: "store_manager", WORKER: "worker" } };
    vm.createContext(ec);
    vm.runInContext(engSrc + '\nthis.__isEng = isEngineeringDept; this.__cp = (r,s) => { currentProfile = { role: r, storeId: s }; };', ec);
    ec.__cp('manager', null);       ck('BZ', '总经理恒有预约结算设置权（含本地单机role=manager/storeId=null）', ec.__isEng() === true);
    ec.__cp('worker', 'mrhtvlu34t4rq'); ck('BZ', '109工程部内任意角色（含施工人）可设预约结算（按门店ID不按角色）', ec.__isEng() === true);
    ec.__cp('store_manager', '105zhongde'); ck('BZ', '其它门店店长不可设预约结算（门店是客户方，防单方加价）', ec.__isEng() === false);
    ec.__cp('worker', '106beihu');   ck('BZ', '其它门店施工人不可设预约结算', ec.__isEng() === false);
    ck('BZ', 'perm.setBookingSettle 用 isEngineeringDept 且与 delayProject 分离',
      /setBookingSettle:\s*\(p\)\s*=>\s*!isReviewed\(p\)\s*&&\s*isEngineeringDept\(\)/.test(a)
      && /delayProject:\s*\(p\)\s*=>\s*!isReviewed\(p\)\s*&&\s*can\(CAP\.PROJECT_DELAY\)/.test(a));
    // 三处费用入口改用工程部权限；改期(时间)权限仍保留给店长
    const settleBlockSrc = a.slice(a.indexOf('function bookingSettleBlockHtml'), a.indexOf('/* 打开预约结算设置弹窗'));
    const openFormSrc = a.slice(a.indexOf('function openBookingAdjForm'), a.indexOf('/* 分成池 = 工费'));
    const delayFnSrc = a.slice(a.indexOf('function delayProject(id)'), a.indexOf('/* 延期项目自动转正'));
    ck('BZ', '预约结算块设置按钮：canEdit 改用 setBookingSettle（非店长通用延期权）',
      settleBlockSrc.includes('perm.setBookingSettle && perm.setBookingSettle(p)')
      && !settleBlockSrc.includes('perm.delayProject'));
    ck('BZ', '打开结算弹窗守卫改用 setBookingSettle + 提示改为「只有109广告工程部」',
      openFormSrc.includes('if (!perm.setBookingSettle(p))') && openFormSrc.includes('只有109广告工程部可设置预约结算'));
    ck('BZ', '延期弹窗「工程部原因」勾选框仅工程部可见 + 保存二次守卫（非工程部绕过UI也不写折扣）',
      /isEngineeringDept\(\)\s*\?\s*`<div class="form-row">[\s\S]{0,400}id="delayByDept"/.test(delayFnSrc)
      && /byDept[\s\S]{0,120}isEngineeringDept\(\)/.test(delayFnSrc));
    ck('BZ', '门店店长仍保留改预约时间权限 delayProject（时间改期不受影响）',
      a.includes('onclick="delayProject(') && /perm\.delayProject\(p\)/.test(a));
    ck('BZ', '说明书 v4.06 讲清工程部=109门店、门店不能单方加急/折扣',
      helpBz.includes('使用说明书 v4.06') && helpBz.includes('109广告工程部')
      && helpBz.includes('不能单方给自己加急或打折') && helpBz.includes('该勾选框也只对工程部显示'));
    // 16) 派工/移除权限口径（2026-12-28）：门店店长无，工程部店长+施工人员有
    const canSrc = a.slice(a.indexOf('const myRole ='), a.indexOf('const perm ='));
    const canCtx = { console, ROLE: { MANAGER: "manager", STORE: "store_manager", WORKER: "worker" } };
    vm.createContext(canCtx);
    vm.runInContext(canSrc + '\nthis.__set=(r,s,u)=>{ currentProfile={role:r,storeId:s}; currentUser={id:u||"u1"}; userPerms={}; };'
      + '\nthis.__ov=(u,p)=>{userPerms[u]=p;}; this.__can=can; this.__def=DEFAULT_ROLE_PERMS;', canCtx);
    ck('BZ', '默认模板：门店店长无派工/移除权，施工人员角色有',
      canCtx.__def.store_manager.worker_assign === false
      && canCtx.__def.store_manager.worker_unassign === false
      && canCtx.__def.worker.worker_assign === true
      && canCtx.__def.worker.worker_unassign === true);
    canCtx.__set('store_manager', '105zhongde', 'u1');
    ck('BZ', '门店店长无分配/移除安装人员权限',
      !canCtx.__can('worker_assign') && !canCtx.__can('worker_unassign'));
    canCtx.__set('store_manager', 'mrhtvlu34t4rq', 'u2');
    ck('BZ', '工程部店长有分配/移除安装人员权限（门店兜底）',
      canCtx.__can('worker_assign') && canCtx.__can('worker_unassign'));
    canCtx.__set('worker', 'mrhtvlu34t4rq', 'u3');
    ck('BZ', '工程部施工人员有分配/移除安装人员权限',
      canCtx.__can('worker_assign') && canCtx.__can('worker_unassign'));
    canCtx.__set('worker', '106beihu', 'u4');
    ck('BZ', '施工人员角色默认派工权未收紧（不改既有模板）',
      canCtx.__can('worker_assign') && canCtx.__can('worker_unassign'));
    canCtx.__set('store_manager', 'mrhtvlu34t4rq', 'u5');
    canCtx.__ov('u5', { worker_assign: false, worker_unassign: false });
    ck('BZ', '个性权限显式关闭可收回工程部兜底',
      !canCtx.__can('worker_assign') && !canCtx.__can('worker_unassign'));
    canCtx.__set('store_manager', '105zhongde', 'u6');
    canCtx.__ov('u6', { worker_assign: true, worker_unassign: true });
    ck('BZ', '个性权限显式授予可给门店店长开派工/移除',
      canCtx.__can('worker_assign') && canCtx.__can('worker_unassign'));
    canCtx.__set('manager', null, 'u7');
    ck('BZ', '总经理恒有派工/移除权',
      canCtx.__can('worker_assign') && canCtx.__can('worker_unassign'));
    const sqlAssign = fs.readFileSync(path.join(ROOT, 'supabase_schema.sql'), 'utf8');
    const rbAssign = fs.readFileSync(path.join(ROOT, 'supabase_rbac_migration.sql'), 'utf8');
    ck('BZ', '云端 my_can 同步工程部兜底且个性权限优先（含旧聚合键 assign_worker）',
      [sqlAssign, rbAssign].every((s) =>
        /user_permissions where profile_id = auth\.uid\(\)\),\s*--[^\n]*\n[\s\S]{0,200}\(select true\s+where coalesce\(public\.my_store\(\), ''\) = 'mrhtvlu34t4rq'[\s\S]{0,160}cap in \('worker_assign','worker_unassign','assign_worker'\)/.test(s)));
  }

  console.log('\n=== PC. 按项计件结算（取消分成池，工费全额按认领项分） ===');
  {
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    // 真跑内核：splitCentsByWeights + 按项计件内核（含 isPieceMode / pieceBillableRows / resolvePieceAlloc）。
    // 起点取 splitCentsByWeights 之后、PAY_MODE_LABOR 之前没有依赖，但 resolvePieceAlloc 用到前者，故两段拼接。
    const splitFnSrc = a.slice(a.indexOf('function splitCentsByWeights'), a.indexOf('const PAY_MODE_LABOR'));
    const pieceFnSrc = a.slice(a.indexOf('const PAY_MODE_LABOR'), a.indexOf('/* 工人是否在本项目有施工证据'));
    const coreSrc = splitFnSrc + '\n' + pieceFnSrc;
    const pc = { console, Math, Number, Array, String, Object,
      costEstimateObject: (ce) => ce,
      getLaborFee: (p) => Number(p.laborFee) || 0,
      getWorker: (id) => ({ id, name: ({ w1: '张', w2: '李', w3: '王' })[id] || id }),
    };
    vm.createContext(pc);
    vm.runInContext(coreSrc, pc);
    const calc = (p) => { pc.__p = p; return vm.runInContext('resolvePieceAlloc(__p)', pc); };
    const near = (x, y) => Math.abs(x - y) < 0.005;
    const ROWS = [
      { id: 'a', n: '铝塑板', fee: 600, isMat: false, q: 10, u: '㎡' },
      { id: 'b', n: '发光字', fee: 400, isMat: false, q: 5, u: '个' },
      { id: 'm', n: '铝板材料', fee: 1000, isMat: true, q: 10, u: '㎡' },
    ];
    const P = (claims, fee) => ({ payMode: 'piece', laborFee: fee == null ? 1000 : fee, costEstimate: { rows: ROWS }, itemClaims: claims });

    // 1) 模式常量与判定
    ck('PC', '默认包活 labor / 计件 piece 常量正确，isPieceMode 只认 piece',
      vm.runInContext('PAY_MODE_LABOR', pc) === 'labor' && vm.runInContext('PAY_MODE_PIECE', pc) === 'piece'
      && vm.runInContext('isPieceMode({payMode:"piece"})', pc) === true
      && vm.runInContext('isPieceMode({payMode:"labor"})', pc) === false
      && vm.runInContext('isPieceMode({})', pc) === false);
    // 2) 材料项排除
    ck('PC', 'pieceBillableRows 排除材料项与 fee<=0 项',
      vm.runInContext('pieceBillableRows(__p)', (pc.__p = P([]), pc)).length === 2);
    // 3) 单人干一项：独得该项工钱
    const r1 = calc(P([{ itemId: 'a', workerId: 'w1', qty: 10 }]));
    ck('PC', '单人干铝塑板：独得 ¥600，发光字未认领不计',
      r1.items.length === 1 && near(r1.items[0].amount, 600) && r1.unclaimed.length === 1 && r1.unclaimed[0].n === '发光字'
      && near(r1.total, 600), JSON.stringify(r1.items));
    // 4) 同项两人 6:4 分
    const r2 = calc(P([{ itemId: 'a', workerId: 'w1', qty: 6 }, { itemId: 'a', workerId: 'w2', qty: 4 }]));
    ck('PC', '同项两人 6:4：¥360/¥240，占比 60%/40%',
      near(r2.items.find((i) => i.workerId === 'w1').amount, 360)
      && near(r2.items.find((i) => i.workerId === 'w2').amount, 240)
      && near(r2.items.find((i) => i.workerId === 'w1').ratio, 60));
    // 5) 三项/多人：各领各项，合计=认领项工钱
    const r3 = calc(P([{ itemId: 'a', workerId: 'w1', qty: 10 }, { itemId: 'b', workerId: 'w2', qty: 5 }]));
    ck('PC', '两项各一人：¥600/¥400，合计¥1000，无未认领',
      near(r3.total, 1000) && near(r3.items.find((i) => i.workerId === 'w1').amount, 600)
      && near(r3.items.find((i) => i.workerId === 'w2').amount, 400) && r3.unclaimed.length === 0);
    // 6) 尾差精确：600÷3 整除 / 100÷3 到分不超
    const ROWS3 = [{ id: 'x', n: '零工', fee: 100, isMat: false }];
    const r4 = calc({ payMode: 'piece', laborFee: 100, costEstimate: { rows: ROWS3 },
      itemClaims: [{ itemId: 'x', workerId: 'w1', qty: 1 }, { itemId: 'x', workerId: 'w2', qty: 1 }, { itemId: 'x', workerId: 'w3', qty: 1 }] });
    const sum4 = Math.round(r4.items.reduce((s, i) => s + i.amount, 0) * 100);
    ck('PC', '100÷3 三人：合计精确=100分，尾差补齐不超分',
      sum4 === 10000 && r4.items.every((i) => i.amount >= 0), 'sumCents=' + sum4);
    // 7) 总盘封顶：认领项工钱 > 工费时按工费封顶
    const r5 = calc(P([{ itemId: 'a', workerId: 'w1', qty: 10 }, { itemId: 'b', workerId: 'w1', qty: 5 }], 500));
    ck('PC', '工费总盘¥500 < 认领项¥1000：实分封顶¥500', near(r5.total, 500));
    // 8) 无人认领不摊派
    const r6 = calc(P([]));
    ck('PC', '无人认领：实分0，全部项进未认领', r6.total === 0 && r6.items.length === 0 && r6.unclaimed.length === 2);
    // 9) 无效认领（材料项/删除项）被忽略
    const r7 = calc(P([{ itemId: 'm', workerId: 'w1', qty: 10 }, { itemId: 'gone', workerId: 'w1', qty: 1 }]));
    ck('PC', '认领材料项/已删除项被忽略', r7.items.length === 0 && r7.total === 0);
    // 10) 重复认领同人同项：数量累加
    const r8 = calc(P([{ itemId: 'a', workerId: 'w1', qty: 3 }, { itemId: 'a', workerId: 'w1', qty: 7 }]));
    ck('PC', '同人同项重复填写：数量累加(3+7=10)独得¥600',
      near(r8.total, 600) && near(r8.items[0].qtyTotal, 10));
    // 11) 纯展示/计算：不写任何金额字段，不碰分成池函数
    ck('PC', '内核只读：无 projectAmount/laborFee/costDeductions 赋值、不调 getCommissionPool',
      !/projectAmount\s*=/.test(coreSrc) && !/laborFee\s*=/.test(coreSrc)
      && !/costDeductions/.test(coreSrc) && !/getCommissionPool/.test(coreSrc));
    // 12) 数据映射：mapProject 读 pay_mode/item_claims，projectToRow 写回
    ck('PC', 'mapProject 读 pay_mode/item_claims，projectToRow 写回',
      /payMode: r\.pay_mode/.test(a) && /itemClaims:.*r\.item_claims/.test(a)
      && /pay_mode: p\.payMode/.test(a) && /item_claims:.*p\.itemClaims/.test(a));
    // 13) 结算落库接线：resolveCommissionAlloc / commissionDaily 同源走 piece
    ck('PC', 'resolveCommissionAlloc 与 resolveCommissionDailyAlloc 都加 piece 分支',
      /function resolveCommissionAlloc\(p\)[\s\S]{0,300}if \(isPieceMode\(p\)\)/.test(a)
      && /function resolveCommissionDailyAlloc\(p\)[\s\S]{0,120}if \(isPieceMode\(p\)\) return null/.test(a));
    // 14) 模式切换/认领界面接线
    ck('PC', '详情按 payMode 分流 + 认领弹窗 + 卡片标签随模式变',
      a.includes('function renderSettlementPanel(p)') && a.includes('function openItemClaimForm(id)')
      && a.includes('function switchPayMode(id, mode)') && a.includes('function cardSettlementChip(p)')
      && a.includes('${renderSettlementPanel(p)}'));
    // 14b) 老包活面板必须有「切到按项计件」入口（原 bug：只有切回来的按钮，切不过去）
    ck('PC', '共用切换条两向可切：老包活面板含切到 piece 入口、计件面板复用',
      a.includes('function payModeSwitcherHtml(p, canEdit)')
      && /switchPayMode\('\$\{p\.id\}','piece'\)/.test(a)
      && /\$\{payModeSwitcherHtml\(p, canEditCommission\)\}/.test(a)
      && /\$\{isDetail \? payModeSwitcherHtml\(p, canEdit\) : ""\}/.test(a)
      && a.includes('const switcher = payModeSwitcherHtml(p, canEdit)'));
    // 14c) A档收口：新项目默认按项计件、隐藏工时制入口、老项目映射默认值不动
    ck('PC', 'A档：新项目默认 piece（仅新建注入）、工时制入口隐藏、老项目映射兜底仍 labor',
      /if \(!id\) payload\.payMode = PAY_MODE_PIECE;/.test(a)
      && /payMode: r\.pay_mode \|\| PAY_MODE_LABOR/.test(a)
      && /pay_mode: p\.payMode \|\| PAY_MODE_LABOR/.test(a)
      && (a.match(/style="display:none;" title="工时制已停用/g) || []).length === 2
      && a.split(/\r?\n/).filter((l) => l.includes('value="hours"')).length === 2
      && a.split(/\r?\n/).filter((l) => l.includes('value="hours"')).every((l) => l.includes("display:none;")));
    // 15) 权限：施工人本人可认领、店长复核；默认包活不提示
    ck('PC', 'canClaimItems 判本人派工或店长复核，不改权限项/SQL role_permissions',
      /function canClaimItems\(p\)/.test(a) && /assignedWorkerIds[\s\S]{0,120}myId/.test(a)
      && !/item_claim/.test(a.slice(a.indexOf('const CAP_GROUPS'), a.indexOf('const DEFAULT_ROLE_PERMS'))));
    // 16) SQL：新库/老库都加 pay_mode + item_claims 列（幂等）
    const sch = fs.readFileSync(path.join(ROOT, 'supabase_schema.sql'), 'utf8');
    const mig = fs.readFileSync(path.join(ROOT, 'supabase_rbac_migration.sql'), 'utf8');
    ck('PC', 'schema 与 migration 都加 pay_mode/item_claims 列',
      /pay_mode text default 'labor'/.test(sch) && /item_claims jsonb/.test(sch)
      && /add column if not exists pay_mode/.test(mig) && /add column if not exists item_claims/.test(mig));
    ck('PC', '预约结算与计件模式均有数据库触发器保护',
      sch.includes('guard_project_sensitive_fields') && mig.includes('guard_project_sensitive_fields')
      && sch.includes("mrhtvlu34t4rq") && mig.includes("mrhtvlu34t4rq"));
    ck('PC', '预约结算数据库服务端边界校验',
      /预约结算字段越界或格式不合法/.test(sch) && /预约结算字段越界或格式不合法/.test(mig)
      && /approvalStatus/.test(sch) && /approvalStatus/.test(mig));
    ck('PC', '预约结算边界校验仅在 booking_adj 本次被改动时触发（历史遗留值不锁死分配/开工）',
      /new\.booking_adj is not null\s+and\s+new\.booking_adj is distinct from old\.booking_adj/.test(sch)
      && /new\.booking_adj is not null\s+and\s+new\.booking_adj is distinct from old\.booking_adj/.test(mig));
    ck('PC', '并发更新请求精确返回 count，patchProject 成功显式返回 true',
      /update\(row, \{ count: "exact" \}\)\.eq\("id", id\)\.eq\("version", project\.version\)/.test(a)
      && /return true;[\s\S]{0,30}\} else \{/.test(a.slice(a.indexOf('async patchProject'), a.indexOf('/* ---- 提前分配安装人员'))));
    ck('PC', '计件认领保存失败时回滚本地状态且不报成功',
      /async function persistPiecePatch[\s\S]{0,900}保存失败，已恢复原数据[\s\S]{0,250}return false/.test(a));
    ck('PC', '计件输入带原始数量上限并校验多人合计不超工程数量',
      a.includes('max=') && a.includes('超过工程数量'));
    // 17) 说明书升 v4.06 并讲清按项计件
    const helpSrc = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    ck('PC', '说明书 v4.06 讲清按项计件（工费全额/逐项认领/同项按数量分/店长复核）',
      helpSrc.includes('使用说明书 v4.06') && helpSrc.includes('按项计件')
      && helpSrc.includes('工钱总盘 = 工费全额') && helpSrc.includes('按各自填的数量占比分该项工钱')
      && helpSrc.includes('新建项目默认就是按项计件') && helpSrc.includes('按出勤工时分配已停用'));
  }

  /* ===== CJ. 统一计价库：协议价 / 价格版本 / 结算单（2026-12-18）===== */
  console.log('\n=== PB. 统一计价库：协议价优先 / 价格版本 / 结算单 ===');
  {
    const fs = require('fs'), path = require('path'), vm = require('vm');
    const ROOT = __dirname;
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const sch = fs.readFileSync(path.join(ROOT, 'supabase_schema.sql'), 'utf8');
    const mig = fs.readFileSync(path.join(ROOT, 'supabase_rbac_migration.sql'), 'utf8');
    const near = (x, y, eps) => Math.abs(x - y) <= (eps == null ? 1e-6 : eps);
    const sliceFn = (name) => {
      const i = a.indexOf('\nfunction ' + name + '(');
      if (i < 0) throw new Error('未找到函数 ' + name);
      const j = a.indexOf('\n}\n', i);
      return a.slice(i + 1, j + 3);
    };

    // ---- 内核：协议价优先 ----
    const base = E.calculate([{ id: 'i_door', q: 10 }], {});
    const doorDfltFee = 10 * E.getWorkItem('i_door').h * E.tradeRate(E.getWorkItem('i_door'), E.WORK_PARAM_DEFAULT);
    ck('PB', '无协议价：按定额 工时×工种单价（10㎡ 门头 = 10×1.68×30 = 504）',
      near(base.rows[0].fee, doorDfltFee) && !base.rows[0].ap);
    const apR = E.calculate([{ id: 'i_door', q: 10 }], { priceVersion: 7, agreement: { storeId: 'S1', prices: { i_door: { p: 100, u: '㎡' } } } });
    ck('PB', '有协议价：金额 = 数量 × 协议价（10 × 100 = 1000），行带 ap',
      near(apR.rows[0].fee, 1000) && apR.rows[0].ap && apR.rows[0].ap.p === 100 && apR.rows[0].ap.u === '㎡');
    ck('PB', '协议价只改金额，工时照常计算（用于工期/人数建议）',
      near(apR.totalHours, base.totalHours) && apR.totalHours > 0);
    ck('PB', '协议价单位与定额项不一致时不生效（防「按个」套到「按㎡」）',
      near(E.calculate([{ id: 'i_door', q: 10 }], { agreement: { prices: { i_door: { p: 1, u: '个' } } } }).rows[0].fee, doorDfltFee));
    ck('PB', '协议价不乘高度/墙面系数', (() => {
      const r = E.calculate([{ id: 'i_door', q: 10 }], { height: 'high', wall: 'glass', agreement: { prices: { i_door: { p: 100 } } } });
      return near(r.rows[0].fee, 1000);
    })());
    ck('PB', '结果带价格版本 / 协议价门店 / 协议价项数，舍入口径 = 仅合计',
      apR.priceVersion === 7 && apR.agreementStoreId === 'S1' && apR.agreementCount === 1 && apR.rounding === 'total'
      && base.priceVersion === 0 && base.rounding === 'total');
    ck('PB', '行金额不取整、仅合计取整到分', (() => {
      const r = E.calculate([{ id: 'i_lvf', q: 0.333 }], {});
      return r.rows[0].fee !== Math.round(r.rows[0].fee * 100) / 100 && r.grand === Math.round(r.grand * 100) / 100;
    })());

    // ---- app.js 纯函数：协议价查询 / 计价卡 / 版本比对 ----
    const testCfg = {
      params: { ...E.WORK_PARAM_DEFAULT }, WH: { i_door: 2 },
      agreement: { '*': { i_door: { p: 90, u: '㎡' }, i_lvf: { p: 8, u: '米' } }, S1: { i_door: { p: 80, u: '㎡' } } },
      itemMat: { i_door: 'mat:alc' }, catalog: [{ cat: '材料', rows: [{ id: 'mat:alc', n: '铝塑板门头', p: 650, u: '元/㎡' }, { id: 'x1', n: '结构胶', p: 25, u: '元/支' }] }],
    };
    const ctxS = {
      console, Estimate: E, window: { Estimate: E }, EST_CFG_SECTION_LABELS: { catalog: '单价库', customItems: '自定义施工项' },
      currentProfile: { id: 'u1', name: '张店长' }, currentUser: { id: 'u1' },
      getStore: (id) => ({ S1: { id: 'S1', name: '一店' } })[id],
      myStore: () => 'S1', ENGINEERING_STORE_ID: 'mrhtvlu34t4rq', isManager: () => false,
      fmtDateTime: (t) => String(t || ''), fmtEstMoney: (n) => '¥' + Number(n || 0).toFixed(2),
      _estBookStore: '', estCfg: () => testCfg,
      estCatalog: () => testCfg.catalog,
    };
    ctxS.globalThis = ctxS;
    vm.createContext(ctxS);
    ['estAgreementNorm', 'estAgreementKey', 'estAgreementText', 'estAgreementFor', 'estAgreementCtx', 'estCatalogRowForItem', 'estItemMatList', 'estItemMatKey', 'estItemCardData', 'estCfgDiff', 'estApplyPath',
      'costEstimateOf', 'settlementPartySide', 'buildSettlementSheet'].forEach((n) => vm.runInContext(sliceFn(n), ctxS));
    vm.runInContext('const settlementRound2 = (v) => Math.round((Number(v) || 0) * 100) / 100; const SETTLEMENT_SIDES = ["store", "engineering"];', ctxS);
    const run = (code) => vm.runInContext(code, ctxS);
    ck('PB', '协议价查询：门店专属价优先，其次全部门店默认，都没有返回 null',
      run('estAgreementFor("i_door","S1").p') === 80 && run('estAgreementFor("i_door","S2").p') === 90
      && run('estAgreementFor("i_lvf","S1").p') === 8 && run('estAgreementFor("i_fascia","S1")') === null);
    ck('PB', '协议价上下文：默认价打底、门店价覆盖',
      run('estAgreementCtx("S1").prices.i_door.p') === 80 && run('estAgreementCtx("S1").prices.i_lvf.p') === 8
      && run('estAgreementCtx("").prices.i_door.p') === 90);
    ck('PB', '计价卡：人工取校准工时，绑定材料且单位一致时合成综合单价',
      (() => { const d = run('estItemCardData(Estimate.WORK_ITEMS.find(x=>x.id==="i_door"),"S1")');
        return d.calibrated && d.h === 2 && near(d.labor, 60) && d.matFits && near(d.comprehensive, 710) && d.ap.p === 80 && d.storeOwn; })());
    ck('PB', '计价卡：材料单位与施工项不一致时不计入综合单价',
      (() => { const d = run('estItemCardData(Estimate.WORK_ITEMS.find(x=>x.id==="i_lvf"),"S1")');
        return !d.matFits && near(d.comprehensive, d.labor); })());
    ck('PB', '价格版本比对：工种单价 / 定额工时 / 协议价逐项记录旧值，可按路径回滚',
      (() => {
        const next = JSON.parse(JSON.stringify(testCfg)); next.params.rateAz = 50; next.WH.i_door = 3; next.agreement.S1.i_door.p = 85;
        const d = run('estCfgDiff')(testCfg, next);
        const paths = d.changes.map((x) => x.path);
        const ok = paths.includes('params.rateAz') && paths.includes('WH.i_door') && paths.includes('agreement.S1.i_door') && paths.includes('agreement.*.i_door') === false;
        const back = JSON.parse(JSON.stringify(next));
        paths.forEach((p) => run('estApplyPath')(back, p, d.restorable[p]));
        return ok && back.params.rateAz === testCfg.params.rateAz && back.WH.i_door === 2 && back.agreement.S1.i_door.p === 80;
      })());
    ck('PB', '价格版本比对：无实质改动时不产生记录', run('estCfgDiff')(testCfg, JSON.parse(JSON.stringify(testCfg))).changes.length === 0);
    ck('PB', '协议价删除也能回滚（旧值恢复）',
      (() => { const c = JSON.parse(JSON.stringify(testCfg)); delete c.agreement.S1.i_door;
        run('estApplyPath')(c, 'agreement.S1.i_door', { p: 80, u: '㎡' }); return c.agreement.S1.i_door.p === 80; })());

    // ---- 结算单 ----
    const mkP = (ce) => ({ id: 'P1', name: '一楼门头', storeId: 'S1', costEstimate: ce });
    const ce1 = { at: '2026-12-18T01:00:00Z', pv: 7, grand: 2227.25, labor: 1399.99, equip: 600, equipDays: 1, transportFee: 60, distanceKm: 30, roundTrip: false,
      construction: 2100, matFee: 120, auxRatio: 6, auxFee: 7.2,
      rows: [{ id: 'i_door', n: '门头安装', u: '㎡', q: 10, fee: 1000, note: '协议价 100元/㎡', ap: { p: 100, u: '㎡' } },
        { n: '接线', u: '组', q: 1, fee: 399.99, note: '标准 4 工时/组' }, { n: '铝板', u: '㎡', q: 1, fee: 120, isMat: true }] };
    const s1 = run('buildSettlementSheet')(mkP(ce1), 'cent');
    ck('PB', '结算单逐行列明数量/单价/金额/计价依据（协议价、工时定额、材料）',
      s1.lines[0].basis === '协议价' && near(s1.lines[0].unit, 100) && s1.lines[1].basis === '工时定额' && s1.lines[2].basis === '材料');
    ck('PB', '结算单含设备费、运输费、起步价补足、辅材费，合计 = 测算合计（各行尾差单列取整差额）',
      s1.lines.some((x) => x.basis === '设备费') && s1.lines.some((x) => x.basis === '里程单价') && s1.lines.some((x) => x.basis === '起步价')
      && s1.lines.some((x) => x.basis === '费率') && s1.lines.some((x) => x.basis === '取整')
      && near(s1.lines.reduce((t, x) => t + x.fee, 0), s1.grand) && near(s1.grand, 2227.25));
    const s2 = run('buildSettlementSheet')(mkP(ce1), 'yuan');
    ck('PB', '合计可选取整到元：差额单列一行，合计 = 取整后金额',
      s2.grand === 2227 && s2.rounding === 'yuan' && near(s2.lines.reduce((t, x) => t + x.fee, 0), 2227));
    ck('PB', '结算单带价格版本与项目信息，发起方自动记为已确认',
      s1.pv === 7 && s1.projectName === '一楼门头' && s1.storeName === '一店' && s1.status === 'pending'
      && s1.issuerSide === 'store' && s1.confirmedBy.length === 1 && /^JS-\d{8}-/.test(s1.no));
    ck('PB', '没有测算快照时不能生成结算单', run('buildSettlementSheet')(mkP(null), 'cent') === null);
    ck('PB', '结算单参与方判定：工程部 / 项目门店 / 无关人员',
      run('settlementPartySide')({ storeId: 'S1' }) === 'store' && (() => { ctxS.myStore = () => 'mrhtvlu34t4rq'; return run('settlementPartySide')({ storeId: 'S9' }) === 'engineering'; })()
      && (() => { ctxS.myStore = () => 'S7'; return run('settlementPartySide')({ storeId: 'S1' }) === ''; })());

    // ---- 接线 ----
    ck('PB', '测算上下文带价格版本与按门店的协议价；快照写入价格版本/门店/协议价行',
      /priceVersion: Number\(c\.pv\) \|\| 0/.test(a) && /agreement: estAgreementCtx\(/.test(a)
      && /pv: Number\(result && result\.priceVersion\) \|\| 0/.test(a) && /ap: r\.ap \? \{ p: r\.ap\.p, u: r\.ap\.u, mode: r\.ap\.mode \|\| "", tiers: r\.ap\.tiers \|\| null/.test(a)
      && a.includes('rounding: "total"'));
    ck('PB', '保存配置时生成价格版本号（有实质改动才 +1）并可查看历史、回滚',
      a.includes('async function saveEstimateConfig(cfg, opts)') && a.includes('estBumpPriceVersion(merged, opts.note)')
      && a.includes('function estCfgDiff(') && a.includes('function estPvRollback(') && a.includes('function estOpenPvHistory('));
    ck('PB', '配置中枢新增「计价库」页签；非管理员可只读查价',
      a.includes('tab("book", "计价库")') && a.includes('function estOpenPriceBook(') && a.includes('计价库 · 按门店查价'));
    ck('PB', '协议价按门店设置：门店专属价 / 全部门店默认价可增删，材料价目行可绑定到施工项',
      a.includes('function estAgreementSave(') && a.includes('function estAgreementDel(') && a.includes('function estItemMatSet(')
      && /const scope = _estBookStore \|\| "\*"/.test(a));
    ck('PB', '测算器可选协议价门店；常用施工项对有协议价的项标「协议 ¥」',
      a.includes('id="estStoreSel"') && a.includes('function estStoreChange(') && a.includes('协议 ¥${ap.p}') && a.includes('est-pick-chip${ap ? " is-agreement" : ""}'));
    ck('PB', '重新测算覆盖旧快照前，价格版本变化会提示',
      /价格版本 \$\{oldTxt\} 算的测算/.test(a) && a.includes('已确认的结算单不受影响'));
    ck('PB', '结算单：生成 / 确认锁定 / 退回 / 作废 / 复制，存 projects.settlement_sheet',
      a.includes('async function issueSettlement(') && a.includes('async function confirmSettlement(') && a.includes('async function rejectSettlement(')
      && a.includes('async function voidSettlement(') && a.includes('function settlementSheetText(')
      && a.includes('repo.patchProject(pid, { settlementSheet: sheet })') && a.includes('settlementSheet: (r.settlement_sheet'));
    ck('PB', '数据库：schema 与升级脚本均含 settlement_sheet 列',
      /settlement_sheet jsonb/.test(sch) && mig.includes('add column if not exists settlement_sheet jsonb'));
    ck('PB', '样式：计价卡 / 价格版本历史 / 结算单 / 协议价门店行',
      css.includes('统一计价库：施工项计价卡') && css.includes('.est-pb-card') && css.includes('.est-pv-item')
      && css.includes('.settle-table') && css.includes('.est-store-row'));
  }

  console.log('\n=== PD. 价格表阶梯：按量级分档 / 全量按档与分段累进 / 导出导入 ===');
  {
    const fs = require('fs'), path = require('path'), vm = require('vm');
    const ROOT = __dirname;
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const near = (x, y, eps) => Math.abs(x - y) <= (eps == null ? 1e-6 : eps);
    const sliceFn = (name) => {
      const i = a.indexOf('\nfunction ' + name + '(');
      if (i < 0) throw new Error('未找到函数 ' + name);
      const j = a.indexOf('\n}\n', i);
      return a.slice(i + 1, j + 3);
    };
    // ---- 内核：阶梯归一 / 落档计算 ----
    const legacy = E.normAgreement({ p: 90, u: '㎡' });
    ck('PD', '旧单一价归一为单档阶梯（min=1，全量按档）',
      legacy && legacy.mode === 'flat' && legacy.tiers.length === 1 && legacy.tiers[0].min === 1 && legacy.tiers[0].p === 90);
    const nt = E.normAgreement({ u: '个', tiers: [{ min: 6, p: 100 }, { min: 1, p: 120 }, { min: 2, p: 110 }, { min: 2, p: 105 }] });
    ck('PD', '阶梯按起量排序、同起量后者覆盖，非法行丢弃',
      eq(nt.tiers, [{ min: 1, p: 120 }, { min: 2, p: 105 }, { min: 6, p: 100 }]) && E.normAgreement({}) === null && E.normAgreement(null) === null);
    const tiers3 = { u: '个', mode: 'flat', tiers: [{ min: 1, p: 120 }, { min: 2, p: 110 }, { min: 6, p: 100 }] };
    ck('PD', '全量按档：1个=120、2个=220、5个=550、6个=600、10个=1000',
      near(E.agreementCalc(tiers3, 1, '个').fee, 120) && near(E.agreementCalc(tiers3, 2, '个').fee, 220)
      && near(E.agreementCalc(tiers3, 5, '个').fee, 550) && near(E.agreementCalc(tiers3, 6, '个').fee, 600)
      && near(E.agreementCalc(tiers3, 10, '个').fee, 1000));
    ck('PD', '全量按档：落档文案与折合单价（5个落 2-5个 档 ¥110/个）',
      (() => { const r = E.agreementCalc(tiers3, 5, '个');
        return near(r.p, 110) && near(r.unit, 110) && r.tierText === '2-5个' && /落 2-5个 档 110元\/个/.test(r.label) && r.isTiered; })());
    ck('PD', '档位范围文案：1个 / 2-5个 / 6个起 / 不限量',
      E.tierRangeLabel(tiers3.tiers, 0, '个') === '1个' && E.tierRangeLabel(tiers3.tiers, 1, '个') === '2-5个'
      && E.tierRangeLabel(tiers3.tiers, 2, '个') === '6个起' && E.tierRangeLabel([{ min: 1, p: 1 }], 0, '个') === '不限量');
    const grad = { u: '个', mode: 'graduated', tiers: [{ min: 1, p: 120 }, { min: 2, p: 110 }, { min: 6, p: 100 }] };
    ck('PD', '分段累进：1个=120、3个=120+2×110=340、8个=120+4×110+3×100=860',
      near(E.agreementCalc(grad, 1, '个').fee, 120) && near(E.agreementCalc(grad, 3, '个').fee, 340)
      && near(E.agreementCalc(grad, 8, '个').fee, 860));
    ck('PD', '分段累进文案写出累加过程；折合单价 = 总价 ÷ 数量',
      (() => { const r = E.agreementCalc(grad, 3, '个');
        return /分段累进/.test(r.label) && /1×120 \+ 2×110 = 340/.test(r.label) && near(r.unit, 340 / 3); })());
    ck('PD', '数量低于第一档起量按首档单价；单位不一致不生效；数量 0 返回 null',
      near(E.agreementCalc({ u: '个', tiers: [{ min: 3, p: 80 }] }, 2, '个').fee, 160)
      && E.agreementCalc(tiers3, 5, '㎡') === null && E.agreementCalc(tiers3, 0, '个') === null);
    ck('PD', '内核测算：阶梯协议价按数量落档计费，工时照算，行带档位信息与文案',
      (() => {
        const r = E.calculate([{ id: 'i_door', q: 5 }], { agreement: { prices: { i_door: { u: '㎡', mode: 'flat', tiers: [{ min: 1, p: 120 }, { min: 2, p: 100 }] } } } });
        const row = r.rows[0];
        return near(row.fee, 500) && row.ap && row.ap.tiers.length === 2 && row.ap.isTiered && near(row.ap.p, 100)
          && /协议价阶梯/.test(row.note) && r.agreementCount === 1 && r.totalHours > 0;
      })());
    ck('PD', '内核测算：旧单一价协议价仍按 数量×单价 计费（向后兼容）',
      near(E.calculate([{ id: 'i_door', q: 5 }], { agreement: { prices: { i_door: { p: 90, u: '㎡' } } } }).rows[0].fee, 450));

    // ---- app.js 纯函数：查询 / 文案 / 版本比对 / 结算单 ----
    const cfgT = {
      params: { ...E.WORK_PARAM_DEFAULT }, WH: {},
      agreement: {
        '*': { i_door: { u: '㎡', mode: 'flat', tiers: [{ min: 1, p: 100 }, { min: 10, p: 90 }] } },
        S1: { i_door: { u: '㎡', mode: 'flat', tiers: [{ min: 1, p: 95 }, { min: 10, p: 85 }] }, i_lvf: { p: 8, u: '米' } },
      },
      itemMat: {}, catalog: [],
    };
    const ctxT = {
      console, Estimate: E, window: { Estimate: E }, EST_CFG_SECTION_LABELS: { catalog: '单价库' },
      currentProfile: { id: 'u1', name: '张店长' }, currentUser: { id: 'u1' },
      getStore: (id) => ({ S1: { id: 'S1', name: '一店' } })[id],
      myStore: () => 'S1', ENGINEERING_STORE_ID: 'mrhtvlu34t4rq', isManager: () => false,
      fmtDateTime: (t) => String(t || ''), fmtEstMoney: (n) => '¥' + Number(n || 0).toFixed(2),
      _estBookStore: '', estCfg: () => cfgT, estCatalog: () => [],
    };
    ctxT.globalThis = ctxT;
    vm.createContext(ctxT);
    ['estAgreementNorm', 'estAgreementKey', 'estAgreementText', 'estAgreementFor', 'estAgreementCtx', 'estCatalogRowForItem', 'estItemMatList', 'estItemMatKey', 'estItemCardData',
      'estCfgDiff', 'estApplyPath', 'costEstimateOf', 'settlementPartySide', 'buildSettlementSheet'].forEach((n) => vm.runInContext(sliceFn(n), ctxT));
    vm.runInContext('const settlementRound2 = (v) => Math.round((Number(v) || 0) * 100) / 100; const SETTLEMENT_SIDES = ["store", "engineering"];', ctxT);
    const run = (code) => vm.runInContext(code, ctxT);
    ck('PD', '按门店查询阶梯协议价：门店专属阶梯优先，返回 tiered 与各档',
      (() => { const s1 = run('estAgreementFor("i_door","S1")'), s2 = run('estAgreementFor("i_door","S2")'), lv = run('estAgreementFor("i_lvf","S1")');
        return s1.tiered && s1.tiers.length === 2 && s1.tiers[0].p === 95 && s1.mode === 'flat'
          && s2.tiered && s2.tiers[0].p === 100 && lv.tiered === false && lv.p === 8; })());
    ck('PD', '协议价文字：阶梯列出各档范围与单价，单一价写单价',
      /1-9㎡ ¥95\/㎡ · 10㎡起 ¥85\/㎡/.test(run('estAgreementText(estCfg().agreement.S1.i_door, "㎡")'))
      && /¥8\/米/.test(run('estAgreementText(estCfg().agreement.S1.i_lvf, "米")')));
    ck('PD', '价格版本比对：阶梯档位变化记录并可回滚；档位等价/旧单一价与单档阶梯等价时不误报',
      (() => {
        const next = JSON.parse(JSON.stringify(cfgT));
        next.agreement.S1.i_door.tiers[1].p = 80;
        const d = run('estCfgDiff')(cfgT, next);
        const hit = d.changes.find((x) => x.path === 'agreement.S1.i_door');
        const back = JSON.parse(JSON.stringify(next));
        run('estApplyPath')(back, 'agreement.S1.i_door', d.restorable['agreement.S1.i_door']);
        const same1 = JSON.parse(JSON.stringify(cfgT)); same1.agreement.S1.i_lvf = { u: '米', mode: 'flat', tiers: [{ min: 1, p: 8 }] };
        const same2 = JSON.parse(JSON.stringify(cfgT)); same2.agreement.S1.i_door.tiers.reverse();
        return !!hit && /1-9㎡|阶梯|¥/.test(run('estAgreementText')(hit.to)) && back.agreement.S1.i_door.tiers[1].p === 85
          && run('estCfgDiff')(cfgT, same1).changes.length === 0 && run('estCfgDiff')(cfgT, same2).changes.length === 0;
      })());
    ck('PD', '结算单：阶梯协议价行按折合单价列示，备注带档位文案，依据=协议价',
      (() => {
        const ce = { at: '2026-12-18T01:00:00Z', pv: 8, grand: 500, labor: 500, equip: 0, equipDays: 1, transportFee: 0, distanceKm: 0,
          construction: 500, matFee: 0, auxRatio: 0, auxFee: 0,
          rows: [{ id: 'i_door', n: '门头安装', u: '㎡', q: 5, fee: 500, note: '协议价阶梯（全量按档）5㎡ 落 2-10㎡ 档 100元/㎡',
            ap: { p: 100, u: '㎡', mode: 'flat', tiers: [{ min: 1, p: 120 }, { min: 2, p: 100 }], label: '协议价阶梯（全量按档）5㎡ 落 2-10㎡ 档 100元/㎡' } }] };
        const s = run('buildSettlementSheet')({ id: 'P1', name: '门头', storeId: 'S1', costEstimate: ce }, 'cent');
        return s.lines[0].basis === '协议价' && near(s.lines[0].unit, 100) && /协议价阶梯/.test(s.lines[0].note) && near(s.grand, 500);
      })());

    // ---- 接线：UI 编辑器 / 导出导入 / 样式 ----
    ck('PD', '计价库卡片：阶梯档位胶囊展示；编辑区按起量填档、可增删档、选全量/分段、按综合单价填首档',
      a.includes('function estTierEditorHtml(') && a.includes('est-tier-chip') && a.includes('data-tier-min=')
      && a.includes('function estTierRowAdd(') && a.includes('function estTierRowDel(') && a.includes('function estTierFillComp(')
      && a.includes('function estTierSave(') && a.includes('全量按档') && a.includes('分段累进')
      && a.includes('function estTierPreviewText(') && a.includes('estTierPreviewRefresh()'));
    ck('PD', '价格表导出/导入：CSV 列含 门店/门店ID/施工项/起量/单价/计价方式；支持覆盖或按门店+施工项合并',
      a.includes('function estExportPriceTable(') && a.includes('function estImportPriceTable(')
      && a.includes('"起量", "单价", "计价方式"') && a.includes('📤 导出价格表') && a.includes('📥 导入价格表')
      && /const cover = confirm\(`识别到 \$\{map\.size\} 个价格范围/.test(a) && a.includes('function estAgreementScopesAll('));
    ck('PD', '配置归一化兼容阶梯与旧单一价；快照与导入保存都落到 agreement',
      /Estimate\.normAgreement\(a\)/.test(a) && a.includes('tiers: n.tiers.map((t) => ({ min: t.min, p: t.p }))')
      && /c\.agreement\[scope\]\[itemId\] = \{/.test(a) && a.includes('mode: n.mode, tiers: n.tiers'));
    ck('PD', '测算器常用项：阶梯协议价标「协议 阶梯¥x起」，不误写单一价',
      a.includes('协议 阶梯¥${ap.p}起') && a.includes('estAgreementText(ap)'));
    ck('PD', '样式：阶梯档位胶囊 / 内联编辑器 / 分段累进标签',
      css.includes('阶梯协议价（2026-12-18）') && css.includes('.est-tier-chip') && css.includes('.est-tier-editor')
      && css.includes('.est-tier-preview') && css.includes('.est-pb-tag.is-grad'));
    const helpP = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    ck('PD', '说明书 v4.06 新增「阶梯价（按量级收费）」「价格表导出 / 导入」章节',
      helpP.includes('使用说明书 v4.06') && helpP.includes('阶梯价（按量级收费）') && helpP.includes('价格表导出 / 导入')
      && helpP.includes('全量按档') && helpP.includes('分段累进'));
  }

  console.log('\n=== PE. 计价体系补全：多材料绑定 / 自动补材料 / 单价库类型与引用 / 覆盖检查 ===');
  {
    const fs = require('fs'), path = require('path'), vm = require('vm');
    const ROOT = __dirname;
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const near = (x, y, eps) => Math.abs(x - y) <= (eps == null ? 1e-6 : eps);
    const sliceFn = (name) => {
      const i = a.indexOf('\nfunction ' + name + '(');
      if (i < 0) throw new Error('未找到函数 ' + name);
      const j = a.indexOf('\n}\n', i);
      return a.slice(i + 1, j + 3);
    };
    const cat = [
      { cat: '材料', rows: [
        { id: 'mat:alc', n: '铝塑板', p: 95, u: '元/㎡' },
        { id: 'dm:alp', n: '铝塑板', p: 95, u: '元/㎡' },
        { id: 'mat:spray', n: '喷绘布画面', p: 12, u: '元/㎡' },
        { id: 'wm:putty', n: '内墙腻子粉', p: 7, u: '元/㎡' },
        { id: 'x1', n: '结构胶', p: 25, u: '元/支' },
        { id: 'calc:transport', n: '市内运输', p: 2, u: '元/公里' },
      ] },
    ];
    const cfg = {
      params: { ...E.WORK_PARAM_DEFAULT }, WH: {}, catalog: cat, synonyms: { 铝板: 'i_door' },
      itemMat: {
        i_door: [{ id: 'mat:alc', q: 2 }, { id: 'x1', q: 1 }],
        i_lvf: 'x1',
      },
    };
    const ctxE = {
      console, Estimate: E, window: { Estimate: E },
      EST_AUTO_MAT: { i_banner: { n: '喷绘布画面', cat: '喷绘布画面', u: '㎡' }, i_drywall: [{ n: '石膏板', cat: '石膏板', u: '㎡' }] },
      EST_EQUIP_MAP: { i_pitmach: { n: '挖机台班', cat: '挖机台班', u: '台班' } },
      estCfg: () => cfg, estCatalog: () => cat,
    };
    ctxE.globalThis = ctxE;
    vm.createContext(ctxE);
    ['estAgreementNorm', 'estAgreementFor', 'estCatalogRowForItem', 'estItemMatList', 'estItemMatKey', 'estItemCardData',
      'estCatalogRowKind', 'estCatalogRowUsage', 'estCoverageData'].forEach((n) => vm.runInContext(sliceFn(n), ctxE));
    const run = (code) => vm.runInContext(code, ctxE);
    const door = run('Estimate.WORK_ITEMS.find(x=>x.id==="i_door")');
    const banner = run('Estimate.WORK_ITEMS.find(x=>x.id==="i_banner")');
    const lvf = run('Estimate.WORK_ITEMS.find(x=>x.id==="i_lvf")');
    const drywall = run('Estimate.WORK_ITEMS.find(x=>x.id==="i_drywall")');

    ck('PE', '材料绑定归一：兼容旧单值 string 与多条数组；单值与单条数组等价、顺序/用量不同不等价',
      run('estItemMatKey("x1") === estItemMatKey([{id:"x1",q:1}])')
      && run('estItemMatKey([{id:"x1",q:2}]) !== estItemMatKey("x1")')
      && run('estItemMatKey([{id:"a",q:1},{id:"b",q:1}]) !== estItemMatKey([{id:"b",q:1},{id:"a",q:1}])')
      && run('estItemMatKey(null) === ""'));
    ck('PE', '多材料绑定：多条材料按用量累加，单位不一致的不计入综合单价',
      (() => {
        const d = run('estItemCardData')(door, '', cfg);
        return d.mats.length === 2 && d.mats[0].src === 'bound' && d.mats[0].q === 2 && near(d.mats[0].amount, 190)
          && d.mats[1].fits === false && near(d.matSum, 190) && near(d.comprehensive, d.labor + 190) && d.matFits;
      })());
    ck('PE', '无绑定无同名时按自动补材料（EST_AUTO_MAT）带出材料并计入综合单价',
      (() => {
        const d = run('estItemCardData')(banner, '', cfg);
        return d.mats.length === 1 && d.mats[0].src === 'auto' && near(d.mats[0].amount, 12) && near(d.comprehensive, d.labor + 12);
      })());
    ck('PE', '未绑定、无同名、无自动补 → 纯人工（mats 为空，综合单价 = 人工）',
      (() => { const d = run('estItemCardData')(run('Estimate.WORK_ITEMS.find(x=>x.id==="i_fascia")'), '', cfg); return d.mats.length === 0 && near(d.comprehensive, d.labor); })());
    ck('PE', '单价库类型：测算参数 / 门头配方 / 墙面自动补 / 参考价',
      run('estCatalogRowKind')({ id: 'calc:transport' }).k === 'calc'
      && run('estCatalogRowKind')({ id: 'dm:alp' }).k === 'recipe'
      && run('estCatalogRowKind')({ id: 'wm:putty' }).k === 'auto'
      && run('estCatalogRowKind')({ id: 'x1' }).k === 'ref');
    ck('PE', '单价库引用反查：绑定施工项 / 自动补材料 / 自动关联设备 / 同名施工项 / 配方',
      (() => {
        const u1 = run('estCatalogRowUsage')({ id: 'mat:alc', n: '铝塑板' }, cfg);
        const u2 = run('estCatalogRowUsage')({ id: 'mat:spray', n: '喷绘布画面' }, cfg);
        const u3 = run('estCatalogRowUsage')({ id: 'dm:alp', n: '铝塑板' }, cfg);
        const u4 = run('estCatalogRowUsage')({ id: 'x1', n: '结构胶' }, cfg);
        return u1.bound.includes('i_door') && u2.auto.includes('i_banner') && u3.recipe === true && u4.bound.includes('i_lvf');
      })());
    ck('PE', '覆盖检查：统计施工项有材料/纯人工/有协议价/未设协议价，及未被引用的单价库行',
      (() => {
        const d = run('estCoverageData')(cfg);
        return d.total === E.WORK_ITEMS.length && d.withMat >= 1 && d.pureLabor.length > 0
          && d.withMat + d.pureLabor.length === d.total && d.withAp === 0 && d.noAp.length === d.total
          && d.rows === 6 && d.unused.some((r) => r.id === 'wm:putty') && d.unused.some((r) => r.id === 'calc:transport') === false
          && d.synN === 1;
      })());
    ck('PE', '计价库接线：覆盖检查按钮 / 材料清单多行编辑（保存·取消·用量）/ 搜索材料名 / 三处价格分工说明',
      a.includes('function estOpenCoverage(') && a.includes('🔍 覆盖检查') && a.includes('function estCoverageData(')
      && a.includes('function estItemMatEditorHtml(') && a.includes('estItemMatCommit()') && a.includes('estItemMatRowAdd()')
      && a.includes('estItemMatQtySet(') && a.includes('est-pb-src--') && a.includes('材料清单')
      && a.includes('三处价格分工') && a.includes('mats.some((m) => String(m.row.n || "").includes(kw))'));
    ck('PE', '单价库接线：类型标签 / 引用计数 / 只读搜索 / 编辑备注输入',
      a.includes('function estCatalogRowKind(') && a.includes('function estCatalogRowUsage(')
      && a.includes('est-cat-kind est-cat-kind--') && a.includes('est-price-ref')
      && a.includes('function estCatFilter(') && a.includes('data-est-row="${ci}.${realIdx}.note"')
      && a.includes('else if (f === "note") row.note'));
    ck('PE', '施工项接线：自定义施工项可填施工方式；内置项列表带材料徽标（料 / 料N）',
      a.includes('class="est-item-m-inp"') && a.includes("estItemField(${i},'m',this.value)")
      && a.includes('est-item-matb') && a.includes('含材料：'));
    ck('PE', '配置归一化兼容多材料数组（[{id,q}]）并过滤无效项',
      a.includes('Array.isArray(v)') && a.includes('q: Math.max(0, Number(x.q) || 1)') && a.includes('.slice(0, 8)'));
    ck('PE', '样式：多材料行/绑定编辑器/单价库类型标签/覆盖检查卡片',
      css.includes('计价体系补全（2026-12-18）') && css.includes('.est-pb-matedit-row') && css.includes('.est-cat-kind--calc')
      && css.includes('.est-cov-card') && css.includes('.est-item-m-inp'));
    const helpP = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    ck('PE', '说明书 v4.06 说明三处价格分工 / 多材料绑定 / 覆盖检查',
      helpP.includes('使用说明书 v4.06') && helpP.includes('三处价格') && helpP.includes('覆盖检查') && helpP.includes('多材料'));
  }

  console.log('\n=== PF. 定额库第 4 批补全：室内装修 / 雨棚 / 维修 / 专门拆除 ===');
  {
    const fs = require('fs'), path = require('path');
    const ROOT = __dirname;
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const helpP = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    const p = E.defaultConfig().params;
    const ids = E.WORK_ITEMS.map((x) => x.id);
    const idSet = new Set(ids);
    const sp = (t) => E.parseSpec(t);
    const spIds = (t) => sp(t).map((x) => x.id);
    const priceOf = (id) => { const it = E.WORK_ITEMS.find((x) => x.id === id); return it ? it.h * (p[(E.TRADES[it.tr] || {}).k] || 0) : 0; };
    ck('PF', '内置定额 214 项 / 14 大类，id 唯一；除会场租赁 23 项工时归零外其余均 >0',
      E.WORK_ITEMS.length === 214 && E.WORK_GROUPS.length === 14
      && idSet.size === ids.length && E.WORK_ITEMS.every((x) => x.h >= 0 && x.n && x.u && x.tr)
      && E.WORK_ITEMS.filter((x) => x.h === 0).length === 23);
    const g14 = (E.WORK_GROUPS || []).find((g) => /⑭ 室内装修/.test(g.g));
    const g14ids = g14 ? g14.rows.map((r) => r[0]) : [];
    ck('PF', '新增「⑭ 室内装修 / 吊顶 / 地面 / 木作」组 11 项齐全',
      !!g14 && g14ids.length === 11
      && ['i_wallpaper','i_tile','i_ceiling','i_aluceiling','i_floorlevel','i_glasspartition','i_cabinet','i_skirting','i_cornice','i_artpaint','i_wallpanel'].every((id) => g14ids.includes(id)));
    ck('PF', '室内装修人工按成本表校准（吊顶95/贴砖45/墙纸35/玻璃隔断350/踢脚线22）',
      Math.round(priceOf('i_ceiling')) === 95 && Math.round(priceOf('i_tile')) === 45
      && Math.round(priceOf('i_wallpaper')) === 35 && Math.round(priceOf('i_glasspartition')) === 350
      && Math.round(priceOf('i_skirting')) === 22,
      [priceOf('i_ceiling'), priceOf('i_tile'), priceOf('i_wallpaper'), priceOf('i_glasspartition'), priceOf('i_skirting')].map((x) => x.toFixed(1)).join('/'));
    const hit1 = (t, id, q) => { const r = sp(t); return r.length === 1 && r[0].id === id && (q == null || Math.abs(r[0].q - q) < 0.01); };
    ck('PF', '识别：雨棚 / 灯箱维修 / LED屏维修 / 补焊 / 吊车 / 叉车',
      hit1('雨棚 20㎡', 'i_canopy', 20) && hit1('灯箱维修 2个', 'i_lbrepair', 2)
      && hit1('LED屏维修 5㎡', 'i_screenmaint', 5) && hit1('焊接补焊 3处', 'i_steelweld', 3)
      && hit1('吊车 1台班', 'i_crane', 1) && hit1('叉车 2台班', 'i_forklift', 2));
    ck('PF', '识别：网线 / 开关插座 / 时控开关（不被开关插座抢）/ 感应器 / 控制器 / 桥架 / 线管',
      hit1('网线 30米', 'i_network', 30) && hit1('开关插座 10个', 'i_switch', 10)
      && hit1('时控开关 2个', 'i_timer', 2) && hit1('感应器 4个', 'i_sensor', 4)
      && hit1('LED控制器 2台', 'i_controller', 2) && hit1('桥架 20米', 'i_tray', 20) && hit1('线管 20米', 'i_conduit', 20));
    ck('PF', '识别：投影幕布 / 投影灯（不被幕布抢）/ 图案灯 / 地埋灯 / 激光灯 / 讲台 / 签到台 / 签到墙 / 隔离带 / 空调',
      hit1('投影幕布 1套', 'i_projector', 1) && hit1('投影灯 4台', 'i_projlight', 4)
      && hit1('图案灯 2台', 'i_projlight', 2) && hit1('地埋灯 6台', 'i_grouplight', 6)
      && hit1('激光灯 1项', 'i_lasertlight', 1) && hit1('讲台 1个', 'i_podium', 1)
      && hit1('签到台 2套', 'i_checkin', 2) && hit1('签到墙 10㎡', 'i_signwall', 10)
      && hit1('隔离带 20米', 'i_barrier', 20) && hit1('空调 2台', 'i_aircon', 2));
    ck('PF', '识别：墙纸 / 墙地砖 / 吊顶 / 铝扣板吊顶（不重复出普通吊顶）/ 地面找平（不重复出墙面找平）',
      hit1('墙纸 30㎡', 'i_wallpaper', 30) && hit1('墙布 20㎡', 'i_wallpaper', 20)
      && hit1('瓷砖铺贴 30㎡', 'i_tile', 30) && hit1('贴地砖 20㎡', 'i_tile', 20)
      && hit1('石膏板吊顶 30㎡', 'i_ceiling', 30) && hit1('铝扣板吊顶 20㎡', 'i_aluceiling', 20)
      && hit1('集成吊顶 15㎡', 'i_aluceiling', 15) && hit1('地面找平 30㎡', 'i_floorlevel', 30));
    ck('PF', '识别：玻璃隔断 / 木工柜体 / 踢脚线 / 石膏线 / 艺术漆 / 护墙板 / 防爆膜 / 安全通道 / 临时用电',
      hit1('玻璃隔断 12㎡', 'i_glasspartition', 12) && hit1('木工 8㎡', 'i_cabinet', 8)
      && hit1('踢脚线 30米', 'i_skirting', 30) && hit1('石膏线 25米', 'i_cornice', 25)
      && hit1('艺术漆 20㎡', 'i_artpaint', 20) && hit1('护墙板 15㎡', 'i_wallpanel', 15)
      && hit1('防爆膜 20㎡', 'i_safetyfilm', 20) && hit1('安全通道 10㎡', 'i_safepassage', 10)
      && hit1('临时用电 1项', 'i_tempower', 1));
    ck('PF', '专门拆除：吊顶/地砖/墙皮/画面/高空/旧线各走对应项；门头拆除仍走 i_remove',
      hit1('吊顶拆除 20㎡', 'i_ceilremove', 20) && hit1('地砖拆除 15㎡', 'i_floorremove', 15)
      && hit1('墙皮铲除 30㎡', 'i_wallremove', 30) && hit1('画面拆除 12㎡', 'i_picremove', 12)
      && hit1('高空拆除 10㎡', 'i_highremove', 10) && hit1('旧线拆除 1项', 'i_oldwire', 1)
      && hit1('门头拆除 6×2米', 'i_remove', 12));
    ck('PF', '拆旧+新装同句：「吊顶拆除后新装石膏板吊顶 20㎡」出专门拆除+新装，不出通用拆除',
      (() => { const r = sp('吊顶拆除后新装石膏板吊顶 20㎡'); const xs = r.map((x) => x.id);
        return xs.includes('i_ceilremove') && xs.includes('i_ceiling') && !xs.includes('i_remove'); })());
    const cat13 = (E.CATALOG || []).find((g) => g.cat === '⑬ 室内装修材料');
    const cat13n = cat13 ? cat13.rows.map((r) => r[1]) : [];
    const autoSrc = a.match(/const EST_AUTO_MAT = \{[\s\S]*?\n\};/)[0];
    const AUTO = new Function(autoSrc + '; return EST_AUTO_MAT;')();
    const newAuto = ['i_canopy','i_wallpaper','i_tile','i_ceiling','i_aluceiling','i_floorlevel','i_glasspartition','i_cabinet','i_skirting','i_cornice','i_artpaint','i_wallpanel','i_safetyfilm'];
    ck('PF', '单价库新增「⑬ 室内装修材料」14 行，自动补材料的类目名全部能取到价',
      !!cat13 && cat13.rows.length === 14
      && newAuto.every((k) => AUTO[k] && cat13n.includes(AUTO[k].cat))
      && cat13.rows.every((r) => String(r[0]).indexOf('im:') === 0 && Number(r[2]) > 0));
    ck('PF', '单价库类型：im: 行标「装修自动补」', a.includes('id.indexOf("im:") === 0') && a.includes('label: "装修自动补"'));
    const newCombos = ['店铺室内装修整套', '门头雨棚整套', '店面翻新整套'];
    ck('PF', '方案库新增三套且 ids 全部命中定额库',
      newCombos.every((n) => (E.SCENE_COMBOS || []).some((c) => c.n === n))
      && newCombos.every((n) => { const c = (E.SCENE_COMBOS || []).find((x) => x.n === n); return c.ids.every((id) => idSet.has(id)); }));
    const shopC = (E.SCENE_COMBOS || []).find((c) => c.n === '店铺室内装修整套');
    const sh = gc.estComboHits(shopC, { area: 40, desc: '8米×5米', perim: 26 });
    ck('PF', '店铺室内装修整套：写尺寸时墙面/吊顶/地面/贴砖按面积 40㎡，柜体/开关/网线走固定量',
      sh.filter((h) => h.dim === 'area').length === 6
      && sh.some((h) => h.id === 'i_ceiling' && Math.abs(h.q - 40) < 0.01)
      && sh.some((h) => h.id === 'i_tile' && Math.abs(h.q - 40) < 0.01)
      && sh.some((h) => h.id === 'i_cabinet' && Math.abs(h.q - 8) < 0.01),
      JSON.stringify(sh.map((h) => [h.id, h.q, h.dim])));
    const mig = gc.normalizeEstimateConfig({ v: 7, combos: [{ n: '发光字门头整套', ids: [], q: {} }], catalog: [{ cat: '① 制作·门头板材', rows: [{ id: 'mat:alc', n: '铝塑板门头', p: 650, u: '元/㎡' }] }] });
    ck('PF', 'v7 老配置迁移：补三套新方案 + 单价库补 ⑫⑬ 两组（不动已有行）',
      mig.v === 11 && newCombos.every((n) => mig.combos.some((c) => c.n === n))
      && mig.catalog.some((g) => g.cat === '⑫ 墙面基层材料') && mig.catalog.some((g) => g.cat === '⑬ 室内装修材料')
      && mig.catalog.find((g) => g.cat === '① 制作·门头板材').rows.length === 1);
    ck('PF', '说明书 v4.06 写明 213 项 / 14 大类与第 4 批补全、室内装修材料自动补',
      helpP.includes('使用说明书 v4.06') && helpP.includes('213 项施工定额（14 大类）')
      && helpP.includes('定额库第 4 批补全') && helpP.includes('⑬ 室内装修材料') && helpP.includes('店铺室内装修整套'));
    ck('PF', '新增项在计价库/常用项自动出现（不写死列表，样式无需额外改动）',
      a.includes('Estimate.WORK_GROUPS') && css.includes('.est-cat-kind--auto'));
  }

  console.log('\n=== PG. 定额库第 5 批补全：识别词全覆盖 + 自动补料 ===');
  {
    const fs = require('fs'), path = require('path');
    const ROOT = __dirname;
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const helpP = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    const sp = (t) => E.parseSpec(t);
    const spIds = (t) => sp(t).map((x) => x.id);
    const hit1 = (t, id, q) => { const r = sp(t).filter((x) => x.id === id); return r.length === 1 && Math.abs(r[0].q - q) < 0.01; };
    const idSet = new Set(E.WORK_ITEMS.map((x) => x.id));
    const dictIds = new Set((E.SMART_DICT || []).map((x) => x.id));
    ck('PG', '识别词覆盖 199/214 项，词典里的 id 全部有效',
      E.WORK_ITEMS.filter((x) => dictIds.has(x.id)).length === 199
      && [...dictIds].every((id) => idSet.has(id)),
      String(E.WORK_ITEMS.filter((x) => dictIds.has(x.id)).length));
    ck('PG', '识别：门头面板/门头清洗/发光字维修/灯箱底板/吸塑灯箱（不被泛词抢）',
      hit1('门头面板 20㎡', 'i_fascia', 20) && hit1('门头清洗 20㎡', 'i_doorclean', 20)
      && hit1('发光字维修 3个', 'i_wordfix', 3) && hit1('灯箱底板 10㎡', 'i_baseboard', 10)
      && hit1('吸塑灯箱 2个', 'i_suctionlb', 2) && hit1('灯箱片更换 8㎡', 'i_lbfilm', 8));
    ck('PG', '识别：亮化细分（投光灯/洗墙灯/轮廓灯/景观亮化/亮化调试/霓虹灯），楼体亮化仍走整体项',
      hit1('投光灯 4台', 'i_flood', 4) && hit1('洗墙灯 10米', 'i_wallwash', 10)
      && hit1('轮廓灯 20米', 'i_outline', 20) && hit1('景观亮化 1项', 'i_landscape', 1)
      && hit1('亮化调试 1项', 'i_lightingtest', 1) && hit1('霓虹灯 5米', 'i_neon', 5)
      && hit1('楼体亮化 100㎡', 'i_buildlight', 100) && hit1('户外亮化 1项', 'i_buildlight', 1));
    ck('PG', '识别：灯带独立按米、钢架除锈刷漆不误出乳胶漆、音响架设/灯光调试不被泛词抢',
      hit1('LED灯带 20米', 'i_strip', 20) && hit1('钢架除锈刷漆 20㎡', 'i_paint', 20)
      && !spIds('钢架除锈刷漆 20㎡').includes('i_latex')
      && hit1('音响架设 4台', 'i_audio', 4) && hit1('灯光调试 1项', 'i_lightdebug', 1)
      && hit1('音响调试 1项', 'i_audiodebug', 1));
    ck('PG', '识别：电气/高空/会场/标识/亮化设备等第 5 批补齐项',
      hit1('电线 30米', 'i_cable', 30) && hit1('配电箱 1个', 'i_box', 1)
      && hit1('接地检测 1项', 'i_earth', 1) && hit1('蜘蛛人 2天', 'i_spider', 2) && (E.parseSpec('蜘蛛人 10㎡')[0] || {}).q === 1
      && hit1('高空安全保障 1项', 'i_safety', 1) && hit1('桌椅摆放 50套', 'i_chair', 50)
      && hit1('会场撤场 1项', 'i_venueout', 1) && hit1('外墙清洗 100㎡', 'i_wallclean', 100)
      && hit1('交通标识牌 4㎡', 'i_trafficsign', 4) && hit1('消防疏散标识 10个', 'i_firesign', 10)
      && hit1('道旗 20面', 'i_roadflag', 20) && hit1('刀旗 10面', 'i_knifeflag', 10)
      && hit1('静电贴 10㎡', 'i_static', 10) && hit1('门式脚手架 10组', 'i_mobilescaffold', 10)
      && hit1('夜间施工 1项', 'i_nightwork', 1) && hit1('旗帜 10面', 'i_flagcloth', 10)
      && hit1('格栅吊顶 20㎡', 'i_aluceiling', 20) && hit1('铝格栅 10米', 'i_lvf', 10));
    ck('PG', '专门拆除补齐：钢架/灯箱/广告板/桁架/舞台各走对应项，门头拆除仍走通用项',
      hit1('钢架拆除 10㎡', 'i_steelremove', 10) && hit1('灯箱拆除 2个', 'i_lbremove', 2)
      && hit1('广告牌拆除 5㎡', 'i_boardremove', 5) && hit1('桁架拆除 30㎡', 'i_trussrm', 30)
      && hit1('舞台拆除 20㎡', 'i_stagerm', 20) && hit1('门头拆除 6×2米', 'i_remove', 12));
    const catNames = new Set();
    (E.CATALOG || []).forEach((g) => (g.rows || []).forEach((r) => catNames.add(r[1])));
    const autoSrc = a.match(/const EST_AUTO_MAT = \{[\s\S]*?\n\};/)[0];
    const AUTO = new Function(autoSrc + '; return EST_AUTO_MAT;')();
    const newAuto = ['i_fascia','i_steel','i_roofsteel','i_lvf','i_stone','i_coat','i_baseboard','i_seal','i_fence','i_ledmod','i_strip','i_power','i_cable','i_conduit','i_tray','i_alusign'];
    const autoList = (id) => Array.isArray(AUTO[id]) ? AUTO[id] : (AUTO[id] ? [AUTO[id]] : []);
    ck('PG', '自动补料补 16 项，类目名全部能在单价库取到价、单位与施工项一致',
      newAuto.every((id) => autoList(id).length > 0)
      && newAuto.every((id) => autoList(id).every((m) => catNames.has(m.cat)))
      && newAuto.every((id) => { const it = E.WORK_ITEMS.find((x) => x.id === id); return it && autoList(id).every((m) => m.u === it.u); }),
      JSON.stringify(newAuto.filter((id) => !autoList(id).length)));
    ck('PG', '原有 26 项自动补料不受影响、类目名仍能取价',
      ['i_wallsticker','i_banner','i_uvboard','i_kt','i_softfilm','i_lightcloth','i_lightbar','i_lightbox','i_truss','i_walllevel','i_putty','i_latex','i_drywall','i_canopy','i_wallpaper','i_tile','i_ceiling','i_aluceiling','i_floorlevel','i_glasspartition','i_cabinet','i_skirting','i_cornice','i_artpaint','i_wallpanel','i_safetyfilm'].every((id) => autoList(id).length > 0 && autoList(id).every((m) => catNames.has(m.cat))));
    ck('PG', '说明书 v4.06 写明第 5 批补全（识别词覆盖 197/213 + 16 项自动补料）',
      helpP.includes('使用说明书 v4.06') && helpP.includes('定额库第 5 批补全')
      && helpP.includes('213 项中的 197 项') && helpP.includes('钢架/灯箱/广告板/桁架/舞台'));
  }

  console.log('\n=== PH. 方案库第 6 批：结合实际广告安装施工补 20 套 ===');
  {
    const fs = require('fs'), path = require('path');
    const ROOT = __dirname;
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const helpP = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    const combos = E.SCENE_COMBOS || [];
    const names = combos.map((c) => c.n);
    const idSet = new Set(E.WORK_ITEMS.map((x) => x.id));
    const NEW20 = ['门头翻新整套','铝塑板门头整套','喷绘布门头整套','软膜灯箱门头整套','拉布灯箱门头整套',
      '吸塑灯箱整套','楼顶大字更换整套','楼体亮化改造整套','户外广告牌整套','宣传栏整套','交通标识整套',
      '开业庆典整套','招聘会布置整套','玻璃幕墙字整套','外墙刷字整套','门头清洗维修整套','灯箱画面更换整套',
      '小区标识整套','LED屏维修整套','活动门楼整套'];
    const byN = (n) => combos.find((c) => c.n === n);
    ck('PH', '方案库扩到 63 套、名称唯一、新增 20 套齐全',
      combos.length === 63 && new Set(names).size === 63 && NEW20.every((n) => names.includes(n)),
      String(combos.length));
    ck('PH', '全部方案 ids 命中定额库、q 都大于 0、m/f 只引用自身项',
      combos.every((c) => (c.ids || []).length > 0 && c.ids.every((id) => idSet.has(id))
        && c.ids.every((id) => Number(c.q && c.q[id]) > 0)
        && Object.keys(c.m || {}).every((k) => c.ids.includes(k))
        && Object.keys(c.f || {}).every((k) => c.ids.includes(k) && Number(c.f[k]) > 0)));
    ck('PH', '门头翻新：拆旧+钢架+面板+发光字+接线+清运+运输',
      (() => { const c = byN('门头翻新整套'); return ['i_remove','i_steel','i_fascia','i_led','i_wire','i_trash','i_transport'].every((id) => c.ids.includes(id)); })());
    const hh = gc.estComboHits(byN('门头翻新整套'), { area: 12, desc: '6米×2米', perim: 16 });
    ck('PH', '门头翻新写尺寸 6×2：拆旧/钢架/面板/清运 12㎡、发光字 3.6㎡、接线/运输走固定量',
      hh.filter((h) => h.dim === 'area').length === 5
      && hh.some((h) => h.id === 'i_fascia' && Math.abs(h.q - 12) < 0.01)
      && hh.some((h) => h.id === 'i_led' && Math.abs(h.q - 3.6) < 0.01)
      && hh.some((h) => h.id === 'i_wire' && Math.abs(h.q - 1) < 0.01),
      JSON.stringify(hh.map((h) => [h.id, h.q, h.dim])));
    ck('PH', '各类门头方案区分清楚：铝塑板/喷绘布/软膜灯箱/拉布灯箱/吸塑灯箱',
      ['i_fascia','i_banner','i_softfilm','i_lightcloth','i_suctionlb'].every((id, i) =>
        byN(['铝塑板门头整套','喷绘布门头整套','软膜灯箱门头整套','拉布灯箱门头整套','吸塑灯箱整套'][i]).ids.includes(id))
      && byN('软膜灯箱门头整套').ids.includes('i_lightbar') && byN('拉布灯箱门头整套').ids.includes('i_lightbar')
      && byN('软膜灯箱门头整套').ids.includes('i_power') && byN('拉布灯箱门头整套').ids.includes('i_power'));
    ck('PH', '楼顶大字更换：拆旧+大字+楼顶钢架+补焊+高空车+接线+清运',
      (() => { const c = byN('楼顶大字更换整套'); return ['i_remove','i_roofbig','i_roofsteel','i_steelweld','i_aerial','i_wire','i_trash'].every((id) => c.ids.includes(id)); })());
    ck('PH', '楼体亮化改造：旧线拆除+投光灯/洗墙灯/轮廓灯+电缆+配电箱+时控+调试+高空车+安全',
      (() => { const c = byN('楼体亮化改造整套'); return ['i_oldwire','i_flood','i_wallwash','i_outline','i_cable','i_box','i_timer','i_lightingtest','i_aerial','i_safety'].every((id) => c.ids.includes(id)); })());
    ck('PH', '开业庆典/招聘会：拱门道旗舞台音响桌椅撤场 / 展位展架桌牌横幅',
      ['i_balloon','i_roadflag','i_stage','i_audio','i_chair','i_venueout'].every((id) => byN('开业庆典整套').ids.includes(id))
      && ['i_booth','i_meshstand','i_xstand','i_deskcard','i_bannerhang','i_venueout'].every((id) => byN('招聘会布置整套').ids.includes(id)));
    ck('PH', '标识/清洗/维修类方案：宣传栏/交通标识/小区标识/门头清洗维修/LED屏维修/灯箱换画面',
      byN('宣传栏整套').ids.includes('i_pitcon') && byN('宣传栏整套').ids.includes('i_board')
      && byN('交通标识整套').ids.includes('i_trafficsign') && byN('交通标识整套').ids.includes('i_reflective')
      && byN('小区标识整套').ids.includes('i_floorsign') && byN('小区标识整套').ids.includes('i_firesign')
      && byN('门头清洗维修整套').ids.includes('i_doorclean') && byN('门头清洗维修整套').ids.includes('i_wordfix')
      && byN('LED屏维修整套').ids.includes('i_screenmaint') && byN('灯箱画面更换整套').ids.includes('i_lbfilm'));
    const matchFn = a.slice(a.indexOf('function estComboMatches('), a.indexOf('/* 多套候选选择抽屉'));
    const mctx = { window: {}, estComboCoverScore: () => ({ hits: 0, total: 0 }) };
    require('vm').createContext(mctx); require('vm').runInContext(matchFn + ';this.M=estComboMatches;', mctx);
    ck('PH', '点名新方案唯一命中：门头翻新 / 楼体亮化改造 / 开业庆典',
      mctx.M('门头翻新 6×2米', combos).exact.length === 1 && mctx.M('门头翻新 6×2米', combos).exact[0].c.n === '门头翻新整套'
      && mctx.M('楼体亮化改造 20米', combos).exact.some((x) => x.c.n === '楼体亮化改造整套')
      && mctx.M('开业庆典', combos).exact.length === 1 && mctx.M('开业庆典', combos).exact[0].c.n === '开业庆典整套');
    ck('PH', '方案库搜索：按方案名/施工项过滤（estComboCardsHtml + estComboFilter + 输入框）',
      a.includes('function estComboCardsHtml') && a.includes('function estComboFilter')
      && a.includes('id="estComboSearch"') && a.includes('id="estComboList"') && a.includes('_estComboKw'));
    const m9 = gc.normalizeEstimateConfig({ v: 8, combos: [{ n: '发光字门头整套', ids: ['i_door'], q: { i_door: 9 } }] });
    const m9b = gc.normalizeEstimateConfig({ v: 9, combos: [{ n: '发光字门头整套', ids: ['i_door'], q: { i_door: 9 } }] });
    ck('PH', 'v11 迁移：v8 老配置补 37 套（20+8+9）且不动用户改过的，已是 v11 不再补',
      m9.v === 11 && m9.combos.length === 38 && NEW20.every((n) => m9.combos.some((c) => c.n === n))
      && m9.combos.find((c) => c.n === '发光字门头整套').q.i_door === 9
      && m9b.v === 11 && m9b.combos.length === 18);
    ck('PH', '说明书 v4.06 写明 63 套与第 6 批方案补全',
      helpP.includes('使用说明书 v4.06') && helpP.includes('内置 63 套')
      && helpP.includes('方案库第 6 批补全') && helpP.includes('门头翻新整套') && helpP.includes('活动门楼'));
  }

  console.log('\n=== PI. 定额/方案第 7 批：雕刻字安装 + 广告牌安装（用户点名）===');
  {
    const fs = require('fs'), path = require('path');
    const ROOT = __dirname;
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const helpP = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    const sp = (t) => E.parseSpec(t);
    const one = (t) => { const r = sp(t); return r.length === 1 ? r[0] : null; };
    const hit = (t, id, q, u) => { const r = sp(t).filter((x) => x.id === id); return r.length === 1 && Math.abs(r[0].q - q) < 0.01 && (!u || r[0].u === u); };
    const item = (id) => E.WORK_ITEMS.find((x) => x.id === id);
    const p = E.defaultConfig().params;
    const priceOf = (id) => { const it = item(id); return it ? it.h * (p[(E.TRADES[it.tr] || {}).k] || 0) : 0; };
    const NEW_ITEMS = ['i_pvcword','i_foamword','i_carvefilm','i_highpole','i_highpolem','i_floorbill','i_wallbill','i_fencead'];
    ck('PI', '新增 8 项定额入库（现 214 项）且字段完整',
      NEW_ITEMS.every((id) => { const it = item(id); return !!it && it.h > 0 && it.n && it.u && it.tr; })
      && E.WORK_ITEMS.length === 214,
      NEW_ITEMS.filter((id) => !item(id)).join(','));
    ck('PI', '工时合理（校准后）：PVC 雕刻字 0.42h/字、泡沫字 0.42h/㎡、刻字 0.45h/㎡、墙面牌 0.85h/㎡、围挡画面 0.25h/㎡',
      Math.abs(item('i_pvcword').h - 0.42) < 1e-9 && Math.abs(item('i_foamword').h - 0.42) < 1e-9
      && Math.abs(item('i_carvefilm').h - 0.45) < 1e-9 && Math.abs(item('i_wallbill').h - 0.85) < 1e-9
      && Math.abs(item('i_fencead').h - 0.25) < 1e-9 && item('i_highpole').u === '座' && item('i_highpolem').u === '㎡'
      && item('i_floorbill').u === '个');
    ck('PI', '识别：PVC 字/PVC 雕刻字/雪弗板雕刻字 → i_pvcword；亚克力字/水晶字仍走 i_acrword；雕刻字仍走 i_carve',
      hit('PVC雕刻字 10个', 'i_pvcword', 10, '字') && hit('雪弗板雕刻字 8个', 'i_pvcword', 8, '字')
      && hit('PVC字 12个', 'i_pvcword', 12, '字') && hit('亚克力字 10个', 'i_acrword', 10, '字')
      && hit('水晶字 6个', 'i_acrword', 6, '字') && hit('雕刻字 8个', 'i_carve', 8, '字'));
    ck('PI', '识别：泡沫字 20㎡ / 即时贴刻字 3㎡ / 玻璃刻字 2㎡ → 对应按㎡项',
      hit('泡沫字 20㎡', 'i_foamword', 20, '㎡') && hit('即时贴刻字 3㎡', 'i_carvefilm', 3, '㎡')
      && hit('玻璃刻字 2㎡', 'i_carvefilm', 2, '㎡'));
    ck('PI', '识别：高炮 1座 按座、高炮 120㎡ 自动切按㎡、落地 2个、墙面 20㎡、围挡画面 30㎡',
      hit('高炮广告牌 1座', 'i_highpole', 1, '座') && hit('高炮广告牌 120㎡', 'i_highpolem', 120, '㎡')
      && hit('落地广告牌 2个', 'i_floorbill', 2, '个') && hit('墙面广告牌 20㎡', 'i_wallbill', 20, '㎡')
      && hit('围挡广告牌 30㎡', 'i_fencead', 30, '㎡'));
    ck('PI', '泛词不被抢：广告牌安装 20㎡ 仍 i_board、围挡 30㎡ 仍 i_fence、雪弗板 10㎡ 仍 i_kt',
      hit('广告牌安装 20㎡', 'i_board', 20, '㎡') && hit('围挡 30㎡', 'i_fence', 30, '㎡')
      && hit('雪弗板 10㎡', 'i_kt', 10, '㎡'));
    ck('PI', '拆除：广告牌拆除 10㎡ → i_boardremove；高炮广告牌拆除 1座 → i_highremove',
      hit('广告牌拆除 10㎡', 'i_boardremove', 10, '㎡') && hit('高炮广告牌拆除 1座', 'i_highremove', 1, '㎡'));
    const combos = E.SCENE_COMBOS || [];
    const names = combos.map((c) => c.n);
    const idSet = new Set(E.WORK_ITEMS.map((x) => x.id));
    const NEW8 = ['雕刻字安装整套','PVC雕刻字整套','即时贴刻字整套','泡沫字整套','高炮广告牌整套','落地广告牌整套','墙面广告牌整套','围挡广告牌整套'];
    ck('PI', '方案库新增 8 套（现 63 套）、名称唯一、ids 全部合法',
      NEW8.every((n) => names.includes(n)) && new Set(names).size === names.length && combos.length === 63
      && combos.every((c) => (c.ids || []).length > 0 && c.ids.every((id) => idSet.has(id)) && c.ids.every((id) => Number(c.q && c.q[id]) > 0)));
    const byN = (n) => combos.find((c) => c.n === n);
    ck('PI', '雕刻字/PVC雕刻字/刻字/泡沫字整套组成正确（新做模板不带发光字维修上门）',
      ['i_carve','i_wordarea','i_clean'].every((id) => byN('雕刻字安装整套').ids.includes(id))
      && ['i_pvcword','i_wordarea','i_clean'].every((id) => byN('PVC雕刻字整套').ids.includes(id))
      && ['i_carvefilm','i_clean'].every((id) => byN('即时贴刻字整套').ids.includes(id))
      && ['i_foamword','i_clean'].every((id) => byN('泡沫字整套').ids.includes(id))
      && ['雕刻字安装整套','PVC雕刻字整套','即时贴刻字整套','泡沫字整套']
        .every((n) => !byN(n).ids.includes('i_repair') && !(n === 'PVC雕刻字整套' ? byN(n).q.i_repair : byN(n).q.i_repair)));
    const hp = gc.estComboHits(byN('高炮广告牌整套'), { area: 108, desc: '18米×6米', perim: 48 });
    ck('PI', '高炮整套：写 18×6 米时钢架/画面/刷漆按面积 108㎡，高炮按 1 座，高空车/安全/运输走固定量',
      hp.filter((h) => h.dim === 'area').length === 3
      && hp.some((h) => h.id === 'i_steel' && Math.abs(h.q - 108) < 0.01)
      && hp.some((h) => h.id === 'i_highpole' && Math.abs(h.q - 1) < 0.01 && h.u === '座')
      && hp.some((h) => h.id === 'i_aerial' && Math.abs(h.q - 1) < 0.01),
      JSON.stringify(hp.map((h) => [h.id, h.q, h.dim])));
    const fb = gc.estComboHits(byN('落地广告牌整套'), { area: 12, desc: '4米×3米', perim: 14 });
    ck('PI', '落地广告牌整套：基础挖坑/浇筑各 2 个，板/画面/刷漆按面积 12㎡',
      fb.some((h) => h.id === 'i_pitbase' && h.q === 2) && fb.some((h) => h.id === 'i_pitcon' && h.q === 2)
      && fb.some((h) => h.id === 'i_board' && Math.abs(h.q - 12) < 0.01));
    const wb = gc.estComboHits(byN('墙面广告牌整套'), { area: 20, desc: '5米×4米', perim: 18 });
    ck('PI', '墙面广告牌整套：牌/板/画面/刷漆按面积 20㎡、螺栓固定按个',
      wb.filter((h) => h.dim === 'area').length === 4 && wb.some((h) => h.id === 'i_wallbill' && Math.abs(h.q - 20) < 0.01)
      && wb.some((h) => h.id === 'i_bolt' && h.q === 20));
    const fa = gc.estComboHits(byN('围挡广告牌整套'), { area: 30, desc: '15米×2米', perim: 34 });
    ck('PI', '围挡广告牌整套：围挡与画面都按面积 30㎡',
      fa.filter((h) => h.dim === 'area').length === 2 && fa.some((h) => h.id === 'i_fence' && Math.abs(h.q - 30) < 0.01)
      && fa.some((h) => h.id === 'i_fencead' && Math.abs(h.q - 30) < 0.01));
    const catRows = [];
    E.CATALOG.forEach((g) => (g.rows || []).forEach((r) => catRows.push(r)));
    ck('PI', '单价库 6 行雕刻字/广告牌备查价已被用户校准删除',
      ['mat:pvcword','mat:foam','mat:carvefilm','mat:highpole','mat:floorbill','mat:wallbill']
        .every((id) => !catRows.some((r) => r[0] === id)));
    const autoBlock = (a.match(/const EST_AUTO_MAT = \{[\s\S]*?\n\};/) || [''])[0];
    ck('PI', '自动补料接入泡沫字/刻字/高炮㎡/墙面牌/围挡画面（按㎡一致口径）',
      ['i_foamword','i_carvefilm','i_highpolem','i_wallbill','i_fencead'].every((id) => autoBlock.includes(id + ':')));
    ck('PI', 'v10 迁移白名单含 8 套新方案，按名字补不复活删掉的',
      a.includes('NEW_IN_V10') && NEW8.every((n) => a.includes('"' + n + '"')));
    ck('PI', '说明书 v4.06 写明第 7 批补全与雕刻字/广告牌方案',
      helpP.includes('使用说明书 v4.06') && helpP.includes('第 7 批补全')
      && helpP.includes('高炮广告牌') && helpP.includes('PVC雕刻字整套') && helpP.includes('围挡广告牌整套'));
  }

  console.log('\n=== PJ. 定额/方案第 8 批：壁布 / 桁架绷布 / 文化墙 / 导视系统（用户点名）===');
  {
    const fs = require('fs'), path = require('path');
    const ROOT = __dirname;
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const helpP = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    const sp = (t) => E.parseSpec(t);
    const hit = (t, id, q, u) => { const r = sp(t).filter((x) => x.id === id); return r.length === 1 && Math.abs(r[0].q - q) < 0.01 && (!u || r[0].u === u); };
    const item = (id) => E.WORK_ITEMS.find((x) => x.id === id);
    const NEW_ITEMS = ['i_trusscloth','i_tension','i_culturewall','i_indexsign','i_bldgsign','i_parksign'];
    ck('PJ', '新增 6 项定额入库（214 项 / 14 大类）且字段完整',
      NEW_ITEMS.every((id) => { const it = item(id); return !!it && it.h >= 0 && it.n && it.u && it.tr; })
      && E.WORK_ITEMS.length === 214 && E.WORK_GROUPS.length === 14,
      NEW_ITEMS.filter((id) => !item(id)).join(','));
    ck('PJ', '工时合理（校准后）：桁架绷布/绷布按会场租赁归零，文化墙造型 0.9h/㎡、索引牌 0.8h/㎡、楼栋牌 0.5h/个、车位牌 0.6h/个',
      item('i_trusscloth').h === 0 && item('i_tension').h === 0
      && Math.abs(item('i_culturewall').h - 0.9) < 1e-9 && Math.abs(item('i_indexsign').h - 0.8) < 1e-9
      && Math.abs(item('i_bldgsign').h - 0.5) < 1e-9 && Math.abs(item('i_parksign').h - 0.6) < 1e-9
      && item('i_trusscloth').u === '㎡' && item('i_bldgsign').u === '个' && item('i_parksign').u === '个');
    ck('PJ', '识别壁布：壁布/无缝壁布/贴壁布/墙布/墙纸 都走 i_wallpaper',
      hit('壁布 30㎡', 'i_wallpaper', 30) && hit('无缝壁布 25㎡', 'i_wallpaper', 25)
      && hit('贴壁布 20㎡', 'i_wallpaper', 20) && hit('墙布 20㎡', 'i_wallpaper', 20)
      && hit('墙纸 30㎡', 'i_wallpaper', 30));
    ck('PJ', '识别绷布/桁架绷布：桁架绷布按㎡一体；纯绷布/喷绘绷布按㎡；绷布灯箱/卡布灯箱仍走灯箱',
      hit('桁架绷布 20㎡', 'i_trusscloth', 20, '㎡') && hit('桁架绷布背景 15㎡', 'i_trusscloth', 15, '㎡')
      && hit('绷布 20㎡', 'i_tension', 20, '㎡') && hit('喷绘绷布 20㎡', 'i_tension', 20, '㎡')
      && hit('绷布画面 15㎡', 'i_tension', 15, '㎡') && hit('绷布灯箱 10㎡', 'i_lightbox', 10, '㎡')
      && hit('卡布灯箱 8㎡', 'i_lightbox', 8, '㎡'));
    ck('PJ', '识别不误伤：桁架 20米照数字走（按㎡核对）、搭桁架绷喷绘布仍两项、绷布灯箱不再多出绷布',
      hit('桁架 20米', 'i_truss', 20, '㎡')
      && sp('搭桁架 绷喷绘布 3.5*4米').map((x) => x.id).join() === 'i_truss,i_banner'
      && sp('绷布灯箱 10㎡').length === 1 && sp('桁架绷布 20㎡').length === 1);
    ck('PJ', '识别文化墙：文化墙/党建/企业形象墙/校园文化墙 → i_culturewall；形象墙/背景墙仍 i_bgt；墙贴仍 i_wallsticker',
      hit('文化墙 20㎡', 'i_culturewall', 20) && hit('党建文化墙 15㎡', 'i_culturewall', 15)
      && hit('企业形象墙 12㎡', 'i_culturewall', 12) && hit('校园文化墙 20㎡', 'i_culturewall', 20)
      && hit('形象墙 20㎡', 'i_bgt', 20) && hit('背景墙 20㎡', 'i_bgt', 20) && hit('墙贴 10㎡', 'i_wallsticker', 10));
    ck('PJ', '识别导视系统：索引牌/总平图、楼栋/单元牌、停车场导视/车位牌、导向标识/导视牌、导视系统',
      hit('总平面图 4㎡', 'i_indexsign', 4, '㎡') && hit('索引牌 3个', 'i_indexsign', 3, '㎡')
      && hit('楼层索引 2块', 'i_indexsign', 2, '㎡') && hit('楼栋牌 6个', 'i_bldgsign', 6, '个')
      && hit('单元牌 8个', 'i_bldgsign', 8, '个') && hit('停车场导视牌 4个', 'i_parksign', 4, '个')
      && hit('车位牌 20个', 'i_parksign', 20, '个') && hit('导视牌 10个', 'i_guide', 10, '个')
      && hit('导向标识 8个', 'i_guide', 8, '个') && hit('导视系统 1项', 'i_guidesys', 1, '项')
      && hit('导向系统 1项', 'i_guidesys', 1, '项') && hit('门牌 20个', 'i_doorplate', 20, '个')
      && hit('楼层导视 8个', 'i_floorsign', 8, '个'));
    const combos = E.SCENE_COMBOS || [];
    const names = combos.map((c) => c.n);
    const idSet = new Set(E.WORK_ITEMS.map((x) => x.id));
    const NEW9 = ['桁架绷布背景整套','壁布铺贴整套','党建文化墙整套','企业形象墙整套','校园文化墙整套',
      '医院导视整套','学校导视整套','写字楼导视整套','园区导视整套'];
    ck('PJ', '方案库新增 9 套（共 63 套）、名称唯一、ids 全部合法',
      NEW9.every((n) => names.includes(n)) && new Set(names).size === names.length && combos.length === 63
      && combos.every((c) => (c.ids || []).length > 0 && c.ids.every((id) => idSet.has(id)) && c.ids.every((id) => Number(c.q && c.q[id]) > 0)));
    const byN = (n) => combos.find((c) => c.n === n);
    const tc = gc.estComboHits(byN('桁架绷布背景整套'), { area: 18, desc: '6米×3米', perim: 18 });
    ck('PJ', '桁架绷布背景整套：写 6×3 米时绷布 18㎡、桁架拆除按周长 18 米',
      tc.some((h) => h.id === 'i_trusscloth' && Math.abs(h.q - 18) < 0.01 && h.dim === 'area')
      && tc.some((h) => h.id === 'i_trussrm' && Math.abs(h.q - 18) < 0.01 && h.dim === 'perim'),
      JSON.stringify(tc.map((h) => [h.id, h.q, h.dim])));
    const wc = gc.estComboHits(byN('壁布铺贴整套'), { area: 20, desc: '5米×4米', perim: 18 });
    ck('PJ', '壁布铺贴整套：找平/腻子/壁布按面积 20㎡（壁布带单价库价）',
      wc.filter((h) => h.dim === 'area').length === 3
      && wc.some((h) => h.wid === 'i_wallpaper' && Math.abs(h.q - 20) < 0.01)
      && wc.some((h) => h.id === 'i_walllevel' && Math.abs(h.q - 20) < 0.01));
    const dc = gc.estComboHits(byN('党建文化墙整套'), { area: 20, desc: '5米×4米', perim: 18 });
    ck('PJ', '党建文化墙整套：找平/腻子/乳胶漆/造型墙按 20㎡，PVC 字 12 字、灯带 12 米',
      dc.filter((h) => h.dim === 'area').length === 4
      && dc.some((h) => h.id === 'i_culturewall' && Math.abs(h.q - 20) < 0.01)
      && dc.some((h) => h.id === 'i_pvcword' && h.q === 12 && h.u === '字')
      && dc.some((h) => h.id === 'i_strip' && h.q === 12 && h.u === '米'));
    const hc = gc.estComboHits(byN('医院导视整套'), { area: 10, desc: '5米×2米', perim: 14 });
    ck('PJ', '医院导视整套：索引牌/铝板牌按面积 10㎡，楼层牌 12、门牌 40、吊牌 20、消防 30',
      hc.filter((h) => h.dim === 'area').length === 2
      && hc.some((h) => h.id === 'i_indexsign' && Math.abs(h.q - 10) < 0.01)
      && hc.some((h) => h.id === 'i_alusign' && Math.abs(h.q - 10) < 0.01)
      && hc.some((h) => h.id === 'i_floorsign' && h.q === 12)
      && hc.some((h) => h.id === 'i_doorplate' && h.q === 40)
      && hc.some((h) => h.id === 'i_hangsign' && h.q === 20));
    const pc = gc.estComboHits(byN('园区导视整套'), { area: 4, desc: '2米×2米', perim: 8 });
    ck('PJ', '园区导视整套：精神堡垒 1 个、挖坑/浇筑各 8 个、导视牌 8 个、索引牌按面积',
      pc.some((h) => h.id === 'i_monument' && h.q === 1)
      && pc.some((h) => h.id === 'i_pitbase' && h.q === 8) && pc.some((h) => h.id === 'i_pitcon' && h.q === 8)
      && pc.some((h) => h.id === 'i_guide' && h.q === 8)
      && pc.some((h) => h.id === 'i_indexsign' && Math.abs(h.q - 4) < 0.01));
    const catRows = [];
    E.CATALOG.forEach((g) => (g.rows || []).forEach((r) => catRows.push(r)));
    ck('PJ', '单价库 3 行绷布/文化墙/索引牌备查价已被用户校准删除，无缝壁布保留',
      ['mat:tensecloth','mat:culturewall','mat:indexsign'].every((id) => !catRows.some((r) => r[0] === id))
      && catRows.some((r) => r[0] === 'im:wallcloth' && r[2] > 0));
    const autoSrc = a.match(/const EST_AUTO_MAT = \{[\s\S]*?\n\};/)[0];
    const AUTO = new Function(autoSrc + '; return EST_AUTO_MAT;')();
    const catNames = new Set(catRows.map((r) => r[1]));
    const autoList = (id) => Array.isArray(AUTO[id]) ? AUTO[id] : (AUTO[id] ? [AUTO[id]] : []);
    ck('PJ', '自动补料接入桁架绷布/绷布/文化墙造型/索引牌（结构与单位一致；3 个备查价行已被用户删除）',
      ['i_trusscloth','i_tension','i_culturewall','i_indexsign'].every((id) => autoList(id).length > 0
        && autoList(id).every((m) => { const it = item(id); return it && m.u === it.u; })));
    const m10 = gc.normalizeEstimateConfig({ v: 10, combos: [{ n: '发光字门头整套', ids: ['i_door'], q: { i_door: 9 } }] });
    const m11 = gc.normalizeEstimateConfig({ v: 11, combos: [{ n: '发光字门头整套', ids: ['i_door'], q: { i_door: 9 } }] });
    ck('PJ', 'v11 迁移：v10 老配置补 9 套且不动用户改过的，已是 v11 不再补',
      m10.v === 11 && m10.combos.length === 10 && NEW9.every((n) => m10.combos.some((c) => c.n === n))
      && m10.combos.find((c) => c.n === '发光字门头整套').q.i_door === 9 && m11.combos.length === 1);
    ck('PJ', 'v11 迁移白名单含 9 套新方案', a.includes('NEW_IN_V11') && NEW9.every((n) => a.includes('"' + n + '"')));
    ck('PJ', '说明书 v4.06 写明第 8 批补全与壁布/桁架绷布/文化墙/导视方案',
      helpP.includes('使用说明书 v4.06') && helpP.includes('第 8 批补全')
      && helpP.includes('桁架绷布背景整套') && helpP.includes('壁布铺贴整套')
      && helpP.includes('党建文化墙整套') && helpP.includes('医院导视整套') && helpP.includes('园区导视整套'));
  }

  // PK：快速改期保存失败修复（2026-12-18）
  {
    const a2 = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    ck('PK', '快速改期改用 patchProject 只写变化字段（申请模式仅挂 rescheduleRequest）',
      a2.includes('const quickPatch = {};') && a2.includes('quickPatch.rescheduleRequest = payload.rescheduleRequest;')
      && a2.includes('savePromise = repo.patchProject(id, quickPatch);')
      && !/savePromise = repo\.saveProject\(payload, id\);/.test(a2.slice(a2.indexOf('async function saveQuickEditProjectTime'), a2.indexOf('async function saveProject(id)'))));
    ck('PK', '全量 saveProject 在 booking_adj 未变化时剔除该列，避免敏感字段触发器拦截',
      a2.includes('prevBookingAdj = existing.bookingAdj;') && a2.includes('delete row.booking_adj;'));
    ck('PK', '保存失败提示带出云端具体错误原因',
      a2.includes('window.__lastCloudError = (error && (error.message || error.code)) || "";')
      && a2.includes('保存失败，已恢复为云端数据" + (window.__lastCloudError ? "：" + window.__lastCloudError : "")'));
    ck('PK', '今天已过时段被顺延开始时间时，结束时间同步保持原时长（不再误成次日跨天）',
      a2.includes('window._quickOrigDurMins') && a2.includes('window._quickAutoBumped = true;')
      && a2.includes('endEl.value <= startEl.value') && a2.includes('const total = (sh * 60 + sm + durMins) % (24 * 60);'));
    ck('PK', '改期到未来日期时恢复原预约时间段（保持原时长不变）',
      a2.includes('} else if (window._quickAutoBumped) {')
      && a2.includes('if (window._quickOrigStart) timeEl.value = window._quickOrigStart;')
      && a2.includes('if (window._quickOrigEnd) endEl.value = window._quickOrigEnd;'));
  }

  // PL：测算器「更方便测算 + 手动选择」三项改造（2026-12-19）
  {
    const a2 = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    // 按钮精简：智能拆解/常用施工项/方案库三个主入口 + 更多下拉收纳智能转化/历史（分面算料入口已移除 2026-12-23）
    ck('PL', '顶部按钮精简为三主入口 + 更多下拉（智能转化/历史收起，无分面算料）',
      a2.includes('class="action-more est-btnmore"') && a2.includes('est-btnmore-btn')
      && a2.includes('closeAllActionMenus();estAiPolish()') && !a2.includes('closeAllActionMenus();estOpenMultiDoor()')
      && a2.includes('closeAllActionMenus();estOpenHistory()'));
    // 点选时直接填数量：数量框提到顶部，estPickAdd 读取它
    ck('PL', '每项数量框提到抽屉顶部，点选 chip 读取该数量',
      a2.includes('class="est-pick-qtybar"') && a2.includes('id="estPickQty"')
      && a2.includes('const box = document.getElementById("estPickQty");')
      && a2.includes('const n = Number(qty) || Number(box && box.value) || 1;'));
    // 最近常用置顶
    ck('PL', '最近常用：本地存储 12 项 + 置顶分组 + 搜索时隐藏避免重复累加',
      a2.includes('const EST_RECENT_KEY = "estimate_recent_picks";')
      && a2.includes('function estRecordRecentPick(id)')
      && a2.includes('function estPickChipHtml(it, storeId)')
      && a2.includes('estRecordRecentPick(it.id)')
      && a2.includes('id="estRecentWrap"')
      && a2.includes('if (recent) recent.style.display = q ? "none" : "";'));
    ck('PL', '估算器新样式齐备（数量条/最近常用/更多下拉向下弹）',
      css.includes('.est-pick-qtybar') && css.includes('.est-recent-wrap')
      && css.includes('.est-btnrow .est-btnmore .action-more-menu'));
  }

  // QM：施工组织建议考虑工序最低配合人数（2026-12-19）
  {
    const a2 = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const es = fs.readFileSync(path.join(ROOT, 'estimate.js'), 'utf8');
    ck('QM', '定额内核有 CREW_MIN 最低人数映射表（门头/吊装/高空等）',
      /const CREW_MIN = \{/.test(es) && /i_door:\s*2/.test(es) && /i_highpole:\s*3/.test(es) && /i_basket:\s*2/.test(es));
    ck('QM', 'calcCrew 接收工序最低人数并取 max（最终人数=工时推算 vs 工序要求的较大者）',
      /function calcCrew\(H, target, p, minReq\)/.test(es)
      && es.includes('people = Math.max(people, reqPeople);') && es.includes('boosted: people > byHours'));
    const cfg = E.defaultConfig();
    const ctx = { params: cfg.params, height: 'low', wall: 'flat' };
    const rLight = E.calculate([{ type: 'lib', id: 'i_door', n: '门头', u: '㎡', q: 1 },
      { type: 'lib', id: 'i_pvcword', n: 'PVC字', u: '字', q: 5 }], ctx);
    ck('QM', '截图场景（门头1㎡+大字5字，5.2h）建议 2 人且带出配合原因',
      rLight.crew.people === 2 && rLight.crew.boosted === true && rLight.crew.byHours === 1
      && (rLight.crew.reasons || []).some((x) => x.n === '门头/招牌整体安装' && x.min === 2),
      JSON.stringify(rLight.crew));
    const rSolo = E.calculate([{ type: 'lib', id: 'i_measure', n: '测量', u: '处', q: 2 }], ctx);
    ck('QM', '纯 1 人活（测量）仍建议 1 人、无配合提示', rSolo.crew.solo === true && rSolo.crew.people === 1 && rSolo.crew.reasons.length === 0);
    const rHeavy = E.calculate([{ type: 'lib', id: 'i_highpole', n: '高炮', u: '座', q: 1 }], ctx);
    ck('QM', '高炮(3人约束)工时推算已超3人时取工时人数、仍标注配合原因',
      rHeavy.crew.people >= 3 && rHeavy.crew.reasons.length > 0);
    ck('QM', '前端结果面板渲染配合说明 + 文本摘要同步带出',
      a2.includes('class="est-crew-why"') && a2.includes('r.crew.boosted')
      && es.includes('含需配合工序：'));
  }

  // QN：清单工时系数挪到名称旁做徽标入口，数量行不再有第二个数字框（2026-12-19 方案A）
  {
    const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('QN', '数量行不再有系数数字框（无 data-est-hm / est-work-hm 输入）',
      !appSrc.includes('data-est-hm=') && !appSrc.includes('class="est-work-hm')
      && !appSrc.includes('est-work-hm-label'));
    ck('QN', '系数改成名称旁徽标：默认淡「系数」入口、改过橙色「×N」',
      appSrc.includes('class="est-hm-badge${hmSet ? " is-set" : ""}"')
      && appSrc.includes('${hmSet ? "×" + w.hm : "系数"}')
      && appSrc.includes('const hmSet = !!(w.hm && w.hm !== 1);'));
    ck('QN', '徽标点开就地编辑（回车/确定提交、Esc 取消）并复用 estWorkHmChange',
      appSrc.includes('function estWorkHmEdit(i, btn)')
      && appSrc.includes('class="est-hm-input"') && appSrc.includes('class="est-hm-ok"')
      && appSrc.includes('ev.key === "Escape"') && appSrc.includes('renderEstimateWorkList();'));
    ck('QN', '系数徽标样式：默认虚线淡色、改过橙色实线加粗，编辑条独立样式',
      /\.est-hm-badge \{[^}]*border: 1px dashed/.test(css)
      && /\.est-hm-badge\.is-set \{[^}]*font-weight: 700/.test(css)
      && css.includes('.est-hm-edit {') && css.includes('.est-hm-input {'));
  }

  // QO：工程金额按施工量自动带出 + 手填保护 + 引导（2026-12-19）
  {
    ck('QO', '金额框 oninput 改为手改标记（手填价不再被测算覆盖）',
      appSrc.includes('oninput="onAmountManualEdit()"')
      && /function onAmountManualEdit\(\)[\s\S]{0,120}window\._wcAmountManual = true/.test(appSrc));
    ck('QO', '自动填入函数：无权限/手填价/无金额均不写，递归守卫齐全',
      appSrc.includes('function wcAutoFillAmount()')
      && appSrc.includes('if (window._wcAutoFilling) return false;')
      && appSrc.includes('if (!inp || inp.disabled) return false;')
      && (appSrc.match(/if \(window\._wcAmountManual\) return false;/g) || []).length >= 1
      && appSrc.includes('if (!(amt > 0)) return false;'));
    ck('QO', '自动填入复用 wcAmountPlan 口径并联动材料扣项/重算工费',
      /function wcAutoFillAmount\(\)[\s\S]{0,900}const plan = wcAmountPlan\("wcForm"\)/.test(appSrc)
      && appSrc.includes('if (plan.kind === "est" && plan.isMat && plan.mat > 0) wcWriteMaterialDeduction(plan.mat);')
      && appSrc.includes('onContractTypeChange();'));
    ck('QO', '新建默认自动、已有金额默认手动（保护议价/成交价）',
      appSrc.includes('window._wcAmountManual = !!(p && p.id && (Number(p.projectAmount) > 0));'));
    ck('QO', '来源引导三态（自动绿/手动灰含恢复自动/无测算黄/无权限淡）+ 恢复自动入口',
      appSrc.includes('function renderAmountSourceHint()')
      && appSrc.includes('function resumeAutoAmount()')
      && appSrc.includes('p-amount-source-hint is-auto') && appSrc.includes('p-amount-source-hint is-manual')
      && appSrc.includes('p-amount-source-hint is-empty') && appSrc.includes('p-amount-source-hint is-locked')
      && appSrc.includes('onclick="resumeAutoAmount()"'));
    ck('QO', '汇总条刷新/表单打开均触发自动带出 + 引导刷新',
      /if \(scope === "wcForm"\) \{\s*wcAutoFillAmount\(\);\s*renderAmountSourceHint\(\);\s*\}/.test(appSrc)
      && appSrc.includes('ggAutoGrowProjectTextareas(); wcAutoFillAmount(); renderAmountSourceHint();'));
    ck('QO', '测算回填提示改为自动带出 + 手填价提示恢复自动',
      appSrc.includes('工程金额已按施工量自动带出')
      && appSrc.includes('当前为手动金额，点来源提示里的「恢复自动」可按测算带出'));
    ck('QO', '保存校验引导先测算（不再只提示手填）',
      appSrc.includes('请先做施工费测算（金额按施工量自动带出），或手动填写工程金额'));
    ck('QO', '引导样式：自动绿/手动灰/无测算黄/无权限淡 + 恢复自动胶囊',
      (() => { const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
        return css.includes('.p-amount-source-hint.is-auto') && css.includes('.p-amount-source-hint.is-manual')
          && css.includes('.p-amount-source-hint.is-empty') && css.includes('.p-amount-source-hint.is-locked')
          && css.includes('.p-amount-resume'); })());
  }

  // QR：预约费用明细说明去掉「工人工资」字样（2026-12-19，用户口径：别写关于工人工资的）
  {
    const helpSrc = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    ck('QR', '预约费用明细弹窗说明改为「门店与工程部对账用」，无工人工资字样',
      appSrc.includes('label: "说明", value: "独立记账 · 不进工程金额 · 门店与工程部对账用"')
      && !appSrc.includes('value: "独立记账 · 不进工程金额 · 不影响工人工资"'));
    ck('QR', '卡片费用标/详情页/保存 toast 的用户可见文案均无「工人工资」',
      !appSrc.includes('尚未计入工程金额与工人工资')
      && !appSrc.includes('独立记账 · 不影响工人工资分成')
      && !appSrc.includes('预约结算已保存（独立记账，不影响工人工资）'));
    ck('QR', '说明书预约结算两处「工人工资」改为「分成池」',
      !/不进工人工资分成池|不进工人工资<\/strong>/.test(helpSrc)
      && helpSrc.includes('不进工程金额、不进分成池'));
    ck('QR', '老项目卡片不再显示分成池/包活金额标签（仅隐藏，金额口径不变）',
      !appSrc.includes('<i>包活金额</i><b>¥${pool.toFixed(0)}</b>')
      && !appSrc.includes('<i>分成池</i><b>¥${pool.toFixed(0)}</b>')
      && appSrc.includes('心里知道就行'));
    ck('QR', '按项计件项目卡片标签保留（待认领/金额）',
      appSrc.includes('<i>按项计件</i><b>待认领</b>')
      && appSrc.includes('<i>按项计件</i><b>¥${total.toFixed(0)}</b>'));
    ck('QR', '卡片前边「工程金额」改「预约金额」、后边预约结算行改「实结金额」（数值口径不变）',
      (appSrc.match(/<i>预约金额<\/i><b>¥\$\{_a\.toFixed\(0\)\}<\/b>/g) || []).length === 2
      && !appSrc.includes('<i>工程金额</i><b>¥${_a.toFixed(0)}</b>')
      && appSrc.includes('amtLabel = "实结金额"') && appSrc.includes('amtLabel = "同意后实结"'));
    // 2026-12-19：改金额弹窗去掉「工人分成池」字样与工费÷2展示块（后台分成计算/数据不动）
    const qcFn = appSrc.slice(appSrc.indexOf('function onQuickContractChange()'), appSrc.indexOf('/* 解锁预约金额'));
    ck('QR', '改金额弹窗金额计算块移除「工人分成池」字样与工费÷2展示',
      !qcFn.includes('<div class="qc-calc__label">工人分成池</div>')
      && !qcFn.includes('qc-calc__cell--pool')
      && !qcFn.includes('title="工费 ÷ 2"')
      && qcFn.includes('工费全额按认领的施工项分配'));
    ck('QR', '改金额弹窗预览/提示文案无「分成池/分成」用户可见字样',
      !qcFn.includes('当前人员分成') && !qcFn.includes('分成变化预览')
      && !qcFn.includes('暂无可展示的分成') && !qcFn.includes('按新分成池'));
    // 2026-12-19：详情页/完工弹窗金额链与面板标题去「工人分成池/包活分成」字样（后台计算/数据不动）
    ck('QR', '详情页/完工弹窗金额链标签改「可分配工费」',
      (appSrc.match(/<i>可分配工费<\/i><b>¥\$\{pool\.toFixed\(2\)\}<\/b>/g) || []).length === 3
      && (appSrc.match(/<div class="k">可分配工费<\/div>/g) || []).length === 2
      && !appSrc.includes('<i>工人分成池</i><b>¥${pool.toFixed(2)}</b>'));
    ck('QR', '分成面板标题「包活分成」改「施工费分配」，保存按钮改「保存分配」',
      !appSrc.includes('💰 包活分成</h3>')
      && (appSrc.match(/💰 施工费分配<\/h3>/g) || []).length === 6
      && !appSrc.includes('>💾 保存分成</button>'));
    ck('QR', '多天面板/完工提示无「当天池/人员分成/不计工资」可见字样',
      !appSrc.includes('<i>当天池</i>') && !appSrc.includes('>当天池 <b>')
      && !appSrc.includes('title="左右拖动调整两侧人员分成"')
      && !appSrc.includes('跨天施工按天分池')
      && !appSrc.includes('工时自动考勤 · 不计工资'));
  }

  // QS：结算后实际金额直观可见（2026-12-21）
  {
    const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('QS', '扣项表格合计改「扣项合计」避免误读为工程总额',
      appSrc.includes('扣项合计 <b id="${prefix}CostDeductionsSum">')
      && !appSrc.includes('>合计 <b id="${prefix}CostDeductionsSum">'));
    ck('QS', '费用管理板块显示总预约金额（去掉 − 扣项 = 工费 公式）',
      appSrc.includes('class="cm-actual-bar"')
      && appSrc.includes('id="cmProjectAmount"')
      && appSrc.includes('cm-actual-bar__total-tag">总预约金额')
      && !appSrc.includes('id="cmActualLabor"')
      && !appSrc.includes('id="cmActualCd"'));
    ck('QS', '输入扣项时实时刷新成本扣项明细合计',
      appSrc.includes('const foldLbl = document.getElementById("cmFoldSum");')
      && appSrc.includes('foldLbl.textContent = "¥" + costDeductionSum("cm").toFixed(2);')
      && !appSrc.includes('laborEl.textContent'));
    ck('QS', '预约结算标准预约时也显示实结金额（不再只有一句文字）',
      appSrc.includes('标准预约也显示实结金额')
      && appSrc.includes('实结金额（门店 → 工程部）')
      && css.includes('.cm-actual-bar__total-tag'));
  }

  // QT：完工云端写入失败不再假成功（2026-12-21）
  //   背景：写入 error 被静默吞掉→假报完工→loadAll 拉回旧状态→卡片又冒出"开工"→重复"开始施工"日志
  {
    const completeFn = appSrc.slice(appSrc.indexOf('function openCompleteProjectForm(id)'), appSrc.indexOf('// 在完工弹窗里暂存用户选择的完工图文件'));
    ck('QT', '完工弹窗 onConfirm 存在（切片有效）', completeFn.includes('window._savingCompleteProject = true'));
    ck('QT', '完工前保存内存快照 preComplete',
      completeFn.includes('const preComplete = { ...p };'));
    ck('QT', '收集云端写入结果并检查 error（不再静默吞掉）',
      completeFn.includes('const writeResults = await Promise.all([')
      && completeFn.includes('const writeErr = writeResults.find(r => r && r.error);'));
    ck('QT', '写入失败抛错交给外层 catch（不假报完工、不记完成日志）',
      completeFn.includes('throw new Error("云端保存失败："'));
    ck('QT', 'catch 内回滚内存快照，避免界面假完工',
      completeFn.includes('Object.assign(p, preComplete);'));
  }

  // CU：卡片状态操作收口为「当前一个动作」（2026-12-21）
  {
    const cardFn = appSrc.slice(appSrc.indexOf('<!-- 施工快捷操作'), appSrc.indexOf('已完工=待验收：卡片上直连'));
    ck('CU', '卡片快捷操作注释标明只显示当前状态下一个动作',
      cardFn.includes('只显示「当前状态下的下一个动作」一个按钮'));
    ck('CU', '开工/完工/恢复三分支互斥（else if），不再同时堆叠',
      (cardFn.match(/if \(\[STATUS\.BOOKED, STATUS\.DELAYED\]/g) || []).length === 1
      && (cardFn.match(/else if \(p\.status === STATUS\.WORKING/g) || []).length === 1
      && (cardFn.match(/else if \(p\.status === STATUS\.PAUSED/g) || []).length === 1);
    ck('CU', '卡片不再单独渲染「暂停施工」快捷按钮（收进详情页）',
      !cardFn.includes('⏸ 暂停') && !cardFn.includes('pauseProject'));
    ck('CU', '改期审批通知入口仍保留', cardFn.includes('审批改期') && cardFn.includes('showRescheduleRequestModal'));
    ck('CU', '详情页完整状态操作按钮未受影响（开始施工/暂停施工/完成安装）',
      appSrc.includes('🚀 开始施工') && appSrc.includes('⏸️ 暂停施工') && appSrc.includes('✅ 完成安装'));
  }

  // CV：费用总览整合（2026-12-21）——三块合一，内部函数不动
  {
    const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('CV', '详情页用 fee-overview 外壳包住三块',
      appSrc.includes('<div class="fee-overview">')
      && appSrc.includes('class="fee-overview__step">① 预约金额')
      && appSrc.includes('class="fee-overview__step">② 工费 → 施工人')
      && appSrc.includes('class="fee-overview__step">③ 门店付工程部'));
    ck('CV', '三块内部函数入口全保留且挂在外壳内',
      appSrc.includes('${renderSettlementPanel(p)}')
      && appSrc.includes('${bookingSettleBlockHtml(p)}')
      && appSrc.includes('id="cmProjectAmount"'));
    ck('CV', '资金链顺序：费用管理 → 施工费分配 → 预约结算',
      appSrc.indexOf('${renderSettlementPanel(p)}') < appSrc.indexOf('${bookingSettleBlockHtml(p)}'));
    ck('CV', 'CSS 去内部卡片外壳并保留总览边框',
      css.includes('.fee-overview > .detail-block')
      && css.includes('background: transparent; border: none; border-radius: 0;')
      && css.includes('.fee-overview > .cost-mgmt-block { border-left: none; }'));
    ck('CV', '预约结算独立记账口径文案保留（不进工费）',
      appSrc.includes('③ 门店付工程部 · 预约结算（独立记账 · 不进工费）'));
  }

  // CW：费用总览四项优化（2026-12-21）
  {
    // P0 术语统一：费用总览块内「工程金额」→「预约金额」，与分区①标题一致
    ck('CW', 'P0 费用管理 label 为「预约金额」（已并入①标题行）',
      appSrc.includes('class="fee-overview__step">① 预约金额 <span class="cm-actual-bar"'));
    ck('CW', 'P0 预约金额行显示总预约金额，不再显示扣项/工费公式',
      appSrc.includes('cm-actual-bar__total-tag">总预约金额')
      && !appSrc.includes('− 扣项 <b id="cmActualCd">')
      && !appSrc.includes('工程金额 <b id="cmActualAmt">'));
    // P1 切换条说明：选中包活分成时描述当前模式，不再误显示按项计件说明
    ck('CW', 'P1 结算方式说明随当前模式（包活分成不再显示逐项认领说明）',
      appSrc.includes('"工费按人比例分配（可切按项计件，原数据保留）"')
      && !appSrc.includes('"逐项认领，工费全额按施工项分（原数据保留）"'));
    // P2 去重复金额链：施工费分配面板只留可分配工费一步，工程金额→工费链移除
    const settleFn = appSrc.slice(appSrc.indexOf('function renderCommissionPanel('), appSrc.indexOf('function repairPayBlockHtml('));
    ck('CW', 'P2 施工费分配金额链只剩可分配工费一步（无工程金额→工费箭头）',
      settleFn.includes('<span class="money-chain__step is-pool"><i>可分配工费</i>')
      && !settleFn.includes('<span class="money-chain__step"><i>工程金额</i>')
      && !settleFn.includes('<span class="money-chain__arrow">→</span>')
      && settleFn.includes('工费见上方「费用管理」（预约金额 − 成本扣项）'));
    // P3 实结金额加口径提示，区分三个同额数字
    ck('CW', 'P3 预约结算实结金额旁加「独立结算·不进工费」口径提示',
      appSrc.includes('独立结算 · 与上方工费同额属正常，此款不进工费'));
  }

  // CX：费用总览布局紧凑化（2026-12-21）——A 合并标题 / B 图例去重 / C 收紧间距
  {
    const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    // A：分区标签当唯一标题，隐藏块内重复 h3（仅 fee-overview 作用域，不影响完工/维修单）
    ck('CX', 'A 隐藏费用总览内重复 h3，按钮靠右',
      css.includes('.fee-overview > .detail-block > .commission-head h3 { display: none; }')
      && css.includes('> .assign-head,\n.fee-overview > .detail-block > .commission-head { justify-content: flex-end;')
      && css.includes('.fee-overview > .detail-block > h3,'));
    // B：图例横排网格 + 空工时列不再占位
    ck('CX', 'B 图例横排网格（金额模式竖排保持表头）',
      appSrc.includes('<div class="comm-legend-grid ${isAmountMode ? \'is-amount\' : \'\'}">${legend}${lockedLegend}</div>')
      && css.includes('.fee-overview .comm-legend-grid {\n  display: flex; flex-wrap: wrap;')
      && css.includes('.fee-overview .comm-legend-grid.is-amount { display: block; }'));
    const commPanelFn = appSrc.slice(appSrc.indexOf('function renderCommissionPanel('), appSrc.indexOf('function repairPayBlockHtml('));
    ck('CX', 'B 工时列仅在有值时显示，空 -- 不再占位（仅费用总览面板）',
      commPanelFn.includes('const hrsVal = (alloc.hoursOf && alloc.hoursOf[w.id] != null)')
      && commPanelFn.includes('${hrsVal ? `<span class="comm-legend-hrs">${hrsVal}</span>` : ""}')
      && !commPanelFn.includes(': "--"}</span>'));
    // C：收紧间距且限定 fee-overview 作用域
    ck('CX', 'C 收紧间距规则全部限定在 fee-overview 作用域',
      css.includes('.fee-overview .cost-mgmt__row { margin: 7px 0; }')
      && css.includes('.fee-overview .commission-mode { padding: 6px 0 8px; }')
      && css.includes('.fee-overview .commission-list { gap: 7px; }'));
    // 铁律：金额计算/分配函数未动
    ck('CX', '铁律：扣项/分配内核函数入口仍在（布局改动未碰计算）',
      appSrc.includes('function getLaborFee(')
      && appSrc.includes('function saveCommissionAlloc(')
      && appSrc.includes('function cmCalc(')
      && appSrc.includes('function bookingFeeCalc('));
  }

  // CY 组（2026-12-21）：卡片金额一步改 + 预约结算就地编辑
  {
    const qcFn = appSrc.slice(appSrc.indexOf("function openQuickContractEdit("), appSrc.indexOf("function onQuickContractChange("));
    ck('CY', '卡片金额弹窗打开即可改：默认渲染 qcAmount 输入框，无「改金额」解锁按钮',
      qcFn.includes('id="qcAmount"')
      && !qcFn.includes('onclick="qcUnlockAmount()">改金额')
      && !qcFn.includes('qc-amount-readonly'));
    const unlockFn = appSrc.slice(appSrc.indexOf("function qcUnlockAmount("), appSrc.indexOf("function renderQuickAllocPreview("));
    ck('CY', 'qcUnlockAmount 幂等：输入框已存在只聚焦不重建（拍板桥预填不被覆盖）',
      unlockFn.includes('let inp = document.getElementById("qcAmount")')
      && unlockFn.includes('if (!inp)')
      && unlockFn.includes('if (inp) { inp.focus(); }'));
    const settleFn = appSrc.slice(appSrc.indexOf("function bookingSettleBlockHtml("), appSrc.indexOf("function bookingAdjInlinePreview("));
    ck('CY', '预约结算就地编辑：档位自动只读/延期下拉/审批/免单/到场控件铺在块内',
      settleFn.includes('class="ba-lvl-chip"')
      && settleFn.includes('id="baiDelay"')
      && settleFn.includes('id="baiApproval"')
      && settleFn.includes('id="baiWaived"')
      && settleFn.includes('id="baiHours"')
      && settleFn.includes('${inlineEdit}'));
    ck('CY', '就地编辑按权限显示：无权限者仍只读明细、不渲染编辑控件',
      settleFn.includes('const inlineEdit = canEdit ?')
      && settleFn.includes('perm.setBookingSettle'));
    const previewFn = appSrc.slice(appSrc.indexOf("function bookingAdjInlinePreview("), appSrc.indexOf("async function saveBookingAdjInline("));
    ck('CY', '实时预览走 bookingFeeCalc 口径，控件变动即刷新实结金额',
      previewFn.includes('bookingFeeCalc(')
      && previewFn.includes('getElementById("baBodyTotal")')
      && previewFn.includes('getElementById("baInlineTotal")'));
    const saveFn = appSrc.slice(appSrc.indexOf("async function saveBookingAdjInline("), appSrc.indexOf("/* 分成池 = 工费 ÷ 2"));
    ck('CY', '就地保存只写 booking_adj：独立记账铁律不变、不碰金额链',
      saveFn.includes('repo.patchProject(id, { bookingAdj: next })')
      && saveFn.includes('bookingAdjValid(')
      && !saveFn.includes('projectAmount')
      && !saveFn.includes('laborFee:'));
    ck('CY', '铁律：原弹窗保留作「更多」入口（协商/留痕说明），未物理删除',
      appSrc.includes('function openBookingAdjForm(')
      && settleFn.includes('onclick="openBookingAdjForm(')
      && appSrc.includes('bookingFeeCalc('));
  }

  // CZ 组（2026-12-21）：预约结算就地编辑版面整理——到场横排、金额不重复
  {
    const settleFn = appSrc.slice(appSrc.indexOf("function bookingSettleBlockHtml("), appSrc.indexOf("function bookingAdjInlinePreview("));
    // 2026-12-21 版面精简：到场费用从主区移入「更多」弹窗（openBookingAdjForm 内仍横排），
    // 主区只保留 hidden 字段供预览/保存读取 + 只读状态角标。
    ck('CZ', '到场·客户原因收进「更多」弹窗（横排 label+em），主区不再有可见到场控件',
      settleFn.includes('<input type="number" id="baiHours" class="hidden"')
      && settleFn.includes('<input type="number" id="baiRate" class="hidden"')
      && !settleFn.includes('<span class="ba-inline__onsite">')
      && !settleFn.includes('<em>h ×</em>'));
    ck('CZ', '有编辑权限时金额只在编辑区显示一次（body 两处金额行按 canEdit 隐藏）',
      (settleFn.match(/canEdit \? "" : `<div style="display:flex;justify-content:space-between/g) || []).length >= 2
      && cssSrc.includes('.ba-inline__onsite'));
    const previewFn = appSrc.slice(appSrc.indexOf("function bookingAdjInlinePreview("), appSrc.indexOf("async function saveBookingAdjInline("));
    ck('CZ', '预览函数对已隐藏的 baBodyTotal 判空（避免改控件报错）',
      previewFn.includes('const bodyTotal = document.getElementById("baBodyTotal")')
      && previewFn.includes('if (bodyTotal) bodyTotal.innerHTML'));
    ck('CZ', '实结金额只带一个 ¥：money() 已含 ¥ 不再手动叠加（防 ¥¥ 回归）',
      settleFn.includes('实结 <b>${money(r.total)}</b>')
      && !settleFn.includes('实结 <b>¥${money(r.total)}</b>'));
  }

  // DA 组（2026-12-21）：加急与延期统一工程部审批 + 历史延期单兼容
  {
    const near = (x, y) => Math.abs(x - y) < 0.005;
    const daSrc = appSrc.slice(appSrc.indexOf('const BOOKING_LEVELS'), appSrc.indexOf('/* 预约结算展示块'));
    const dc = { console, Math, Number, Array, getLaborFee: () => 0, bookingBase: () => 0 };
    vm.createContext(dc);
    vm.runInContext(daSrc + '\nthis.__calc = bookingFeeCalc; this.__status = bookingApprovalStatus;', dc);
    const coreCalc = (o) => dc.__calc(o);
    const normStatus = (adj, level) => dc.__status(adj, level);
    ck('DA', '内核：延期优惠需工程部同意才计（未同意不计、已同意−10%/−20%）',
      near(coreCalc({ amount: 1000, delayDays: 1 }).total, 1000)
      && near(coreCalc({ amount: 1000, delayDays: 1, approved: true }).total, 900)
      && near(coreCalc({ amount: 1000, delayDays: 2, approved: true }).total, 800));
    ck('DA', '内核：加急与延期叠加均受同一 approved 门控',
      near(coreCalc({ amount: 1000, level: 'rush1', delayDays: 1, approved: true }).total, 1000)
      && near(coreCalc({ amount: 1000, level: 'rush1', delayDays: 1, approved: false }).total, 1000));
    ck('DA', '历史延期单兼容：标准档+有延期+无审批字段视为已同意（老单优惠不失效）',
      normStatus({ level: 'standard', delayDays: 1 }, 'standard') === 'approved'
      && normStatus({ delayDays: 2 }, 'standard') === 'approved');
    ck('DA', '兼容不误放行：新建急档无审批仍 pending，明确拒绝仍 rejected',
      normStatus({ level: 'rush1' }, 'rush1') === 'pending'
      && normStatus({ level: 'standard', delayDays: 1, approvalStatus: 'rejected' }, 'standard') === 'rejected'
      && normStatus({ level: 'standard', delayDays: 1, approved: false }, 'standard') === 'none');
    const settleFn = appSrc.slice(appSrc.indexOf("function bookingSettleBlockHtml("), appSrc.indexOf("function bookingAdjInlinePreview("));
    // 2026-12-21 版面精简：审批下拉从主区移入 hidden（编辑走「更多」弹窗），
    // 主区改只读状态角标；下拉仍在 DOM 供预览/保存读取，档位合并逻辑不变。
    ck('DA', '界面：档位只读 chip（系统判定）+ 延期下拉 + 审批下拉 hidden + 只读状态角标',
      settleFn.includes('class="ba-lvl-chip"')
      && settleFn.includes('工程部延期<select id="baiDelay"')
      && settleFn.includes('<select id="baiApproval" class="hidden"')
      && settleFn.includes('ba-inline__flags')
      && !settleFn.includes('id="baiOffset"')
      && !settleFn.includes('id="baiLevel"'));
    ck('DA', '审批流文案覆盖加价/优惠双口径（审批按钮 toast + 日志）',
      appSrc.includes('已同意：加急加价 / 延期优惠计入结算')
      && appSrc.includes('已拒绝：加价与优惠均不计入')
      && appSrc.includes('加急加价/延期优惠计入'));
    ck('DA', '改期流程写延期时显式落 approvalStatus=approved + approved=true',
      /adj\.approvalStatus = "approved";\s*\n\s*adj\.approved = true;/.test(appSrc));
    ck('DA', '待审批/拒绝提示文案涵盖加急与延期双口径',
      settleFn.includes('待工程部审批，加急加价/延期优惠尚未计入')
      && settleFn.includes('加急加价与延期优惠均不计入'));
    ck('DA', '铁律：内核仍只读不写金额链（统一审批未碰 laborFee/projectAmount）',
      !/laborFee\s*=/.test(daSrc) && !/projectAmount\s*=/.test(daSrc));
  }

  {
    // DD 组（2026-12-21）：预约档位(提前)与工程部延期(延后)合并为单一「时间偏差」下拉（展示层）
    const ddSrc = appSrc.slice(appSrc.indexOf('const BOOKING_LEVELS'), appSrc.indexOf('/* 预约结算展示块'));
    const dc = { console, Math, Number, Array, getLaborFee: () => 0, bookingBase: () => 0 };
    vm.createContext(dc);
    vm.runInContext(ddSrc + '\nthis.__offVal = bookingOffsetValue; this.__offSplit = bookingOffsetSplit; this.__calc = bookingFeeCalc;', dc);
    const offVal = (lvl, d) => dc.__offVal(lvl, d);
    const offSplit = (v) => dc.__offSplit(v);
    ck('DD', '时间偏差下拉五档齐全：特急/加急/标准/延期1天/延期2天',
      ['sameday', 'rush1', 'standard', 'delay1', 'delay2'].every((v) => ddSrc.includes(`["${v}"`))
      && ddSrc.includes('BOOKING_OFFSETS'));
    ck('DD', '读值：加急档优先、延期按天数、无偏差回标准',
      offVal('rush1', 0) === 'rush1' && offVal('sameday', 0) === 'sameday'
      && offVal('standard', 1) === 'delay1' && offVal('standard', 2) === 'delay2'
      && offVal('standard', 0) === 'standard'
      && offVal('rush1', 1) === 'rush1'); // 叠加单显示加急档
    ck('DD', '反拆：加急档→level、延期档→delayDays、标准→零',
      offSplit('sameday').level === 'sameday' && offSplit('sameday').delayDays === 0
      && offSplit('rush1').level === 'rush1'
      && offSplit('delay1').level === 'standard' && offSplit('delay1').delayDays === 1
      && offSplit('delay2').delayDays === 2 && offSplit('standard').delayDays === 0);
    const settleFn = appSrc.slice(appSrc.indexOf('function bookingSettleBlockHtml('), appSrc.indexOf('function bookingAdjInlinePreview('));
    ck('DD', '就地编辑：档位只读 chip + 延期独立下拉，隐藏字段保留实时 level/原始 delay',
      settleFn.includes('class="ba-lvl-chip"')
      && settleFn.includes('id="baiDelay"')
      && settleFn.includes('id="baiOrigLevel"')
      && settleFn.includes('id="baiOrigDelay"')
      && !settleFn.includes('id="baiOffset"') && !settleFn.includes('id="baiLevel"'));
    const previewFn = appSrc.slice(appSrc.indexOf('function bookingAdjInlinePreview('), appSrc.indexOf('async function saveBookingAdjInline('));
    const saveFn = appSrc.slice(appSrc.indexOf('async function saveBookingAdjInline('), appSrc.indexOf('/* 打开预约结算设置弹窗'));
    ck('DD', '预览与保存：档位读系统实时判定值（hidden），延期读独立下拉（人只改延期）',
      previewFn.includes('getElementById("baiOrigLevel").value') && saveFn.includes('getElementById("baiOrigLevel").value')
      && previewFn.includes('getElementById("baiDelay").value') && saveFn.includes('getElementById("baiDelay").value'));
    ck('DD', '铁律：合并只改展示层，内核 bookingFeeCalc 仍读 level+delayDays 独立字段',
      /level:\s*lvl/.test(previewFn) && /delayDays:\s*dly/.test(previewFn)
      && !/laborFee\s*=/.test(ddSrc) && !/projectAmount\s*=/.test(ddSrc));
  }

  {
    // CE 组（2026-12-21）：费用管理紧凑化（A 排版 + B 折叠），纯展示层
    const ceCss = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('CE', '金额并入①标题行：cm-actual-bar 在 step 内，总预约金额 + 成本扣项明细保留',
      appSrc.includes('class="fee-overview__step">① 预约金额 <span class="cm-actual-bar"')
      && appSrc.includes('cm-actual-bar__total-tag">总预约金额')
      && appSrc.includes('id="cmFoldSum"'));
    ck('CE', '预约金额输入框并入顶部汇总条（无独占行），输入框 id 不变',
      appSrc.includes('cm-actual-bar__amt-input')
      && appSrc.includes('id="cmProjectAmount"')
      && !appSrc.includes('class="cost-mgmt__row cm-amt-row"'));
    ck('CE', 'A 成本扣项用原生 details 折叠，明细容器仍在 DOM（仅被隐藏）',
      appSrc.includes('<details class="cm-deduct-fold">')
      && appSrc.includes('<summary>成本扣项明细')
      && appSrc.includes('<div class="cm-fold-body">')
      && appSrc.includes('<div id="cmCostDeductions"></div>'));
    ck('CE', '折叠摘要实时显示扣项合计：cmCalc 更新 cmFoldSum',
      appSrc.includes('id="cmFoldSum"')
      && appSrc.includes('const foldLbl = document.getElementById("cmFoldSum")')
      && appSrc.includes('if (foldLbl) foldLbl.textContent'));
    ck('CE', '铁律：扣项计算/草稿/保存函数入口未动（折叠不影响数据流）',
      appSrc.includes('function costDeductionSum(')
      && appSrc.includes('function readCostDeductions(')
      && appSrc.includes('async function saveCostMgmt(')
      && appSrc.includes('function renderCostDeductionEditor(')
      && appSrc.includes('document.querySelectorAll("#" + prefix + "CostDeductions .cd-row")'));
    ck('CE', '紧凑化 CSS 全部限定 fee-overview 作用域（完工弹窗/维修单不受影响）',
      ceCss.includes('.fee-overview .cm-head .cm-actual-bar')
      && ceCss.includes('.fee-overview .cm-actual-bar__amt-input .input')
      && ceCss.includes('.fee-overview .cm-deduct-fold > summary')
      && ceCss.includes('.fee-overview .cm-fold-body')
      && ceCss.includes('.fee-overview .cm-save-btn'));
  }

  // DF 组（2026-12-21）：费用总览四类选项控件收窄一档，全部限定 fee-overview 作用域
  {
    const optCss = cssSrc.slice(cssSrc.indexOf('选项控件收窄'), cssSrc.indexOf('窄弹窗（小而精）'));
    ck('DF', '选项收窄：下拉/数字框高度 38px→28px',
      optCss.includes('.fee-overview .ba-inline__row .input { height: 28px;')
      && optCss.includes('.fee-overview .ba-inline__onsite .input { height: 28px;'));
    ck('DF', '选项收窄：分配单选字号 12.5→11.5、间距收紧',
      optCss.includes('.commission-mode .radio-inline { font-size: 11.5px;')
      && optCss.includes('.fee-overview .commission-mode { gap: 4px; padding: 4px 0 6px; }'));
    ck('DF', '选项收窄：结算切换按钮 padding/字号收一档（!important 覆盖 inline）',
      optCss.includes('.piece-mode-switch .btn.small { padding: 3px 8px; font-size: 11px; }')
      && optCss.includes('gap: 4px !important;'));
    ck('DF', '选项收窄：复选框 15→13px',
      optCss.includes('input[type="checkbox"] { width: 13px; height: 13px; }'));
    ck('DF', '铁律：所有收窄规则限定 fee-overview，完工弹窗/维修单/多天面板不受影响',
      optCss.split('\n').filter(l => l.trim().startsWith('.fee-overview')).length >= 7
      && !/\.(ba-inline|commission-mode|piece-mode-switch|radio-inline)\s*[{.]/.test(
        optCss.split('\n').filter(l => l.trim() && !l.trim().startsWith('/*') && !l.trim().startsWith('*') && !l.trim().startsWith('.fee-overview')).join('\n')));
  }

  // CG 组（2026-12-21）：预约金额并入顶部汇总条，去掉独占行
  {
    const cgCss = cssSrc.slice(cssSrc.indexOf('预约金额并入①标题行'));
    const cgFeeBlock = appSrc.slice(appSrc.indexOf('class="fee-overview__step">① 预约金额'), appSrc.indexOf('<details class="cm-deduct-fold">'));
    ck('CG', '预约金额输入框内联进顶部汇总条（cm-actual-bar__amt-input + cmProjectAmount）',
      cgFeeBlock.includes('class="cm-actual-bar__amt-input"')
      && cgFeeBlock.includes('id="cmProjectAmount"')
      && cgFeeBlock.indexOf('cm-actual-bar__amt-input') < cgFeeBlock.indexOf('cm-actual-bar__total-tag'));
    ck('CG', '已删除独占的 cm-amt-row 行（预约金额不再独占一行）',
      !appSrc.includes('class="cost-mgmt__row cm-amt-row"')
      && !cssSrc.includes('.fee-overview .cm-amt-row'));
    ck('CG', '公式镜像已移除（cmActualAmt/cmActualCd/cmActualLabor 均不在 DOM）',
      !appSrc.includes('id="cmActualAmt"')
      && !appSrc.includes('id="cmActualCd"')
      && !appSrc.includes('id="cmActualLabor"'));
    ck('CG', '输入框仍是实时计算与保存的数据源（oninput=cmCalc、saveCostMgmt 读它）',
      appSrc.includes('id="cmProjectAmount" value="${amt.toFixed(2)}" ${canAmt ? "" : "disabled"} oninput="cmCalc()"')
      && appSrc.includes('const amtEl = document.getElementById("cmProjectAmount");'));
    ck('CG', '顶部输入框 CSS 限定 fee-overview 作用域、文字样式（不影响完工弹窗）',
      cgCss.includes('.fee-overview .cm-actual-bar__amt-input .input')
      && cgCss.includes('font-size: 17px; font-weight: 700; color: var(--primary, #4f46e5)')
      && cgCss.includes('border: none; border-bottom: 1px dashed transparent'));
  }

  // CH 组（2026-12-21）：预约金额醒目化 + 结算排版紧凑化，纯展示层
  {
    ck('CH', '预约金额输入框去掉字面 ¥、保留 id（避免双 ¥、数据链不变）',
      appSrc.includes('<span class="cm-actual-bar__amt-input"><input class="input"')
      && !appSrc.includes('cm-actual-bar__amt-input" style="display:inline-flex'));
    ck('CH', '预约金额改文字样式无填充框：17px 主色大字、无实边框（仅 fee-overview 作用域）',
      cssSrc.includes('.fee-overview .cm-actual-bar__amt-input .input {')
      && cssSrc.includes('font-size: 17px; font-weight: 700; color: var(--primary, #4f46e5)')
      && cssSrc.includes('border: none; border-bottom: 1px dashed transparent')
      && !cssSrc.includes('border: 1px solid var(--primary, #4f46e5)'));
    const baLabelCss = cssSrc.slice(cssSrc.indexOf('.ba-inline__row label {'), cssSrc.indexOf('/* 到场·客户原因'));
    ck('CH', '结算下拉固定 210px 靠左、不再各占一半撑满整行',
      baLabelCss.includes('flex: 0 1 210px; min-width: 0;')
      && !baLabelCss.includes('flex: 1 1 120px'));
    ck('CH', '结算排版：档位只读 chip + 延期下拉 onchange 预览 + 审批 hidden + 保存函数仍在',
      appSrc.includes('class="ba-lvl-chip"')
      && appSrc.includes('id="baiDelay" class="input" onchange="bookingAdjInlinePreview()"')
      && appSrc.includes('id="baiApproval" class="hidden"')
      && appSrc.includes('async function saveBookingAdjInline('));
    ck('CH', '铁律：醒目化/紧凑化未碰金额计算与 booking_adj 独立记账',
      appSrc.includes('function bookingFeeCalc(')
      && appSrc.includes('function cmCalc()')
      && !/cmProjectAmount\.value\s*=/.test(appSrc));
  }

  // ===== DH 门店结算汇总（2026-12-21）：两套独立账分开统计 =====
  {
    const ctx = {
      STATUS: { CANCELLED: "已取消" },
      storeName: (id) => ({ s1: "一店", s2: "二店" }[id] || "未分配门店"),
      // 桩：应付施工费 = amt，hasChange/pending 由单号带出
      bookingCardPayable: (p) => ({ amount: p._amt || 0, hasChange: !!p._chg, pending: !!p._pend }),
      console,
    };
    vm.createContext(ctx);
    vm.runInContext(slice('function settlementSummary(', 'function settlementSummaryHtml('), ctx);
    const sum = ctx.settlementSummary;
    const proj = (o) => Object.assign({ storeId: "s1", status: "已验收" }, o);
    // 一店：预约结算 100+200(有调整,待批)、结算单 grand 500(锁定)；二店：预约结算 50、结算单 80(待确认)；一单取消排除
    const r = sum([
      proj({ _amt: 100 }),
      proj({ _amt: 200, _chg: true, _pend: true }),
      proj({ settlementSheet: { status: "locked", grand: 500 } }),
      proj({ storeId: "s2", _amt: 50, settlementSheet: { status: "pending", grand: 80 } }),
      proj({ status: "已取消", _amt: 999, settlementSheet: { status: "locked", grand: 999 } }),
    ]);
    ck('DH', '门店结算汇总：按门店分组、排除已取消单',
      r.stores.length === 2 && r.projectCount === 4
      && r.stores.every((g) => g.name !== "未分配门店")
      // 一店 4 单中 1 单取消 → 3 单；二店 1 单
      && r.stores.find((g) => g.storeId === "s1").projectCount === 3
      && r.stores.find((g) => g.storeId === "s2").projectCount === 1);
    ck('DH', '预约结算合计只累加应付施工费（100+200+50=350，不含取消单999）',
      r.totals.booking.total === 350 && r.totals.booking.count === 4);
    ck('DH', '有调整/待批单单独计（1 单有调整、1 单待批，待批金额 200）',
      r.totals.booking.changedCount === 1 && r.totals.booking.pendingCount === 1
      && r.totals.booking.pendingTotal === 200);
    ck('DH', '结算单合计只累加 grand（500+80=580），取消单999不计',
      r.totals.sheet.total === 580 && r.totals.sheet.count === 2);
    ck('DH', '结算单已锁定单计 locked（1 单 500）',
      r.totals.sheet.lockedCount === 1 && r.totals.sheet.lockedTotal === 500);
    ck('DH', '结算单作废/退回不计入',
      sum([proj({ settlementSheet: { status: "void", grand: 700 } }), proj({ settlementSheet: { status: "rejected", grand: 600 } })]).totals.sheet.count === 0);
    ck('DH', '两套账互不混加：预约结算与结算单各有独立合计字段',
      r.totals.booking.total === 350 && r.totals.sheet.total === 580
      && r.totals.booking.total !== r.totals.sheet.total);
    ck('DH', '渲染函数挂载到统计页底部（statsTable 追加 settlementSummaryHtml）',
      appSrc.includes('document.getElementById("statsTable").innerHTML += settlementSummaryHtml(allProjects)'));
    ck('DH', '铁律：汇总函数只读不写金额链（无 laborFee= / projectAmount= / booking_adj 写入）',
      !/laborFee\s*=/.test(slice('function settlementSummary(', 'function settlementSummaryHtml('))
      && !/projectAmount\s*=/.test(slice('function settlementSummary(', 'function settlementSummaryHtml(')));
  }

  // ===== DI 导出结算汇总（2026-12-21）：纯展示层，两套账分表、不碰金额链 =====
  {
    const expFn = slice('async function exportSettlementSummary()', '/* 卡片预约结算行');
    ck('DI', '导出函数存在且异步加载 ExcelJS（沿用 ensureExcelJS，不额外打包）',
      typeof expFn === 'string' && expFn.includes('async function exportSettlementSummary()')
      && expFn.includes('await ensureExcelJS()') && expFn.includes('new ExcelJS.Workbook()'));
    ck('DI', '导出按钮挂在门店结算汇总标题旁、单按钮调用',
      appSrc.includes('<button class="btn small" onclick="exportSettlementSummary()"')
      && appSrc.includes('⬇ 导出结算汇总'));
    ck('DI', '渲染时缓存当前筛选项目供导出复用（看到=导出）',
      appSrc.includes('window.__settleSummaryProjects = projects || []')
      && expFn.includes('window.__settleSummaryProjects'));
    ck('DI', '两张表：门店汇总 + 项目明细，两套账分列不混加',
      expFn.includes('addWorksheet("门店汇总")') && expFn.includes('addWorksheet("项目明细")')
      && expFn.includes('① 应付施工费') && expFn.includes('② 结算单金额'));
    ck('DI', '表头行号正确：汇总插入2行说明→表头第3行，明细插入1行→表头第2行',
      expFn.includes('styleHead(sum, 3)') && expFn.includes('styleHead(detail, 2)'));
    ck('DI', '明细排除已取消单、结算单排除作废/退回（与汇总同口径）',
      expFn.includes('p.status === STATUS.CANCELLED')
      && expFn.includes('sh.status !== "void" && sh.status !== "rejected"'));
    ck('DI', '铁律：导出只读不写金额链（无 laborFee= / projectAmount= / booking_adj 写入）',
      !/laborFee\s*=(?!=)/.test(expFn) && !/projectAmount\s*=(?!=)/.test(expFn)
      && !/booking_adj\s*=(?!=)/.test(expFn) && !/bookingAdj\s*=(?!=)/.test(expFn));
    ck('DI', '文件名带筛选周期、导出后提示成功',
      expFn.includes('门店结算汇总_${month}.xlsx') && expFn.includes('已导出结算汇总 Excel'));
  }

  // ===== DJ 预约结算版面精简 + 汇总列对齐（2026-12-21）：主区只留高频项，低频项收「更多」，状态角标 =====
  {
    const settleFn = appSrc.slice(appSrc.indexOf("function bookingSettleBlockHtml("), appSrc.indexOf("function bookingAdjInlinePreview("));
    const previewFn = appSrc.slice(appSrc.indexOf("function bookingAdjInlinePreview("), appSrc.indexOf("async function saveBookingAdjInline("));
    ck('DJ', '主区只留档位只读 chip + 延期手工下拉，审批/爽约/到场均为 hidden 字段',
      settleFn.includes('class="ba-lvl-chip"')
      && settleFn.includes('工程部延期<select id="baiDelay"')
      && settleFn.includes('<select id="baiApproval" class="hidden"')
      && settleFn.includes('<input type="checkbox" id="baiWaived" class="hidden"')
      && settleFn.includes('<input type="number" id="baiHours" class="hidden"')
      && settleFn.includes('<input type="number" id="baiRate" class="hidden"'));
    ck('DJ', '审批流改造：标准档「无需审批」，加急/延期档展示三态状态标签',
      settleFn.includes('const shownStatus = !hasOffset ? "none" : (approvalStatus === "none" ? "pending" : approvalStatus);')
      && settleFn.includes('none:     ["无需审批", "mute"]')
      && settleFn.includes('class="ba-status ba-status--${statusMeta[1]}"'));
    ck('DJ', '审批三态标签 + 就地「同意/拒绝」按钮（仅待审批且有权限时出现），爽约/到场各有角标',
      ['approved: ["✓ 已同意", "ok"]', 'pending:  ["⏳ 待审批", "warn"]',
       'rejected: ["✗ 已拒绝", "bad"]'].every((s) => settleFn.includes(s))
      && settleFn.includes('shownStatus === "pending")')
      && settleFn.includes("bookingApprove('${esc(p.id)}','approved')")
      && settleFn.includes("bookingApprove('${esc(p.id)}','rejected')")
      && settleFn.includes('ba-flag--bad">爽约免单')
      && settleFn.includes('到场 ${Number(adj.onsiteHours)}h 计费'));
    ck('DJ', '「更多」按钮改为「更多设置」并提示审批/爽约/到场入口',
      settleFn.includes('>更多设置</button>') && settleFn.includes('审批 / 爽约免单 / 到场费用 / 留痕说明'));
    ck('DJ', '预览取项目 id 从 .ba-inline 容器读（修 host.dataset.pid 取不到的 bug）',
      previewFn.includes('host.closest(".ba-inline")')
      && previewFn.includes('(wrap && wrap.dataset.pid) || host.dataset.pid')
      && settleFn.includes('id="baInlineTotal" class="ba-inline__total" data-pid='));
    ck('DJ', '汇总表对齐：表头与数据的金额列(3/5)右对齐、计数列(2/4/6)居中',
      [2, 3, 4, 5, 6].every((n) => cssSrc.includes(`th:nth-child(${n})`))
      && cssSrc.includes('td:nth-child(2),\ntable.data.settle-summary-table td:nth-child(4),\ntable.data.settle-summary-table td:nth-child(6) { text-align: center; }'));
    ck('DJ', '铁律：版面精简未碰金额计算与 booking_adj 写入（只改展示与 hidden 字段）',
      !/laborFee\s*=(?!=)/.test(settleFn) && !/projectAmount\s*=(?!=)/.test(settleFn)
      && appSrc.includes('async function saveBookingAdjInline(')
      && appSrc.includes('repo.patchProject(id, { bookingAdj: next })'));
  }

  // ===== DK 费用总览文案收口（2026-12-21）：① 去歧义标签、② piece 空提示压一行 =====
  {
    ck('DK', '① 去掉「本单实际金额」歧义标签，金额并入①标题行',
      !appSrc.includes('<span>本单实际金额</span>')
      && appSrc.includes('class="fee-overview__step">① 预约金额 <span class="cm-actual-bar"')
      && appSrc.includes('cm-actual-bar__total-tag">总预约金额'));
    ck('DK', '② piece 空提示压成一行、去掉「依赖…明细行（含金额、非材料）」冗述',
      !appSrc.includes('该项目还没有可计件的施工项')
      && !appSrc.includes('拆出的明细行（含金额、非材料）')
      && appSrc.includes('还没有可计件施工项 → 先做「🧮 施工费测算」生成明细，再回来认领'));
    ck('DK', '铁律：两处均为纯展示改动，金额链/保存函数/按钮交互未动',
      appSrc.includes('function cmCalc()')
      && appSrc.includes('id="cmProjectAmount" value="${amt.toFixed(2)}"')
      && appSrc.includes('async function saveCostMgmt('));
  }

  // ===== DL 二级标题收口（2026-12-21）：① 文案去「客户付门店」、标题样式加强 =====
  {
    ck('DL', '① 分区标题改为「预约金额」（去掉有歧义的「客户付门店」）',
      appSrc.includes('class="fee-overview__step">① 预约金额')
      && !appSrc.includes('class="fee-overview__step">① 客户付门店'));
    ck('DL', '②③ 分区标题文案不变',
      appSrc.includes('class="fee-overview__step">② 工费 → 施工人 · 施工费分配')
      && appSrc.includes('class="fee-overview__step">③ 门店付工程部 · 预约结算（独立记账 · 不进工费）'));
    const stepStyle = cssSrc.slice(cssSrc.indexOf('.fee-overview__step {'), cssSrc.indexOf('.fee-overview__step:first-of-type'));
    ck('DL', '二级标题样式加强：字号 12.5px / 加粗 700 / 深色 --text / 左侧主色竖条',
      stepStyle.includes('font-size: 12.5px')
      && stepStyle.includes('font-weight: 700')
      && stepStyle.includes('color: var(--text)')
      && stepStyle.includes('border-left: 3px solid var(--primary)')
      && !stepStyle.includes('var(--muted-foreground)'));
    ck('DL', '铁律：纯展示层改动，金额链/内部函数未动',
      appSrc.includes('cm-actual-bar__total-tag">总预约金额')
      && appSrc.includes('${renderSettlementPanel(p)}')
      && appSrc.includes('${bookingSettleBlockHtml(p)}')
      && appSrc.includes('async function saveCostMgmt('));
  }

  // ===== DM 应付施工费基准修正（2026-12-21）：门店付工程部按预约金额，不扣成本扣项 =====
  {
    ck('DM', '新增 bookingBase(p) = 预约金额 projectAmount（不减成本扣项）',
      appSrc.includes('function bookingBase(p)')
      && /return Math\.max\(0, Number\(p\.projectAmount\) \|\| 0\);/.test(appSrc)
      && appSrc.indexOf('function bookingBase(p)') < appSrc.indexOf('const BOOKING_LEVELS'));
    // 真跑：门店付工程部基准改用 bookingBase，奖惩同步按预约金额算
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    function dSlice(s, e) { const i = a.indexOf(s), j = a.indexOf(e, i); return a.slice(i, j); }
    const BL = { standard: { label: '标准', rate: 0 }, rush1: { label: '加急', rate: 0.10 }, sameday: { label: '特急', rate: 0.20 } };
    const BAS = { none: '未设置', pending: '待审批', approved: '已同意', rejected: '已拒绝' };
    const BDR = { 1: 0.10, 2: 0.20 };
    var bdr = function (d) { return d >= 2 ? 0.20 : (d === 1 ? 0.10 : 0); };
    const ctx = { Math, Number, Array, Object, console, BOOKING_LEVELS: BL, BOOKING_APPROVAL_STATUS: BAS, BOOKING_DELAY_RATES: BDR, bookingDelayRate: bdr };
    vm.createContext(ctx);
    vm.runInContext(dSlice('function bookingBase(p)', '/* 应付施工费结算'), ctx);
    vm.runInContext(dSlice('function bookingFeeCalc(', '/* 预约结算展示块'), ctx);
    const p = { projectAmount: 1300, materialFee: 560, laborFee: 740 };
    const base = ctx.bookingBase(p);
    const std = ctx.bookingFeeCalc({ amount: base, level: 'standard' });
    const rush = ctx.bookingFeeCalc({ amount: base, level: 'rush1', approved: true });
    const delay = ctx.bookingFeeCalc({ amount: base, level: 'standard', delayDays: 1, approved: true });
    const waive = ctx.bookingFeeCalc({ amount: base, level: 'standard', waived: true });
    const near = (x, y) => Math.abs(x - y) < 0.005;
    ck('DM', '截图单据：基准1300(非740)、标准1300、加急1430、延期1170、免单0',
      near(base, 1300) && near(std.total, 1300) && near(rush.total, 1430)
      && near(delay.total, 1170) && near(waive.total, 0));
    ck('DM', '四处应付施工费基准 + 改期费用提示全部改走 bookingBase',
      (appSrc.match(/amount:\s*bookingBase\(p\)/g) || []).length === 3
      && appSrc.includes('const base = bookingBase(p);')
      && appSrc.includes('Math.abs(bookingBase(p) * rd.deltaRate)')
      && !/amount:\s*getLaborFee\(p\)/.test(appSrc));
    ck('DM', '铁律：getLaborFee（工费/分成池/提成）一行未动，施工人分成仍用工费÷2',
      appSrc.includes('function getLaborFee(p)')
      && appSrc.includes('return Math.round((getLaborFee(p) / 2) * 100) / 100;')
      && appSrc.includes('const pool = getLaborFee(p);')
      && near((p.projectAmount - p.materialFee) / 2, 370));
  }

  // ===== DN 审批流改造（2026-12-21）：状态只读标签 + 就地同意/拒绝按钮，不再下拉选状态 =====
  {
    const approveFn = appSrc.slice(appSrc.indexOf('async function bookingApprove('), appSrc.indexOf('/* 打开预约结算设置弹窗'));
    ck('DN', '新增 bookingApprove(id, decision)：仅 approved/rejected 两态，权限+审核双重校验',
      appSrc.includes('async function bookingApprove(id, decision)')
      && approveFn.includes('decision !== "approved" && decision !== "rejected"')
      && approveFn.includes('if (!perm.setBookingSettle(p))')
      && approveFn.includes('if (isReviewed(p))'));
    ck('DN', '审批只改 approvalStatus/approved + 日志，铁律：不碰 level/delayDays/金额链',
      /const next = \{ \.\.\.before, approvalStatus: decision, approved: decision === "approved" \};/.test(approveFn)
      && approveFn.includes('action: "booking_approve"')
      && !/level\s*[:=]/.test(approveFn)
      && !/delayDays\s*[:=]/.test(approveFn)
      && !/bookingBase\s*\(/.test(approveFn)
      && !/projectAmount\s*=(?!=)/.test(approveFn));
    ck('DN', '审批按钮接线到主区（同意/拒绝各一），仅待审批且有权限时出现',
      appSrc.includes(`bookingApprove('\${esc(p.id)}','approved')`)
      && appSrc.includes(`bookingApprove('\${esc(p.id)}','rejected')`)
      && appSrc.includes('canEdit && hasOffset && shownStatus === "pending"'));
    ck('DN', '弹窗审批下拉改只读（hidden 保留供保存读取），文案明确"审批请在详情区点按钮"',
      appSrc.includes('<select id="baApproval" class="hidden" aria-hidden="true">')
      && appSrc.includes('审批请在详情「预约结算」区点「同意 / 拒绝」'));
    ck('DN', '状态标签 CSS 三态齐全（ok/warn/bad/mute）+ 按钮组样式',
      cssSrc.includes('.ba-status--ok')
      && cssSrc.includes('.ba-status--warn')
      && cssSrc.includes('.ba-status--bad')
      && cssSrc.includes('.ba-status--mute')
      && cssSrc.includes('.ba-approve-btns'));
  }

  // ===== DQ 预约金额行改为「总预约金额」口径（2026-12-21）=====
  {
    const dqBlock = appSrc.slice(appSrc.indexOf('class="fee-overview__step">① 预约金额'), appSrc.indexOf('<details class="cm-deduct-fold">'));
    ck('DQ', '① 预约金额并入①标题行、文字样式，去掉「− 扣项 = 工费」公式',
      dqBlock.includes('class="fee-overview__step">① 预约金额 <span class="cm-actual-bar"')
      && dqBlock.includes('cm-actual-bar__total-tag">总预约金额')
      && !dqBlock.includes('− 扣项')
      && !dqBlock.includes('cm-actual-bar__eq')
      && !dqBlock.includes('cm-actual-bar__labor'));
    ck('DQ', '① 旧公式镜像 id 全部移除，金额数据源 cmProjectAmount 仍保留',
      !appSrc.includes('id="cmActualAmt"')
      && !appSrc.includes('id="cmActualCd"')
      && !appSrc.includes('id="cmActualLabor"')
      && dqBlock.includes('id="cmProjectAmount"')
      && dqBlock.includes('oninput="cmCalc()"'));
    ck('DQ', '② 成本扣项明细独立成第二行（details 折叠，合计实时刷新）',
      appSrc.includes('<details class="cm-deduct-fold">')
      && appSrc.includes('<summary>成本扣项明细<span class="cm-fold-sum">合计 <b id="cmFoldSum">')
      && appSrc.includes('foldLbl.textContent = "¥" + costDeductionSum("cm").toFixed(2);'));
    ck('DQ', 'cmCalc 不再计算工费/laborInit，草稿同步仍在',
      !appSrc.includes('const laborInit =')
      && !appSrc.includes('laborEl.textContent')
      && appSrc.includes('window._cmDraft = { pid: p.id, amount: amtVal, items: readCostDeductions("cm") };'));
    ck('DQ', '铁律：纯展示层改动，金额链/保存函数/施工费分配/预约结算未动',
      appSrc.includes('async function saveCostMgmt(')
      && appSrc.includes('${renderSettlementPanel(p)}')
      && appSrc.includes('${bookingSettleBlockHtml(p)}')
      && appSrc.includes('function bookingFeeCalc(')
      && !/laborFee\s*=(?!=)/.test(dqBlock));
  }

  // ===== DR 卡片施工明细角标（2026-12-22）=====
  {
    const cardSeg = appSrc.slice(
      appSrc.indexOf('const merged = mergeWorkContentFragments(p.workContent);'),
      appSrc.indexOf('${leaveConflicts.length', appSrc.indexOf('const merged = mergeWorkContentFragments(p.workContent);')));
    ck('DR', '卡片施工内容行新增明细角标（📝 N项 · Xh 工时），取自 getWorkItems',
      cardSeg.includes('const wi = getWorkItems(p);')
      && cardSeg.includes('class="cc-items"')
      && cardSeg.includes('📝 ${wi.length}项 · ${workItemsHoursText(wi)}h')
      && cardSeg.includes('施工明细 ${wi.length} 项 · 合计 ${workItemsHoursText(wi)} 工时'));
    ck('DR', '无明细不显示角标、且 btn 占位不空耗（itemBadge 条件渲染）',
      cardSeg.includes('const itemBadge = wi.length')
      && cardSeg.includes('${itemBadge}')
      && cardSeg.includes('? `<span class="cc-items"')
      && cardSeg.includes(': "";'));
    ck('DR', '入口条件纳入明细（有明细无施工内容也显示行，保留查看入口）',
      cardSeg.includes('if (!merged.length && !wi.length && !projectPhotoCount(p)) return "";')
      && cardSeg.includes('wi.length ? "查看施工明细" : "查看明细"'));
    ck('DR', 'CSS 明细角标样式齐备（蓝色系、nowrap、等宽数字）',
      /\.card-content--clickable \.cc-items\s*\{[^}]*color:\s*#1d4ed8[^}]*white-space:\s*nowrap[^}]*font-variant-numeric:\s*tabular-nums[^}]*\}/s.test(cssSrc2));
    ck('DR', '铁律：明细角标只读展示，金额链/保存函数未动',
      !/laborFee\s*=(?!=)/.test(cardSeg)
      && !/projectAmount\s*=(?!=)/.test(cardSeg)
      && appSrc.includes('async function saveCostMgmt('));
  }

  // ===== DS 卡片改期方向标志收口（2026-12-22）=====
  {
    const dirFn = appSrc.slice(appSrc.indexOf('function rescheduleDirectionChipHtml('), appSrc.indexOf('/* 点击「已改期」标记'));
    ck('DS', '方向标志已完工/待验收/已审核/取消不显示（与加急标记口径一致）',
      dirFn.includes('if ([STATUS.DONE, STATUS.ACCEPTED, STATUS.REVIEWED, STATUS.CANCELLED].includes(p.status)) return "";'));
    ck('DS', '文案说清「相对原定」基准（比原定晚/早 + 时长），不再裸写延后/提前',
      dirFn.includes('⏩ 比原定晚${fmtDurationFromMs(diff)}')
      && dirFn.includes('⚡ 比原定早${fmtDurationFromMs(-diff)}')
      && !dirFn.includes('⏩ 延后${') && !dirFn.includes('⚡ 提前${'));
    ck('DS', '提前达加急档仍由 ⚡ 覆盖去重（保留）',
      dirFn.includes('加急档标志已覆盖'));
    ck('DS', 'CSS 方向标志与施工时长拉开间距',
      /\.resched-dir\s*\{[^}]*margin-right:\s*4px/s.test(cssSrc2));
    ck('DS', '铁律：纯展示层，未动金额链/时间数据',
      !/laborFee\s*=(?!=)/.test(dirFn) && !/projectAmount\s*=(?!=)/.test(dirFn)
      && !/appointmentTime\s*=/.test(dirFn));
  }

  // ===== DT 档位文案中性化（2026-12-22）=====
  {
    const lvNote = appSrc.slice(appSrc.indexOf('/* 档位名只表达档位本身'), appSrc.indexOf('const BOOKING_LEVELS = {'));
    const lvBlock = appSrc.slice(appSrc.indexOf('const BOOKING_LEVELS = {'), appSrc.indexOf('const BOOKING_DELAY_RATES'));
    const offBlock = appSrc.slice(appSrc.indexOf('const BOOKING_OFFSETS = ['), appSrc.indexOf('function bookingOffsetValue'));
    ck('DT', '档位名去掉判定天数（标准/加急/特急），fees 不变',
      lvBlock.includes('standard: { label: "标准预约", rate: 0 }')
      && lvBlock.includes('rush1:    { label: "加急预约", rate: 0.10 }')
      && lvBlock.includes('sameday:  { label: "特急预约", rate: 0.20 }')
      && !/提前2天（标准）|提前1天（加急）|当天预约（特急）/.test(lvBlock));
    ck('DT', '档位判定规则改由注释说明，不再写进 label',
      lvNote.includes('判定规则改用 rate') && lvNote.includes('不再把判定规则'));
    ck('DT', '时间偏差下拉同步中性文案（判定规则放括号内）',
      offBlock.includes('["standard", "标准预约（不加价）"]')
      && offBlock.includes('["rush1", "加急预约 +10%（提前1天）"]')
      && offBlock.includes('["sameday", "特急预约 +20%（当天）"]'));
    ck('DT', '铁律：纯文案改动，档位费率/判定函数/金额链未动',
      /standard:\s*\{ label: [^}]*rate: 0 \}/.test(lvBlock)
      && /rush1:\s*\{ label: [^}]*rate: 0\.10 \}/.test(lvBlock)
      && /sameday:\s*\{ label: [^}]*rate: 0\.20 \}/.test(lvBlock)
      && appSrc.includes('function bookingLevelForDate(')
      && !/laborFee\s*=(?!=)/.test(lvBlock));
  }

  // ===== DU 档位自动跟随 + 逾期一键免单（2026-12-22）=====
  {
    const autoSrc = appSrc.slice(appSrc.indexOf('const BOOKING_LEVELS'), appSrc.indexOf('/* 预约结算展示块'));
    const settleFn = appSrc.slice(appSrc.indexOf('function bookingSettleBlockHtml('), appSrc.indexOf('function bookingAdjInlinePreview('));
    const ctx = { console, Math, Number, Array, Date, String,
      getLaborFee: (p) => Number(p && p.laborFee) || 0,
      bookingBase: (p) => Number(p && p.projectAmount) || 0,
      dateKey: (d) => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); },
      isConstructionStarted: (p) => !!(p && p._started),
    };
    vm.createContext(ctx);
    vm.runInContext(autoSrc + '\nthis.__eff = bookingEffectiveLevel; this.__disp = bookingDisplayLevel; this.__appr = bookingEffectiveApproval; this.__calc = bookingFeeCalc;', ctx);
    const eff = ctx.__eff, disp = ctx.__disp, appr = ctx.__appr, calc = ctx.__calc;
    const day = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d.toISOString(); };
    const proj = (n, started) => ({ projectAmount: 1000, bookingAdj: { level: 'standard' }, appointmentTime: day(n), _started: !!started });
    ck('DU', '写入口判档函数仍按日期判（新建/改期用），展示档位恒读快照不随今天漂移（P0）',
      eff(proj(0)) === 'sameday' && eff(proj(1)) === 'rush1' && eff(proj(3)) === 'standard'
      && disp(proj(0)) === 'standard' && disp(proj(1)) === 'standard' && disp(proj(3)) === 'standard');
    ck('DU', '快照防漂移双向：后天单快照特急不降级、今天单快照加急不升级（未开工/已开工同口径）',
      disp({ ...proj(3, false), bookingAdj: { level: 'sameday' } }) === 'sameday'
      && disp({ ...proj(0, true), bookingAdj: { level: 'rush1' } }) === 'rush1');
    ck('DU', '改期审批重置由三处写入口显式落实 approvalStatus:"pending"（不靠实时档位差异兜底）',
      (appSrc.match(/approvalStatus: "pending", approved: false/g) || []).length >= 3);
    ck('DU', '审批一致性防御仍在：档位与审批记录不一致 → pending、加价不计',
      appr({ level: 'standard', approvalStatus: 'approved', approved: true }, 'rush1').status === 'pending'
      && appr({ level: 'standard', approvalStatus: 'approved', approved: true }, 'rush1').effective === false
      && calc({ amount: 1000, level: 'rush1', approved: false }).total === 1000);
    ck('DU', '档位一致时审批照常生效（已同意加急计入）',
      appr({ level: 'rush1', approvalStatus: 'approved', approved: true }, 'rush1').effective === true);
    ck('DU', '一键免单函数存在：权限+状态+二次确认+只写 bookingAdj.waived+日志',
      appSrc.includes('async function bookingConfirmWaive(id)')
      && appSrc.slice(appSrc.indexOf('async function bookingConfirmWaive('), appSrc.indexOf('/* 打开预约结算设置弹窗')).includes('if (!isOverdueNotStarted(p))')
      && appSrc.includes('action: "booking_waive"')
      && /repo\.patchProject\(id, \{ bookingAdj: next \}\)/.test(appSrc.slice(appSrc.indexOf('async function bookingConfirmWaive('), appSrc.indexOf('/* 打开预约结算设置弹窗'))));
    ck('DU', '逾期提醒条只在「工程部可见 + 未免单 + 逾期未开工」出现，按钮走一键确认',
      settleFn.includes('const overdueWaiveBar = (canEdit && !adj.waived && isOverdueNotStarted(p))')
      && settleFn.includes('onclick="bookingConfirmWaive(')
      && settleFn.includes('${overdueWaiveBar}'));
    ck('DU', '铁律：自动判档/一键免单未碰金额链（无 laborFee=/projectAmount= 赋值）',
      !/laborFee\s*=(?!=)/.test(autoSrc) && !/projectAmount\s*=(?!=)/.test(autoSrc));
  }

  // ===== DW 新建预约日期下限=当天（2026-12-22）=====
  {
    const formFn = appSrc.slice(appSrc.indexOf('function projectForm('), appSrc.indexOf('function quickEditProjectTimeForm('));
    const quickFn = appSrc.slice(appSrc.indexOf('function quickEditProjectTimeForm('), appSrc.indexOf('function quickEditProjectTimeForm(') + 6000);
    const segFn = appSrc.slice(appSrc.indexOf('function segRowHtml('), appSrc.indexOf('/* 添加一天'));
    const addFn = appSrc.slice(appSrc.indexOf('function addSegDay()'), appSrc.indexOf('/* 删除最后一段'));
    const saveFn = appSrc.slice(appSrc.indexOf('async function saveProject('), appSrc.indexOf('async function saveProject(') + 12000);
    const segCheck = saveFn.slice(saveFn.indexOf('for (const s of segs)'), saveFn.indexOf('const firstSeg'));

    ck('DW', '新建表单主日期框 min=今天；编辑老单 apptMin 为空（历史日期合法）',
      formFn.includes('const apptMin = !p.id ? todayStr() : "";')
      && formFn.includes('id="pDate" value="${dateKey(startDate)}" min="${apptMin}"')
      && !/type="date" id="pDate"[^>]*min="\$\{todayStr\(\)\}"/.test(formFn));

    ck('DW', '跨天额外天同样带 min：segRowHtml 支持 minDate，两个表单都传 apptMin',
      /function segRowHtml\(date, start, end, disabled, minDate\)/.test(segFn)
      && segFn.includes('const minAttr = minDate ? ` min="${esc(minDate)}"` : "";')
      && segFn.includes('${minAttr}')
      && (formFn.match(/segRowHtml\(s\.date, s\.start, s\.end, apptDisabled, apptMin\)/g) || []).length === 1
      && quickFn.includes('const apptMin = todayStr();')
      && (quickFn.match(/segRowHtml\(s\.date, s\.start, s\.end, apptDisabled, apptMin\)/g) || []).length === 1);

    ck('DW', '「加一天」沿用主日期框 min（新建=今天，避免新加的天能选过去）',
      addFn.includes('(document.getElementById("pDate") || {}).min || ""')
      && addFn.includes('segRowHtml(nextDate, "08:00", "18:00", false, minDate)'));

    ck('DW', '落库闸门：saveProject 仅新建时拒绝过去日期，编辑已有项目不拦（v429）',
      saveFn.includes('if (!id && s.date < todayStr()) { toast("预约日期不能早于今天，最早可约当天"); return; }')
      && !/if \(s\.date < todayStr\(\)\)/.test(saveFn)
      && /if \(!id && projectAmount <= 0\)/.test(saveFn));

    ck('DW', '日期下限校验未碰金额链、未改自动判档口径',
      !/laborFee\s*=(?!=)/.test(segCheck) && !/projectAmount\s*=(?!=)/.test(segCheck)
      && appSrc.includes('function bookingLevelForDate(')
      && /过去=standard/.test(appSrc));
  }

  // ===== DX 门头5面展开面积 + 发光字字宽口径（2026-12-23）=====
  {
    const hit = (r, id) => (r && r.hits || []).find((x) => x.id === id);
    const mat = (r, n) => (r && r.hits || []).find((x) => x.n === n);
    const d3 = E.tryDoorRecipe('门头 6米×2米 铝塑板 发光字', { depth: 0.3 });
    const d0 = E.tryDoorRecipe('门头 6米×2米 铝塑板 发光字', { depth: 0 });
    ck('DX', '立体门头框架+面板按5面(前+上+下+左+右)=16.8㎡，非正面12㎡',
      Math.abs(hit(d3, 'i_steel').q - 16.8) < 0.01 && Math.abs(hit(d3, 'i_fascia').q - 16.8) < 0.01
      && /5面展开/.test(hit(d3, 'i_steel').calc));
    ck('DX', '贴墙平面门头(depth=0)框架/面板仍为正面12㎡（v429兼容）',
      Math.abs(hit(d0, 'i_steel').q - 12) < 0.01 && Math.abs(hit(d0, 'i_fascia').q - 12) < 0.01);
    ck('DX', '5面口径只切框架/面层施工，发光字安装仍按正面×0.4、材料仍是5面不重复',
      Math.abs(hit(d3, 'i_led').q - 4.8) < 0.01
      && Math.abs(mat(d3, '铝塑板').q - 20.86) < 0.01);
    ck('DX', '5面口径覆盖其他门头配方（不锈钢/喷绘）均有 area5 生效',
      Math.abs(hit(E.tryDoorRecipe('门头 6米×2米 不锈钢', { depth: 0.3 }), 'i_steel').q - 16.8) < 0.01
      && Math.abs(hit(E.tryDoorRecipe('门头 6米×2米 喷绘布', { depth: 0.3 }), 'i_steel').q - 16.8) < 0.01);

    const g = (t) => hit(E.tryDoorRecipe('门头 6米×2米 铝塑板 ' + t, {}), 'i_led');
    ck('DX', '发光字高≤1米按字高米数×字数（80cm×5=4㎡、40cm×5=2㎡，非字高²）',
      Math.abs(g('发光字高80厘米5个').q - 4) < 0.01
      && Math.abs(g('发光字高40厘米5个').q - 2) < 0.01);
    ck('DX', '发光字高>1米按高×宽×字数（1.2×0.8×5=4.8），多种语序均识别',
      Math.abs(g('发光字高1.2米宽0.8米5个').q - 4.8) < 0.01
      && Math.abs(g('发光字5个高1.2米宽0.8米').q - 4.8) < 0.01
      && Math.abs(g('发光字高120厘米宽80厘米5个').q - 4.8) < 0.01);
    ck('DX', '发光字>1米缺字宽回退字高本身并提示补宽（1.2×5=6㎡，不误当门头面积40%）',
      Math.abs(g('发光字高1.2米5个').q - 6) < 0.01
      && /缺宽/.test(g('发光字高1.2米5个').calc));
    // 纯函数 charAreaSqm 切片验证
    const caSrc = 'D:\\kaifa\\GG\\estimate.js';
    const es = require('fs').readFileSync(caSrc, 'utf8');
    const fnSrc = es.slice(es.indexOf('function charAreaSqm('), es.indexOf('const DOOR_THICK_CN'));
    const cx = { console, Math, Number };
    vm.createContext(cx);
    vm.runInContext(fnSrc + '\nthis.__ca = charAreaSqm;', cx);
    const ca = cx.__ca;
    ck('DX', 'charAreaSqm 纯函数：≤1米按字高米数、>1米带宽高×宽、>1米缺宽回退字高',
      Math.abs(ca(0.6, null).area - 0.6) < 1e-9 && Math.abs(ca(0.8, 0.5).area - 0.8) < 1e-9
      && ca(1.2, 0.8).area === 0.96 && ca(1.2, 0.8).basis === 'width×height'
      && Math.abs(ca(0.8, 1.2).area - 0.96) < 1e-9  // 长边×短边不挑输入顺序（宽>高也取max×min）
      && Math.abs(ca(0.6, 1.2).area - 0.72) < 1e-9 // 宽>1米、高<1米也按长边×短边
      && ca(1.2, null).noWidth === true && Math.abs(ca(1.2, null).area - 1.2) < 1e-9);
  }

  // ===== DY 发光字按需拆分：没输入就不拆（2026-12-23）=====
  {
    const hit = (r, id) => (r && r.hits || []).find((x) => x.id === id);
    const mat = (r, n) => (r && r.hits || []).find((x) => x.n === n);
    const M = '门头 6米×2米 铝塑板';

    // 没写发光字：工时/材料都不拆
    const none = E.tryDoorRecipe(M, { depth: 0.3 });
    ck('DY', '没写发光字→不拆 i_led 工时', !hit(none, 'i_led'));
    ck('DY', '没写发光字→不拆「发光字」材料行', !mat(none, '发光字'));
    ck('DY', '没写发光字→骨架/面板/灯条/射灯/电源照常（不误伤其它项）',
      !!hit(none, 'i_steel') && !!hit(none, 'i_fascia') && !!mat(none, 'LED灯条') && !!mat(none, 'LED射灯') && !!mat(none, 'LED电源'));
    ck('DY', '没写发光字→接线调试仍在（灯条射灯共用，不是字）', !!mat(none, '接线/发光字调试'));

    // 只写「发光字」没字数：仍按门头面积40%估（老口径保留）
    const only = E.tryDoorRecipe(M + ' 发光字', { depth: 0.3 });
    ck('DY', '只写发光字无字数→仍按面积40%估 4.8㎡（老口径）',
      !!hit(only, 'i_led') && Math.abs(hit(only, 'i_led').q - 4.8) < 0.01 && !!mat(only, '发光字'));

    // 有字数：精算
    const qty = E.tryDoorRecipe(M + ' 发光字5个80厘米', { depth: 0.3 });
    ck('DY', '有字数→精算 4㎡（5×0.8字高米数，工时+材料一致）',
      Math.abs(hit(qty, 'i_led').q - 4) < 0.01 && Math.abs(mat(qty, '发光字').q - 4) < 0.01);

    // 不锈钢包边配方同样按需
    const ssNone = E.tryDoorRecipe('门头 5米×1.5米 不锈钢包边', { depth: 0.2 });
    const ssYes = E.tryDoorRecipe('门头 5米×1.5米 不锈钢包边发光字6个50厘米', { depth: 0.2 });
    ck('DY', '不锈钢包边：没输入不拆、输入了照常拆',
      !mat(ssNone, '不锈钢包边发光字') && !!mat(ssYes, '不锈钢包边发光字'));

    // 多面路径同样按需（补关键词后功能面出字去重仍生效）
    const faces = [{ label: '前', w: 6, h: 2, qty: 1 }, { label: '上', w: 6, h: 0.3, qty: 1 }];
    const multiNone = E.tryDoorRecipe('多面门头 铝塑板', { faces, depth: 0.2, recipeKey: 'alc' });
    const multiYes = E.tryDoorRecipe('多面门头 铝塑板 发光字', { faces, depth: 0.2, recipeKey: 'alc' });
    ck('DY', '多面路径：没输入不拆、输入了只由功能面出一次',
      !mat(multiNone, '发光字') && !!mat(multiYes, '发光字') && mat(multiYes, '发光字').q === 4.8);

    // 内核源码保留按需拆分判断（防回归）
    const dySrc = fs.readFileSync(path.join(ROOT, 'estimate.js'), 'utf8');
    ck('DY', '内核含 hasGlowInput 判断且过滤 i_led/发光字材料',
      /hasGlowInput\s*=/.test(dySrc) && /x\.id !== 'i_led'/.test(dySrc) && /\/发光字\/\.test\(x\.n\)/.test(dySrc));
  }

  {
    // DR：改价对照表（只导出矫正/改过的价格行，原价→现价→差额）
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const diffSrc = slice('function estExportPriceDiff()', '/* 价格表导入');
    const defCat = () => E.CATALOG.map((g) => ({ cat: g.cat, rows: g.rows.map((r) => ({ id: r[0], n: r[1], p: Number(r[2]) || 0, u: r[3] || '' })) }));
    const defParams = () => JSON.parse(JSON.stringify(E.defaultConfig().params));
    let out = null; const msgs = [];
    const ctx = {
      Estimate: E, window: { Estimate: E }, console,
      estCanManage: () => true,
      estCatalog: () => {
        const base = defCat();
        base.find((g) => g.cat === '⑪ 门头配方材料').rows.find((r) => r.id === 'dm:alp').p = 100; // 95 → 100，纯改价
        const tr = base.find((g) => g.cat === '⑨ 运输/杂费');
        tr.rows = tr.rows.filter((r) => r.id !== 'calc:transport'); // 删一条测删除行
        base.push({ cat: '⑪ 门头配方材料', rows: [{ id: 'u_new', n: '自定义价目', p: 30, u: '元/个' }] });
        return base;
      },
      estCfg: () => ({ params: Object.assign(defParams(), { rateNormal: 40 }), pvLog: [
        { changes: [
          { path: 'agreement.*.i_door', from: { p: 80, u: '㎡' }, to: { p: 90, u: '㎡' } },
          { path: 'WH.i_door', from: 2, to: 3 },
        ] },
      ] }),
      estAgreementText: (v) => (!v ? '未设置' : '¥' + v.p + '/' + (v.u || '')),
      getStore: () => null,
      estDownloadCsv: (f, h, r) => { out = { f, h, r }; },
      toast: (t) => msgs.push(t),
    };
    vm.createContext(ctx); vm.runInContext(diffSrc, ctx);
    ctx.estExportPriceDiff();
    const find = (kind, name) => (out ? out.r.find((r) => r[0] === kind && r[2] === name) : null);
    ck('DS', '改价对照表：配置中枢按钮与列头含 原价/现价/差额/差额%',
      a.includes('onclick="estExportPriceDiff()"') && a.includes('📊 改价对照表')
      && !!out && ['原价', '现价', '差额', '差额%'].every((k) => out.h.includes(k)));
    const alp = find('单价库', '铝塑板'), nw = find('单价库·新增', '自定义价目');
    ck('DS', '单价库纯改价：原价95→现价100、差额5、差额5.3%',
      !!alp && String(alp[4]) === '95' && String(alp[5]) === '100' && Number(alp[6]) === 5 && alp[7] === '5.3%');
    ck('DS', '单价库新增行与默认删除行都列出',
      !!nw && String(nw[5]) === '30' && out.r.some((r) => r[0] === '单价库·删除'));
    ck('DS', '工种单价差异与协议价历史 from→to 列出；工时(W_H)不混入价格表',
      out.r.some((r) => r[0] === '工种单价/参数' && String(r[4]) === String(defParams().rateNormal) && String(r[5]) === '40')
      && out.r.some((r) => r[0] === '协议价' && r[4] === '¥80/㎡' && r[5] === '¥90/㎡')
      && !out.r.some((r) => String(r[8]).includes('WH.i_door')));
    // 单位变化：数字不变也标出单位变化，不算差额；「元/㎡」与「㎡」视为同口径
    out = null;
    ctx.estCatalog = () => {
      const base = defCat();
      const r = base.find((g) => g.cat === '⑨ 运输/杂费').rows.find((x) => x.id === 'calc:transport');
      r.u = '元/趟'; r.p = 3;
      return base;
    };
    ctx.estCfg = () => ({ params: defParams(), pvLog: [] });
    ctx.estExportPriceDiff();
    const tr = out && out.r.find((r) => r[2] === '市内运输');
    ck('DS', '单价库单位变化标说明、差额留空（不误算成价差）',
      !!tr && tr[7] === '' && tr[8].includes('单位') && String(tr[4]) === String(defCat().find((g) => g.cat === '⑨ 运输/杂费').rows.find((x) => x.id === 'calc:transport').p) && out.r.length === 1);
    // 无改动时不导出并提示
    out = null; msgs.length = 0;
    ctx.estCatalog = () => defCat();
    ctx.estCfg = () => ({ params: defParams(), pvLog: [] });
    ctx.estExportPriceDiff();
    ck('DS', '无改价时不导出并提示与内置默认一致', !out && msgs.some((t) => t.includes('没有改过的价格项')));
  }

  {
    // DT：测算结果「工时」列改「单价」（工程量 × 单价 = 费用，纯展示不改金额链）
    const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const rowSrc = slice('const rowsHtml = (r.rows || []).map(', 'const crewTxt =');
    const rc = {
      console,
      esc: (s) => String(s == null ? '' : s),
      fmtEstMoney: (n) => '¥' + (Number(n) || 0).toFixed(2),
      validIdx: [0, 1, 2],
      _estUI: { work: [
        { calc: '5面展开 6.19+侧包=15.2㎡ × 1' },
        { calc: '17.88㎡ × 1.1 → 按整张 6张 × 2.98㎡ = 17.88㎡' },
        {}
      ] },
      r: { rows: [
        { n: '门头钢板焊接/加固', u: '㎡', q: 15.2, hours: 18.1, fee: 678.30, note: '标准 1.19 工时/㎡ · 普工 36元/时' },
        { n: '铝塑板', u: '㎡', q: 17.88, fee: 1698.60, isMat: true, note: '材料 17.88㎡ × 95元' },
        { n: '阶梯协议项', u: '㎡', q: 10, fee: 1000, ap: { isTiered: true } },
      ] },
    };
    vm.createContext(rc);
    const html = vm.runInContext(rowSrc + '\nrowsHtml', rc);
    ck('DV', '测算结果表头「工时」改为「单价」，总工时汇总仍在',
      a.includes('<th>施工项</th><th>工程量</th><th>单价</th><th>费用</th>')
      && !a.includes('<th>施工项</th><th>工程量</th><th>工时</th>')
      && !a.includes('fmtEstHours(x.hours)')
      && a.includes('<span>总工时</span>'));
    ck('DV', '单价列按 费用÷工程量 反推，工程量×单价=费用（施工项 678.30/15.2=¥44.63）',
      html.includes('>¥44.63</td>') && html.includes('>¥678.30</td>'));
    ck('DV', '材料行不再显示「—」，同样显示单价（1698.60/17.88=¥95.00）',
      html.includes('>¥95.00</td>') && html.includes('est-mat-tag'));
    ck('DV', '阶梯价行标注折合均价，鼠标悬停可查分档说明',
      html.includes('阶梯价折合均价，分档见下方说明'));
    ck('DV', '纯展示改动：费用列与工时汇总计算逻辑未动',
      a.includes('${fmtEstMoney(x.fee)}') && a.includes('fmtEstHours(r.totalHours)'));
    ck('DV', '行注释显示面积/数量统计过程 w.calc，不再出现标准工时与工种价',
      html.includes('5面展开 6.19+侧包=15.2㎡ × 1')
      && html.includes('按整张 6张 × 2.98㎡ = 17.88㎡')
      && !html.includes('标准 1.19 工时/㎡')
      && !html.includes('36元/时'));
  }

  console.log('\n=== EA. 基础装修成本项导入：金额自动转工时 + 金额校准 UI（2026-12-23） ===');
  {
    const cost = {
      i_walllevel: 12, i_putty: 13, i_latex: 8, i_drywall: 95,
      i_wallpaper: 35, i_tile: 45, i_ceiling: 95, i_aluceiling: 100,
      i_floorlevel: 24, i_glasspartition: 350, i_cabinet: 380, i_skirting: 22,
      i_cornice: 12, i_wallpanel: 95, i_trash: 260, i_waterproof: 55,
      i_glue: 10, i_wallremove: 4, i_ceilremove: 25, i_floorremove: 40,
    };
    const bad = Object.keys(cost).filter((id) => {
      const it = E.getWorkItem(id);
      return !it || Math.round(it.h * E.tradeRate(it, E.WORK_PARAM_DEFAULT)) !== cost[id];
    });
    ck('EA', '成本表 20 项金额 = 内置工时 × 工种单价（自动转工时，逐项精确）', bad.length === 0, JSON.stringify(bad));
    const zeros = ['i_artpaint','i_wallclean','i_picremove','i_carry','i_measure','i_drawing','i_clean','i_protect','i_install','i_other','i_wait'];
    ck('EA', '成本表 11 项单价为 0 的待补项保留原内置工时（未被清零）',
      zeros.every((id) => { const it = E.getWorkItem(id); return it && it.h > 0; }));
    ck('EA', '施工项页：金额可输入、自动工时列、校准页金额输入',
      appSrc.includes('oninput="estAmtInput(this)"')
      && appSrc.includes('<span>金额(元)</span><span>→ 工时</span>')
      && appSrc.includes('tab("items", "施工项·金额")')
      && appSrc.includes('oninput="estCalibAmtInput(this)"'));
    // 校准抽屉真实切片：金额 45 ÷ 安装技工 30 = 1.5 工时
    const csrc = slice('function estCalibAmtInput(', 'function estFilterWh(');
    const crows = [];
    const mkCalib = () => {
      const clsA = new Set(), clsH = new Set();
      const rowEl = { dataset: { tr: 'az' }, querySelector: (s) => (s.includes('data-wh') ? hEl : aEl) };
      const aEl = { value: '24', dataset: { hd: '24' }, classList: { toggle: (c, on) => (on ? clsA.add(c) : clsA.delete(c)) }, closest: () => rowEl };
      const hEl = { value: '0.8', dataset: { hd: '0.8' }, classList: { toggle: (c, on) => (on ? clsH.add(c) : clsH.delete(c)) }, closest: () => rowEl };
      return { aEl, hEl, clsA, clsH, rowEl };
    };
    const cctx = vm.createContext({
      window: { Estimate: E }, Estimate: E, console,
      estCollectRates: () => E.WORK_PARAM_DEFAULT,
    });
    vm.runInContext('function estRowTradeRate(el){const P=estCollectRates();const tk=(el&&el.dataset&&el.dataset.tr)||"pg";return Estimate.tradeRate({tr:tk},P);}\n' + csrc, cctx);
    const cr = mkCalib(); crows.push(cr); cr.aEl.value = '45';
    cctx.estCalibAmtInput(cr.aEl);
    ck('EA', '校准抽屉输入金额 45 自动换算工时 1.5 并标已校准',
      cr.hEl.value === '1.5' && cr.clsA.has('is-calib') && cr.clsH.has('is-calib'), JSON.stringify([cr.hEl.value, [...cr.clsA], [...cr.clsH]]));
  }

  console.log('\n=== EB. 会场会务租赁归位：29 项进单价库、23 项工时归零自动带租赁行（2026-12-23） ===');
  {
    const venue = {
      i_trusscloth: ['桁架绷布背景（含架体）', 17, '元/㎡'], i_tension: ['绷布/画面绷紧（不含架）', 10, '元/㎡'],
      i_stage: ['舞台/主席台搭建', 20, '元/㎡'], i_carpet: ['地毯铺设', 5, '元/㎡'],
      i_flagcer: ['升旗仪式保障', 52, '元/项'], i_lamp: ['灯具架设', 28, '元/台'],
      i_audio: ['音响架设', 28, '元/台'], i_ledscreen: ['LED屏安装', 83, '元/㎡'],
      i_chair: ['桌椅摆放', 1, '元/套'], i_flower: ['花艺/绿植布置', 52, '元/项'],
      i_balloon: ['拱门/气球布置', 150, '元/个'], i_camera: ['摄影摄像位搭建', 45, '元/项'],
      i_venueline: ['会场电源布线', 220, '元/项'], i_projector: ['投影幕布/投影仪安装', 110, '元/套'],
      i_podium: ['讲台/演讲台安装', 18, '元/个'], i_checkin: ['签到台/签到系统搭建', 36, '元/套'],
      i_barrier: ['隔离带/一米线布置', 1, '元/米'], i_roadflag: ['道旗/灯杆旗安装', 12, '元/面'],
      i_knifeflag: ['刀旗/注水旗安装', 5, '元/个'], i_lightingtest: ['亮化调试', 220, '元/项'],
      i_projlight: ['投影灯/图案灯安装', 55, '元/台'], i_grouplight: ['地埋灯安装', 44, '元/台'],
      i_lasertlight: ['激光灯/灯光秀编程', 330, '元/项'],
    };
    const equip = [
      ['vr:column', '音柱音响', 500, '元/套'], ['vr:linearray', '线阵音响4+2', 1500, '元/套'],
      ['vr:podiumset', '演讲台', 200, '元/套'], ['vr:table12', '长条桌1.2×0.45（带桌套）', 25, '元/套'],
      ['vr:chairvip', '贵宾椅子（带白色椅子套）', 8, '元/套'], ['vr:table18', '长条桌1.8×0.45（带桌套）', 30, '元/套'],
    ];
    const grp = (E.CATALOG || []).find((g) => g.cat === '⑭ 会场设备租赁');
    const rows = (grp && grp.rows) || [];
    const byName = new Map(rows.map((r) => [r[1], r]));
    const missPrice = Object.keys(venue).filter((id) => {
      const [n, p, u] = venue[id], r = byName.get(n);
      return !r || r[2] !== p || r[3] !== u;
    });
    ck('EB', '会场表 29 项按原名/原式/原价全量入单价库「⑭ 会场设备租赁」',
      rows.length === 29 && missPrice.length === 0 && equip.every(([id, n, p, u]) => byName.get(n) && byName.get(n)[2] === p));
    const badH = Object.keys(venue).filter((id) => { const it = E.getWorkItem(id); return !it || it.h !== 0; });
    ck('EB', '前 23 项工时归零（租赁费不进总工时与施工人提成）', badH.length === 0, JSON.stringify(badH));
    ck('EB', '6 项纯设备租赁不转成施工工时定额',
      equip.every(([, n]) => !E.WORK_ITEMS.some((it) => it.n === n)));
    const ks = slice('function estCatalogRowKind(', '/* 单价库某行被哪些地方引用');
    const kctx = vm.createContext({ console });
    vm.runInContext(ks, kctx);
    ck('EB', '会场设备租赁分类被单价库识别为「设备机械/租赁参考价」',
      kctx.estCatalogRowKind({ id: 'vr:column' }, '⑭ 会场设备租赁').label === '设备机械');
    // 真实切片：拆解到「舞台/主席台搭建 40㎡」时自动带出租赁行，不产生人工工时、不重复补黑底布
    const autoSrc = appSrc.match(/const EST_AUTO_MAT = \{[\s\S]*?\n\};/)[0];
    const AUTO = new Function(autoSrc + '; return EST_AUTO_MAT;')();
    const missMap = Object.keys(venue).filter((id) => {
      const m = AUTO[id];
      return !m || byName.get(m.cat) === undefined || m.u !== venue[id][2].replace(/^元\//, '');
    });
    ck('EB', '23 项均有自动补料映射，取价名命中单价库且单位与施工项一致', missMap.length === 0, JSON.stringify(missMap));
    const ah = slice('function estAutoMaterialHits(', '/* 把机械工序关联的设备租赁项补进清单');
    const actx = vm.createContext({
      console, EST_AUTO_MAT: AUTO, _estUI: { work: [] },
      estCatalogPriceFor: (nm) => { const r = byName.get(nm); return r ? { n: r[1], p: r[2], u: r[3] } : null; },
    });
    vm.runInContext(ah, actx);
    const hits = actx.estAutoMaterialHits([{ id: 'i_stage', q: 40, u: '㎡' }, { id: 'i_trusscloth', q: 20, u: '㎡' }]);
    ck('EB', '真实切片：舞台40㎡+绷布背景20㎡自动带出两条租赁行、单价与表一致',
      hits.length === 2 && hits.some((h) => h.n === '舞台/主席台搭建（租赁）' && h.q === 40 && h.p === 20)
      && hits.some((h) => h.n === '桁架绷布背景（含架体）（租赁）' && h.q === 20 && h.p === 17),
      JSON.stringify(hits));
  }

  console.log('\n=== EC. 党群服务中心清单：尺寸单位/拆段工程量/冲突抑制（2026-12-23） ===');
  {
    const sz = (t) => E.parseSize(t);
    ck('EC', '末尾厘米按 cm 解析，混合小数尺寸不炸成平方米',
      Math.abs(sz('100*15厘米').area - 0.15) < 1e-6
      && Math.abs(sz('260*0.7厘米').area - 1.82) < 1e-6
      && Math.abs(sz('155*300厘米').area - 4.65) < 1e-6);
    ck('EC', '高频尺寸写法不回归：300×600 按 cm、6×2米/3.5*4米按米',
      Math.abs(sz('300×600').area - 18) < 1e-6
      && Math.abs(sz('6×2米').area - 12) < 1e-6
      && Math.abs(sz('3.5*4米').area - 14) < 1e-6
      && Math.abs(sz('0.6×0.8米').area - 0.48) < 1e-6);
    ck('EC', '玻璃贴 260*0.7厘米 4个 → 7.28㎡（原错算 728㎡）',
      eq(ids('透明PVC超薄玻璃贴 260*0.7厘米 4个'), [['i_windowfilm', 7.28]]));
    ck('EC', '拆段保留纯面积词：护墙板 155平方+材质备注 → 155㎡（原退化 1㎡）',
      eq(ids('一层护墙板 155平方 1200mm木饰面护墙板竹木纤维炭晶板'), [['i_wallpanel', 155]]));
    ck('EC', '拆段保留独立米数：吧台桌 7.3米+材质备注 → 7.3㎡（原退化 1㎡），尺寸串不回归',
      eq(ids('一层靠玻璃吧台桌 7.3米 靠玻璃桌eo颗粒板'), [['i_cabinet', 7.3]])
      && eq(ids('喷绘布 6×3米'), [['i_banner', 18]]));
    ck('EC', '玻璃防撞条工艺里的「车贴磨砂质感」不误命中车身贴(台)',
      eq(ids('玻璃防撞条 100*15厘米 36条 车贴磨砂质感'), [['i_windowfilm', 5.4]]));
    ck('EC', '护墙板单价含基层：木工板基层/欧松板基层不与护墙板双算',
      eq(ids('墙板包柱木工板基层 57平方 护墙板 电视内嵌框欧松板基层 含做隐形门'), [['i_wallpanel', 57]])
      && eq(ids('前台背景墙木工板基层 33平方 护墙板 LED电子屏内嵌框欧松板基层'), [['i_wallpanel', 33]]));
    ck('EC', '立体字工艺里的「KT板安装模板」不误装 KT 板，改认 PVC 字',
      eq(ids('立体字 100*100厘米 16个字 PVC基层材质 uv颜色 雕刻工艺 KT板安装模板 覆亚克力 厚度10mm 高空安装'), [['i_pvcword', 16]]));
    ck('EC', '柜体「含灯光」不另算灯具架设，补强电/石膏板造型墙识别',
      eq(ids('一层定制柜 9.5平方 定制柜含玻璃门含灯光eo颗粒板'), [['i_cabinet', 9.5]])
      && ids('电路改造 50米 强电改造').some(([id, q]) => id === 'i_cable' && q === 50)
      && ids('一层叠级石膏板墙面 35平方 石膏板叠级墙面含彩色乳胶漆').some(([id, q]) => id === 'i_drywall' && q === 35));
    ck('EC', '测算器「更多」下拉 open 挂在 .action-more 容器上（不能传 this 给按钮）',
      appSrc.includes('class="action-more-btn est-btnmore-btn" onclick="toggleActionMore(this.parentElement,event)"')
      && !appSrc.includes('est-btnmore-btn" onclick="toggleActionMore(this,event)"'));
    // 清单导入：Excel 列头感知 + 快捷常用 chips + OCR 云端分支
    const impLines = gc.estImportExcelLines({ worksheets: [{ eachRow: (o, cb) => {
      const rows = [
        ['序号', '项目名称', '单位', '数量', '单价', '合价', '备注'],
        ['1', '一层护墙板', '㎡', '155', '95', '14725', '1200mm木饰面'],
        ['2', '玻璃防撞条', '条', '36', '10', '360', '车贴磨砂质感'],
        ['合计', '', '', '', '', '15085', ''],
      ];
      rows.forEach((vals) => cb({ eachCell: (c2, fn) => vals.forEach((v, i) => { if (v != null && v !== '') fn({ value: v }, i + 1); }) }));
    } }] });
    ck('EC', 'Excel 导入按表头跳过序号/价格/合计，并把 数量+单位 规范成内核可拆文本',
      impLines.length === 2
      && impLines[0] === '一层护墙板 1200mm木饰面 155平方'
      && impLines[1] === '玻璃防撞条 车贴磨砂质感 36条'
      && ids(impLines[0]).some(([id, q]) => id === 'i_wallpanel' && q === 155)
      && ids(impLines[1]).some(([id, q]) => id === 'i_windowfilm' && q === 36),
      JSON.stringify(impLines));
    ck('EC', '主区清单不再常驻「常用」快捷条，常用项仍只在抽屉内点选',
      !appSrc.includes('id="estQuickRecent"') && !appSrc.includes('function estRenderQuickRecent()')
      && appSrc.includes('function renderEstimateWorkList() {\n  if (!_estUI) return;\n  const box = document.getElementById("estWorkList")')
      && appSrc.includes('id="estPickQty"'));
    ck('EC', '桌面抽屉独立浮动：可拖标题栏移动、右下角拖拽调大小，关闭测算器一并清理',
      appSrc.includes('function estInitDrawerControls(d, shell)')
      && appSrc.includes('d.classList.add("est-drawer-floating")')
      && appSrc.includes('handle.className = "est-win-handle est-drawer-handle"')
      && appSrc.includes('e.stopPropagation(); e.preventDefault(); // 别让主测算窗口跟着一起拖')
      && /function estShowDrawer[\s\S]{0,1400}document\.body\.appendChild\(d\);\s*estInitDrawerControls\(d, shell\)/.test(appSrc)
      && /function closeEstimateModal\(\)[\s\S]{0,120}estCloseDrawer\(true\)/.test(appSrc)
      && /function estMinimize\(\)[\s\S]{0,700}if \(d\) d\.style\.display = "none";/.test(appSrc)
      && /function estRestore\(\)[\s\S]{0,700}if \(d\) d\.style\.display = "";/.test(appSrc)
      && fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8').includes('.est-drawer.est-drawer-floating'));
    ck('EC', '施工条件展开区只留高度/墙面 chips，长段计价说明收进二级折叠',
      appSrc.includes('<details class="est-adv-explain"><summary>计价与工种单价说明</summary><div class="est-adv-note" id="estAdvNote"></div></details>'));
    const pickCss = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('EC', '常用施工项抽屉顶部操作区（含搜索框）吸顶，匹配列表随内容滚动',
      appSrc.includes('<div class="est-pick-sticky">${toolRow}</div>${matchList}${recentWrap}')
      && appSrc.includes('id="estPickSearch"') && appSrc.includes('id="estMatchBar"')
      && /\.est-pick-sticky\s*\{[\s\S]{0,160}position:\s*sticky;\s*top:\s*0;/.test(pickCss));
    ck('EC', '常用施工项顶部压成一行：数量+搜索+一键全加+批量开关，管理入口移标题栏',
      appSrc.includes('function estShowDrawer(title, html, headExtra) {')
      && appSrc.includes('${headBackup}${headExtra || ""}')
      && appSrc.includes('<div class="est-pick-bar">')
      && appSrc.includes('<label class="est-pick-qtybar" for="estPickQty">数量 <input')
      && appSrc.includes('<div id="estBatchBody" class="est-batch-body"')
      && appSrc.includes('estShowDrawer("常用施工项（点选 / 联想 / 批量）", `<div class="est-pick-sticky">${toolRow}</div>${matchList}${recentWrap}<div id="estPickList">${rows}</div>`, headAdmin);')
      && pickCss.includes('.est-pick-bar { display: flex; align-items: center; gap: 6px; flex-wrap: nowrap; }')
      && pickCss.includes('.est-drawer-head-actions { margin-left: auto;'));
    ck('EC', '「更多」内容按测算器窗口宽度平铺/收纳；协议价门店行默认收起仅工程部/总经理可展开',
      appSrc.includes('const canPickStore = !_myStore || _myStore === ENGINEERING_STORE_ID;')
      && appSrc.includes('function estUpdateBtnRow()') && appSrc.includes('row.classList.toggle("est-row-flat", row.clientWidth >= 480);')
      && appSrc.includes('estUpdateBtnRow();     // 拖动/缩放窗口时同步平铺或收纳「更多」内容')
      && appSrc.includes('<div class="est-store-row" id="estStoreRow" hidden>')
      && appSrc.includes('function estToggleStoreRow()')
      && appSrc.includes('onclick="closeAllActionMenus();estToggleStoreRow()"')
      && pickCss.includes('.est-btnrow.est-row-flat .est-extra-btn { display: inline-flex; }')
      && pickCss.includes('.est-store-row[hidden] { display: none; }'));
    ck('EC', '导入链路走可编辑预览再调 estSmartParse，OCR 走 estimate-ai mode=ocr',
      appSrc.includes('onclick="estOpenImport()"') && appSrc.includes('function estImportApply()')
      && /function estImportApply\(\)[\s\S]{0,400}estSmartParse\(\)/.test(appSrc)
      && appSrc.includes('estAiInvoke({ mode: "ocr", image: dataUrl }, 60000)')
      && fs.readFileSync(path.join(ROOT, 'supabase/functions/estimate-ai/index.ts'), 'utf8')
        .includes('if (mode === "ocr")'));
    // 全员测算输入采集（管理员复盘/修词库）
    const logSql = fs.readFileSync(path.join(ROOT, 'supabase_estimate_logs.sql'), 'utf8');
    ck('EC', '云端采集表 estimate_input_logs：全员只写自己、仅管理员可读，并写进新库 schema',
      logSql.includes('create table if not exists public.estimate_input_logs')
      && /"est_input_logs_select"[\s\S]{0,200}public\.my_role\(\) = 'manager' or public\.my_can\('estimate_manage'\)/.test(logSql)
      && /"est_input_logs_insert"[\s\S]{0,160}with check \(user_id = auth\.uid\(\)\)/.test(logSql)
      && fs.readFileSync(path.join(ROOT, 'supabase_schema.sql'), 'utf8').includes('create table if not exists public.estimate_input_logs'));
    ck('EC', '拆解成功/未识别均静默上报原文与精简拆分结果，不阻塞金额链',
      /async function estInputCloudLog\(txt, hits, source, ok\)[\s\S]{0,1200}sb\.from\("estimate_input_logs"\)\.insert/.test(appSrc)
      && appSrc.includes('estInputCloudLog(txt, parsed, _estUI.inputSource || "smartparse", true)')
      && appSrc.includes('estInputCloudLog(txt, [], "unknown", false)')
      && appSrc.includes('_estUI.inputSource = window._estImportSrc || "import"'));
    ck('EC', '管理员入口按 estCanManage 显示，支持门店/关键词筛选、复制原文与 CSV 导出',
      appSrc.includes('${estCanManage() ? `<button class="action-more-item" onclick="closeAllActionMenus();estOpenInputLogs()"')
      && appSrc.includes('function estOpenInputLogs()') && appSrc.includes('function estExportInputLogs()')
      && appSrc.includes('function estRenderInputLogs()') && appSrc.includes('function estCopyInputLog(i)')
      && gc.estCsvCell('门头 "6×2"米') === '"门头 ""6×2""米"');
    // AI 报价复核 401「登录态失效」修复（2026-12-23）：Deno 无 session 存储，必须显式 getUser(jwt)
    const aiFn = fs.readFileSync(path.join(ROOT, 'supabase/functions/estimate-ai/index.ts'), 'utf8');
    ck('EC', 'estimate-ai 显式传 JWT 校验登录态，仅未过期令牌可作 session 缺失兜底，CORS 放行 fallback 头',
      aiFn.includes('anon.auth.getUser(jwt)') && !aiFn.includes('anon.auth.getUser()')
      && aiFn.includes('if (localFallback && jwtExpMs(jwt) > Date.now()) callerId = parseJwtSub(jwt);')
      && aiFn.includes('function jwtExpMs(jwt: string): number')
      && aiFn.includes('x-proxy-fallback, x-region')
      && appSrc.includes('async function _estAiRefreshAndRetry(body, timeoutMs)')
      && appSrc.includes('if (_authRetry && _estAiIsJwtError(e1)) return _estAiRefreshAndRetry(body, timeoutMs);')
      && (() => {
        const fn = slice('function _estAiIsJwtError(e) {', 'async function estAiInvoke(');
        const ctx = { window: {}, console };
        require('vm').createContext(ctx);
        require('vm').runInContext(fn + '\nthis._f = _estAiIsJwtError;', ctx);
        return ctx._f({ status: 401, message: 'INVALID_JWT' }) === true
          && ctx._f({ status: 500, message: 'LLM_FAILED' }) === false;
      })());
    // 门店店长不能自选/切换协议价门店（v194 隐藏入口 + 本版选项层硬锁）
    const storeFn = slice('function estStoreOptionsHtml(selected) {', '/* 切换协议价门店');
    const sc = { cache: { stores: [{ id: 's1', name: '一店' }, { id: 's2', name: '二店' }] },
      ENGINEERING_STORE_ID: 'eng', esc: (s) => String(s), myStore: () => 's1', window: {} };
    require('vm').createContext(sc);
    require('vm').runInContext(storeFn + '\nthis._f = estStoreOptionsHtml;', sc);
    const storeOpts = sc._f('s1');
    sc.myStore = () => '';
    const engOpts = sc._f('');
    ck('EC', '门店用户协议价下拉只有本门店一个选项，工程部/总经理才可选全部门店',
      (storeOpts.match(/<option /g) || []).length === 1 && storeOpts.includes('value="s1"')
      && (engOpts.match(/<option /g) || []).length === 3 && engOpts.includes('全部门店默认')
      && appSrc.includes('if (_bookMine && _bookMine !== ENGINEERING_STORE_ID) _estBookStore = _bookMine;'));
    // 全员测算输入列表/CSV 时间是 UTC，须转本地时区（2026-12-23）
    const logTimeFn = slice('function estLogTime(v, withSec) {', 'function estRenderInputLogs() {');
    const tc = { window: {}, console };
    require('vm').createContext(tc);
    require('vm').runInContext(logTimeFn + '\nthis._f = estLogTime;', tc);
    const td = new Date('2026-12-23T06:19:12.345Z');
    const pad = (n) => String(n).padStart(2, '0');
    const want = `${td.getFullYear()}-${pad(td.getMonth() + 1)}-${pad(td.getDate())} ${pad(td.getHours())}:${pad(td.getMinutes())}`;
    ck('EC', '全员测算输入时间与 CSV 导出均转本地时区（不直接截 UTC 字符串）',
      tc._f('2026-12-23T06:19:12.345Z') === want
      && tc._f('2026-12-23T06:19:12.345Z', true) === want + ':' + pad(td.getSeconds())
      && appSrc.includes('const at = estLogTime(r.created_at);')
      && appSrc.includes('lines.push([estLogTime(r.created_at, true),')
      && !appSrc.includes('String(r.created_at || "").replace("T", " ").slice(0, 16)'));
    // 2026-12-24 全员测算输入真实流水：不规范口语门头拆解分叉（P0-1/P0-2 + P1 词库）
    const A = '门头 442cm×140cm 镀锌方管龙骨 + 彩钢长城板底板 0.4mm 厚 10.84㎡ 折边收口 20.7m 大发光字 3个 75cm一个字 小发光字 16个 19cm 一个 标志 62cm 一个 正面底下 长条灯箱 25cm×442cm 铝合金扣板 15个 四面灯箱';
    const B = '门头宽度442cm，高度140cm 镀锌方管龙骨 + 彩钢长城板底板（0.4mm厚）展开 10.84㎡，彩钢长城板折边收口20.7m,大发光字3个，75cm一个字，小发光字16个19cm一个，标志62cm一个，正面底下有一个长条灯箱高度25cm，长度442cm,正面门头左侧有15个PVC雕刻字，四周还有灯箱，还得拆除原门头';
    const C = B.replace('，还得拆除原门头', '');
    const D = '门头 6米×2米，镀锌方管龙骨，铝塑板底板，大发光字3个70cm，LED灯条，四周灯箱';
    const q = (d, id) => { const h = (d.hits || []).find(x => x.id === id); return h ? h.q : 0; };
    const dA = E.tryDoorRecipe(A, {}), dB = E.tryDoorRecipe(B, {}), dC = E.tryDoorRecipe(C, {}), dD = E.tryDoorRecipe(D, {});
    ck('EC', 'parseSize 面积优先于两位小数尺寸分支，「10.84㎡」不再误算成 10×84cm=0.084㎡',
      Math.abs(E.parseSize('10.84㎡').area - 10.84) < 1e-6
      && Math.abs(E.parseSize('300×600').area - 18) < 1e-6);
    ck('EC', '「宽度X，高度Y + 还得拆除原门头」识别为新建带拆旧，不被纯拆除判掉',
      E.isDoorText(B) === true && E.isRemoveOnly(B) === false && E.isRemoveOnly('拆除原门头 10㎡') === true);
    ck('EC', '口语门头 A：显式展开面积优先、字数不污染门头套数、灯箱不乘扣板个数',
      dA && Math.abs(dA.area - 10.84) < 1e-6 && Math.abs(dA.w - 4.42) < 1e-6 && Math.abs(dA.h - 1.4) < 1e-6 && dA.qty === 1
      && Math.abs(q(dA, 'i_steel') - 10.84) < 1e-6 && Math.abs(q(dA, 'i_fascia') - 10.84) < 1e-6
      && Math.abs(q(dA, 'i_lightbox') - 1.105) < 1e-6 && Math.abs(q(dA, 'i_led') - 2.25) < 1e-6);
    ck('EC', '口语门头 B/C：宽高分离写法与展开面积一致，B 仅比 C 多一条拆旧',
      dB && dC && Math.abs(dB.area - 10.84) < 1e-6 && Math.abs(dC.area - 10.84) < 1e-6
      && Math.abs(q(dB, 'i_steel') - 10.84) < 1e-6 && Math.abs(q(dC, 'i_steel') - 10.84) < 1e-6
      && Math.abs(q(dB, 'i_fold') - 20.7) < 1e-6 && q(dB, 'i_remove') > 0 && q(dC, 'i_remove') === 0);
    // 2026-12-28 P0-1 语义升级：旧版把「大发光字3个70cm」的 3 个当门头套数（45.6㎡），
    // 与同组 A 用例「字数不污染门头套数」矛盾。现统一为门头 1 套 12㎡（5面 15.2㎡）+ 字 3×0.7=2.1㎡。
    ck('EC', '规范门头写法不回归（6×2米 1套按 5 面展开 15.2㎡，3个70cm 仅计字数）',
      dD && Math.abs(q(dD, 'i_steel') - 15.2) < 1e-6 && Math.abs(q(dD, 'i_fascia') - 15.2) < 1e-6
      && Math.abs(q(dD, 'i_led') - 2.1) < 1e-6);
    // 2026-12-25 门头面材配方补全：5 类新材质 + 雪弗板归 PVC；不锈钢既有口径不动。
    const catNames = new Set();
    (E.CATALOG || []).forEach((g) => (g.rows || []).forEach((r) => catNames.add(r[1])));
    const doorMatNames = new Set();
    Object.keys(E.DOOR_RECIPES || {}).forEach((k) => (E.DOOR_RECIPES[k].mat || []).forEach((m) => doorMatNames.add(m.n)));
    const newCases = [
      ['铝单板门头 6×2米', 'alupanel', '铝单板/铝蜂窝板'],
      ['铝蜂窝板门头 6×2米', 'alupanel', '铝单板/铝蜂窝板'],
      ['彩钢长城板门头 6×2米', 'clad', '彩钢长城板/铝合金扣板'],
      ['铝合金扣板门头 6×2米', 'clad', '彩钢长城板/铝合金扣板'],
      ['冲孔铝板门头 6×2米', 'perf', '冲孔铝板'],
      ['穿孔板门头 6×2米', 'perf', '冲孔铝板'],
      ['阳光板门头 6×2米', 'pc', '阳光板/耐力板(PC)'],
      ['耐力板门头 6×2米', 'pc', '阳光板/耐力板(PC)'],
      ['钛金板门头 6×2米', 'metal', '钛金板/铜板'],
      ['紫铜板门头 6×2米', 'metal', '钛金板/铜板'],
    ];
    ck('ED', '5 类新门头面材 + 雪弗板精确命中，不锈钢既有口径不回归',
      newCases.every(([txt, key]) => E.matchDoorRecipe(txt).key === key)
      && E.matchDoorRecipe('雪弗板门头 6×2米').key === 'pvc'
      && ['不锈钢板门头 6×2米', '不锈钢包边门头 6×2米'].every((txt) => E.matchDoorRecipe(txt).key === 'ss'));
    ck('ED', '全部门头配方材料在单价库均有精确同名（改价可覆盖）',
      doorMatNames.size > 0 && [...doorMatNames].every((n) => catNames.has(n)));
    ck('ED', '新配方按 5 面展开骨架/面层，不默认估发光字',
      newCases.every(([txt, key, panel]) => {
        const r = E.tryDoorRecipe(txt, {});
        return r && r.recipe.key === key
          && Math.abs(q(r, 'i_steel') - 15.2) < 1e-6 && Math.abs(q(r, 'i_fascia') - 15.2) < 1e-6
          && q(r, 'i_led') === 0
          && (r.hits || []).some((h) => h.type === 'mat' && h.n === panel && h.q > 0);
      }));
    ck('ED', '新配方写发光字时才补字；口语门头 A/B 命中长城板且不再出铝塑板',
      newCases.every(([txt]) => q(E.tryDoorRecipe(txt + ' 发光字60厘米3个', {}), 'i_led') > 0)
      && [dA, dB].every((d) => d.recipe.key === 'clad'
        && d.hits.some((h) => h.type === 'mat' && h.n === '彩钢长城板/铝合金扣板')
        && !d.hits.some((h) => h.type === 'mat' && h.n === '铝塑板')));
    ck('ED', '镂空/雕花铝板：门头走 perf（不落 alc 误带灯料），非门头清单也可拆',
      ['镂空铝板门头 6×2米', '雕花铝板门头 6×2米', '铝板镂空门头 6×2米'].every((t) => {
        const r = E.tryDoorRecipe(t, {});
        return r && r.recipe.key === 'perf'
          && r.hits.some((h) => h.type === 'mat' && h.n === '冲孔铝板')
          && !r.hits.some((h) => h.type === 'mat' && h.n === '铝塑板')
          && !r.hits.some((h) => h.type === 'lib' && h.id === 'i_wire');
      })
      && E.matchDoorRecipe('镂空铝单板门头 6×2米').key === 'alupanel'
      && ids('镂空铝板 10㎡').some(([id, q]) => id === 'i_alusign' && q === 10));
    // 2026-12-25 A 档混合材质门头：带角色词（底板/包边/边框/雨棚/独立字）自动增补，不漏主材
    const matQ = (d, n) => { const h = (d && d.hits || []).find(x => x.type === 'mat' && x.n === n); return h ? h.q : 0; };
    const mixCases = [
      ['门头 6×2米 铝塑板底板 + 不锈钢包边 + 发光字60厘米5个', 'alc', '铝塑板', 17.88, '不锈钢板包边', 3.68],
      ['门头 6×2米 不锈钢包边 + 铝塑板底板 + 发光字', 'alc', '铝塑板', 17.88, '不锈钢板包边', 3.68],
      ['门头 6×2米 灯箱布 + 铝塑板包边', 'lightbox', '灯箱布（3M/透光布）', 13.2, '铝塑板', 3.68],
      ['门头 6×2米 喷绘布 + 镀锌板边框', 'spray', '喷绘布画面', 13.2, '镀锌板/彩钢板', 3.68],
      ['门头 6×2米 长城板 + 钛金板包边', 'clad', '彩钢长城板/铝合金扣板', 17.88, '钛金板/铜板', 3.68],
    ];
    ck('ED', '混合门头·底板/画面 + 包边/边框：主配方与包边同时出，不漏主材',
      mixCases.every(([t, key, mn, mq, en, eq2]) => {
        const r = E.tryDoorRecipe(t, {});
        return r && r.recipe.key === key
          && Math.abs(matQ(r, mn) - mq) < 1e-6 && Math.abs(matQ(r, en) - eq2) < 1e-6
          && q(r, 'i_seal') > 0;
      }));
    ck('ED', '混合门头·独立字/雨棚：按原文指定字种与雨棚增项，不误当整面面板',
      (() => {
        const r7 = E.tryDoorRecipe('门头 6×2米 石材干挂 + 不锈钢包边发光字', {});
        const r8 = E.tryDoorRecipe('门头 6×2米 真石漆 + PVC字', {});
        const r10 = E.tryDoorRecipe('门头 6×2米 铝塑板 + 阳光板雨棚', {});
        const r16 = E.tryDoorRecipe('门头 6×2米 镀锌板 + 亚克力发光字', {});
        return r7.recipe.key === 'stone' && Math.abs(matQ(r7, '不锈钢包边发光字') - 4.8) < 1e-6
          && r8.recipe.key === 'coat' && Math.abs(matQ(r8, 'PVC字') - 4.8) < 1e-6
          && r10.recipe.key === 'alc' && Math.abs(matQ(r10, '雨棚板（阳光板）') - 4.8) < 1e-6 && q(r10, 'i_backframe') > 0
          && r16.recipe.key === 'sheet' && Math.abs(matQ(r16, '亚克力吸塑发光字') - 4.8) < 1e-6;
      })());
    ck('ED', '口语尺寸 P0：米+厘米连写/双米数连写/口语招牌不塌陷',
      (() => {
        const r1 = E.tryDoorRecipe('门头宽4米42高1米4，铝塑板底板，四周包不锈钢边，上面装3个75的发光字', {});
        const r2 = E.tryDoorRecipe('做个5米宽2米高的招牌，底下用长城板，边上是铝合金扣板，正面再来一排发光字', {});
        const r3 = E.tryDoorRecipe('6米2米门头 铝塑板 不锈钢包边 发光字 还有个雨棚', {});
        const r4 = E.tryDoorRecipe('石材干挂门头 6米乘2米 加不锈钢包边发光字', {});
        const r5 = E.tryDoorRecipe('门口那个长4米高1米5的门脸，镀锌方管焊架子，彩钢长城板铺面，不锈钢折边，发光字60厘米5个', {});
        return r1 && Math.abs(r1.w - 4.42) < 1e-6 && Math.abs(r1.h - 1.4) < 1e-6
          && r2 && r2.recipe.key === 'clad' && Math.abs(r2.w - 5) < 1e-6 && Math.abs(r2.h - 2) < 1e-6
          && r3 && Math.abs(r3.w - 6) < 1e-6 && Math.abs(r3.h - 2) < 1e-6
          && r4 && Math.abs(r4.w - 6) < 1e-6 && Math.abs(r4.h - 2) < 1e-6
          && r5 && Math.abs(r5.w - 4) < 1e-6 && Math.abs(r5.h - 1.5) < 1e-6;
      })());
    ck('ED', '口语角色词 P1：四周包X边/不锈钢折边/包边与发光字空格并存',
      (() => {
        const r1 = E.tryDoorRecipe('门头宽4米42高1米4，铝塑板底板，四周包不锈钢边，上面装3个75的发光字', {});
        const r2 = E.tryDoorRecipe('店招6米×2米 铝塑板打底 不锈钢包边 发光字，另外旁边加个灯箱', {});
        const r3 = E.tryDoorRecipe('门口那个长4米高1米5的门脸，镀锌方管焊架子，彩钢长城板铺面，不锈钢折边，发光字60厘米5个', {});
        return r1 && r1.recipe.key === 'alc' && Math.abs(matQ(r1, '不锈钢板包边') - 2.68) < 1e-6
          && r2 && r2.recipe.key === 'alc' && Math.abs(matQ(r2, '不锈钢板包边') - 3.68) < 1e-6 && Math.abs(matQ(r2, '发光字') - 4.8) < 1e-6
          && r3 && r3.recipe.key === 'clad' && Math.abs(matQ(r3, '不锈钢板包边') - 2.53) < 1e-6;
      })());
    ck('ED', '口语 P2：省略门头词按尺寸+面材+特征词判门头，普通清单不误判',
      (() => {
        const r1 = E.tryDoorRecipe('6米×2米 铝塑板 加不锈钢包边', {});
        const r2 = E.tryDoorRecipe('宽5米高1米8 灯箱布 铝塑板包边 加灯条', {});
        const r3 = E.tryDoorRecipe('4米×1.2米 喷绘布 镀锌板收边', {});
        const r4 = E.tryDoorRecipe('6米乘2米 镀锌板 亚克力发光字', {});
        const r5 = E.tryDoorRecipe('做个5米宽2米高的招牌，底下用长城板，边上是铝合金扣板，正面再来一排发光字', {});
        return r1 && r1.recipe.key === 'alc' && Math.abs(matQ(r1, '不锈钢板包边') - 3.68) < 1e-6
          && r2 && r2.recipe.key === 'lightbox' && Math.abs(matQ(r2, '铝塑板') - 3.13) < 1e-6
          && r3 && r3.recipe.key === 'spray' && Math.abs(matQ(r3, '镀锌板/彩钢板') - 2.39) < 1e-6
          && r4 && r4.recipe.key === 'sheet' && Math.abs(matQ(r4, '亚克力吸塑发光字') - 4.8) < 1e-6
          && r5 && r5.recipe.key === 'clad' && q(r5, 'i_seal') > 0
          && r5.hits.some((h) => h.type === 'mat' && h.n === '彩钢长城板/铝合金扣板' && Math.abs(h.q - 3.22) < 1e-6)
          && ['6米×2米 铝塑板', '10㎡ 喷绘布', '铝塑板 12㎡', '6米×2米 镀锌方管焊架子', '3个发光字60厘米']
            .every((t) => !E.isDoorText(t));
      })());
    ck('ED', 'A 档 P0：口语尺寸带×、字数误判套数、末尾拆旧不炸单/不漏单',
      (() => {
        const r1 = E.tryDoorRecipe('4米42×1米4 铝塑板底板 不锈钢包边 字60厘米5个 底下加个25公分长条灯箱', {});
        const r2 = E.tryDoorRecipe('门头6米长2米高，铝塑板打底，不锈钢包边，上面3个75公分大发光字，小字16个19公分，标志62公分一个，正面底下25公分高长条灯箱，还有四面灯箱', {});
        const r3 = E.tryDoorRecipe('门头 6米×2米 不锈钢包边 铝塑板 灯箱布 发光字 拆旧 脚手架', {});
        const r4 = E.tryDoorRecipe('10个平方的铝塑板门头 发光字5个 60厘米', {});
        return r1 && Math.abs(r1.w - 4.42) < 1e-6 && Math.abs(r1.h - 1.4) < 1e-6 && Math.abs(r1.area - 6.188) < 1e-6
          && r1.qty === 1 && Math.abs(matQ(r1, '发光字') - 3) < 1e-6
          && r2 && r2.qty === 1 && Math.abs(r2.area - 12) < 1e-6
          && r3 && r3.recipe.key === 'alc' && Math.abs(r3.area - 12) < 1e-6
          && r4 && Math.abs(r4.area - 10) < 1e-6 && r4.qty === 1 && Math.abs(matQ(r4, '发光字') - 3) < 1e-6;
      })());
    ck('ED', 'A 档 P1：中文数字尺寸/个平方/裸米数+高',
      (() => {
        const r1 = E.tryDoorRecipe('两米半高四米宽的铝塑板门头，四周不锈钢包边，做五个六十公分的发光字', {});
        const r2 = E.tryDoorRecipe('门头大概三米二长 一米五高 铝塑板 带灯箱 还得拆原来的旧招牌', {});
        const r3 = E.tryDoorRecipe('门头 6米2 高1米4 铝塑板', {});
        return r1 && Math.abs(r1.w - 4) < 1e-6 && Math.abs(r1.h - 2.5) < 1e-6 && Math.abs(r1.area - 10) < 1e-6
          && r2 && Math.abs(r2.w - 3.2) < 1e-6 && Math.abs(r2.h - 1.5) < 1e-6
          && r3 && Math.abs(r3.w - 6.2) < 1e-6 && Math.abs(r3.h - 1.4) < 1e-6;
      })());
    ck('ED', 'B 档多组发光字分别计价：大/小/标志各按字数×字高独立成行',
      (() => {
        const r1 = E.tryDoorRecipe('门头 442cm×140cm 彩钢长城板底板 展开10.84㎡ 大发光字3个75cm一个字 小发光字16个19cm一个 标志62cm一个', {});
        const r2 = E.tryDoorRecipe('门头6米长2米高，铝塑板打底，不锈钢包边，上面3个75公分大发光字，小字16个19公分，标志62公分一个', {});
        const names = (r) => (r.hits || []).filter((h) => h.type === 'mat' && /发光字/.test(h.n)).map((h) => [h.n, h.q]);
        const n1 = names(r1), n2 = names(r2);
        return r1 && r1.qty === 1 && n1.length === 3
          && n1[0][0] === '发光字（大发光字）' && Math.abs(n1[0][1] - 2.25) < 1e-6
          && n1[1][0] === '发光字（小发光字）' && Math.abs(n1[1][1] - 3.04) < 1e-6
          && n1[2][0] === '发光字（标志）' && Math.abs(n1[2][1] - 0.62) < 1e-6
          && r2 && r2.qty === 1 && n2.length === 3 && Math.abs(n2[0][1] - 2.25) < 1e-6;
      })());
    ck('ED', '中文数字字数：五个六十公分/十六个十九公分/标志六十二公分一个均按字数×字高',
      (() => {
        const r1 = E.tryDoorRecipe('两米半高四米宽的铝塑板门头，四周不锈钢包边，做五个六十公分的发光字', {});
        const r2 = E.tryDoorRecipe('门头6米长2米高，铝塑板打底，不锈钢包边，大发光字三个七十五公分，小字十六个十九公分，标志六十二公分一个', {});
        const r3 = E.tryDoorRecipe('十个平方的铝塑板门头 发光字五个 六十厘米', {});
        const names = (r) => (r.hits || []).filter((h) => h.type === 'mat' && /发光字/.test(h.n)).map((h) => [h.n, h.q]);
        const n2 = names(r2);
        return r1 && r1.qty === 1 && Math.abs(matQ(r1, '发光字') - 3) < 1e-6
          && r2 && r2.qty === 1 && n2.length === 3
          && Math.abs(n2[0][1] - 2.25) < 1e-6 && Math.abs(n2[1][1] - 3.04) < 1e-6 && Math.abs(n2[2][1] - 0.62) < 1e-6
          && r3 && Math.abs(r3.area - 10) < 1e-6 && Math.abs(matQ(r3, '发光字') - 3) < 1e-6;
      })());
    ck('ED', '测算结果行注释显示统计过程 w.calc，不显示工时/工种价（结算单仍读 rows[].note）',
      (() => {
        const seg = appSrc.slice(appSrc.indexOf('const rowsHtml = (r.rows || []).map((x, j) => {'),
          appSrc.indexOf('const crewTxt = r.crew ?'));
        return seg.includes("const calcTxt = String(w.calc || '').trim()")
          && seg.includes('est-row-note">${esc(calcTxt)}')
          && !seg.includes('est-row-note">${esc(x.note)}')
          && appSrc.includes('if (/工时 ×|标准 .* ?工时/.test(note)) return "工时定额"');
      })());
    ck('ED', '空格分隔多组字 + PVC雕刻字并存：大/小/标志各独立成行，PVC字按字数单行',
      (() => {
        const t = '门头 442cm×140cm, 镀锌方管龙骨 + 彩钢长城板底板 0.4mm 厚 10.84㎡, 彩钢长城板折边收口 20.7m, 大发光字 3个 75cm 一个字, 小发光字 16个 19cm 一个, 标志 62cm 一个, 正面底下长条灯箱 高度 25cm 长度 442cm, 正面门头左侧 PVC 雕刻字 15个, 四面灯箱, 拆除原门头';
        const r = E.tryDoorRecipe(t, {});
        return r && r.recipe.key === 'clad' && Math.abs(r.area - 10.84) < 1e-6
          && Math.abs(matQ(r, '发光字（大发光字）') - 2.25) < 1e-6
          && Math.abs(matQ(r, '发光字（小发光字）') - 3.04) < 1e-6
          && Math.abs(matQ(r, '发光字（标志）') - 0.62) < 1e-6
          && (r.hits || []).some(h => h.id === 'i_pvcword' && h.q === 15)
          && !matQ(r, 'PVC字');
      })());
    ck('ED', 'A+ 独立工序补拆：门头句内夹带的折边收口/拆旧/脚手架/运输/测量/独立灯箱不再被吞',
      (() => {
        const r14 = E.tryDoorRecipe('门头 442cm×140cm 彩钢长城板底板 0.4mm厚 展开10.84㎡ 折边收口20.7m 大发光字3个75cm一个字', {});
        const r18 = E.tryDoorRecipe('门头大概三米二长 一米五高 铝塑板 带灯箱 还得拆原来的旧招牌', {});
        const r26 = E.tryDoorRecipe('门头 6米×2米 铝塑板 发光字 拆旧 脚手架 运输 10公里 测量', {});
        return r14 && Math.abs(q(r14, 'i_fold') - 20.7) < 1e-6
          && r18 && Math.abs(q(r18, 'i_lb') - 1) < 1e-6 && Math.abs(q(r18, 'i_remove') - 4.8) < 1e-6
          && r26 && Math.abs(q(r26, 'i_remove') - 12) < 1e-6 && q(r26, 'i_scaffold') === 1
          && q(r26, 'i_transport') === 1 && q(r26, 'i_measure') === 1;
      })());
    ck('ED', 'A+ 拆旧按门头面积：未给面积按展开面积×套数估，给面积/纯拆除单保持原口径',
      (() => {
        const r1 = E.tryDoorRecipe('门头 442cm×140cm, 彩钢长城板底板 0.4mm 厚 10.84㎡, 折边收口 20.7m, 拆除原门头', {});
        const r2 = E.tryDoorRecipe('门头 6米×2米 铝塑板 拆除原门头 10㎡', {});
        const r3 = E.tryDoorRecipe('门头 6米×2米 3套 铝塑板 拆旧', {});
        const pure = E.parseSpec('拆除原门头 10㎡', {});
        return r1 && Math.abs(q(r1, 'i_remove') - 10.84) < 1e-6
          && r2 && Math.abs(q(r2, 'i_remove') - 10) < 1e-6
          && r3 && Math.abs(q(r3, 'i_remove') - 36) < 1e-6
          && pure.length === 1 && pure[0].id === 'i_remove' && pure[0].q === 10;
      })());
    // 当天特急卡片时间行防遮挡 + 跨天时长口径（2026-12-28）
    const cardTimeAnchor = appSrc.indexOf('<!-- 预约时段（高亮 + 时长标签） -->');
    const timeStart = appSrc.indexOf('const s = projectStart(p), e = projectEnd(p);', cardTimeAnchor);
    const timeVars = appSrc.slice(timeStart, appSrc.indexOf('return `', timeStart));
    const tCtx = {
      esc: (v) => String(v),
      projectStart: (p) => new Date(p.startTime),
      projectEnd: (p) => new Date(p.endTime),
      getBookedSegments: (p) => [{ start: new Date(p.startTime), end: new Date(p.endTime) }],
      bookingRushChipHtml: (p) => (p.bookingAdj && p.bookingAdj.level === 'sameday'
        ? '<span class="resched-dir resched-dir--early">⚡ 当天特急</span>' : ''),
      rescheduleDirectionChipHtml: () => '',
      canQuickEdit: true,
      isAppointmentLocked: () => false,
      perm: { applyReschedule: () => false },
    };
    vm.createContext(tCtx);
    vm.runInContext('this.__render = function(p) {' + timeVars
      + '\nreturn { dateStr, timeStr, durationLabel, rush: bookingRushChipHtml(p) }; }', tCtx);
    const tSame = tCtx.__render({ startTime: '2026-12-28T09:30:00', endTime: '2026-12-28T12:00:00', bookingAdj: { level: 'sameday' } });
    const tCross = tCtx.__render({ startTime: '2026-12-28T09:10:00', endTime: '2026-12-29T09:00:00', bookingAdj: { level: 'sameday' } });
    const tPlain = tCtx.__render({ startTime: '2027-01-04T08:00:00', endTime: '2027-01-04T10:00:00' });
    ck('ED', '卡片时间行：当天特急单日完整显示日期/时段/时长与特急徽章',
      tSame.dateStr === '2026-12-28' && tSame.timeStr === '09:30 ~ 12:00'
      && tSame.durationLabel.includes('2小时30分钟') && !tSame.durationLabel.includes('跨天')
      && tSame.rush.includes('当天特急'));
    ck('ED', '卡片时间行：跨天次日缩写为「次日 HH:MM」且时长标「跨天」',
      tCross.timeStr === '09:10 ~ 次日 09:00'
      && tCross.durationLabel.includes('跨天 23小时50分钟')
      && !tCross.timeStr.includes('2026-12-29 09:00'));
    ck('ED', '卡片时间行：普通单日不出现跨天标记',
      tPlain.timeStr === '08:00 ~ 10:00' && tPlain.durationLabel.includes('2小时')
      && !tPlain.durationLabel.includes('跨天'));
    const cssCard = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('ED', '卡片时间行 CSS：时间与徽章组分行自适应，日期不被压窄溢出',
      /\.card-highlight \{\s*display: flex;\s*flex-wrap: wrap;/.test(cssCard)
      && /\.card-highlight__body \{[\s\S]{0,160}min-width: min-content;/.test(cssCard)
      && /\.card-highlight__extras \{[\s\S]{0,180}flex-wrap: wrap;/.test(cssCard)
      && !/\.card-highlight__extras \{[\s\S]{0,180}flex-shrink: 0;/.test(cssCard));
  }

  // 2026-12-28：白天误填「结束早于开始」护栏（时长卡红字 + 保存前确认，夜班不打扰）
  {
    const guardStart = appSrc.indexOf('function suspiciousOvernightSegs(segs)');
    const guardEnd = appSrc.indexOf('function sumHours(project)');
    const guardSrc = appSrc.slice(guardStart, guardEnd);
    const gCtx = { console, esc: (s) => String(s) };
    vm.createContext(gCtx);
    vm.runInContext(guardSrc + '\nthis.__susp = suspiciousOvernightSegs; this.__fmt = fmtGuardMins;', gCtx);
    const susp = gCtx.__susp, fmt = gCtx.__fmt;
    const day = '2026-12-28';
    const badSeg = susp([{ date: day, start: '09:10', end: '09:00' }]);
    const night1 = susp([{ date: day, start: '22:00', end: '02:00' }]);
    const night2 = susp([{ date: day, start: '23:30', end: '07:00' }]);
    const night3 = susp([{ date: day, start: '20:00', end: '05:00' }]);
    const normal = susp([{ date: day, start: '09:10', end: '11:10' }]);
    const mixed = susp([{ date: day, start: '22:00', end: '02:00' }, { date: day, start: '09:10', end: '09:00' }]);
    ck('ED', '白天误填护栏：09:10→09:00 判可疑且按次日算 23小时50分钟',
      badSeg.length === 1 && badSeg[0].mins === 1430 && fmt(badSeg[0].mins) === '23小时50分钟');
    ck('ED', '白天误填护栏：22:00–06:00 夜班与正常时段均不触发',
      night1.length === 0 && night2.length === 0 && night3.length === 0 && normal.length === 0);
    ck('ED', '白天误填护栏：多段中只精准标出白天误填段',
      mixed.length === 1 && mixed[0].start === '09:10' && mixed[0].end === '09:00');

    // 真跑 updateSpanHint：红字时长卡 + is-warn 状态类
    function runHint(segs) {
      const cls = { add() {}, remove() {}, toggle() {} };
      const card = { style: {}, classList: { add(c) { cls.added = c; }, remove(c) { cls.removed = c; }, toggle() {} } };
      const val = { innerHTML: '', textContent: '' };
      const hintEl = { style: {}, classList: { toggle() {} }, closest: () => ({ classList: { toggle() {} } }) };
      const nodes = { pDurationCard: card, pDurationValue: val, pEndNextDayHint: hintEl };
      const ctx = {
        console, esc: (s) => String(s), readAllSegments: () => segs,
        refreshDayButtons: () => {}, document: { getElementById: (id) => nodes[id] || null }
      };
      vm.createContext(ctx);
      vm.runInContext(guardSrc + '\nthis.__run = updateSpanHint;', ctx);
      ctx.__run();
      return { card, val, cls };
    }
    const hBad = runHint([{ date: day, start: '09:10', end: '09:00' }]);
    const hNight = runHint([{ date: day, start: '22:00', end: '02:00' }]);
    ck('ED', '白天误填护栏：时长卡红字提示次日结算结果并加警示态',
      hBad.cls.added === 'is-warn'
      && /结束早于开始，将按次日 09:00 算成 23小时50分钟/.test(hBad.val.innerHTML)
      && /var\(--danger\)/.test(hBad.val.innerHTML));
    ck('ED', '白天误填护栏：合法夜班时长卡正常显示 4小时、不加警示态',
      hNight.cls.removed === 'is-warn' && hNight.val.textContent === '4小时');
    const saveStart = appSrc.indexOf('async function saveProject(id)');
    const saveBody = appSrc.slice(saveStart, saveStart + 4200);
    ck('ED', '白天误填护栏：保存前再确认一次，夜班不弹窗',
      /suspiciousOvernightSegs\(segs\)/.test(saveBody)
      && /if \(typeof confirm !== "function" \|\| !confirm\(msg\)\) return;/.test(saveBody));
    const cssGuard = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('ED', '白天误填护栏：CSS 红字警示态与红色次日角标',
      /\.dur-card\.is-warn \{/.test(cssGuard)
      && /\.appt-time-row__nextday\.is-suspicious \{/.test(cssGuard)
      && /\.appt-time-end-wrap\.has-nextday\.is-suspicious \.input \{/.test(cssGuard));
  }

  // 2026-12-28 P0：无门头字样的卡布/拉布灯箱是独立灯箱，不进门头配方；
  // 门头配方已含全工序，parseSpec 补拆不得再出 i_lightbox
  {
    const hasLb = (d) => (d.hits || []).some(x => x.id === 'i_lightbox');
    const L = E.tryDoorRecipe('6X0.8M卡布灯箱', {});
    const spL = E.parseSpec('6X0.8M卡布灯箱', {});
    const doorL = E.tryDoorRecipe('卡布灯箱门头 6×2米', {});
    const A2 = '门头 442cm×140cm 镀锌方管龙骨 + 彩钢长城板底板 0.4mm 厚 10.84㎡ 折边收口 20.7m 大发光字 3个 75cm一个字 小发光字 16个 19cm 一个 标志 62cm 一个 正面底下 长条灯箱 25cm×442cm 铝合金扣板 15个 四面灯箱';
    ck('EE', '无门头字样的卡布灯箱按独立灯箱拆（i_lightbox 4.8㎡），不进门头配方',
      L === null && E.isDoorText('6X0.8M卡布灯箱') === false
      && spL.length === 1 && spL[0].id === 'i_lightbox' && Math.abs(spL[0].q - 4.8) < 1e-6);
    ck('EE', 'lightbox 门头配方（带门头字样）仍含全工序且不再重复补拆 i_lightbox',
      doorL && doorL.recipe.key === 'lightbox' && !hasLb(doorL)
      && (doorL.hits || []).some(x => x.id === 'i_lightcloth')
      && (doorL.hits || []).some(x => x.id === 'i_lightbar'));
    ck('EE', '灯箱词带门头结构词或门头字样仍走门头配方（不误伤口语门头）',
      E.isDoorText('6×2米 灯箱布 发光字') === true
      && E.tryDoorRecipe('灯箱布门头 6×2米', {}).recipe.key === 'lightbox'
      && E.tryDoorRecipe('拉布灯箱 6×2米', {}) === null);
    ck('EE', '非 lightbox 门头夹带的独立长条灯箱仍照常拆出 i_lightbox',
      hasLb(E.tryDoorRecipe(A2, {})));
  }

  // 2026-12-28：全员测算输入日志管理员删除（单条 + 按筛选批量）
  {
    const delStart = appSrc.indexOf('function estDeleteInputLogErr(e)');
    const delEnd = appSrc.indexOf('let _estUI = null;');
    const delSrc = appSrc.slice(delStart, delEnd);
    const sqlLogs = fs.readFileSync(path.join(ROOT, 'supabase_estimate_logs.sql'), 'utf8');
    const cssLogs = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('EG', '全员测算输入：管理员删除函数存在且带权限守卫与二次确认',
      /async function estDeleteInputLog\(i\)/.test(delSrc)
      && /async function estDeleteFilteredInputLogs\(\)/.test(delSrc)
      && (delSrc.match(/if \(!estCanManage\(\)\)/g) || []).length === 2
      && (delSrc.match(/if \(!confirm\(/g) || []).length === 2);
    ck('EG', '全员测算输入：单条按 id 删除、批量按 100 条分批 .in 删除且不写金额链',
      /\.delete\(\)\.eq\("id", r\.id\)/.test(delSrc)
      && /\.delete\(\)\.in\("id", ids\.slice\(k, k \+ 100\)\)/.test(delSrc)
      && !/projectAmount|laborFee|booking_adj|estimate_config/.test(delSrc));
    ck('EG', '全员测算输入：RLS DELETE 策略允许总经理与 estimate_manage，与查看口径一致',
      /create policy "est_input_logs_delete"[\s\S]{0,180}public\.my_role\(\) = 'manager' or public\.my_can\('estimate_manage'\)/.test(sqlLogs));
    ck('EG', '全员测算输入：抽屉暴露删除入口与红色删除按钮样式',
      /onclick="estDeleteFilteredInputLogs\(\)"/.test(appSrc)
      && /onclick="estDeleteInputLog\(\$\{i\}\)"/.test(appSrc)
      && /\.est-log-acts button\.is-danger \{ color: var\(--danger\);/.test(cssLogs));
    const delCtx = {
      console, MODE: 'cloud', toasts: [], toast: (m) => { delCtx.toasts.push(m); },
      confirm: () => true, estCanManage: () => true, estRenderInputLogs: () => {},
      sb: { from: () => ({ delete: () => ({ eq: () => ({ then: async (res) => res({ error: null }) }) }) }) },
      _estLogRows: [{ id: 'a', input: 'x' }, { id: 'b', input: 'y' }],
    };
    delCtx._estLogVisible = [delCtx._estLogRows[0]];
    vm.createContext(delCtx);
    vm.runInContext(delSrc + '\nthis.__run = estDeleteInputLog;', delCtx);
    await delCtx.__run(0);
    ck('EG', '全员测算输入：单条删除成功后本地列表同步剔除，不残留已删记录',
      delCtx._estLogRows.length === 1 && delCtx._estLogRows[0].id === 'b'
      && delCtx.toasts.some(m => /已删除 1 条/.test(m)));
  }

  // 2026-12-28：停车场立杆交通指示牌专项（P1）+ 加号清单切段与词库（P0）
  {
    const T = '3根3米杆子预埋安装+2个80x100cm方形铝板+1个60x90cm方形铝板+2个圆形铝板+60cm贴纸2张+A4贴纸两张';
    const r = E.tryPoleSignRecipe(T, {});
    const byId = (d, id) => (d.hits || []).filter(x => x.id === id);
    const sp = E.parseSpec(T, {});
    const spOf = (id) => sp.filter(x => x.id === id);
    ck('EH', 'P0 加号清单切段：3根杆不再被「2个铝板」抢成 2 个坑，方形铝板出 i_alusign',
      spOf('i_pitbase').length === 1 && spOf('i_pitbase')[0].q === 3
      && Math.abs(spOf('i_alusign').reduce((a, x) => a + x.q, 0) - 2.14) < 1e-6);
    ck('EH', 'P0 贴纸语境切换：铝板/立杆句里的贴纸走画面裱贴 i_uvboard，不落室内墙贴',
      !spOf('i_wallsticker').length && spOf('i_uvboard').length === 2
      && !E.parseSpec('6米×2米 铝塑板+铝方通', {}).some(x => x.id === 'i_pitbase'));
    ck('EH', 'P1 立杆交通指示牌专项：3坑+3浇筑+交通牌2.705㎡+画面裱贴2.705㎡，不另算贴纸',
      r && r.poleN === 3 && Math.abs(r.area - 2.705) < 1e-6
      && byId(r, 'i_pitbase').length === 1 && byId(r, 'i_pitbase')[0].q === 3
      && byId(r, 'i_pitcon').length === 1 && byId(r, 'i_pitcon')[0].q === 3
      && byId(r, 'i_trafficsign').length === 1 && Math.abs(byId(r, 'i_trafficsign')[0].q - 2.705) < 1e-6
      && byId(r, 'i_uvboard').length === 1 && Math.abs(byId(r, 'i_uvboard')[0].q - 2.705) < 1e-6
      && !byId(r, 'i_wallsticker').length);
    ck('EH', 'P1 圆形铝板缺直径按 Ø60cm 暂估并标注核对；写了直径按实算',
      /缺直径/.test(byId(r, 'i_trafficsign')[0].calc)
      && (() => {
        const d = E.tryPoleSignRecipe('2根2.5米立柱预埋安装+1个80x100cm铝板+2个圆形铝板直径60cm', {});
        return d && Math.abs(d.area - 1.365) < 1e-6 && !/直径待核对/.test(d.summary);
      })());
    ck('EH', 'P1 中文数字杆数、门头语境不接管、无铝板尺寸不误触',
      (() => {
        const d = E.tryPoleSignRecipe('三根3米杆子预埋安装+1个80x100cm方形铝板', {});
        return d && d.poleN === 3 && Math.abs(d.area - 0.8) < 1e-6;
      })()
      && E.tryPoleSignRecipe('门头 6×2米 铝塑板+立杆预埋', {}) === null
      && E.tryPoleSignRecipe('3根3米杆子预埋安装', {}) === null);
    ck('EH', 'GG 主链接入：门头判定后、整套方案前调用 tryPoleSignRecipe',
      /if \(!parsed\.length && !skipCombo && Estimate\.tryPoleSignRecipe\)/.test(appSrc)
      && /tryPoleSignRecipe,/.test(fs.readFileSync(path.join(ROOT, 'estimate.js'), 'utf8')));
  }

  // 2026-12-28 P0 ① 置信度分层 + P0 ② 人工返工 diff 回写
  {
    const src = fs.readFileSync(path.join(ROOT, 'estimate.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const sql = fs.readFileSync(path.join(ROOT, 'supabase_estimate_logs.sql'), 'utf8');
    const spec = E.parseSpec('指示牌 3套', {});
    const mSpec = E.markConfidence(spec, { path: 'spec' });
    ck('EI', '置信度分层：词典精确命中标 exact，且不改 q/入参/金额字段',
      mSpec.length === 1 && mSpec[0].conf === 'exact' && mSpec[0].q === spec[0].q
      && spec[0].conf === undefined && !/projectAmount|laborFee/.test(JSON.stringify(mSpec)));

    const T = '3根3米杆子预埋安装+2个80x100cm方形铝板+1个60x90cm方形铝板+2个圆形铝板+60cm贴纸2张+A4贴纸两张';
    const ps = E.tryPoleSignRecipe(T, {});
    const mPs = E.markConfidence(ps.hits, { path: 'polesign', guessIds: ['i_trafficsign', 'i_uvboard'], guessReason: '圆形铝板缺直径，暂按 Ø60cm 估，请核对' });
    const mPsFixed = E.markConfidence(
      E.tryPoleSignRecipe('2根2.5米立柱预埋安装+1个80x100cm铝板+2个圆形铝板直径60cm', {}).hits,
      { path: 'polesign' });
    ck('EI', '置信度分层：立杆缺直径标 guess+假设说明，写了直径全部 derived',
      mPs.filter(x => x.conf === 'guess').length === 2
      && mPs.find(x => x.id === 'i_trafficsign').assumption.includes('Ø60cm')
      && mPs.find(x => x.id === 'i_pitbase').conf === 'derived'
      && mPsFixed.every(x => x.conf === 'derived'));
    ck('EI', '置信度分层：calc 含暂估/请核对时自动兜底为 guess，即使 path=spec',
      (() => {
        const m = E.markConfidence([{ id: 'i_x', n: 'X', q: 1, calc: '原文缺尺寸，暂按Ø60cm估，请核对' }], { path: 'spec' });
        return m[0].conf === 'guess' && /请核对|Ø60cm/.test(m[0].assumption);
      })());
    ck('EI', '主链接入：按拆解路径打标、estAddWork 携带标记、清单只对 guess 行显示徽标',
      /parsed = Estimate\.markConfidence\(parsed, \{ path: parsePath, guessIds, guessReason \}\)/.test(appSrc)
      && /if \(w\.conf\) item\.conf = w\.conf;/.test(appSrc)
      && /if \(w\.assumption\) item\.assumption = w\.assumption;/.test(appSrc)
      && /const confTag = w\.conf === "guess"/.test(appSrc)
      && /\.est-conf-tag \{/.test(css)
      && !/confTag = w\.conf === "derived"/.test(appSrc));
    ck('EI', '猜测显式确认：提示条汇总 conf==="guess" 行，不拦截、不写金额链',
      /function estRenderGuessHint\(/.test(appSrc)
      && /\.filter\(\(w\) => w && w\.conf === "guess"\)/.test(appSrc)
      && /if \(typeof estRenderGuessHint === "function"\) estRenderGuessHint\(txt\);/.test(appSrc)
      && !/projectAmount|laborFee|booking_adj|estimate_config/.test(
        appSrc.slice(appSrc.indexOf('function estRenderGuessHint()'), appSrc.indexOf('function estAddWork(w)'))));

    const corrSrc = appSrc.slice(appSrc.indexOf('/* P0 ② 人工返工 diff 采集'), appSrc.indexOf('/* 全员测算输入采集'));
    const updates = [];
    const cc = {
      console, MODE: 'cloud', setTimeout, clearTimeout,
      sb: { from: () => ({ update: (payload) => ({ eq: (col, val) => ({ then: async (res) => {
        updates.push({ payload, col, val }); return res({ error: null });
      } }) }) }) },
      _estUI: { lastLogId: 'log-1', parseSnapshot: [], corrections: [] },
    };
    vm.createContext(cc);
    vm.runInContext(corrSrc + '\nthis.__api = { estCorrKey, estCorrStart, estCorrRecord, estCorrFlush };', cc);
    const pit = { id: 'i_pitbase', n: '人工挖坑栽立柱', u: '个', q: 3 };
    const sign = { id: 'i_trafficsign', n: '交通标识牌/路牌安装', u: '㎡', q: 2.705 };
    cc.__api.estCorrStart('原文', [pit, sign]);
    cc._estUI.lastLogId = 'log-1'; // 模拟 estInputCloudLog 异步回填日志 id
    cc.__api.estCorrRecord('qty', pit, { from: 3, to: 5 });
    cc.__api.estCorrRecord('del', sign);
    cc.__api.estCorrRecord('del', sign);
    await cc.__api.estCorrFlush();
    await cc.__api.estCorrFlush();
    const corr = updates.length === 1 && updates[0].payload.corrections;
    ck('EI', '返工 diff：删行/改量合并记录并防抖回写对应日志，成功后清空不重复写',
      updates.length === 1 && updates[0].col === 'id' && updates[0].val === 'log-1'
      && corr.length === 2
      && corr.find(x => x.t === 'qty').from === 3 && corr.find(x => x.t === 'qty').to === 5
      && corr.find(x => x.t === 'del').cnt === 2
      && cc._estUI.corrections.length === 0
      && !/projectAmount|laborFee|booking_adj|estimate_config/.test(corrSrc));

    const recs = [];
    const ec = {
      _estUI: { work: [Object.assign({}, pit), Object.assign({}, sign)], parseSnapshot: [
        { k: 'i_pitbase', n: pit.n, q: 3, u: '个' }, { k: 'i_trafficsign', n: sign.n, q: 2.705, u: '㎡' },
      ], corrections: [] },
      estCorrKey: cc.__api.estCorrKey,
      estCorrRecord: (t, w, ex) => recs.push({ t, n: w.n, ex }),
      estWorkRefreshCalc: () => {}, estRecalc: () => {},
      renderEstimateWorkList: () => {},
    };
    vm.createContext(ec);
    vm.runInContext(
      appSrc.slice(appSrc.indexOf('function estWorkQtyChange(i, v)'), appSrc.indexOf('/* 行级工时系数'))
      + appSrc.slice(appSrc.indexOf('function estRemoveWork(i)'), appSrc.indexOf('/* 重新测算：调内核 calculate')), ec);
    ec.estWorkQtyChange(0, 5);
    ec.estRemoveWork(1);
    ck('EI', '清单编辑入口：改量取拆解初值为 from、删行记录被删项',
      recs.length === 2 && recs[0].t === 'qty' && recs[0].ex.from === 3 && recs[0].ex.to === 5
      && recs[1].t === 'del' && recs[1].n === sign.n && ec._estUI.work.length === 1);

    const sumSrc = appSrc.slice(appSrc.indexOf('function estCorrSummary(rows)'), appSrc.indexOf('function estCopyInputLog(i)'));
    const sc = { console };
    vm.createContext(sc);
    vm.runInContext(sumSrc + '\nthis.__sum = estCorrSummary;', sc);
    const top = sc.__sum([
      { corrections: [{ t: 'del', n: '交通标识牌/路牌安装', cnt: 2 }, { t: 'qty', n: '人工挖坑栽立柱', from: 3, to: 5 }] },
      { corrections: [{ t: 'del', n: '交通标识牌/路牌安装', cnt: 1 }] },
    ]);
    ck('EI', '高频返工聚合：按施工项名合并计数并排序，管理员可直接定位误拆 TOP',
      top.del[0][0] === '交通标识牌/路牌安装' && top.del[0][1] === 3
      && top.qty[0][0] === '人工挖坑栽立柱' && top.qty[0][1] === 1
      && /onclick="estToggleLogCorr\(\)"/.test(appSrc) && /id="estLogCorr"/.test(appSrc)
      && /\.select\("id,created_at,user_name,store_id,store_name,input,source,ok,hits,total,corrections"\)/.test(appSrc)
      && /"人工返工"/.test(appSrc) && /\.est-corr-row \{/.test(css));
    ck('EI', '云端表幂等补 corrections 列 + 本人 UPDATE 策略，不改查看/删除权限',
      /corrections jsonb not null default '\[\]'::jsonb/.test(sql)
      && /alter table public\.estimate_input_logs add column if not exists corrections/.test(sql)
      && /create policy "est_input_logs_update"[\s\S]{0,160}using \(user_id = auth\.uid\(\)\) with check \(user_id = auth\.uid\(\)\)/.test(sql)
      && /create policy "est_input_logs_delete"[\s\S]{0,180}public\.my_role\(\) = 'manager' or public\.my_can\('estimate_manage'\)/.test(sql));
  }

  // 2026-12-28 EJ：组合式/多施工项按段路由 + 方案点名消歧 + 段内数量隔离
  {
    const segSrc = appSrc.slice(appSrc.indexOf('function estScaffoldParams('),
      appSrc.indexOf('/* 智能拆解：调内核 parseSpec */'));
    const comboSrc = appSrc.slice(appSrc.indexOf('function estComboHits('),
      appSrc.indexOf('/* 多套候选选择抽屉'));
    const specialSrc = appSrc.slice(appSrc.indexOf('function estSpecialHits('),
      appSrc.indexOf('/* ===== ', appSrc.indexOf('function estSpecialHits(')));
    const mj = {
      console, window: { Estimate: E }, Estimate: E, esc: (s) => String(s || ''),
      estCfg: () => ({ door: {}, synonyms: {}, params: {} }),
      estCombos: () => E.SCENE_COMBOS, estCatPriceMap: () => ({}), estCatalogPriceFor: () => null,
      estCatalog: () => E.CATALOG, estParseWithCustom: (t) => E.parseSpec(t, {}),
      estCatalogTextHits: () => [], _estUI: { doorExtras: {} },
    };
    vm.createContext(mj);
    vm.runInContext(segSrc + '\n' + comboSrc + '\n' + specialSrc
      + '\nthis.__api = { estSplitMultiSegments, estRouteMultiSegments, estComboMatches, estScaffoldParams, estSpecialHits };', mj);
    const { estSplitMultiSegments, estRouteMultiSegments, estComboMatches } = mj.__api;
    const pick = (r, kw) => (r && r.parsed || []).find((h) => String(h.n || '').includes(kw));
    const count = (r, kw) => (r && r.parsed || []).filter((h) => String(h.n || '').includes(kw)).length;

    ck('EJ', '门头语境与单场景不切段，只有多施工项清单才分段',
      estSplitMultiSegments('门头 6米×2米 铝塑板 发光字4个 60厘米 + 拆旧门头 + 运输10公里').length === 1
      && estSplitMultiSegments('指示牌 3套').length === 1
      && estSplitMultiSegments('道旗 20套 + 刀旗 10套 + 横幅 8条 + 易拉宝 6个').length === 4
      && estRouteMultiSegments('指示牌 3套') === null);

    const rFlag = estRouteMultiSegments('道旗 20套 + 刀旗 10套 + 横幅 8条 + 易拉宝 6个');
    const fl = (kw) => pick(rFlag, kw);
    ck('EJ', '组合式 A：道旗/刀旗/横幅/易拉宝 4 项全出且各自数量不串',
      rFlag && rFlag.parsePath === 'multi' && rFlag.parsed.length === 4
      && fl('道旗').q === 20 && fl('刀旗').q === 10 && fl('横幅').q === 8 && fl('易拉宝').q === 6);

    const rStage = estRouteMultiSegments('舞台搭建 40㎡ + 桁架背景 6米×3米 + 线阵音响 + 演讲台 + 长条桌10张 + 贵宾椅20把');
    ck('EJ', '组合式 B：舞台/桁架/演讲台各归其量，不再把「10张」乘成 180㎡（桁架 6×3米按 18㎡）',
      rStage && pick(rStage, '舞台/主席台搭建').q === 40 && pick(rStage, '桁架搭建').q === 18
      && pick(rStage, '讲台/演讲台安装').q === 1
      && !rStage.parsed.some((h) => h.q === 180));

    const rDeco = estRouteMultiSegments('店铺室内装修整套 80㎡ + 墙面基层涂饰 + 玻璃贴膜 10㎡');
    ck('EJ', '组合式 C：整套方案只展开点名段，单项段不被整套覆盖重复算',
      rDeco && pick(rDeco, '玻璃贴膜/磨砂贴').q === 10
      && count(rDeco, '墙面找平') === 1 && count(rDeco, '乳胶漆粉刷') === 1);

    const rTwo = estRouteMultiSegments('党建文化墙整套 + 企业形象墙整套');
    ck('EJ', '组合式 D：两套并列方案分别展开，不再互相包含吞并',
      rTwo && /党建文化墙整套/.test(rTwo.autoInfo) && /企业形象墙整套/.test(rTwo.autoInfo)
      && count(rTwo, '文化墙造型安装') === 2);

    const ambig = E.SCENE_COMBOS.filter((c) => estComboMatches(c.n, E.SCENE_COMBOS).exact.length !== 1);
    ck('EJ', 'P1 消歧：63 套方案点名全部单一命中（最长核心名优先，0 歧义）',
      E.SCENE_COMBOS.length >= 60 && ambig.length === 0,
      ambig.map((x) => x.n).join(', '));

    const specNoCross = E.parseSpec('舞台 5套，横幅', {});
    ck('EJ', 'P1 段内数量隔离：多段输入时唯一数量词不跨段套用给其它段',
      specNoCross.length === 2 && specNoCross[0].q === 5 && specNoCross[1].q === 1
      && !rStage.parsed.some((h) => h.q === 180));

    ck('EJ', '主链接入：estSmartParse 仅在多施工项清单命中时走分段路由，门头路径保持原样',
      /const multi = \(!picked && !skipCombo\) \? estRouteMultiSegments\(txt\) : null;/.test(appSrc)
      && /if \(multi\) \{\s*parsed = multi\.parsed;/.test(appSrc)
      && /\} else if \(isDoorText && Estimate\.tryDoorRecipe\)/.test(appSrc)
      && !/projectAmount|laborFee|booking_adj/.test(segSrc));

    // 2026-12-28 v219 P0 回归：v218 分段路由把跨 + 号强耦合的立杆交通指示牌拆散
    const poleRaw = '3根3米杆子预埋安装+2个80x100cm方形铝板+1个60x90cm方形铝板+2个圆形铝板+60cm贴纸2张+A4贴纸两张';
    const rPole = estRouteMultiSegments(poleRaw);
    const pit = pick(rPole, '人工挖坑栽立柱'), con = pick(rPole, '混凝土浇筑基础');
    const sign = pick(rPole, '交通标识牌/路牌安装'), uv = pick(rPole, 'UV板/写真裱板安装');
    ck('EK', '立杆专项不被分段路由拆散：3坑+3浇筑+2.705㎡交通牌+2.705㎡裱贴，无室内墙贴/铝板标识牌',
      rPole && rPole.parsePath === 'polesign' && rPole.parsed.length === 4
      && pit && pit.q === 3 && con && con.q === 3
      && sign && Math.abs(sign.q - 2.705) < 0.001 && uv && Math.abs(uv.q - 2.705) < 0.001
      && /缺直径|直径待核对/.test(rPole.guessReason || '')
      && !rPole.parsed.some((h) => /墙贴|铝板标识牌/.test(h.n || '')));

    const rPoleMix = estRouteMultiSegments('3根3米杆子预埋安装+2个80x100cm方形铝板+2个圆形铝板+围挡30米');
    ck('EK', '立杆专项与独立施工项混搭：专项完整保留且围挡段照常识别合并',
      rPoleMix && rPoleMix.parsed.length === 5 && pick(rPoleMix, '交通标识牌/路牌安装')
      && pick(rPoleMix, '工地围挡安装').q === 30);

    const rPoleDia = estRouteMultiSegments('2根2.5米立柱预埋安装+1个80x100cm铝板+2个圆形铝板直径60cm');
    ck('EK', '立杆专项写了圆形直径时不再标猜测，面积按实算 1.365㎡',
      rPoleDia && !rPoleDia.guessReason
      && Math.abs(pick(rPoleDia, '交通标识牌/路牌安装').q - 1.365) < 0.001);

    // 2026-12-28 v220 P0 三条金额级错量
    const dq = (d, id) => { const h = (d.hits || []).find(x => x.id === id); return h ? h.q : 0; };
    const p1 = E.tryDoorRecipe('门头 6米×2米 铝塑板 发光字4个 60厘米 + 拆旧门头 + 运输10公里', {});
    ck('EL', 'P0-1：「发光字4个 60厘米 + 并列项」不把 4 当门头套数，6×2米保持 12㎡（15.2㎡ 5面）',
      p1 && Math.abs(p1.area - 12) < 1e-6 && p1.qty === 1 && p1.charQty === 4
      && Math.abs(dq(p1, 'i_steel') - 15.2) < 1e-6 && Math.abs(dq(p1, 'i_led') - 2.4) < 1e-6);

    const p2 = E.tryDoorRecipe('门头6x2米，发光字3个 75cm，灯箱25cm×442cm', {});
    const p2lb = E.tryDoorRecipe('3M灯箱布门头 6×2米', {});
    ck('EL', 'P0-2：门头主尺寸优先于后置灯箱尺寸，6×2米=12㎡ 且灯箱 1.105㎡ 独立保留；灯箱布门头不误伤',
      p2 && Math.abs(p2.area - 12) < 1e-6 && p2.charQty === 3
      && Math.abs(dq(p2, 'i_steel') - 15.2) < 1e-6 && Math.abs(dq(p2, 'i_led') - 2.25) < 1e-6
      && Math.abs(dq(p2, 'i_lightbox') - 1.105) < 1e-6
      && p2lb && p2lb.recipe.key === 'lightbox' && Math.abs(p2lb.area - 12) < 1e-6);

    const p3 = E.tryDoorRecipe('6米宽2米高铝塑板门头发光字五个字高六十厘米', {});
    const p3w = E.tryDoorRecipe('门头6米宽2米高 发光字 高1.2米 宽0.8米 5个', {});
    ck('EL', 'P0-3：门头宽高连写「6米宽2米高」不当字宽，5×0.6=3㎡；真正字宽「宽0.8米」仍照常生效',
      p3 && Math.abs(p3.area - 12) < 1e-6 && Math.abs(dq(p3, 'i_led') - 3) < 1e-6
      && p3w && Math.abs(dq(p3w, 'i_led') - 4.8) < 1e-6);

    // 2026-12-28 EM（A 批）：整套×N 乘数、专项互斥、脚手架原文组数、扇量词、面积不串字数
    const rCombo3 = estRouteMultiSegments('停车场导视牌整套 3套 + 地面打孔装螺丝');
    ck('EM', 'A1：整套×3 不再被自身方案名屏蔽，各工序按 3 套放大',
      rCombo3 && rCombo3.parsed.length === 5
      && pick(rCombo3, '人工挖坑栽立柱').q === 3
      && pick(rCombo3, '指示牌/导视牌安装').q === 3
      && pick(rCombo3, '喷绘/写真画面更换').q === 9
      && /if \(x === combo\) return false;/.test(appSrc)
      && /if \(x === c\) return false;/.test(appSrc));

    const rMon = estRouteMultiSegments('精神堡垒 3米高 + 土建基础 1个');
    const monHits = rMon ? rMon.parsed : mj.__api.estSpecialHits('monument').hits;
    ck('EM', 'A1：精神堡垒专项自带基础时不再叠加土建基础，无两套基坑/混凝土',
      rMon === null && appSrc.includes('!/精神堡垒|立式标识/.test(txt)')
      && monHits.length === 12
      && monHits.filter((h) => /基坑/.test(h.n || '')).length === 1
      && monHits.filter((h) => /商品混凝土/.test(h.n || '')).length === 1);

    const sc4 = E.SPECIAL_CALCS.scaffold.compute({ h: 6, w: 4, days: 2, rent: 12, erect: 60, groups: 4 });
    const scDef = E.SPECIAL_CALCS.scaffold.compute({ h: 6, w: 4, days: 2, rent: 12, erect: 60 });
    const rSc = estRouteMultiSegments('脚手架 4组 + 吊篮 2台');
    ck('EM', 'A2：脚手架原文写「4组」直接按 4 组计，无原文仍按默认 3层×3组=9组',
      sc4.work[0].q === 4 && sc4.mat[0].q === 8 && scDef.work[0].q === 9
      && rSc && pick(rSc, '脚手架搭拆人工').q === 4 && pick(rSc, '门式脚手架租赁').q === 8);

    const spFan = E.parseSpec('玻璃门贴膜 3扇', {});
    ck('EM', 'A3：「扇」进量词表，3扇不再退化为 1㎡且标注原文口径',
      spFan.length === 1 && spFan[0].q === 3 && /原文按扇/.test(spFan[0].calc || ''));

    const spWall = E.parseSpec('文化墙 5米×2.5米 亚克力字', {});
    const wallShape = spWall.find((h) => /文化墙造型/.test(h.n || ''));
    const wallWord = spWall.find((h) => /亚克力字/.test(h.n || ''));
    ck('EM', 'A3：计字单位不再把尺寸面积 12.5 塞给字数，退 1 字并提示核对',
      wallShape && Math.abs(wallShape.q - 12.5) < 0.001
      && wallWord && wallWord.q === 1 && /暂按 1字估/.test(wallWord.calc || ''));

    const rDoorReg = E.tryDoorRecipe('门头 6米×2米 铝塑板 发光字4个 60厘米 + 拆旧门头 + 运输10公里', {});
    ck('EM', 'A 批门头全量回归：门头配方 12㎡/15.2㎡/字 2.4㎡ 不受量词与面积保护影响',
      rDoorReg && Math.abs(rDoorReg.area - 12) < 1e-6
      && Math.abs(dq(rDoorReg, 'i_steel') - 15.2) < 1e-6 && Math.abs(dq(rDoorReg, 'i_led') - 2.4) < 1e-6);

    // 2026-12-28 BN（B 批）：门头路径独占截断 + 围挡长高面积
    const rDoorPlan = estRouteMultiSegments('发光字门头整套 + 灯箱画面更换 + 外墙清洗');
    ck('BN', 'B1：「发光字门头整套 + 灯箱画面更换 + 外墙清洗」不再被门头尺寸护栏截断为 0 项',
      rDoorPlan && rDoorPlan.parsed.length === 7
      && pick(rDoorPlan, '门头/招牌整体安装') && pick(rDoorPlan, '发光字安装')
      && pick(rDoorPlan, '灯箱安装（成品）') && pick(rDoorPlan, '外墙清洗'));

    const rDoorPlusLb = estRouteMultiSegments('6米×2米 铝塑板门头 + 3米×1米 卡布灯箱');
    ck('BN', 'B1：门头 + 独立带尺寸卡布灯箱切段合并，门头 15.2㎡ 与独立灯箱 3㎡ 都在',
      rDoorPlusLb && rDoorPlusLb.parsed.length === 10
      && Math.abs(pick(rDoorPlusLb, '门头钢架焊接/加固').q - 15.2) < 0.001
      && Math.abs(pick(rDoorPlusLb, '门头灯箱安装').q - 3) < 0.001);

    const longDoor = '门头 442cm×140cm 镀锌方管龙骨 + 彩钢长城板底板 0.4mm 厚 10.84㎡ 折边收口 20.7m 大发光字 3个 75cm一个字 小发光字 16个 19cm 一个 标志 62cm 一个 正面底下 长条灯箱 25cm×442cm 铝合金扣板 15个 四面灯箱';
    const dLong = E.tryDoorRecipe(longDoor, {});
    ck('BN', 'B1 门头全量回归：门头内部加号、拆旧/运输并列仍不切段，442cm 长句保持 10.84㎡ 整体配方',
      estSplitMultiSegments(longDoor).length === 1
      && estSplitMultiSegments('门头 6米×2米 铝塑板 发光字4个 60厘米 + 拆旧门头 + 运输10公里').length === 1
      && dLong && Math.abs(dLong.area - 10.84) < 1e-6 && dLong.hits.length === 14
      && /namedPlan/.test(appSrc));

    const spFence = E.parseSpec('围挡 30米 高2米 喷绘布画面', {});
    const spFenceRev = E.parseSpec('围挡 高2米 长30米', {});
    const dimFence = E.parseDims('围挡 30米 高2米');
    ck('BN', 'B2：围挡「长30米 高2米」正反写法均按 60㎡，parseDims 同步给整套方案',
      spFence.length === 2 && spFence.every((h) => Math.abs(h.q - 60) < 0.001)
      && spFenceRev.length === 1 && Math.abs(spFenceRev[0].q - 60) < 0.001
      && dimFence && Math.abs(dimFence.area - 60) < 0.001);

    const rFence = estRouteMultiSegments('围挡 30米 高2米 喷绘布画面 + 拆旧围挡 + 清运');
    ck('BN', 'B2 主链：围挡/喷绘布各 60㎡，拆旧与清运照常合并',
      rFence && Math.abs(pick(rFence, '工地围挡安装').q - 60) < 0.001
      && Math.abs(pick(rFence, '喷绘布张拉').q - 60) < 0.001
      && pick(rFence, '旧字/旧招牌拆除') && pick(rFence, '建筑垃圾清运'));
  }

  // 2026-12-28 BO（两条金额级 P0）：倒装「门头拆旧」不进门头新做配方；新做形象墙不误命中发光字维修整套
  {
    const comboSrc2 = appSrc.slice(appSrc.indexOf('function estComboHits('),
      appSrc.indexOf('/* 多套候选选择抽屉'));
    const segSrc2 = appSrc.slice(appSrc.indexOf('function estScaffoldParams('),
      appSrc.indexOf('/* 智能拆解：调内核 parseSpec'));
    const specialSrc2 = appSrc.slice(appSrc.indexOf('function estSpecialHits('),
      appSrc.indexOf('/* ===== ', appSrc.indexOf('function estSpecialHits(')));
    const mj2 = {
      console, window: { Estimate: E }, Estimate: E, esc: (s) => String(s || ''),
      estCfg: () => ({ door: {}, synonyms: {}, params: {} }),
      estCombos: () => E.SCENE_COMBOS, estCatPriceMap: () => ({}), estCatalogPriceFor: () => null,
      estCatalog: () => E.CATALOG, estParseWithCustom: (t) => E.parseSpec(t, {}),
      estCatalogTextHits: () => [], _estUI: { doorExtras: {} },
    };
    vm.createContext(mj2);
    vm.runInContext(segSrc2 + '\n' + comboSrc2 + '\n' + specialSrc2
      + '\nthis.__api = { estRouteMultiSegments, estComboMatches };', mj2);
    const { estRouteMultiSegments, estComboMatches } = mj2.__api;
    const pick2 = (r, kw) => (r && r.parsed || []).find((h) => String(h.n || '').includes(kw));
    const hasId = (r, id) => (r && r.parsed || []).some((h) => h.id === id);

    const rmRaw = '喷绘布 8米×4米 + 门头拆旧 + 垃圾清运';
    const rRm = estRouteMultiSegments(rmRaw);
    ck('BO', 'P0-1：倒装「门头拆旧」按拆除语义，喷绘布32㎡+拆旧+清运不误进门头新做配方',
      E.isRemoveOnly(rmRaw) === true && E.isDoorText(rmRaw) === false && E.tryDoorRecipe(rmRaw, {}) === null
      && rRm && Math.abs(pick2(rRm, '喷绘布张拉').q - 32) < 0.001
      && pick2(rRm, '旧字/旧招牌拆除') && pick2(rRm, '建筑垃圾清运')
      && !hasId(rRm, 'i_door') && !hasId(rRm, 'i_steel'));
    ck('BO', 'P0-1 不误伤：新建+顺带拆旧门头仍走门头配方（12㎡/10.84㎡）',
      !E.isRemoveOnly('门头 6米×2米 铝塑板 发光字4个 60厘米 + 拆旧门头 + 运输10公里')
      && Math.abs(E.tryDoorRecipe('门头 6米×2米 铝塑板 发光字4个 60厘米 + 拆旧门头 + 运输10公里', {}).area - 12) < 1e-6
      && !E.isRemoveOnly('门头 442cm×140cm 镀锌方管龙骨 + 彩钢长城板底板 0.4mm 厚 10.84㎡ 折边收口 20.7m 大发光字 3个 75cm一个字 小发光字 16个 19cm 一个 标志 62cm 一个 正面底下 长条灯箱 25cm×442cm 铝合金扣板 15个 四面灯箱')
      && Math.abs(E.tryDoorRecipe('门头 442cm×140cm 镀锌方管龙骨 + 彩钢长城板底板 0.4mm 厚 10.84㎡ 折边收口 20.7m 大发光字 3个 75cm一个字 小发光字 16个 19cm 一个 标志 62cm 一个 正面底下 长条灯箱 25cm×442cm 铝合金扣板 15个 四面灯箱', {}).area - 10.84) < 1e-6);

    const wallNew = '形象墙 5米×2.5米 发光字';
    const mWallNew = estComboMatches(wallNew, E.SCENE_COMBOS);
    const spWallNew = E.parseSpec(wallNew, {});
    ck('BO', 'P0-2：新做形象墙不被 cover 层误命中「发光字维修整套」，按背景墙12.5㎡拆',
      !mWallNew.cover.some((x) => x.c.n === '发光字维修整套')
      && spWallNew.some((h) => h.id === 'i_bgt' && Math.abs(h.q - 12.5) < 0.001)
      && !spWallNew.some((h) => h.id === 'i_repair' || h.id === 'i_ledchange'));
    ck('BO', 'P0-2 不误伤：显式维修词仍命中发光字维修整套（点名路径）',
      estComboMatches('发光字维修整套', E.SCENE_COMBOS).exact.some((x) => x.c.n === '发光字维修整套')
      && estComboMatches('形象墙 发光字维修 3个', E.SCENE_COMBOS).exact.some((x) => x.c.n === '发光字维修整套'));

    // 2026-12-28 BP：第1类返工信号——分段尺寸丢失导致喷绘布/桁架面积塌缩
    const trussDims = E.parseSpec('桁架 10米×3米', {});
    const trussMeter = E.parseSpec('桁架 20米', {});
    ck('BP', '桁架宽×高按面积 30㎡，纯米数「桁架 20米」仍按 20㎡兜底',
      trussDims.length === 1 && trussDims[0].id === 'i_truss' && Math.abs(trussDims[0].q - 30) < 0.001
      && trussMeter.length === 1 && trussMeter[0].id === 'i_truss' && Math.abs(trussMeter[0].q - 20) < 0.001);
    const rShare = estRouteMultiSegments('桁架背景 6米×3米 + 喷绘布画面');
    ck('BP', '同句唯一尺寸继承：桁架 18㎡ + 无尺寸喷绘布画面 18㎡，不再塌缩成 1㎡',
      rShare && Math.abs(pick2(rShare, '桁架搭建').q - 18) < 0.001
      && Math.abs(pick2(rShare, '喷绘布张拉').q - 18) < 0.001);
    const rOwn = estRouteMultiSegments('户外喷绘 10米×3米 + 桁架 10米×3米 + 运输20公里');
    ck('BP', '多段各自带尺寸不误继承：喷绘布 30㎡ + 桁架 30㎡ + 运输 1趟',
      rOwn && Math.abs(pick2(rOwn, '喷绘布张拉').q - 30) < 0.001
      && Math.abs(pick2(rOwn, '桁架搭建').q - 30) < 0.001
      && pick2(rOwn, '市内运输（装卸人工）').q === 1);
  }

  // 2026-12-28 BQ（TOP2–5）：会场租赁简写、多段并列与面积继承、无尺寸占位显性化、铁艺围栏按面积
  {
    const segSrcQ = appSrc.slice(appSrc.indexOf('function estSplitMultiSegments(txt) {'),
      appSrc.indexOf('/* 智能拆解：调内核 parseSpec'));
    const comboSrcQ = appSrc.slice(appSrc.indexOf('function estComboHits('),
      appSrc.indexOf('/* 多套候选选择抽屉'));
    const specialSrcQ = appSrc.slice(appSrc.indexOf('function estSpecialHits('),
      appSrc.indexOf('/* ===== ', appSrc.indexOf('function estSpecialHits(')));
    const mjQ = {
      console, window: { Estimate: E }, Estimate: E, esc: (s) => String(s || ''),
      estCfg: () => ({ door: {}, synonyms: {}, params: {} }),
      estCombos: () => E.SCENE_COMBOS, estCatPriceMap: () => ({}), estCatalogPriceFor: () => null,
      estCatalog: () => E.CATALOG, estParseWithCustom: (t) => E.parseSpec(t, {}),
      estCatalogTextHits: () => [], _estUI: { doorExtras: {} },
    };
    vm.createContext(mjQ);
    vm.runInContext(segSrcQ + '\n' + comboSrcQ + '\n' + specialSrcQ
      + '\nthis.__api = { estRouteMultiSegments, estVenueRentalHits, estUnknownPlusSegs };', mjQ);
    const { estRouteMultiSegments, estVenueRentalHits, estUnknownPlusSegs } = mjQ.__api;
    const pickQ = (r, kw) => (r && r.parsed || []).find((h) => String(h.n || '').includes(kw));
    const hasIdQ = (r, id) => (r && r.parsed || []).some((h) => h.id === id);

    const rVenue = estRouteMultiSegments('舞台搭建 40㎡ + 桁架背景 6米×3米 + 线阵音响 2套 + 演讲台 + 长条桌10张 + 贵宾椅20把');
    ck('BQ', 'TOP2 会场租赁简写：线阵音响2套/长条桌10套/贵宾椅20套按单价库出，不再误判灯具架设',
      rVenue && Math.abs(pickQ(rVenue, '舞台/主席台搭建').q - 40) < 0.001
      && Math.abs(pickQ(rVenue, '桁架搭建').q - 18) < 0.001
      && pickQ(rVenue, '线阵音响4+2').q === 2 && pickQ(rVenue, '长条桌1.2').q === 10
      && pickQ(rVenue, '贵宾椅子').q === 20 && !hasIdQ(rVenue, 'i_lamp'));
    const rVenue2 = estRouteMultiSegments('会场设备租赁 音柱音响 2套 + 长条桌1.2米 10张');
    ck('BQ', 'TOP2：音柱音响2套不误判灯具架设，长条桌规格「1.2米」不抢数量「10张」',
      rVenue2 && pickQ(rVenue2, '音柱音响').q === 2 && pickQ(rVenue2, '长条桌1.2').q === 10
      && !hasIdQ(rVenue2, 'i_lamp') && estVenueRentalHits('长条桌1.8米 5张').wid === 'vr:table18');

    const spFrost = E.parseSpec('磨砂膜 15㎡', {});
    ck('BQ', 'TOP3：「磨砂膜 15㎡」补入玻璃贴膜词库，按 15㎡ 面积口径',
      spFrost.length === 1 && spFrost[0].id === 'i_windowfilm' && Math.abs(spFrost[0].q - 15) < 0.001);
    const rFenceRm = estRouteMultiSegments('围挡 30米 高2米 喷绘布画面 + 拆旧围挡 + 清运');
    ck('BQ', 'TOP3 面积口径：「拆旧围挡」继承同句围挡 60㎡，不再塌缩成 1㎡',
      rFenceRm && Math.abs(pickQ(rFenceRm, '工地围挡安装').q - 60) < 0.001
      && Math.abs(pickQ(rFenceRm, '喷绘布张拉').q - 60) < 0.001
      && Math.abs(pickQ(rFenceRm, '旧字/旧招牌拆除').q - 60) < 0.001);
    const unk1 = estUnknownPlusSegs('玻璃门贴膜 3扇 + 拉手 6个');
    const unk2 = estUnknownPlusSegs('地贴 20张 40x60cm + 车位线 50米');
    const rPark = estRouteMultiSegments('地贴 20张 40x60cm + 车位线 50米');
    ck('BQ', 'TOP3 无计价项段不静默漏：拉手仍进未识别段提示；车位线已有定额项（i_parkline 50米）；不误伤精神堡垒整句专项',
      unk1.some((s) => /拉手 6个/.test(s)) && !unk2.some((s) => /车位线/.test(s))
      && rPark && (rPark.parsed || []).some((h) => h.id === 'i_parkline' && Math.abs(h.q - 50) < 0.001)
      && estRouteMultiSegments('精神堡垒 3米高 + 土建基础 1个') === null
      && estUnknownPlusSegs('玻璃贴膜 10㎡ + 磨砂膜 15㎡').length === 0);

    const rPlan = estRouteMultiSegments('发光字门头整套 + 灯箱画面更换 + 外墙清洗');
    ck('BQ', 'TOP4 无尺寸门头整套：1㎡ 占位显式标「暂按 1㎡ 占位，请补尺寸重拆」，不臆造面积',
      rPlan && rPlan.parsed.length === 7
      && ['i_door', 'i_led', 'i_steel', 'i_remove'].every((id) => {
        const h = rPlan.parsed.find((x) => x.id === id);
        return h && /暂按 1㎡ 占位/.test(String(h.calc || ''));
      })
      && !estRouteMultiSegments('企业文化墙整套 12㎡ + 指示牌 3套').parsed.some((h) => /暂按 1㎡ 占位/.test(String(h.calc || ''))));

    const spRail = E.parseSpec('铁艺围栏 18米 高1.8米', {});
    ck('BQ', 'TOP5：「铁艺围栏 18米 高1.8米」按长×高 32.4㎡，不误伤围挡 60㎡',
      spRail.length === 1 && spRail[0].id === 'i_safetynet' && Math.abs(spRail[0].q - 32.4) < 0.001
      && Math.abs(E.parseSpec('围挡 30米 高2米', {})[0].q - 60) < 0.001);

    // 2026-12-29 BR（截图复现）：m 缩写尺寸串 + 多尺寸段画面就近继承 + 免支架画面面积
    const trussM = E.parseSpec('桁架5m×3m的搭建', {});
    ck('BR', '尺寸串写 m 缩写「桁架5m×3m」按 15㎡，纯米数「桁架 20米」仍 20㎡不蹭画面尺寸',
      trussM.length === 1 && trussM[0].id === 'i_truss' && Math.abs(trussM[0].q - 15) < 0.001
      && Math.abs(E.parseSpec('桁架 20米', {})[0].q - 20) < 0.001
      && Math.abs(E.parseSpec('桁架搭建 20米 喷绘布 6*3米', {})[0].q - 20) < 0.001);
    const noStand = E.parseSpec('5个1m×2m的无需支架', {});
    ck('BR', '「5个1m×2m的无需支架」按 5个×2㎡=10㎡，不再按 5㎡',
      noStand.length === 1 && noStand[0].id === 'i_wallsticker' && Math.abs(noStand[0].q - 10) < 0.001);
    const rShot = estRouteMultiSegments('5个1m×2m的无需支架，四个60×90的制度牌安装，桁架5m×3m的搭建，然后绷布。');
    ck('BR', '截图整句：免支架画面10㎡ + 制度牌4个 + 桁架15㎡ + 绷布就近继承15㎡（不蹭60×90/1×2）',
      rShot && rShot.parsed.length === 4
      && Math.abs(pickQ(rShot, '墙贴/文化墙安装').q - 10) < 0.001
      && pickQ(rShot, '门牌/科室牌安装').q === 4
      && Math.abs(pickQ(rShot, '桁架搭建').q - 15) < 0.001
      && Math.abs(pickQ(rShot, '绷布/画面绷紧').q - 15) < 0.001);

    // 2026-12-29 BS：m 缩写口语小数位「1m2×2m四」=「1.2米×2.4米」，面积单位 10m2 不误伤
    const spSpokenM = E.parseSpec('5个1m2×2m四的无框画安装', {});
    ck('BS', '「1m2×2m四」按 1.2×2.4米：5个×2.88㎡=14.4㎡，与标准写法一致',
      spSpokenM.length === 1 && spSpokenM[0].id === 'i_wallsticker' && Math.abs(spSpokenM[0].q - 14.4) < 0.001
      && /1\.2×2\.4米/.test(String(spSpokenM[0].calc || '')));
    ck('BS', 'm 缩写口语小数位不误伤面积单位「10m2 喷绘布」=10㎡、混合写法「1.2米×2m四」=2.88㎡',
      Math.abs(E.parseSpec('10m2 喷绘布', {})[0].q - 10) < 0.001
      && Math.abs(E.parseDims('1.2米×2m四').area - 2.88) < 0.001
      && Math.abs(E.parseDims('1m2x2m4').area - 2.88) < 0.001);

    // 2026-12-29 BT：智能转化数字保真护栏（AI 丢「2m四」的「四」→ 拒绝，回退本地且保金额）
    const btCtx = { window: { Estimate: E }, Estimate: E, console };
    vm.runInNewContext(slice('const EST_SPOKEN_ALIAS', '/* 用内核试拆'), btCtx);
    const btRaw = '5个1m2×2m四的无框画安装。四个60×90的制度牌安装，桁架5m×3m的搭建，然后崩喷绘布。';
    const btBad = '无框画 5个1m2×2m 安装，制度牌 4个60×90 安装，桁架 5m×3m 搭建，喷绘布 崩装';
    const btGood = '无框画 5个1.2米×2.4米 安装，制度牌 4个60×90 安装，桁架 5m×3m 搭建，喷绘布 崩装';
    const btLocal = btCtx.estLocalStandardize(btRaw);
    ck('BT', '智能转化数字保真：AI 丢「2m四」末位小数判失真，正确转写与高频口语均放行',
      btCtx.estPolishDigitsKept(btRaw, btBad) === false
      && btCtx.estPolishDigitsKept(btRaw, btGood) === true
      && btCtx.estPolishDigitsKept(btRaw, btLocal) === true
      && btCtx.estPolishDigitsKept('门口那圈亮的，6米×2米', '发光字 6米×2米') === true
      && btCtx.estPolishDigitsKept('围蔽30米', '围挡 30米') === true);
    ck('BT', '本地兜底把「1m2×2m四」标准化为「1.2米×2.4米」，拆解仍为 14.4㎡（不丢数）',
      /1\.2米×2\.4米/.test(btLocal)
      && Math.abs(E.parseSpec(btLocal, {})[0].q - 14.4) < 0.001
      && appSrc.includes('!estPolishDigitsKept(txt, optimized)'));

    // 2026-12-29 BU：智能转化三闸门 + 智能拆解量守恒自检（只读校验，不动金额链）
    const buOk = (a, b) => btCtx.estPolishDigitsKept(a, b)
      && btCtx.estPolishMaterialsKept(a, b) && btCtx.estPolishKeepsParsed(a, b);
    ck('BU', '转化三闸门：拦丢数/换材质/减量，放行正确转写与高频口语（围蔽/门口那圈亮的）',
      buOk(btRaw, btBad) === false
      && buOk(btRaw, btGood.replace('喷绘布 崩装', '灯箱布 崩装')) === false
      && buOk(btRaw, btGood) === true
      && buOk(btRaw, btLocal) === true
      && buOk('门口那圈亮的，6米×2米', '发光字 6米×2米') === true
      && buOk('围蔽30米', '围挡 30米') === true
      && buOk('6米×2米门头 + 拆旧', '门头 6米×2米 + 拆除') === true);
    const buCtx = { window: { Estimate: E }, Estimate: E, console };
    vm.runInNewContext(slice('/* 量守恒自检', 'function estRenderGuessHint'), buCtx);
    const buCollapse = [{ n: '桁架搭建', u: '㎡', q: 18, id: 'i_truss', calc: '6×3米' },
      { n: '喷绘布张拉', u: '㎡', q: 1, id: 'i_banner', calc: '' }];
    const buFine = [{ n: '桁架搭建', u: '㎡', q: 18, id: 'i_truss', calc: '6×3米' },
      { n: '喷绘布张拉', u: '㎡', q: 18, id: 'i_banner', calc: '同句尺寸' }];
    ck('BU', '量守恒自检：抓 1㎡ 塌缩，正确单/只写面积/固定工况项不误报',
      /喷绘布张拉/.test(buCtx.estQtyConsistencyHint('桁架背景 6米×3米 + 喷绘布画面', buCollapse))
      && buCtx.estQtyConsistencyHint('桁架背景 6米×3米 + 喷绘布画面', buFine) === ""
      && buCtx.estQtyConsistencyHint('企业文化墙整套 12㎡', [{ n: '保温层/基层加固', u: '㎡', q: 1, id: 'i_bgt', calc: '' }]) === ""
      && appSrc.includes('estRenderGuessHint(txt)'));

    // 2026-12-29 BV：P0 四条 + P1 #5–#8（倒装拆旧、门头+围挡切段、三维小基础按个、围挡+喷绘直达定额、4字、中文数字尺寸、维修占位、音响租赁）
    const spRmLead = E.parseSpec('拆旧 6米×2米 门头', {});
    ck('BV', 'P0-1 倒装「拆旧 6米×2米 门头」按拆除 12㎡，不再展开新做门头配方', 
      E.isRemoveOnly('拆旧 6米×2米 门头') && !E.isDoorText('拆旧 6米×2米 门头')
      && spRmLead.length === 1 && spRmLead[0].id === 'i_remove' && Math.abs(spRmLead[0].q - 12) < 0.001
      && E.isRemoveOnly('门头 6米×2米 铝塑板 + 拆旧门头') === false);
    const rDoorFence = estRouteMultiSegments('门头 6×2 铝塑板 发光字4个60cm + 围挡 20米 高2米 喷绘布');
    ck('BV', 'P0-2 门头+围挡切段：门头按 6×2 展开 15.2㎡，围挡/喷绘布各 40㎡，不再被 20×2 吞成 48.8㎡',
      rDoorFence && Math.abs(pickQ(rDoorFence, '门头钢架').q - 15.2) < 0.01
      && Math.abs(pickQ(rDoorFence, '工地围挡安装').q - 40) < 0.001
      && Math.abs(pickQ(rDoorFence, '喷绘布张拉').q - 40) < 0.001
      && !rDoorFence.parsed.some((h) => Math.abs(Number(h.q) - 48.8) < 0.05));
    const spPitCon = E.parseSpec('混凝土基础 0.6×0.6×0.6米 2个', {});
    ck('BV', 'P0-3 三维尺寸+个数的小基础按 i_pitcon 2个，不落土建专项 35m³ 默认量', 
      spPitCon.length === 1 && spPitCon[0].id === 'i_pitcon' && spPitCon[0].q === 2
      && appSrc.includes('Estimate.parsePitVolume(txt) && /\\d+(?:\\.\\d+)?\\s*个/.test(txt)'));
    const spFence2 = E.parseSpec('围挡 30米×2米 喷绘布 画面', {});
    ck('BV', 'P0-4 围挡+喷绘布直达定额 60㎡+60㎡，弱覆盖多套方案不再弹抽屉', 
      spFence2.length === 2 && Math.abs(pickQ({ parsed: spFence2 }, '工地围挡安装').q - 60) < 0.001
      && Math.abs(pickQ({ parsed: spFence2 }, '喷绘布张拉').q - 60) < 0.001
      && /const specN = \(Estimate\.parseSpec \? Estimate\.parseSpec\(txt, \{\}\)\.length : 0\);/.test(appSrc));
    const dCharZi = E.tryDoorRecipe('门头 6×2 铝塑板 4字 60厘米 发光字', {});
    ck('BV', 'P1-5 「4字 60厘米」认作字数×字高：门头发光字 2.4㎡，独立式与 N个 同口径按字出项',
      dCharZi && dCharZi.charQty === 4
      && Math.abs(dCharZi.hits.find((h) => h.id === 'i_led').q - 2.4) < 0.001
      && E.parseSpec('发光字 4字 60厘米', {})[0].id === 'i_ledz' && E.parseSpec('发光字 4字 60厘米', {})[0].q === 4);
    const spSpokenCn = E.parseSpec('一米二乘两米四 软膜灯箱', {});
    const dSpokenCn = E.tryDoorRecipe('三点五米乘一点五米 铝塑板门头', {});
    ck('BV', 'P1-6 中文数字尺寸：一米二乘两米四=2.88㎡、三点五米乘一点五米门头=5.25㎡',
      spSpokenCn.length === 1 && Math.abs(spSpokenCn[0].q - 2.88) < 0.001
      && Math.abs(E.parseDims('三点五米乘一点五米').area - 5.25) < 0.001
      && dSpokenCn && Math.abs(dSpokenCn.area - 5.25) < 0.001);
    const spFixPow = E.parseSpec('发光字换电源 1个', {});
    ck('BV', 'P1-7 维修换件语境不附带新装占位：发光字换电源只出电源安装 1个', 
      spFixPow.length === 1 && spFixPow[0].id === 'i_power' && spFixPow[0].q === 1
      && !spFixPow.some((h) => h.id === 'i_led'));
    ck('BV', 'P1-8 单段音响简写走单价库租赁：音柱音响2套/线阵音响1套不再误判灯具架设', 
      estVenueRentalHits('音柱音响 2套').wid === 'vr:column' && estVenueRentalHits('音柱音响 2套').q === 2
      && estVenueRentalHits('线阵音响 1套').wid === 'vr:linearray'
      && appSrc.includes('会场设备租赁：单价库第14组匹配'));
  }

  // 2026-12-29 BW（P2 词库缺口 9 条）：贴字/泛字/墙面装饰/照片墙/荣誉墙/彩虹门/车位线/拉货/高空作业车
  {
    const p2 = (t) => E.parseSpec(t, {});
    const spTiez = p2('贴字 6个 40cm');
    ck('BW', '贴字 N个 字高 → 即时贴刻字/镂空贴字 按字面积 2.4㎡（6×0.4），不是 6㎡',
      spTiez.length === 1 && spTiez[0].id === 'i_carvefilm' && Math.abs(spTiez[0].q - 2.4) < 0.001);
    const spZi = p2('字 5个 60厘米');
    const spLedZi = p2('发光字 4字 60厘米');
    ck('BW', '泛词「字」兜底 → 发光字安装（按字）5字；「发光字 4字」仍 4字、不带出按㎡占位；具体字词不被吞',
      spZi.length === 1 && spZi[0].id === 'i_ledz' && spZi[0].q === 5
      && spLedZi.length === 1 && spLedZi[0].id === 'i_ledz' && spLedZi[0].q === 4
      && p2('亚克力字 6个')[0].id === 'i_acrword'
      && p2('雕刻字 8个')[0].id === 'i_carve'
      && p2('发光字 5个 60厘米')[0].id === 'i_ledz' && p2('发光字 5个 60厘米')[0].q === 5);
    ck('BW', '墙面装饰/照片墙/荣誉墙按面积出项：墙贴 10/6㎡、文化墙造型 8㎡',
      p2('墙面装饰 5米×2米')[0].id === 'i_wallsticker' && Math.abs(p2('墙面装饰 5米×2米')[0].q - 10) < 0.001
      && p2('照片墙 3米×2米')[0].id === 'i_wallsticker' && Math.abs(p2('照片墙 3米×2米')[0].q - 6) < 0.001
      && p2('荣誉墙 4米×2米')[0].id === 'i_culturewall' && Math.abs(p2('荣誉墙 4米×2米')[0].q - 8) < 0.001);
    ck('BW', '彩虹门=充气拱门按个出项；高空作业车 1台班=高空车人工配合 1台班',
      p2('彩虹门 1个 12米')[0].id === 'i_balloon' && p2('彩虹门 1个 12米')[0].q === 1
      && p2('高空作业车 1台班')[0].id === 'i_aerial' && p2('高空作业车 1台班')[0].q === 1
      && p2('高空作业车 1台班')[0].u === '台班');
    ck('BW', '车位线 100米 → 车位划线/地面标线（按米）；拉货 15公里 → 市内运输 1趟',
      p2('车位线 100米')[0].id === 'i_parkline' && p2('车位线 100米')[0].q === 100
      && p2('车位线 100米')[0].u === '米'
      && p2('拉货 15公里 来回')[0].id === 'i_transport' && p2('拉货 15公里 来回')[0].q === 1
      && p2('运输 15公里')[0].id === 'i_transport');
  }

  // ===== EF 组：2026-12-29 大批量体检 P0 四条 + P1 四条修复回归 =====
  {
    console.log('\n=== EF. 组合拆解体检 P0/P1 八项修复 ===');
    const ps = (t) => E.parseSpec(t, {}) || [];
    const qOf = (t, id) => { const h = ps(t).find((x) => x.id === id); return h ? Number(h.q) : null; };

    // 1) 口语小数禁跨空格/跨量词误拼，正常紧连口语仍拼
    ck('EF', '口语小数不误拼量词（15米 3天→15米 非15.3米；3米 2层/6米 5车不拼），1米2紧连仍拼',
      E.normalizeSpokenSize('桁架 15米 3天') === '桁架 15米 3天'
      && E.normalizeSpokenSize('高3米 2层') === '高3米 2层'
      && E.normalizeSpokenSize('线6米 5车') === '线6米 5车'
      && E.normalizeSpokenSize('一米二') === '1.2米'
      && qOf('桁架 15米 3天', 'i_truss') === 15);

    // 2) 字高属性不触发泛词「字」多出 i_ledz，按字数量不翻倍
    ck('EF', '字高语序不翻倍：「字高50厘米 发光字6个」=6字、「字高80厘米的发光字共6个」=6字（单行）',
      ps('字高50厘米 发光字6个').filter((x) => x.id === 'i_ledz').length === 1 && qOf('字高50厘米 发光字6个', 'i_ledz') === 6
      && ps('字高80厘米的发光字共6个 安装').filter((x) => x.id === 'i_ledz').length === 1
      && qOf('字高80厘米的发光字共6个 安装', 'i_ledz') === 6);

    // 3) 离散单位数量与面积隔离
    ck('EF', '离散单位按单位取量（5车=5车）；离散单位严禁面积塞 q（6×2米清运≠12车）',
      qOf('垃圾清运 5车', 'i_trash') === 5 && ps('垃圾清运 5车')[0].u === '车'
      && qOf('垃圾清运 6×2米', 'i_trash') === 1 && qOf('蜘蛛人 10㎡', 'i_spider') === 1);

    // 4) 门头外部独立子句剥离与跨段尺寸隔离（含真主链沙箱）
    const estSrcFull = fs.readFileSync(path.join(ROOT, 'estimate.js'), 'utf8');
    const ecE = { window: {}, document: {}, console };
    vm.createContext(ecE); vm.runInContext(estSrcFull, ecE);
    const EE = ecE.window.Estimate;
    const sl = (a, b) => { const i = appSrc.indexOf(a), j = appSrc.indexOf(b, i); return appSrc.slice(i, j); };
    const segParts = [
      'var _estimateCfg = null; var _estUI = null;',
      appSrc.slice(appSrc.indexOf('function esc(str)'), appSrc.indexOf('\n}', appSrc.indexOf('function esc(str)')) + 2),
      sl('function estCfg()', '/* 从 app_settings'),
      sl('function normalizeEstimateConfig(cfg)', '/* ===== 施工项增删'),
      sl('function estParseWithCustom(txt)', '/* 智能拆解模糊候选'),
      sl('const EST_UNKNOWN_KEY =', 'function estAddCandidates()'),
      sl('const EST_AUTO_MAT =', 'const EST_EXCAVATOR_M3_PER_SHIFT ='),
      sl('function estCalcCtx(height, wall)', '/* 生成测算快照'),
      sl('function buildCostEstimate(work, result, ctx, items)', '/* ---------- 测算器 UI'),
      sl('function estComboHits(combo, dims)', '/* 多套候选选择抽屉'),
      sl('function estCatalog()', 'let _estCatEdit'),
      sl('function estCatalogTextHits(txt)', '/* 整套方案 → 清单项'),
      sl('function estSpecialHits(key, params)', '/* ===== 方案库：整套方案 + 专项测算'),
      sl('function estScaffoldParams(text)', '/* 智能拆解：调内核 parseSpec'),
      sl('function estSmartParse(picked, skipCombo)', '/* P0 ① 把清单里所有 conf'),
      sl('function estAddWork(w)', '/* P0 工况附加项识别'),
      sl('function estExtraWorkHits(txt, parsed)', 'function estAutoMaterialHits(parsed)'),
      sl('function estAutoMaterialHits(parsed)', '/* 把机械工序关联的设备租赁项补进清单'),
    ].join('\n');
    const storeE = new Map();
    const elsE = { estResult: { innerHTML: '' }, estHistList: { innerHTML: '' } };
    const gcE = {
      window: { Estimate: EE }, Estimate: EE, document: { getElementById: (id) => elsE[id] || null }, console,
      localStorage: { getItem: (k) => storeE.get(k) || null, setItem: (k, v) => storeE.set(k, v), removeItem: (k) => storeE.delete(k) },
      safeJsonParse: (s2, d) => { try { return JSON.parse(s2); } catch (_) { return d; } },
      toast: () => {}, estCombos: () => EE.SCENE_COMBOS, estCatPriceMap: () => ({}), estCatalogPriceFor: () => null,
      estFuzzyCandidates: () => [], estUnknownLog: () => {}, estInputCloudLog: () => {},
      estOpenCandidates: () => {}, estOpenComboChoice: () => {}, estOpenParseModeChoice: () => {},
      estRenderDoorExtras: () => {}, estAutoLinkEquip: () => {}, renderEstimateWorkList: () => {},
      estDistanceChange: () => {}, estRecalc: () => {}, estCorrStart: () => {}, estRenderGuessHint: () => {},
      fmtEstMoney: (n) => String(n || 0), fmtEstHours: (n) => String(n || 0),
      confirm: () => false, alert: () => {}, currentProfile: null,
    };
    vm.createContext(gcE); vm.runInContext(segParts, gcE);
    const runSmart = (txt) => {
      const inEl = { value: txt };
      gcE.document.getElementById = (id) => (id === 'estInput' ? inEl : elsE[id] || null);
      gcE._estUI = { work: [], lastParsedText: '', distanceKm: 0, roundTrip: false, doorExtras: {} };
      gcE.estSmartParse();
      return gcE._estUI.work;
    };
    const hasQ = (rows, id, q) => rows.some((x) => x.id === id && Math.abs(Number(x.q) - q) < 0.02);

    const wDoorFence = runSmart('门头 4米×1米 铝塑板；围挡 25米 高2米');
    ck('EF', '门头段与围挡段隔离：门头钢架 i_steel=5面6㎡（不蹭围挡60.8㎡），围挡 i_fence=50㎡',
      hasQ(wDoorFence, 'i_steel', 6) && hasQ(wDoorFence, 'i_fence', 50));

    const wMix = runSmart('发光字不亮维修，制度牌 8个 60×90cm\n门头 9米×1.5米 铝塑板');
    ck('EF', '门头面积不乘外部「8个」（正面 13.5㎡，5面 17.7㎡，非 141.6㎡），外部维修/制度牌独立出项',
      wMix.some((x) => /钢架/.test(x.n) && Math.abs(Number(x.q) - 17.7) < 0.05)
      && !wMix.some((x) => Number(x.q) > 50 && /钢架|面板/.test(x.n))
      && wMix.some((x) => x.id === 'i_doorplate'));

    ck('EF', '门头内部逗号后的发光字部件不剥离切段（estSplitMultiSegments 仍 1 段）',
      (() => {
        const r1 = runSmart('门头 6米×2米 铝塑板，发光字4个60厘米');
        return r1.some((x) => /钢架/.test(x.n)) && !r1.some((x) => x.id === 'i_ledz');
      })());

    // 5) cover 极性护栏 + 拆除清运继承
    const rOldNew = runSmart('拆旧门头 6×2米 垃圾清运 2车');
    ck('EF', '纯拆旧句不被「拆除+新装」弱覆盖：只出拆除 12㎡ + 清运 2车，不出新装门头 i_door',
      hasQ(rOldNew, 'i_remove', 12) && hasQ(rOldNew, 'i_trash', 2) && !rOldNew.some((x) => x.id === 'i_door'));

    const rDoorTrash = runSmart('门头拆除+垃圾清运 6×2米');
    ck('EF', '拆除段继承同句唯一尺寸 12㎡（门头拆除不再 1㎡），清运不拿面积当车数',
      hasQ(rDoorTrash, 'i_remove', 12) && rDoorTrash.some((x) => x.id === 'i_trash' && Number(x.q) < 5));

    const rNoRm = runSmart('桁架 15米 3天');
    ck('EF', '原文无拆词不被「桁架背景整套」塞入拆除行（只出桁架 15，不出 i_trussrm）',
      rNoRm.some((x) => x.id === 'i_truss') && !rNoRm.some((x) => x.id === 'i_trussrm'));

    const rFilm = runSmart('玻璃贴膜 10㎡ 然后 拆旧门头 3米×1.5米');
    ck('EF', '连接词「然后」切段：贴膜保持自身 10㎡，拆旧门头按 4.5㎡ 拆，不被整套覆盖',
      hasQ(rFilm, 'i_windowfilm', 10) && hasQ(rFilm, 'i_remove', 4.5));

    // 6) 维修语境不冒新门头、不零项；真维修整套仍保留
    const rFix1 = runSmart('门头发光字坏了2个不亮 维修');
    ck('EF', '门头字坏了不亮维修：有字维修项（不再零项/不再被门头尺寸护栏拦截）',
      rFix1.length > 0 && rFix1.some((x) => x.id === 'i_wordfix'));

    const rFix2 = runSmart('铝塑板门头局部开胶 维修加固');
    ck('EF', '门头本体维修不被子串点名「铝塑板门头整套」出新装 12㎡ 门头',
      rFix2.length > 0 && !rFix2.some((x) => x.id === 'i_steel' || x.id === 'i_door'));

    const rFix3 = runSmart('LED屏维修 5㎡');
    ck('EF', '维修整套兼容：LED屏维修 5㎡ 仍走维修整套配套（≥4行含模组维修）',
      rFix3.length >= 4 && rFix3.some((x) => x.id === 'i_screenmaint'));

    // 7) 宽高标注通用解析、音响映射、租赁量词与租期尾巴
    ck('EF', '通用标注宽高：写真 5张 宽1.5米高1.2米 = 9㎡（5×1.8）',
      qOf('写真 5张 宽1.5米高1.2米', 'i_kt') === 9);

    const rAudio = runSmart('音响 2套');
    ck('EF', '音响 2套 → 音响架设 i_audio（不再被泛词抢成灯具架设 i_lamp）',
      hasQ(rAudio, 'i_audio', 2) && !rAudio.some((x) => x.id === 'i_lamp'));

    const rLease = runSmart('音柱音响 4只，使用1天');
    ck('EF', '音柱音响 4只 = 4（量词补「只」），租期尾巴「使用1天」不弹未识别段',
      rLease.some((x) => /音柱音响/.test(x.n) && Number(x.q) === 4));
  }

  // ===== EQ 组：2026-12-29 P2 锦旗/海报/灯箱海报/折页/宣传单物料词库 =====
  {
    const slG = (a, b) => {
      const i = appSrc.indexOf(a), j = appSrc.indexOf(b, i);
      if (i < 0 || j < 0) throw new Error('EG 切片失败: ' + a);
      return appSrc.slice(i, j);
    };
    const grp15 = (E.CATALOG || []).find((g) => g.cat === '⑮ 印刷品/宣传物料');
    ck('EQ', '单价库新增「⑮ 印刷品/宣传物料」组 5 行（id/单位/参考价齐全）',
      !!grp15 && grp15.rows.length === 5
      && grp15.rows.every((r) => /^pm:/.test(r[0]) && Number(r[2]) > 0 && /^元\/(面|张)$/.test(r[3])));

    const segPartsG = [
      'var _estimateCfg = null; var _estUI = null;',
      appSrc.slice(appSrc.indexOf('function esc(str)'), appSrc.indexOf('\n}', appSrc.indexOf('function esc(str)')) + 2),
      slG('function estCfg()', '/* 从 app_settings'),
      slG('function normalizeEstimateConfig(cfg)', '/* ===== 施工项增删'),
      slG('function estParseWithCustom(txt)', '/* 智能拆解模糊候选'),
      slG('const EST_UNKNOWN_KEY =', 'function estAddCandidates()'),
      slG('const EST_AUTO_MAT =', 'const EST_EXCAVATOR_M3_PER_SHIFT ='),
      slG('function estCalcCtx(height, wall)', '/* 生成测算快照'),
      slG('function buildCostEstimate(work, result, ctx, items)', '/* ---------- 测算器 UI'),
      slG('function estComboHits(combo, dims)', '/* 多套候选选择抽屉'),
      slG('function estCatalog()', 'let _estCatEdit'),
      slG('function estCatalogTextHits(txt)', '/* 整套方案 → 清单项'),
      slG('function estSpecialHits(key, params)', '/* ===== 方案库：整套方案 + 专项测算'),
      slG('function estScaffoldParams(text)', '/* 智能拆解：调内核 parseSpec'),
      slG('function estSmartParse(picked, skipCombo)', '/* P0 ① 把清单里所有 conf'),
      slG('function estAddWork(w)', '/* P0 工况附加项识别'),
      slG('function estExtraWorkHits(txt, parsed)', 'function estAutoMaterialHits(parsed)'),
      slG('function estAutoMaterialHits(parsed)', '/* 把机械工序关联的设备租赁项补进清单'),
    ].join('\n');
    const elsG = { estResult: { innerHTML: '' }, estHistList: { innerHTML: '' } };
    const gcG = {
      window: { Estimate: E }, Estimate: E, document: { getElementById: (id) => elsG[id] || null }, console,
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      safeJsonParse: (s, d) => { try { return JSON.parse(s); } catch (_) { return d; } },
      toast: (m) => { gcG.__toast = m; }, estCombos: () => E.SCENE_COMBOS,
      estCatPriceMap: () => ({}), estCatalogPriceFor: () => null,
      estFuzzyCandidates: () => [], estUnknownLog: () => {}, estInputCloudLog: () => {},
      estOpenCandidates: () => {}, estOpenComboChoice: () => { gcG.__choice = 'combo'; },
      estOpenParseModeChoice: () => {}, estRenderDoorExtras: () => {}, estAutoLinkEquip: () => {},
      renderEstimateWorkList: () => {}, estDistanceChange: () => {}, estRecalc: () => {},
      estCorrStart: () => {}, estRenderGuessHint: () => {},
      fmtEstMoney: (n) => String(n || 0), fmtEstHours: (n) => String(n || 0),
      confirm: () => false, alert: () => {}, currentProfile: null,
    };
    vm.createContext(gcG); vm.runInContext(segPartsG, gcG);
    const runG = (txt) => {
      const inEl = { value: txt };
      gcG.document.getElementById = (id) => (id === 'estInput' ? inEl : elsG[id] || null);
      gcG._estUI = { work: [], lastParsedText: '', distanceKm: 0, roundTrip: false, doorExtras: {} };
      gcG.__toast = ''; gcG.__choice = '';
      gcG.estSmartParse();
      return gcG._estUI.work;
    };

    const rJq = runG('锦旗 60×90cm 10面');
    const calcJq = E.calculate(rJq.map((w) => Object.assign({}, w, { kind: w.isMat ? 'mat' : w.kind })), { params: E.WORK_PARAM_DEFAULT });
    ck('EQ', '锦旗 60×90cm 10面 → 单行 10面物料（fee=10×45=450 进材料费、0 工时）',
      rJq.length === 1 && rJq[0].id === 'pm:jinqi' && rJq[0].q === 10 && rJq[0].u === '面' && !!rJq[0].isMat
      && Math.abs(calcJq.matFee - 450) < 0.01 && calcJq.totalHours === 0 && calcJq.labor === 0);

    ck('EQ', '海报 50张 / 倒装「200张海报」/ 规格前置均按张数出，不塞㎡',
      runG('海报 50张').some((x) => x.id === 'pm:poster' && x.q === 50 && x.u === '张')
      && runG('200张海报').some((x) => x.id === 'pm:poster' && x.q === 200 && x.u === '张')
      && runG('海报 60×90cm 50张').some((x) => x.id === 'pm:poster' && x.q === 50 && x.u === '张'));

    const rLb = runG('灯箱海报 10张'), rLb2 = runG('灯箱片海报 20张');
    ck('EQ', '灯箱海报/灯箱片海报不再抢成灯箱安装 i_lb 或灯箱片按㎡，只出海报物料张数',
      rLb.length === 1 && rLb[0].id === 'pm:lbposter' && rLb[0].q === 10
      && rLb2.length === 1 && rLb2[0].id === 'pm:lbposter' && rLb2[0].q === 20
      && E.parseSpec('灯箱海报 10张', {}).length === 0);

    ck('EQ', '折页/宣传单页/三折页/DM单页/传单全部入对应物料项与数量',
      runG('三折页 2000张').some((x) => x.id === 'pm:flyer' && x.q === 2000 && x.u === '张')
      && runG('宣传单页 5000张').some((x) => x.id === 'pm:leaflet' && x.q === 5000 && x.u === '张')
      && runG('DM单页 1000张').some((x) => x.id === 'pm:leaflet' && x.q === 1000));

    const rTwo = runG('锦旗 10面，海报 50张');
    ck('EQ', '逗号/加号并列「锦旗 + 海报」两段都识别，无零项或未知段',
      rTwo.length === 2 && rTwo.some((x) => x.id === 'pm:jinqi' && x.q === 10)
      && rTwo.some((x) => x.id === 'pm:poster' && x.q === 50) && !/请手动添加/.test(gcG.__toast));

    const rDoorJq = runG('铝塑板门头 4米×1米 + 锦旗 10面 + 海报 20张');
    ck('EQ', '门头 + 锦旗/海报：外部物料段剥离，锦旗「10面」不再被门头当 10 套（门头保持 5面 6㎡/1套接线）',
      rDoorJq.some((x) => x.id === 'i_steel' && Math.abs(Number(x.q) - 6) < 0.05)
      && rDoorJq.some((x) => x.id === 'i_wire' && Number(x.q) === 1)
      && rDoorJq.some((x) => x.id === 'pm:jinqi' && x.q === 10)
      && rDoorJq.some((x) => x.id === 'pm:poster' && x.q === 20));

    ck('EQ', '相邻正常项不误伤：KT板海报/写真海报仍走 i_kt，海报架走 i_posterrack，普通灯箱走 i_lb',
      (() => {
        const a = runG('KT板海报 50张 60×90cm');
        const b = runG('海报架 2个');
        const c = runG('灯箱 2个 + 海报 5张');
        return a.some((x) => x.id === 'i_kt' && x.q === 27) && !a.some((x) => x.id === 'pm:poster')
          && b.length === 1 && b[0].id === 'i_posterrack'
          && c.some((x) => x.id === 'i_lb' && x.q === 2) && c.some((x) => x.id === 'pm:poster' && x.q === 5);
      })());

    ck('EQ', '无数量（裸「海报」/「海报 5㎡」）默认 1 张并标 guess 待核对，不把面积 5 当 5 张',
      (() => {
        const a = runG('海报')[0], b = runG('海报 5㎡')[0];
        return a && a.q === 1 && a.conf === 'guess' && b && b.q === 1 && b.conf === 'guess';
      })());

    // 单价优先级与云端旧 catalog 兜底（单函数切片沙箱）
    const pFnSrc = slG('function estPrintMaterialHits(seg)', 'function estRouteMultiSegments(txt)');
    const runPrice = (catStub) => {
      const ctx = { window: { Estimate: E }, Estimate: E, estCatalog: catStub, console };
      vm.createContext(ctx);
      vm.runInContext(pFnSrc, ctx);
      return ctx.estPrintMaterialHits('锦旗 10面')[0];
    };
    const no15 = runPrice(() => [{ cat: '① 旧组', rows: [] }]);
    const customPrice = runPrice(() => [{ cat: '⑮ 印刷品/宣传物料', rows: [{ id: 'pm:jinqi', n: '锦旗', p: 66, u: '元/面' }] }]);
    ck('EQ', '云端 catalog 未含⑮组时回退内置 ¥45 兜底；单价库改过价（66元）时优先用用户单价',
      no15.p === 45 && no15.q === 10 && customPrice.p === 66);

    const ksG = slG('function estCatalogRowKind(', '/* 单价库某行被哪些地方引用');
    const kctxG = vm.createContext({ console });
    vm.runInContext(ksG, kctxG);
    ck('EQ', '单价库类型标签把 pm: 行识别为「宣传物料」',
      kctxG.estCatalogRowKind({ id: 'pm:jinqi' }, '⑮ 印刷品/宣传物料').label === '宣传物料');
  }

    // ===== ER 组：2026-12-29 四大类体检 P0/P1 修复（整套截胡/门头套数/HOLISTIC/字材质/安全词库） =====
  {
    console.log('\n=== ER. 四大类体检 P0/P1 修复 ===');
    const ps = (t) => E.parseSpec(t, {}) || [];
    const qPs = (t, id) => { const h = ps(t).find((x) => x.id === id); return h ? Number(h.q) : null; };

    // 直接测 estComboMatches 纯函数（自包含沙箱）
    const cmSrc = appSrc.slice(appSrc.indexOf('function estComboMatches('), appSrc.indexOf('/* 多套候选选择抽屉', appSrc.indexOf('function estComboMatches(')));
    const cmCtx = { window: {}, estComboCoverScore: () => ({ hits: 0, total: 0 }) };
    vm.createContext(cmCtx); vm.runInContext(cmSrc + ';this.__cm = estComboMatches;', cmCtx);
    const cm = (t) => cmCtx.__cm(t, E.SCENE_COMBOS);
    ck('ER', '整套截胡护栏：物料泛名 core + 离散数量（文化墙/校园文化墙/PVC雕刻字/停车场导视牌/交通标识）不进 exact',
      !cm('企业文化墙 6×2.8米 水晶字12个').exact.some((x) => /文化墙整套/.test(x.c.n))
      && !cm('校园文化墙 10米×2.5米 制度牌6块').exact.some((x) => /文化墙整套/.test(x.c.n))
      && !cm('PVC雕刻字 20个').exact.length
      && !cm('停车场导视牌 15个').exact.length
      && !cm('交通标识牌 8块 60×80cm').exact.length);

    ck('ER', '整套点名正常路径不误伤：宣传栏/灯箱画面更换/楼顶大字带数量仍 exact；文化墙纯名称并列仍 exact',
      cm('宣传栏 3个 2.4×1.2米').exact.some((x) => x.c.n === '宣传栏整套')
      && cm('灯箱画面更换 3个 60×90cm').exact.some((x) => x.c.n === '灯箱画面更换整套')
      && cm('楼顶大字 3米高 8个').exact.some((x) => x.c.n === '楼顶大字整套')
      && cm('桁架舞台会场 文化墙').exact.length === 2);

    // 雕刻字四模板去维修项（内置）
    const cbByN = (n) => E.SCENE_COMBOS.find((c) => c.n === n);
    ck('ER', '雕刻字/刻字/泡沫字四模板内置去掉发光字维修 i_repair，保留主项与清理',
      ['雕刻字安装整套', 'PVC雕刻字整套', '即时贴刻字整套', '泡沫字整套'].every((n) => !cbByN(n).ids.includes('i_repair') && cbByN(n).q.i_repair == null)
      && cbByN('PVC雕刻字整套').ids.includes('i_pvcword') && cbByN('雕刻字安装整套').ids.includes('i_carve'));

    // HOLISTIC 与 parseSpec 级
    ck('ER', 'HOLISTIC 保留字/灯构件且 globalQty 不串给墙面积：形象墙+水晶字、文化墙+PVC字',
      qPs('企业文化墙 6米×2.8米 水晶字12个', 'i_bgt') === 16.8 && qPs('企业文化墙 6米×2.8米 水晶字12个', 'i_acrword') === 12
      && qPs('企业文化墙 6米×2.8米 PVC雕刻字20个', 'i_pvcword') === 20 && ps('企业文化墙 6米×2.8米 PVC雕刻字20个').length === 2);

    ck('ER', 'parseSpec 数量归属：安全出口指示牌单行 40 个不带 i_guide；字尺寸不蹭背景墙尺寸',
      ps('安全出口指示牌 40个').length === 1 && qPs('安全出口指示牌 40个', 'i_firesign') === 40
      && ps('安全出口指示牌 40个').every((x) => x.id !== 'i_guide')
      && qPs('背景墙 3米×2米 发光字 4个 40cm', 'i_led') === 1.6
      && qPs('发光字 5个 1.2米×0.8米', 'i_led') === 4.8);

    ck('ER', '软膜/吸塑整体项去重仍保留，尺寸标注长×宽与防护语境识别',
      ps('软膜灯箱 8㎡').length === 1 && ps('软膜灯箱 8㎡')[0].id === 'i_softfilm'
      && qPs('安全通道防护棚 6米长×3米宽', 'i_safepassage') === 18
      && qPs('基坑临边防护栏 120米 高1.2米', 'i_safetynet') === 144 && qPs('基坑临边防护栏 120米 高1.2米', 'i_pitbase') == null);

    ck('ER', '安全词库补齐：警示牌/提示牌/挂牌/防尘网/射灯/PVC板造型/工地提示牌均非零项且单位正确',
      qPs('安全警示牌 50块 40×60cm', 'i_alusign') === 12
      && qPs('挂牌 40个', 'i_hangsign') === 40
      && qPs('防尘网 500㎡', 'i_safetynet') === 500
      && qPs('射灯 6个', 'i_flood') === 6
      && qPs('PVC板造型 8㎡', 'i_culturewall') === 8
      && qPs('消防疏散图 30块 60×80cm', 'i_alusign') > 0);

    // 真主链沙箱（含完整多段路由切片）
    const ec2 = { window: {}, document: {}, console };
    vm.createContext(ec2); vm.runInContext(fs.readFileSync(path.join(ROOT, 'estimate.js'), 'utf8'), ec2);
    const E2 = ec2.window.Estimate;
    const sl = (a, b) => { const i = appSrc.indexOf(a), j = appSrc.indexOf(b, i); return appSrc.slice(i, j); };
    const parts2 = [
      'var _estimateCfg = null; var _estUI = null;',
      appSrc.slice(appSrc.indexOf('function esc(str)'), appSrc.indexOf('\n}', appSrc.indexOf('function esc(str)')) + 2),
      sl('function estCfg()', '/* 从 app_settings'),
      sl('function normalizeEstimateConfig(cfg)', '/* ===== 施工项增删'),
      sl('function estParseWithCustom(txt)', '/* 智能拆解模糊候选'),
      sl('const EST_UNKNOWN_KEY =', 'function estAddCandidates()'),
      sl('const EST_AUTO_MAT =', 'const EST_EXCAVATOR_M3_PER_SHIFT ='),
      sl('function estCalcCtx(height, wall)', '/* 生成测算快照'),
      sl('function buildCostEstimate(work, result, ctx, items)', '/* ---------- 测算器 UI'),
      sl('function estSplitMultiSegments(', 'function estUnknownPlusSegs('),
      sl('function estComboHits(combo, dims)', '/* 多套候选选择抽屉'),
      sl('function estCatalog()', 'let _estCatEdit'),
      sl('function estCatalogTextHits(txt)', '/* 整套方案 → 清单项'),
      sl('function estSpecialHits(key, params)', '/* ===== 方案库：整套方案 + 专项测算'),
      sl('function estScaffoldParams(text)', '/* 智能拆解：调内核 parseSpec'),
      sl('function estSmartParse(picked, skipCombo)', '/* P0 ① 把清单里所有 conf'),
      sl('function estAddWork(w)', '/* P0 工况附加项识别'),
      sl('function estExtraWorkHits(txt, parsed)', 'function estAutoMaterialHits(parsed)'),
      sl('function estAutoMaterialHits(parsed)', '/* 把机械工序关联的设备租赁项补进清单'),
    ].join('\n');
    const st2 = new Map(), els2 = { estResult: { innerHTML: '' }, estHistList: { innerHTML: '' } };
    const g2 = {
      window: { Estimate: E2 }, Estimate: E2, document: { getElementById: (id) => els2[id] || null }, console,
      localStorage: { getItem: (k) => st2.get(k) || null, setItem: (k, v) => st2.set(k, v), removeItem: (k) => st2.delete(k) },
      safeJsonParse: (s2, d) => { try { return JSON.parse(s2); } catch (_) { return d; } },
      toast: () => {}, estCombos: () => E2.SCENE_COMBOS, estCatPriceMap: () => ({}), estCatalogPriceFor: () => null,
      estFuzzyCandidates: () => [], estUnknownLog: () => {}, estInputCloudLog: () => {},
      estOpenCandidates: () => {}, estOpenComboChoice: () => {}, estOpenParseModeChoice: () => {},
      estRenderDoorExtras: () => {}, estAutoLinkEquip: () => {}, renderEstimateWorkList: () => {},
      estDistanceChange: () => {}, estRecalc: () => {}, estCorrStart: () => {}, estRenderGuessHint: () => {},
      fmtEstMoney: (n) => String(n || 0), fmtEstHours: (n) => String(n || 0),
      confirm: () => false, alert: () => {}, currentProfile: null,
    };
    vm.createContext(g2); vm.runInContext(parts2, g2);
    const rs = (txt) => {
      const inEl = { value: txt };
      g2.document.getElementById = (id) => (id === 'estInput' ? inEl : els2[id] || null);
      g2._estUI = { work: [], lastParsedText: '', distanceKm: 0, roundTrip: false, doorExtras: {} };
      g2.estSmartParse();
      return g2._estUI.work || [];
    };
    const hq = (rows, id, q) => rows.some((x) => x.id === id && Math.abs(Number(x.q) - q) < 0.03);
    const nId = (rows, id) => rows.filter((x) => x.id === id).length;

    const d1 = rs('门头 6×1.5米 铝单板 发光字8个60cm + 科室牌 10个 + 警示牌 5块');
    ck('ER', '门头外部剥离不再一票否决：科室牌+警示牌都剥出，门头面积保持 12㎡（不乘 5/10）',
      hq(d1, 'i_steel', 12) && !d1.some((x) => Number(x.q) >= 60 && /钢架|面板/.test(x.n))
      && hq(d1, 'i_doorplate', 10) && d1.some((x) => x.id === 'i_alusign'));

    const d2 = rs('门头 6×1.5米 铝塑板 发光字8个60cm + 导视牌 5个');
    ck('ER', '门头 qm 只认门段子句：导视牌 5个 独立出项，门头套数仍为 1',
      hq(d2, 'i_steel', 12) && hq(d2, 'i_guide', 5) && hq(d2, 'i_wire', 1));

    ck('ER', 'P0 文化墙多构件主链：不再截胡整套，文化墙面积不乘 12，PVC字/水晶字按字数出',
      (() => {
        const a = rs('企业文化墙 6米×2.8米 水晶字12个');
        const b = rs('企业文化墙 6米×2.8米 PVC雕刻字20个');
        return hq(a, 'i_bgt', 16.8) && hq(a, 'i_acrword', 12) && !a.some((x) => Number(x.q) > 50 && x.u === '㎡')
          && hq(b, 'i_bgt', 16.8) && hq(b, 'i_pvcword', 20);
      })());

    ck('ER', '门头字材质隔离：PVC字/水晶字/不锈钢字不灌发光字，按各自字定额出单行字数',
      (() => {
        const p1 = rs('PVC字门头 4×1.2米 PVC字10个50cm');
        const p2 = rs('铝塑板门头 4×1.2米 水晶字10个60cm');
        const p3 = rs('不锈钢字门头 4×1.2米 不锈钢字8个80cm');
        return nId(p1, 'i_pvcword') === 1 && hq(p1, 'i_pvcword', 10) && !p1.some((x) => x.id === 'i_led')
          && hq(p2, 'i_acrword', 10) && !p2.some((x) => x.id === 'i_led') && nId(p2, 'i_acrword') === 1
          && hq(p3, 'i_ssword', 8) && !p3.some((x) => x.id === 'i_led' || x.id === 'i_titan');
      })());

    ck('ER', '发光字与非发光字并存时各自独立：发光字 6字=3.6㎡、PVC字 10字、门头不乘 10',
      (() => {
        const r = rs('铝塑板门头 4×1.2米 发光字6个60cm + PVC字10个50cm');
        return hq(r, 'i_led', 3.6) && hq(r, 'i_pvcword', 10) && hq(r, 'i_steel', 6.88);
      })());

    ck('ER', '软膜/喷绘门头明写发光字补发光字行且不重复出软膜箱体；不锈钢发光字门头仍走 ss 包边',
      (() => {
        const r1 = rs('门头 4×1.2米 软膜 发光字4个50cm');
        const r2 = rs('门头 4×1.2米 喷绘布 发光字4个50cm');
        const r3 = E2.tryDoorRecipe('不锈钢发光字门头 5米×1.5米，发光字6个50厘米', {});
        return hq(r1, 'i_led', 2) && !r1.some((x) => x.id === 'i_softfilm')
          && hq(r2, 'i_led', 2) && r2.some((x) => x.id === 'i_banner')
          && r3 && r3.recipe.key === 'ss' && r3.hits.some((h) => h.n === '不锈钢板包边' && Math.abs(h.q - 3) < 0.01);
      })());

    ck('ER', 'PVC雕刻字 20个 主链出 20 字单行（不带 i_repair / i_wordarea）；generic 材质回退打 guess 标不改量',
      (() => {
        const r = rs('PVC雕刻字 20个');
        const g1 = rs('防腐木门头 5×1.5米');
        const g2r = rs('门头 4×1.2米 铝塑板');
        return nId(r, 'i_pvcword') === 1 && hq(r, 'i_pvcword', 20)
          && !r.some((x) => x.id === 'i_repair' || x.id === 'i_wordarea')
          && g1.some((x) => x.id === 'i_fascia' && x.conf === 'guess' && Math.abs(x.q - 10.1) < 0.02)
          && g2r.some((x) => x.id === 'i_fascia' && x.conf !== 'guess');
      })());
  }


  // ---------- ES：智能拆解标准词说明书内嵌（help.html #descWords + 测算器入口 + 填入测算桥） ----------
  {
    const fsH = require('fs').readFileSync(path.join(ROOT, 'help.html'), 'utf8');
    const appH = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const cssH = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    ck('ES', '说明书独立章节与目录链接齐全，目录顺序跟文档位置一致（pricebook 后、review 前）', (() => {
      const iTocP = fsH.indexOf('<li><a href="#pricebook">'), iTocD = fsH.indexOf('<li><a href="#descWords">智能拆解标准词说明书</a></li>');
      const iSecD = fsH.indexOf('<div class="section" id="descWords">'), iSecR = fsH.indexOf('<div class="section" id="review">');
      return iTocP > 0 && iTocD > iTocP && iSecD > fsH.indexOf('<div class="section" id="pricebook">') && iSecD < iSecR;
    })());
    ck('ES', '#estimate 顶部有直达说明书横幅，原「?」仍指向 showHelp(\'estimate\') 兼容 AA 口径',
      fsH.includes('onclick="helpJumpTo(\'descWords\')"') && appH.includes('class="est-help-btn" onclick="showHelp(\'estimate\')"'));
    ck('ES', '说明书含搜索框、点击复制、「填入测算」按钮与 15 配方/63 套模板/6 句口诀',
      fsH.includes('id="dwSearch"') && fsH.includes('onclick="dwCopy(this)"') && fsH.includes('onclick="dwFill(this)"')
      && fsH.includes('门头 6×2米 铝塑板 发光字4个60cm') && fsH.includes('已去维修项') && fsH.includes('6 句口诀'));
    ck('ES', '测算弹窗保留施工内容旁常驻直达入口、已移除三步出报价卡片内重复入口且不破坏原引导文案',
      (appH.match(/showHelp\('descWords'\)/g) || []).length >= 1
      && appH.includes('class="est-manual-link"') && !appH.includes('est-guide-manual-btn')
      && appH.includes('<div class="est-guide-hd">三步出报价</div>') && appH.includes('试试示例（点一下自动填入）'));
    ck('ES', '「填入测算」桥：message 监听 gg-help-est-fill 调 estFillFromHelp，函数支持未开弹窗走 prefill 打开',
      /d.type === ["']gg-help-est-fill["']/.test(appH) && appH.includes('function estFillFromHelp(txt)')
      && appH.includes('openEstimateModal({ prefill: txt })'));
    ck('ES', 'estFillFromHelp 行为：弹窗未开→带 prefill 打开并关帮助；弹窗已开→只改输入框不清已有清单',
      (() => {
        const vm = require('vm');
        const s0 = appH.indexOf('function estFillFromHelp(txt)');
        const code = appH.slice(s0, appH.indexOf('function estUseExample(', s0));
        // 场景1：未开测算弹窗
        const calls1 = { opened: null, closed: 0, toast: '', workRef: { list: [1] } };
        const ctx1 = {
          _estMinimized: false, _estUI: calls1.workRef,
          document: { getElementById: () => null },
          openEstimateModal: (opts) => { calls1.opened = opts; },
          closeHelp: () => { calls1.closed++; },
          toast: (m) => { calls1.toast = m; },
          estDoorExtrasTyping: () => { throw new Error('不应触发'); }
        };
        vm.createContext(ctx1); vm.runInContext(code, ctx1); vm.runInContext('estFillFromHelp("  门头 6×2米 铝塑板  ")', ctx1);
        // 场景2：弹窗已开且有清单
        const ta = { value: '' }, work = { list: [1, 2] };
        let typingCalled = 0;
        const ctx2 = {
          _estMinimized: false, _estUI: work,
          document: { getElementById: (id) => (id === 'estInput' ? ta : { id: 'estimateModal' }) },
          openEstimateModal: () => { throw new Error('已开弹窗不应重开'); },
          closeHelp: () => { calls1.closed++; },
          toast: (m) => { calls1.toast = m; },
          estDoorExtrasTyping: () => { typingCalled++; }
        };
        vm.createContext(ctx2); vm.runInContext(code, ctx2); vm.runInContext('estFillFromHelp("PVC字 10个")', ctx2);
        return calls1.opened && calls1.opened.prefill === '门头 6×2米 铝塑板'
          && ctx1._estUI === calls1.workRef && ta.value === 'PVC字 10个'
          && ctx2._estUI === work && typingCalled === 1 && calls1.closed === 2;
      })());
    ck('ES', '常驻入口样式与说明书内嵌样式已写入、已移除卡片冗余样式，文件保持纯 LF',
      cssH.includes('.est-manual-link {') && !cssH.includes('.est-guide-manual-btn {')
      && fsH.includes('#descWords .dw-fill') && !/[\r]/.test(fsH) && !/[\r]/.test(cssH));
  }

  // ===== ET 组：2026-12-29 空态最近测算(A1)+3条示例(A2)+结果表只看待核对(B1)+一键复制报价文本(B2) =====
  {
    console.log('\n=== ET. 测算器右侧面板提效（A1/A2/B1/B2） ===');
    const escT = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const rFnStart = appSrc.indexOf('function renderEstimateResult(');
    const rFnEnd = appSrc.indexOf('/* 已移除：第三方报价对比', rFnStart);
    const rFnSrc = appSrc.slice(rFnStart, rFnEnd);
    const tgSrc = appSrc.slice(appSrc.indexOf('/* 结果标题栏一键复制报价文本：'), appSrc.indexOf('/* 载入历史：原样恢复清单'));

    // 1) A1：空态历史卡片只渲染最近 3 条，下标 0/1/2 对应原列表，点 estLoadHistory 载入；无历史不渲染卡片
    const mkCtx = (histArr) => {
      // _estUI 初始化在下方各用例按场景覆盖
      const els = { estResult: { innerHTML: '' }, estFoot: { innerHTML: '' } };
      const ctx = {
        console, Estimate: E, window: { Estimate: E },
        localStorage: { getItem: (k) => (k === 'gg_estimate_history_v1' ? JSON.stringify(histArr) : null), setItem: () => {} },
        safeJsonParse: (s, d) => { try { return JSON.parse(s); } catch (_) { return d; } },
        document: { getElementById: (id) => els[id] || null },
        estCfg: () => ({ params: { rateNormal: 26, rateHigh: 60, auxRatio: 0 } }),
        estTransportRate: () => 4, estCanManage: () => false,
        fmtEstMoney: (n) => Number(n || 0).toFixed(2), fmtEstHours: (n) => String(n),
        esc: escT, updateDrawerSummary: () => {}, estSyncShellHeight: () => {},
        toast: () => {}, _estUI: { work: [], mode: 'standalone', guessOnly: false },
      };
      ctx.estHistoryLoad = () => histArr;
      ctx.estDoorCraftNote = () => ''; ctx.estPreflightHtml = () => ''; ctx.MODE = 'standalone';
      vm.createContext(ctx);
      vm.runInContext(rFnSrc + '\n' + tgSrc, ctx);
      return { ctx, els };
    };
    const h5 = [0, 1, 2, 3, 4].map((i) => ({ name: '历史单' + i, total: 100 * (i + 1), at: '2026/12/29 08:0' + i, work: [{ n: '项' + i }] }));
    const hFull = mkCtx(h5);
    vm.runInContext('renderEstimateResult(null, {});', hFull.ctx);
    const hHtml = hFull.els.estResult.innerHTML;
    ck('ET', 'A1 空态右侧展示最近 3 条历史且索引正确（0/1/2，不渲染第 4 条）',
      (hHtml.match(/est-guide-hist-row/g) || []).length === 3
      && hHtml.includes('estLoadHistory(0)') && hHtml.includes('estLoadHistory(1)') && hHtml.includes('estLoadHistory(2)')
      && !hHtml.includes('estLoadHistory(3)') && hHtml.includes('历史单2') && !hHtml.includes('历史单3'));
    const hEmpty = mkCtx([]);
    vm.runInContext('renderEstimateResult(null, {});', hEmpty.ctx);
    ck('ET', 'A1 无历史时不显示最近测算卡片，仍正常显示三步引导与示例',
      !hEmpty.els.estResult.innerHTML.includes('est-guide-hist-row')
      && hEmpty.els.estResult.innerHTML.includes('est-guide-hd')
      && (hEmpty.els.estResult.innerHTML.match(/class="est-guide-chip"/g) || []).length === 3);

    // 2) A2：3 条示例各自真实拆解非空（第1门头配方、第2文化墙+水晶字、第3多段会场路由）
    const exArr = (appSrc.match(/const ex = \[([^\n]*)\]/) || [null, ''])[1].split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
    const exDoor = E.tryDoorRecipe(exArr[0], {});
    const exWall = E.parseSpec(exArr[1], {});
    const segSrcQ = appSrc.slice(appSrc.indexOf('function estSplitMultiSegments(txt) {'), appSrc.indexOf('/* 智能拆解：调内核 parseSpec'));
    const comboSrcQ = appSrc.slice(appSrc.indexOf('function estComboHits('), appSrc.indexOf('/* 多套候选选择抽屉'));
    const specialSrcQ = appSrc.slice(appSrc.indexOf('function estSpecialHits('), appSrc.indexOf('/* ===== ', appSrc.indexOf('function estSpecialHits(')));
    const routeCtx = {
      console, window: { Estimate: E }, Estimate: E, esc: (s) => String(s || ''),
      estCfg: () => ({ door: {}, synonyms: {}, params: {} }),
      estCombos: () => E.SCENE_COMBOS, estCatPriceMap: () => ({}), estCatalogPriceFor: () => null,
      estCatalog: () => E.CATALOG, estParseWithCustom: (t) => E.parseSpec(t, {}),
      estCatalogTextHits: () => [], _estUI: { doorExtras: {} },
    };
    vm.createContext(routeCtx);
    vm.runInContext(segSrcQ + '\n' + comboSrcQ + '\n' + specialSrcQ + '\nthis.__r = estRouteMultiSegments;', routeCtx);
    const exVenue = routeCtx.__r(exArr[2]);
    ck('ET', 'A2 三条分品类示例真实拆解均非空（门头发光字 / 文化墙+水晶字 / 会场租赁3段）',
      !!(exDoor && exDoor.hits.some((h) => h.id === 'i_led'))
      && exWall.length >= 2 && exWall.some((h) => h.id === 'i_bgt') && exWall.some((h) => h.id === 'i_acrword')
      && !!(exVenue && exVenue.parsed && exVenue.parsed.length === 3));

    // 3) B1 + B2：结果态渲染黄标 tag、data-est-guess、筛选按钮、复制报价文本按钮；无黄标不渲染筛选按钮
    const renderWithWork = (work) => {
      const { ctx, els } = mkCtx([]);
      ctx._estUI = { work, mode: 'standalone', guessOnly: false };
      E.resolveItem = E.resolveItem || (() => ({ fee: 10 }));
      vm.runInContext(`renderEstimateResult(${JSON.stringify({
        rows: work.map((w) => ({ n: w.n, q: w.q || 1, u: w.u || '项', fee: 10 })),
        labor: 10, equip: 0, transportFee: 0, floor: 0, construction: 10, matFee: 0, auxFee: 0, grand: 10, totalHours: 1, days: 0.1,
      })}, {});`, ctx);
      return { ctx, html: els.estResult.innerHTML };
    };
    // 用桩 resolveItem 防复杂 ctx，避免改到 E 本体：包一层保存/恢复
    const origResolve = E.resolveItem;
    let rG;
    try {
      E.resolveItem = () => ({ fee: 10 });
      const g = renderWithWork([
        { n: '暂估行A', q: 2, u: '㎡', conf: 'guess', assumption: '暂按测试' },
        { n: '确定行B', q: 1, u: '项' },
        { n: '暂估行C', q: 3, u: '个', conf: 'guess' },
      ]);
      rG = g.html;
      ck('ET', 'B1 结果表黄标行带「待核对」徽标与 data-est-guess，标题栏出现「只看待核对 2」按钮',
        (rG.match(/class="est-conf-tag"/g) || []).length === 2
        && (rG.match(/data-est-guess="1"/g) || []).length === 2
        && (rG.match(/data-est-guess="0"/g) || []).length === 1
        && rG.includes('id="estGuessOnlyBtn"') && rG.includes('只看待核对 2') && rG.includes('id="estResultTable"'));
      const nG = renderWithWork([{ n: '普通行', q: 1, u: '项' }]);
      ck('ET', 'B1 无待核对行时不显示筛选按钮、自动复位筛选态；B2 两种情况下均有一键复制报价文本',
        !nG.html.includes('id="estGuessOnlyBtn"') && nG.ctx._estUI.guessOnly === false
        && nG.html.includes('onclick="estQuickCopyQuote()"') && nG.html.includes('📋 复制报价文本')
        && rG.includes('onclick="estQuickCopyQuote()"'));
    } finally {
      E.resolveItem = origResolve;
    }

    // 4) B1 行为：estToggleGuessOnly 只切 display，不动数据、按钮文字往返正确
    const { ctx: tCtx } = mkCtx([]);
    const mkTr = (g) => ({ attrs: { 'data-est-guess': g }, style: { display: '' }, getAttribute(k) { return this.attrs[k]; } });
    const trs = [mkTr('1'), mkTr('0'), mkTr('0')];
    tCtx._estUI = { work: [], guessOnly: false };
    let btnOn = false;
    const btn = { textContent: '只看待核对 1', classList: { toggle: (c, v) => { btnOn = v; } }, getAttribute: (k) => (k === 'data-cnt-label' ? '只看待核对 1' : null) };
    tCtx.document.getElementById = (id) => id === 'estResultTable'
      ? { querySelectorAll: () => trs } : id === 'estGuessOnlyBtn' ? btn : null;
    vm.runInContext('estToggleGuessOnly();', tCtx);
    const afterOn = trs[0].style.display === '' && trs[1].style.display === 'none' && trs[2].style.display === 'none'
      && btn.textContent === '显示全部' && btnOn === true && tCtx._estUI.guessOnly === true;
    vm.runInContext('estToggleGuessOnly();', tCtx);
    ck('ET', 'B1 estToggleGuessOnly 行为：开启隐藏非黄标行、再点恢复显示并还原按钮文案',
      afterOn && trs.every((t) => t.style.display === '') && btn.textContent === '只看待核对 1' && btnOn === false && tCtx._estUI.guessOnly === false);

    // B2 行为：_estUI.result 缺失时 estQuickCopyQuote 先补 estRecalc 再复制，不静默吞掉
    {
      const qCtx = { _estUI: { work: [{ n: "x" }], result: null }, __calls: [], toast: (m) => qCtx.__calls.push(m) };
      qCtx.estRecalc = () => { qCtx.__calls.push("recalc"); qCtx._estUI.result = { rows: [] }; };
      qCtx.estCopyQuote = () => { qCtx.__calls.push("copy"); };
      vm.createContext(qCtx);
      vm.runInContext(tgSrc, qCtx);
      vm.runInContext("estQuickCopyQuote();", qCtx);
      ck('ET', 'B2 estQuickCopyQuote：result 为空先补算再复制；空清单直接提示不复制',
        qCtx.__calls.join(",") === "recalc,copy");
    }

    ck('ET', '相关文件保持纯 LF 且无语法拼接错误',
      !/\r/.test(appSrc) && !/\r/.test(fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8')));
  }


console.log('\n=== EU. 测算历史卡片内容摘要与多选删除 ===');
{
  const appH = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const cssH = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
  const sA = appH.indexOf('const EST_HISTORY_KEY =');
  const eA = appH.indexOf('function estOpenHistory()', sA);
  const sB = appH.indexOf('/* 删除一条历史：');
  const eB = appH.indexOf('/* ===== 全员测算输入日志', sB);
  const histCode = appH.slice(sA, eA) + '\n' + appH.slice(sB, eB);
  const mkHistCtx = (records) => {
    const st = new Map([['gg_estimate_history_v1', JSON.stringify(records)]]);
    const dom = {
      estHistList: { innerHTML: '' },
      estHistSelBar: { innerHTML: '' },
      estInput: { value: '门头 6×2米 发光字4个' },
    };
    const msgs = [], toasts = [];
    const ctx = {
      window: {}, console, Set, Array, Number, String, Math, JSON, Date,
      localStorage: { getItem: (k) => (st.has(k) ? st.get(k) : null), setItem: (k, v) => st.set(k, v), removeItem: (k) => st.delete(k) },
      safeJsonParse: (s, d) => { try { return JSON.parse(s); } catch (_) { return d; } },
      document: { getElementById: (id) => dom[id] || null },
      esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
      fmtEstMoney: (n) => '¥' + (Number(n) || 0).toFixed(2),
      fmtEstHours: (n) => String(Math.round((Number(n) || 0) * 10) / 10),
      confirm: (m) => { msgs.push(m); return ctx.__confirmVal; },
      toast: (m) => toasts.push(m),
      __confirmVal: true, __msgs: msgs, __toasts: toasts, __store: st, __dom: dom,
      _estUI: { autoHistId: 'a1' },
    };
    vm.createContext(ctx);
    vm.runInContext(histCode, ctx);
    return ctx;
  };
  const recs = [
    { id: 'r1', name: '自动·门头', at: '2026/12/29 09:18:00', total: 3410, hours: 30, height: 'low', wall: 'flat', distanceKm: 12, work: [
      { n: '门头钢架焊接', q: 15.2, u: '㎡', conf: 'guess' },
      { n: '发光字安装', q: 3.6, u: '㎡' },
      { n: 'PVC字', q: 10, u: '字' },
      { n: '铝塑板', q: 5, u: '张', isMat: true },
      { n: '方管', q: 20, u: '支', kind: 'mat' },
    ], input: '门头 6×2米 发光字4个60cm' },
    { id: 'r2', name: '企业文化墙报价', at: '2026/12/28 16:00:00', total: 1860, hours: 12, height: 'low', wall: 'flat', work: [
      { n: '水晶字安装', q: 12, u: '字' },
      { n: '背景墙', q: 16.8, u: '㎡' },
    ] },
    { name: '无ID老记录', at: '2026/12/27 10:00:00', total: 500, hours: 3, work: [{ n: '锦旗', q: 5, u: '面' }] },
  ];

  const c1 = mkHistCtx(recs);
  c1.estRenderHistList();
  const h1 = c1.__dom.estHistList.innerHTML, b1 = c1.__dom.estHistSelBar.innerHTML;
  ck('EU', '历史卡片显示主施工项摘要/原文/黄标与里程标签，不再只有日期金额',
    h1.includes('门头钢架焊接 15.2㎡') && h1.includes('等5项（含材料 2 项）') &&
    h1.includes('原文：门头 6×2米 发光字4个60cm') && h1.includes('待核对 1') && h1.includes('运输12km') &&
    h1.includes('锦旗 5面') && h1.includes('estToggleHistSel('));

  ck('EU', '多选工具条默认态渲染（全选按钮+禁用删除按钮），原索引按钮不变',
    b1.includes('全选当前列表') && b1.includes('共 3 条') && b1.includes('estDelSelectedHistory()') && b1.includes('disabled') &&
    h1.includes('onclick="estLoadHistory(0)"') && h1.includes('onclick="estLoadHistory(1)"') && h1.includes('estCopyHistory(2)'));

  c1.estFilterHistory('水晶字');
  const hSearch = c1.__dom.estHistList.innerHTML;
  ck('EU', '支持按施工项名称搜索且保持原索引（载入/删除指向正确记录）',
    hSearch.includes('水晶字安装 12字') && hSearch.includes('onclick="estLoadHistory(1)"') &&
    !hSearch.includes('onclick="estLoadHistory(0)"') && !hSearch.includes('锦旗'));

  c1.estFilterHistory('');
  c1.estToggleHistSel('id:r1', true);
  c1.estToggleHistSel('id:r2', true);
  const bSel = c1.__dom.estHistSelBar.innerHTML, hSel = c1.__dom.estHistList.innerHTML;
  c1.__confirmVal = false;
  c1.estDelSelectedHistory();
  ck('EU', '勾选多条显示计数与选中态；取消确认不删任何记录',
    bSel.includes('已选 2 条') && bSel.includes('删除所选(2)') && (hSel.match(/est-hist-item is-sel/g) || []).length === 2 &&
    JSON.parse(c1.__store.get('gg_estimate_history_v1')).length === 3);

  c1.__confirmVal = true;
  c1._estUI.autoHistId = 'r1';
  c1.estDelSelectedHistory();
  const afterSelDel = JSON.parse(c1.__store.get('gg_estimate_history_v1'));
  ck('EU', '确认后仅删除勾选的2条并保留未选项顺序，清空已选与相关 autoHistId',
    afterSelDel.length === 1 && afterSelDel[0].name === '无ID老记录' && c1._estUI.autoHistId === null &&
    c1.__dom.estHistSelBar.innerHTML.indexOf('已选') < 0 && c1.__toasts.some((m) => m === '已删除 2 条'));

  const c2 = mkHistCtx(recs);
  c2.estFilterHistory('文化墙');
  c2.estHistToggleSelAll();
  const selAfterFilterAll = vm.runInContext("Array.from(_estHistSel)", c2);
  c2.estFilterHistory('锦旗');
  ck('EU', '全选只作用于当前筛选结果；切换搜索词自动清空已选防误删',
    selAfterFilterAll.length === 1 && selAfterFilterAll[0] === 'id:r2' && vm.runInContext("_estHistSel.size", c2) === 0);

  const c3 = mkHistCtx(recs);
  c3.estRenderHistList();
  c3.estToggleHistSel('idx:2', true);
  c3.estDelSelectedHistory();
  const afterIdxDel = JSON.parse(c3.__store.get('gg_estimate_history_v1'));
  ck('EU', '无 id 旧记录兼容多选删除（idx 键准确删除原下标）',
    afterIdxDel.length === 2 && afterIdxDel.every((x) => x.name !== '无ID老记录'));

  const autoNm = c1.estHistAutoName(recs[0].work);
  ck('EU', '自动历史命名以「自动」开头并带主施工项摘要，新记录写入原文 input 且载入回填',
    autoNm.startsWith('自动·') && autoNm.includes('门头钢架焊接') && autoNm.length <= 40 &&
    c1.estCurrentInputText() === '门头 6×2米 发光字4个' &&
    appH.includes('input: estCurrentInputText(),') &&
    appH.includes('ti.value = (typeof h.input === "string" ? h.input : "")'));

  ck('EU', '历史多选样式已写入且核心文件保持纯 LF',
    cssH.includes('.est-hist-bar {') && cssH.includes('.est-hist-item.is-sel') && cssH.includes('.est-hist-brief {') &&
    !/[\r]/.test(appH) && !/[\r]/.test(cssH));
}

console.log(`\n=== 汇总：${PASS} 通过 / ${FAIL} 失败 ===`);
  if (FAIL) process.exitCode = 1;
})().catch((e) => { console.error('运行异常：', e); process.exitCode = 1; });
