import type { Position } from '@/types';
import { buildClosedPosition } from './calculations';

export type CloseSelection = { mode: 'all' } | { mode: 'quantity' | 'amount'; value: number };

/** USD amount means gross sale proceeds at the entered execution price, not original cost. */
export function buildPositionClosePlan(position: Position, exitPrice: number, selection: CloseSelection, closedAt: string) {
  if (!Number.isFinite(exitPrice) || exitPrice <= 0) throw new Error('请输入大于 0 的实际成交单价。');
  if (!Number.isFinite(position.quantity) || position.quantity <= 0 || !Number.isFinite(position.costPrice) || position.costPrice < 0) {
    throw new Error('原仓位的数量或成本无效，请先编辑修正。');
  }
  const requested = selection.mode === 'all' ? position.quantity
    : selection.mode === 'amount' ? selection.value / exitPrice : selection.value;
  if (selection.mode !== 'all' && (!Number.isFinite(selection.value) || selection.value <= 0)) {
    throw new Error(selection.mode === 'amount' ? '请输入大于 0 的卖出金额。' : '请输入大于 0 的卖出数量。');
  }
  if (!Number.isFinite(requested) || requested <= 0) throw new Error('卖出数量无效，请检查成交价和金额。');
  const tolerance = Math.max(position.quantity, requested) * Number.EPSILON * 8;
  if (requested - position.quantity > tolerance) throw new Error('卖出数量超过此仓位的持有数量，请减少金额或数量。');
  const quantity = Math.abs(position.quantity - requested) <= tolerance ? position.quantity : requested;
  const remainingQuantity = quantity === position.quantity ? 0 : position.quantity - quantity;
  if (remainingQuantity === position.quantity) throw new Error('卖出数量过小，无法准确记录，请检查输入。');
  const proceeds = quantity * exitPrice;
  const remainingCost = remainingQuantity * position.costPrice;
  if (!Number.isFinite(proceeds) || !Number.isFinite(remainingCost)) throw new Error('金额过大，无法记录，请检查输入。');
  const record = buildClosedPosition({ ...position, quantity }, exitPrice, closedAt);
  if (![record.realizedPnlAmount, record.realizedPnlPercent, record.holdingDays, record.annualizedReturnPercent].every(Number.isFinite)) {
    throw new Error('无法计算平仓收益，请检查仓位购入日期和价格。');
  }
  return {
    quantity, remainingQuantity, proceeds, remainingCost,
    record,
    remainingPosition: remainingQuantity === 0 ? null : { ...position, quantity: remainingQuantity, updatedAt: closedAt },
  };
}

export function formatCloseQuantity(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumSignificantDigits: 15 }).format(value);
}
