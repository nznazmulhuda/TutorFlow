import { taka } from '../src/billing/format-taka';

test('passes a number, never a BigInt, to the Android-compatible formatter', () => {
  const realFormat = Intl.NumberFormat;
  const nativeLike = jest.spyOn(Intl, 'NumberFormat').mockImplementation((locales) => {
    const real = new realFormat(locales);
    return {
      format(value: number) {
        if (typeof value !== 'number') throw new TypeError('Cannot convert BigInt to number');
        return real.format(value);
      },
    } as Intl.NumberFormat;
  });
  try {
    expect(taka(0)).toBe('৳0.00');
    expect(taka(123456)).toBe('৳1,234.56');
    expect(taka(-1)).toBe('-৳0.01');
    expect(taka(Number.MAX_SAFE_INTEGER).replaceAll(',', '')).toBe('৳90071992547409.91');
  } finally {
    nativeLike.mockRestore();
  }
});
