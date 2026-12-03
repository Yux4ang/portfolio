import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import ts from 'typescript';

class MemoryStorage {
  values = new Map();
  failOn = null;
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) {
    if (this.failOn === key) { this.failOn = null; throw new Error('QuotaExceededError'); }
    this.values.set(key, value);
  }
  removeItem(key) { this.values.delete(key); }
}
globalThis.localStorage = new MemoryStorage();
function compile(path, imports = {}) {
  let source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  for (const [from, to] of Object.entries(imports)) source = source.replaceAll(`'${from}'`, JSON.stringify(to));
  return `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
}
const configUrl = compile('../src/config/app.ts');
const calculationsUrl = compile('../src/utils/calculations.ts');
const planUrl = compile('../src/utils/positionClose.ts', { './calculations': calculationsUrl });
const storageUrl = compile('../src/services/storage/localStorage.ts', { '@/config/app': configUrl });
const imports = { zustand: import.meta.resolve('zustand'), uuid: import.meta.resolve('uuid'), '@/services/storage/localStorage': storageUrl, '@/utils/calculations': calculationsUrl };
const positionsUrl = compile('../src/store/usePositionStore.ts', imports);
const closedUrl = compile('../src/store/useClosedPositionStore.ts', imports);
const serviceUrl = compile('../src/services/storage/positionClose.ts', {
  uuid: import.meta.resolve('uuid'), '@/config/app': configUrl,
  '@/store/usePositionStore': positionsUrl, '@/store/useClosedPositionStore': closedUrl, '@/utils/positionClose': planUrl,
});
const { APP_CONFIG } = await import(configUrl);
const { usePositionStore } = await import(positionsUrl);
const { useClosedPositionStore } = await import(closedUrl);
const { buildPositionClosePlan, formatCloseQuantity } = await import(planUrl);
const { recordPositionClose } = await import(serviceUrl);
const position = { id: 'btc-okx', symbol: 'BTC', assetType: 'crypto', platform: 'OKX', costPrice: 100000, quantity: .001, purchasedAt: '2025-01-01', createdAt: '2025-01-02T00:00:00Z', updatedAt: '2025-01-02T00:00:00Z', note: 'original note' };
const other = { ...position, id: 'btc-other', platform: 'Binance' };
const date = '2026-12-04T00:00:00Z';
const approximately = (actual, expected) => assert.ok(Math.abs(actual - expected) <= Math.max(Math.abs(expected), 1e-300) * 1e-12, `${actual} != ${expected}`);

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage();
  usePositionStore.setState({ positions: [structuredClone(position), structuredClone(other)] });
  useClosedPositionStore.setState({ closedPositions: [] });
  localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(usePositionStore.getState().positions));
  localStorage.setItem(APP_CONFIG.cashAccountsStorageKey, '[{"existing":"cash and history"}]');
  localStorage.setItem(APP_CONFIG.assetSnapshotsStorageKey, '[{"existing":"snapshot"}]');
});

test('selling $50 from $100 BTC retains half the quantity and cost', () => {
  const plan = buildPositionClosePlan(position, 100000, { mode: 'amount', value: 50 }, date);
  approximately(plan.quantity, .0005);
  approximately(plan.remainingQuantity, .0005);
  approximately(plan.proceeds, 50);
  approximately(plan.remainingCost, 50);
  assert.equal(plan.record.realizedPnlAmount, 0);
  assert.equal(plan.record.openedAt, position.purchasedAt);
  assert.deepEqual(plan.remainingPosition, { ...position, quantity: .0005, updatedAt: date });
});

test('amount conversion uses execution price and apportions cost correctly', () => {
  const plan = buildPositionClosePlan(position, 125000, { mode: 'amount', value: 50 }, date);
  approximately(plan.quantity, .0004);
  approximately(plan.remainingQuantity, .0006);
  approximately(plan.remainingCost, 60);
  approximately(plan.record.realizedPnlAmount, 10);
  approximately(plan.record.realizedPnlPercent, 25);
  approximately(plan.record.costPrice * plan.record.quantity + plan.remainingCost, 100);
});

test('quantity mode, fractional shares, and full closure remain supported', () => {
  const partial = buildPositionClosePlan({ ...position, assetType: 'stock', symbol: 'AAPL', quantity: 1.5, costPrice: 100 }, 120, { mode: 'quantity', value: .5 }, date);
  assert.equal(partial.remainingQuantity, 1);
  assert.equal(partial.record.realizedPnlAmount, 10);
  assert.equal(buildPositionClosePlan(position, 100000, { mode: 'all' }, date).remainingPosition, null);
  assert.equal(buildPositionClosePlan(position, 50000, { mode: 'amount', value: 50 }, date).remainingPosition, null);
});

test('invalid prices, quantities, overselling, and overflow are rejected', () => {
  for (const price of [0, -1, NaN, Infinity]) assert.throws(() => buildPositionClosePlan(position, price, { mode: 'all' }, date));
  for (const mode of ['quantity', 'amount']) {
    for (const value of [0, -1, NaN, Infinity]) assert.throws(() => buildPositionClosePlan(position, 100000, { mode, value }, date));
  }
  assert.throws(() => buildPositionClosePlan(position, 100000, { mode: 'quantity', value: .002 }, date), /超过/);
  assert.throws(() => buildPositionClosePlan(position, 100000, { mode: 'amount', value: 101 }, date), /超过/);
  assert.throws(() => buildPositionClosePlan({ ...position, quantity: 2 }, 1e308, { mode: 'all' }, date), /金额过大/);
});

test('tiny crypto quantities are not rounded to a complete sale or displayed as zero', () => {
  const plan = buildPositionClosePlan({ ...position, quantity: 1e-18 }, 100000, { mode: 'quantity', value: 5e-19 }, date);
  approximately(plan.remainingQuantity, 5e-19);
  assert.notEqual(formatCloseQuantity(plan.quantity), '0');
  const exact = buildPositionClosePlan({ ...position, quantity: .3 }, 10, { mode: 'quantity', value: .1 * 3 }, date);
  assert.equal(exact.remainingQuantity, 0);
});

test('partial closure persists both records, preserves other platforms and does not change cash', () => {
  const cash = localStorage.getItem(APP_CONFIG.cashAccountsStorageKey);
  const snapshots = localStorage.getItem(APP_CONFIG.assetSnapshotsStorageKey);
  recordPositionClose(position, 100000, { mode: 'amount', value: 50 });
  const [remaining, untouched] = usePositionStore.getState().positions;
  assert.equal(remaining.id, position.id);
  assert.equal(remaining.costPrice, position.costPrice);
  assert.equal(remaining.createdAt, position.createdAt);
  assert.equal(remaining.purchasedAt, position.purchasedAt);
  approximately(remaining.quantity, .0005);
  assert.deepEqual(untouched, other);
  const closed = useClosedPositionStore.getState().closedPositions;
  assert.equal(closed.length, 1);
  approximately(closed[0].quantity, .0005);
  assert.equal(closed[0].platform, 'OKX');
  assert.deepEqual(JSON.parse(localStorage.getItem(APP_CONFIG.storageKey)), [remaining, other]);
  assert.deepEqual(JSON.parse(localStorage.getItem(APP_CONFIG.closedPositionsStorageKey)), closed);
  assert.equal(localStorage.getItem(APP_CONFIG.cashAccountsStorageKey), cash);
  assert.equal(localStorage.getItem(APP_CONFIG.assetSnapshotsStorageKey), snapshots);
});

test('repeated partial closures and final full closure conserve quantity and create unique history IDs', () => {
  recordPositionClose(position, 100000, { mode: 'amount', value: 50 });
  recordPositionClose(usePositionStore.getState().positions[0], 100000, { mode: 'amount', value: 25 });
  recordPositionClose(usePositionStore.getState().positions[0], 100000, { mode: 'all' });
  assert.deepEqual(usePositionStore.getState().positions, [other]);
  const records = useClosedPositionStore.getState().closedPositions;
  assert.equal(records.length, 3);
  assert.equal(new Set(records.map(record => record.id)).size, 3);
  approximately(records.reduce((sum, record) => sum + record.quantity, 0), position.quantity);
});

test('stale and missing positions reject a second submission', () => {
  recordPositionClose(position, 100000, { mode: 'amount', value: 50 });
  assert.throws(() => recordPositionClose(position, 100000, { mode: 'amount', value: 50 }), /已被修改/);
  const current = usePositionStore.getState().positions[0];
  recordPositionClose(current, 100000, { mode: 'all' });
  assert.throws(() => recordPositionClose(current, 100000, { mode: 'all' }), /不存在/);
  assert.equal(useClosedPositionStore.getState().closedPositions.length, 2);
});

test('first or second write failures preserve holdings and history, including absent history storage', () => {
  const beforePositions = structuredClone(usePositionStore.getState().positions);
  const beforeStorage = new Map(localStorage.values);
  for (const key of [APP_CONFIG.closedPositionsStorageKey, APP_CONFIG.storageKey]) {
    localStorage.failOn = key;
    assert.throws(() => recordPositionClose(position, 100000, { mode: 'amount', value: 50 }), /未变更/);
    assert.deepEqual(localStorage.values, beforeStorage);
    assert.deepEqual(usePositionStore.getState().positions, beforePositions);
    assert.deepEqual(useClosedPositionStore.getState().closedPositions, []);
  }
});

test('rollback also preserves previously saved history', () => {
  recordPositionClose(position, 100000, { mode: 'amount', value: 50 });
  const beforeStorage = new Map(localStorage.values);
  const beforeHistory = structuredClone(useClosedPositionStore.getState().closedPositions);
  localStorage.failOn = APP_CONFIG.storageKey;
  assert.throws(() => recordPositionClose(usePositionStore.getState().positions[0], 100000, { mode: 'all' }), /未变更/);
  assert.deepEqual(localStorage.values, beforeStorage);
  assert.deepEqual(useClosedPositionStore.getState().closedPositions, beforeHistory);
});
