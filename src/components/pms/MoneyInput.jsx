"use client";

import { useLayoutEffect, useRef } from "react";

// A money field that groups thousands with commas as it is typed (owner,
// 2026-12-06: "all monetary figures across the PMS should be auto
// pre-formatted with commas (even while typing in a field)").
//
// `onChange` still receives the plain digits ("43625"), never the commas, so
// every page's existing Number()/validation code keeps working; only what the
// desk sees is grouped. A decimal point is allowed only where the field
// already took kobo (`allowDecimal`).
export function formatMoneyInput(raw, { allowDecimal = false, maxDecimals = 2, grouped = true } = {}) {
  const cleaned = String(raw ?? "").replace(/[^\d.]/g, "");
  if (!allowDecimal) {
    const digits = cleaned.replace(/\./g, "");
    return grouped ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : digits;
  }
  const [whole, ...rest] = cleaned.split(".");
  const digits = rest.join("").slice(0, maxDecimals);
  const groupedWhole = (whole || "").replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const plainWhole = (whole || "").replace(/^0+(?=\d)/, "");
  return rest.length ? `${grouped ? groupedWhole || "0" : plainWhole || "0"}.${digits}` : grouped ? groupedWhole : plainWhole;
}

const countTyped = (text, upto, allowDecimal) => {
  let n = 0;
  for (let i = 0; i < text.length && i < upto; i += 1) {
    if (/\d/.test(text[i]) || (allowDecimal && text[i] === ".")) n += 1;
  }
  return n;
};

export default function MoneyInput({
  value,
  onChange,
  allowDecimal = false,
  maxDecimals = 2,
  grouped = true,
  className = "",
  // Native number-input props that have no meaning on a text field.
  min: _min,
  max: _max,
  step: _step,
  ...rest
}) {
  const ref = useRef(null);
  const caretDigits = useRef(null);
  const formatted = formatMoneyInput(value, { allowDecimal, maxDecimals, grouped });

  // Put the caret back after the same number of digits it was after, so
  // typing in the middle of a figure doesn't jump to the end.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || caretDigits.current === null) return;
    const target = caretDigits.current;
    caretDigits.current = null;
    let seen = 0;
    let pos = formatted.length;
    for (let i = 0; i < formatted.length; i += 1) {
      if (/\d/.test(formatted[i]) || (allowDecimal && formatted[i] === ".")) seen += 1;
      if (seen === target) {
        pos = i + 1;
        break;
      }
    }
    try {
      el.setSelectionRange(pos, pos);
    } catch {
      // Not a focused text field any more; nothing to restore.
    }
  }, [formatted, allowDecimal, grouped]);
  const handleChange = (event) => {
    const raw = event.target.value;
    const caret = event.target.selectionStart ?? raw.length;
    caretDigits.current = countTyped(raw, caret, allowDecimal);
    const noCommas = raw.replace(/,/g, "");
    const cleaned = allowDecimal
      ? noCommas.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1")
      : noCommas.replace(/[^\d]/g, "");
    onChange(cleaned);
  };

  return (
    <input
      {...rest}
      ref={ref}
      type="text"
      inputMode={allowDecimal ? "decimal" : "numeric"}
      autoComplete="off"
      value={formatted}
      onChange={handleChange}
      className={className}
    />
  );
}
