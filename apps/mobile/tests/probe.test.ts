import { probeLabel } from '../src/probe';

test('reports the saved sample count', () => {
  expect(probeLabel(2)).toBe('Saved samples: 2');
});
