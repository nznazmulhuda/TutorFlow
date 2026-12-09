export function taka(value: number) {
  if (!Number.isSafeInteger(value)) throw new RangeError('Invalid BDT minor-unit amount.');
  const signed = BigInt(value);
  const absolute = signed < 0n ? -signed : signed;
  // Hermes' native NumberFormat accepts Number, but not BigInt. The integer
  // division result is guaranteed to remain safe; preserve the cents exactly.
  const whole = Number(absolute / 100n);
  const cents = String(absolute % 100n).padStart(2, '0');
  return (
    (signed < 0n ? '-' : '') + '৳' + new Intl.NumberFormat('en-BD').format(whole) + '.' + cents
  );
}
