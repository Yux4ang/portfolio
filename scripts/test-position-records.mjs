import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import ts from 'typescript';

// Real store actions, using disposable storage rather than any browser records.
class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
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
const storageUrl = compile('../src/services/storage/localStorage.ts', { '@/config/app': configUrl });
const imports = { zustand: import.meta.resolve('zustand'), uuid: import.meta.resolve('uuid'), '@/services/storage/localStorage': storageUrl };
const { APP_CONFIG } = await import(configUrl);
const { usePositionStore } = await import(compile('../src/store/usePositionStore.ts', imports));
const { useCashStore } = await import(compile('../src/store/useCashStore.ts', imports));
const { loadPositions } = await import(storageUrl);
const input = { symbol: 'aapl', platform: 'IBKR', assetType: 'stock', costPrice: 100, quantity: 2, purchasedAt: '2026-01-03' };

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage();
  usePositionStore.setState({ positions: [] });
  useCashStore.setState({ accounts: [] });
  useCashStore.getState().addAccount({ name: '现金账户', platform: 'IBKR', balance: 1000 });
  const account = useCashStore.getState().accounts[0];
  useCashStore.getState().updateAccount(account.id, { name: account.name, platform: account.platform, balance: 797.5 }, '此前记录的买入扣款');
  localStorage.setItem(APP_CONFIG.closedPositionsStorageKey, '[{"id":"existing-history"}]');
  localStorage.setItem(APP_CONFIG.assetSnapshotsStorageKey, '[{"id":"existing-snapshot"}]');
});

test('adding a position leaves cash, previous deductions, and other records intact', () => {
  const beforeAccounts = structuredClone(useCashStore.getState().accounts);
  const beforeStorage = new Map(localStorage.values);
  usePositionStore.getState().addPosition(input);
  const position = usePositionStore.getState().positions[0];
  assert.equal(position.symbol, 'AAPL');
  assert.equal(position.purchasedAt, input.purchasedAt);
  assert.equal(position.costPrice, input.costPrice);
  assert.deepEqual(loadPositions(), [position]);
  assert.deepEqual(useCashStore.getState().accounts, beforeAccounts);
  for (const [key, value] of beforeStorage) assert.equal(localStorage.getItem(key), value);
});

test('positions can be added without sufficient cash or a matching cash account', () => {
  const before = localStorage.getItem(APP_CONFIG.cashAccountsStorageKey);
  usePositionStore.getState().addPosition({ ...input, costPrice: 10000 });
  usePositionStore.getState().addPosition({ ...input, platform: 'Other platform' });
  useCashStore.setState({ accounts: [] });
  usePositionStore.getState().addPosition(input);
  assert.equal(usePositionStore.getState().positions.length, 3);
  assert.equal(localStorage.getItem(APP_CONFIG.cashAccountsStorageKey), before);
});

test('editing and deleting a position also leave cash history unchanged', () => {
  usePositionStore.getState().addPosition(input);
  const position = usePositionStore.getState().positions[0];
  const beforeAccounts = structuredClone(useCashStore.getState().accounts);
  const beforeCash = localStorage.getItem(APP_CONFIG.cashAccountsStorageKey);
  usePositionStore.getState().updatePosition(position.id, { ...input, quantity: 3, platform: 'Another broker' });
  assert.equal(loadPositions()[0].quantity, 3);
  usePositionStore.getState().deletePosition(position.id);
  assert.deepEqual(loadPositions(), []);
  assert.deepEqual(useCashStore.getState().accounts, beforeAccounts);
  assert.equal(localStorage.getItem(APP_CONFIG.cashAccountsStorageKey), beforeCash);
});
