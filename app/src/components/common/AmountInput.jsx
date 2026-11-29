import { useRef } from 'react';
import { formatAmountInput, normalizeAmountInput } from '../../lib/amountInput';

// Keep form state numeric and unformatted while showing separators to the user.
export default function AmountInput({
  value,
  onChange,
  min: _min,
  max: _max,
  step: _step,
  inputMode,
  ...props
}) {
  const inputRef = useRef(null);
  const change = (event) => {
    const input = event.target;
    const caret = input.selectionStart ?? input.value.length;
    const beforeCaret = normalizeAmountInput(input.value.slice(0, caret));
    const raw = normalizeAmountInput(input.value);
    const formatted = formatAmountInput(raw);
    const nextCaret = formatAmountInput(beforeCaret).length;
    input.value = formatted;
    onChange({ target: { value: raw } });
    requestAnimationFrame(() => {
      if (inputRef.current === document.activeElement)
        inputRef.current.setSelectionRange(nextCaret, nextCaret);
    });
  };
  return (
    <input
      {...props}
      ref={inputRef}
      type="text"
      inputMode={inputMode || 'decimal'}
      value={formatAmountInput(value)}
      onChange={change}
    />
  );
}
