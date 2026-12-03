import { useState, type FormEvent } from 'react';
import type { EnrichedPosition } from '@/types';
import { Button } from '@/components/common/Button';
import { buildPositionClosePlan, formatCloseQuantity, type CloseSelection } from '@/utils/positionClose';
import { formatCurrency, getPnlColorClass } from '@/utils/formatters';

interface Props {
  position: EnrichedPosition;
  onSubmit: (exitPrice: number, selection: CloseSelection) => void;
  onCancel: () => void;
}

export function ClosePositionForm({ position, onSubmit, onCancel }: Props) {
  const [price, setPrice] = useState(position.currentPrice !== null ? String(position.currentPrice) : '');
  const [mode, setMode] = useState<CloseSelection['mode']>('all');
  const [value, setValue] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const selection: CloseSelection = mode === 'all' ? { mode } : { mode, value: Number(value) };
  let plan: ReturnType<typeof buildPositionClosePlan> | null = null;
  let validationError: string | null = null;
  if (price.trim() && (mode === 'all' || value.trim())) {
    try { plan = buildPositionClosePlan(position, Number(price), selection, new Date().toISOString()); }
    catch (error) { validationError = error instanceof Error ? error.message : '请检查输入。'; }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!plan) return;
    try { onSubmit(Number(price), selection); }
    catch (error) { setSaveError(error instanceof Error ? error.message : '保存失败，请重试。'); }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="rounded-app-md bg-surface-secondary p-4">
        <div className="flex justify-between gap-3 text-sm"><span className="font-semibold">{position.symbol} · {position.platform}</span><span className="tabular-nums">持有 {formatCloseQuantity(position.quantity)}</span></div>
        <p className="text-xs text-text-muted mt-2">卖出部分记入历史仓位，未卖出的部分继续保留。</p>
      </div>
      <div>
        <label className="block text-sm text-text-secondary mb-1.5" htmlFor="close-price">实际成交单价 (USD / {position.symbol})</label>
        <input id="close-price" className="input-field" type="number" step="any" min="0" value={price}
          onChange={event => { setPrice(event.target.value); setSaveError(null); }} placeholder="填写每单位的实际卖出价格" autoFocus required />
      </div>
      <div className="flex gap-2" role="group" aria-label="平仓方式">
        {([['all', '全部平仓'], ['quantity', '按数量'], ['amount', '按金额']] as const).map(([key, label]) => (
          <button key={key} type="button" className={`flex-1 py-2 rounded-app-sm text-sm font-medium transition-colors ${mode === key ? 'bg-brand-500 text-white' : 'bg-surface-secondary text-text-secondary'}`}
            aria-pressed={mode === key} onClick={() => { setMode(key); setValue(''); setSaveError(null); }}>{label}</button>
        ))}
      </div>
      {mode !== 'all' && <div>
        <label className="block text-sm text-text-secondary mb-1.5" htmlFor="close-value">{mode === 'amount' ? '卖出金额 (USD，不含手续费)' : `卖出数量 (${position.symbol})`}</label>
        <input id="close-value" className="input-field" type="number" step="any" min="0" value={value} required
          onChange={event => { setValue(event.target.value); setSaveError(null); }} placeholder={mode === 'amount' ? '例如：50' : '填写本次卖出数量'} />
        {mode === 'amount' && <p className="text-xs text-text-muted mt-2">按“卖出金额 ÷ 实际成交单价”换算数量，不是按原买入成本换算。</p>}
      </div>}
      {plan && <dl className="rounded-app-md border border-surface-border p-4 space-y-2 text-sm" aria-label="平仓预览" aria-live="polite">
        <div className="flex justify-between gap-3"><dt className="text-text-secondary">本次卖出数量</dt><dd className="tabular-nums break-all">{formatCloseQuantity(plan.quantity)} {position.symbol}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-text-secondary">卖出金额</dt><dd className="tabular-nums">{formatCurrency(plan.proceeds)}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-text-secondary">剩余数量</dt><dd className="tabular-nums break-all">{formatCloseQuantity(plan.remainingQuantity)} {position.symbol}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-text-secondary">剩余持仓成本</dt><dd className="tabular-nums">{formatCurrency(plan.remainingCost)}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-text-secondary">本次已实现盈亏</dt><dd className={`tabular-nums ${getPnlColorClass(plan.record.realizedPnlAmount)}`}>{formatCurrency(plan.record.realizedPnlAmount)}</dd></div>
      </dl>}
      {(validationError || saveError) && <p role="alert" className="text-sm text-loss">{saveError || validationError}</p>}
      <p className="text-xs text-text-muted">仅记录已成交的卖出，不会向平台下单。现金账户仍单独管理，盈亏暂不计手续费。</p>
      <div className="flex gap-3 pt-2">
        <Button type="button" variant="secondary" className="flex-1" onClick={onCancel}>取消</Button>
        <Button type="submit" className="flex-1" disabled={!plan}>{plan ? (plan.remainingQuantity === 0 ? '确认全部平仓' : '确认部分平仓') : '确认平仓'}</Button>
      </div>
    </form>
  );
}
