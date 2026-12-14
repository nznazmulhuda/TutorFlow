/**
 * The number WhatsApp expects: country code first, digits only.
 * A local number such as 01711-000000 is read as a Bangladeshi one.
 */
export function whatsappNumber(phone: string) {
  const international = phone.trim().startsWith('+');
  const digits = phone.replace(/\D/g, '');
  if (international) return digits;
  if (digits.startsWith('00')) return digits.slice(2);
  if (/^01\d{9}$/.test(digits)) return '88' + digits;
  if (/^1\d{9}$/.test(digits)) return '880' + digits;
  return digits;
}
