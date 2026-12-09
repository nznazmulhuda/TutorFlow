import { decimalBdt, receiptDetails, type LedgerEvent } from '@tutorflow/validation';
import { Text, View } from 'react-native';
import { useAppearance } from '../workspace/appearance';
import { Choice, taka } from './controls';

export function downloadLocalFile(filename: string, contents: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function Receipt({
  studentName,
  tutorName,
  payment,
  events,
}: {
  studentName: string;
  tutorName: string;
  payment: Extract<LedgerEvent, { kind: 'payment' }>;
  events: readonly LedgerEvent[];
}) {
  const { palette } = useAppearance();
  const details = receiptDetails(payment, events);
  const reversalDate = details.reversal?.on;
  const state = reversalDate ? 'Reversed on ' + reversalDate : 'Recorded';
  const lines = [
    'TutorFlow | Tuition payment receipt',
    'Receipt: ' + details.reference,
    'Status: ' + state,
    'Student: ' + studentName,
    'Tutor: ' + tutorName,
    'Payment date: ' + payment.on,
    'Method: ' + payment.method,
    'Amount received: BDT ' + decimalBdt(payment.amountMinor),
    'Originally allocated: BDT ' + decimalBdt(details.allocatedMinor),
    'Originally unallocated: BDT ' + decimalBdt(details.advanceMinor),
    ...payment.allocations.map(
      ({ invoiceKey, amountMinor }) => 'Invoice ' + invoiceKey + ': BDT ' + decimalBdt(amountMinor),
    ),
    ...(reversalDate ? ['This payment is no longer applied to the balance.'] : []),
  ];
  return (
    <View className="gap-2 rounded-xl border p-3" style={{ borderColor: palette.border }}>
      <Text accessibilityRole="header" className="font-semibold" style={{ color: palette.text }}>
        Payment receipt
      </Text>
      <Text selectable style={{ color: palette.secondary }}>
        Reference: {details.reference}
      </Text>
      <Text style={{ color: reversalDate ? palette.danger : palette.accent }}>{state}</Text>
      <Text style={{ color: palette.secondary }}>
        {studentName} · {payment.on} · {payment.method}
      </Text>
      <Text style={{ color: palette.text }}>Received: {taka(payment.amountMinor)}</Text>
      <Text style={{ color: palette.secondary }}>
        Originally allocated: {taka(details.allocatedMinor)}
      </Text>
      <Text style={{ color: palette.secondary }}>
        Originally unallocated: {taka(details.advanceMinor)}
      </Text>
      {reversalDate && (
        <Text style={{ color: palette.secondary }}>
          This payment is no longer applied to the balance.
        </Text>
      )}
      <Choice
        title="Download receipt (TXT)"
        onPress={() =>
          downloadLocalFile(
            details.reference + '.txt',
            lines.join('\n') + '\n',
            'text/plain;charset=utf-8',
          )
        }
      />
    </View>
  );
}
