import { v4 as uuidv4 } from 'uuid';
import type { ClosedPosition, Position } from '@/types';
import { APP_CONFIG } from '@/config/app';
import { usePositionStore } from '@/store/usePositionStore';
import { useClosedPositionStore } from '@/store/useClosedPositionStore';
import { buildPositionClosePlan, type CloseSelection } from '@/utils/positionClose';

/** Record a sale and its remaining holding together. Cash accounts are managed separately. */
export function recordPositionClose(expected: Position, exitPrice: number, selection: CloseSelection): void {
  const positions = usePositionStore.getState().positions;
  const current = positions.find(position => position.id === expected.id);
  if (!current) throw new Error('此仓位已不存在，请关闭弹窗并刷新列表。');
  if (current.updatedAt !== expected.updatedAt || current.quantity !== expected.quantity || current.costPrice !== expected.costPrice) {
    throw new Error('此仓位已被修改，请重新打开平仓窗口后再操作。');
  }
  const plan = buildPositionClosePlan(current, exitPrice, selection, new Date().toISOString());
  const record: ClosedPosition = { ...plan.record, id: uuidv4() };
  const nextPositions = plan.remainingPosition
    ? positions.map(position => position.id === current.id ? plan.remainingPosition! : position)
    : positions.filter(position => position.id !== current.id);
  const closedPositions = [record, ...useClosedPositionStore.getState().closedPositions];
  const writes: Array<[string, string]> = [
    [APP_CONFIG.closedPositionsStorageKey, JSON.stringify(closedPositions)],
    [APP_CONFIG.storageKey, JSON.stringify(nextPositions)],
  ];
  const previous = writes.map(([key]) => [key, localStorage.getItem(key)] as const);
  const written: number[] = [];
  try {
    writes.forEach(([key, value], index) => { localStorage.setItem(key, value); written.push(index); });
  } catch {
    let rollbackFailed = false;
    for (const index of written.reverse()) {
      const [key, value] = previous[index];
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch { rollbackFailed = true; }
    }
    throw new Error(rollbackFailed
      ? '保存失败，部分数据未能恢复。请先下载完整备份并核对仓位与历史记录，勿重复提交。'
      : '保存失败，仓位和历史记录未变更，请检查浏览器存储空间后重试。');
  }
  usePositionStore.setState({ positions: nextPositions });
  useClosedPositionStore.setState({ closedPositions });
}
