import { expect, test } from 'vitest';
import { whatsappNumber } from './phone.ts';

test.each([
  ['01711-000 000', '8801711000000'],
  ['1711000000', '8801711000000'],
  ['+880 1711 000000', '8801711000000'],
  ['8801711000000', '8801711000000'],
  ['00971 50 000 0000', '971500000000'],
  ['+1 (202) 555-0100', '12025550100'],
])('reads %s as the WhatsApp number %s', (phone, expected) => {
  expect(whatsappNumber(phone)).toBe(expected);
});
