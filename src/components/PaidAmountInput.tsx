import { useState } from 'react';

const PAYMENT_METHODS = [
  '💳 Credit card',
  '🏰 Disney Visa',
  '🏦 Debit card',
  '💵 Cash',
  '🎁 Gift card',
  '⭐ Rewards / points',
  '📱 Venmo / PayPal',
  'Other',
];

interface Props {
  /** Total currently recorded as paid for the category. */
  value: number;
  onCommit: (amount: number) => void;
  paymentMethod?: string;
  onPaymentMethodChange: (method: string | undefined) => void;
}

/** Inline "Paid $___ with [method]" controls. The amount saves on blur or Enter. */
export default function PaidAmountInput({ value, onCommit, paymentMethod, onPaymentMethodChange }: Props) {
  // Draft text while the user is typing; otherwise show the stored value.
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? (value ? String(value) : '');

  const commit = () => {
    const amount = parseFloat(text);
    const next = Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0;
    setDraft(null);
    if (next !== value) onCommit(next);
  };

  return (
    <div className="flex items-center gap-2 flex-wrap justify-end text-xs text-green-700">
      <label className="flex items-center gap-1">
        <span>Paid $</span>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={text}
          placeholder="0.00"
          aria-label="Amount paid"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          onFocus={(e) => e.target.select()}
          className="w-24 border border-green-300 bg-green-50 rounded px-2 py-0.5 text-sm text-right text-gray-800 focus:outline-none focus:ring-1 focus:ring-green-500"
        />
      </label>
      <select
        value={paymentMethod ?? ''}
        aria-label="Payment method"
        onChange={(e) => onPaymentMethodChange(e.target.value || undefined)}
        className={`border rounded px-1.5 py-0.5 text-sm focus:outline-none focus:ring-1 focus:ring-green-500 ${
          paymentMethod ? 'border-green-300 bg-green-50 text-gray-800' : 'border-gray-300 bg-white text-gray-400'
        }`}
      >
        <option value="">Paid with…</option>
        {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
    </div>
  );
}
