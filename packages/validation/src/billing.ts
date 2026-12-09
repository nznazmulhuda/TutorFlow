import { z } from 'zod';
import { enrollmentDate, minorUnits } from './common.ts';
import { addCalendarDays } from './scheduling.ts';

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const plan = {
  // Use a new plan version rather than rewriting already issued periods.
  versionId: id,
  startsOn: enrollmentDate,
  amountMinor: minorUnits.refine((value) => value > 0),
  dueAfterDays: z.number().int().min(0).max(366).default(0),
};
export const billingPlan = z.discriminatedUnion('kind', [
  z.strictObject({ ...plan, kind: z.literal('calendar-month') }),
  z.strictObject({ ...plan, kind: z.literal('joining-month') }),
  z.strictObject({
    ...plan,
    kind: z.literal('class-based'),
    classesPerCycle: z.number().int().min(1).max(366),
  }),
]);
export type BillingPlan = z.output<typeof billingPlan>;
export type BillingPeriod = {
  key: string;
  opensOn: string;
  closesOn: string;
  dueOn: string;
  amountMinor: number;
};

function integerSum(values: number[]) {
  const sum = values.reduce((total, value) => total + BigInt(minorUnits.parse(value)), 0n);
  if (sum > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Billing amount is too large.');
  return Number(sum);
}

function anchoredMonth(date: string, offset: number, anchorDay: number) {
  const first = new Date(date.slice(0, 7) + '-01T00:00:00Z');
  first.setUTCMonth(first.getUTCMonth() + offset);
  const after = new Date(first.getTime());
  after.setUTCMonth(after.getUTCMonth() + 1);
  after.setUTCDate(0);
  first.setUTCDate(Math.min(anchorDay, after.getUTCDate()));
  return enrollmentDate.parse(first.toISOString().slice(0, 10));
}

export function monthlyBillingPeriod(
  plan: Exclude<BillingPlan, { kind: 'class-based' }>,
  cycle: number,
): BillingPeriod {
  if (!Number.isInteger(cycle) || cycle < 0 || cycle > 1200) {
    throw new RangeError('Cycle must be between 0 and 1200.');
  }
  const anchor = plan.kind === 'calendar-month' ? 1 : Number(plan.startsOn.slice(8));
  const boundary = anchoredMonth(plan.startsOn, cycle, anchor);
  const opensOn = cycle === 0 ? plan.startsOn : boundary;
  const closesOn = addCalendarDays(anchoredMonth(plan.startsOn, cycle + 1, anchor), -1);
  return {
    key: plan.versionId + ':' + plan.kind + ':' + boundary,
    opensOn,
    closesOn,
    dueOn: addCalendarDays(closesOn, plan.dueAfterDays),
    amountMinor: plan.amountMinor,
  };
}

export const billableClass = z.strictObject({ id, on: enrollmentDate });

export function classBillingPeriods(
  plan: Extract<BillingPlan, { kind: 'class-based' }>,
  sessions: ReadonlyArray<z.input<typeof billableClass>>,
): Array<BillingPeriod & { sessionIds: string[] }> {
  const unique = new Map<string, z.output<typeof billableClass>>();
  for (const entry of sessions) {
    const session = billableClass.parse(entry);
    if (session.on < plan.startsOn) continue;
    const previous = unique.get(session.id);
    if (previous && previous.on !== session.on)
      throw new Error('Conflicting dates for the same class.');
    unique.set(session.id, session);
  }
  const ordered = [...unique.values()].sort((a, b) => {
    if (a.on !== b.on) return a.on < b.on ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const periods: Array<BillingPeriod & { sessionIds: string[] }> = [];
  for (
    let offset = 0;
    offset + plan.classesPerCycle <= ordered.length;
    offset += plan.classesPerCycle
  ) {
    const cycle = ordered.slice(offset, offset + plan.classesPerCycle);
    const first = cycle[0]!;
    const last = cycle[cycle.length - 1]!;
    periods.push({
      key: plan.versionId + ':class-based:' + first.id,
      opensOn: first.on,
      closesOn: last.on,
      dueOn: addCalendarDays(last.on, plan.dueAfterDays),
      amountMinor: plan.amountMinor,
      sessionIds: cycle.map((session) => session.id),
    });
  }
  return periods;
}

export function invoiceBalance(
  amountMinor: number,
  discountsMinor: number[],
  allocatedMinor: number[],
) {
  const amount = minorUnits.parse(amountMinor);
  const net = amount - Math.min(amount, integerSum(discountsMinor));
  const paid = integerSum(allocatedMinor);
  const balanceMinor = Math.max(0, net - paid);
  return {
    totalMinor: net,
    paidMinor: Math.min(paid, net),
    balanceMinor,
    advanceMinor: Math.max(0, paid - net),
  };
}

export const issuedInvoice = z.strictObject({
  key: z.string().min(1).max(210),
  studentId: id,
  versionId: id,
  opensOn: enrollmentDate,
  closesOn: enrollmentDate,
  dueOn: enrollmentDate,
  amountMinor: minorUnits.refine((value) => value > 0),
  sessionIds: z.array(id).max(366),
});
export type IssuedInvoice = z.output<typeof issuedInvoice>;

export function invoicesThrough(
  studentId: string,
  plans: readonly BillingPlan[],
  alreadyIssued: readonly IssuedInvoice[],
  sessions: readonly z.input<typeof billableClass>[],
  through: string,
): IssuedInvoice[] {
  id.parse(studentId);
  enrollmentDate.parse(through);
  const versions = [...plans].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const issued = alreadyIssued.filter((row) => row.studentId === studentId);
  const keys = new Set(issued.map((row) => row.key));
  const consumed = new Set(issued.flatMap((row) => row.sessionIds));
  const candidates: IssuedInvoice[] = [];
  for (const [index, plan] of versions.entries()) {
    if (plan.startsOn > through) break;
    const next = versions[index + 1];
    const limit = next && next.startsOn <= through ? addCalendarDays(next.startsOn, -1) : through;
    if (plan.kind === 'class-based') {
      const periods = classBillingPeriods(
        plan,
        sessions.filter((row) => row.on <= limit && !consumed.has(row.id)),
      );
      for (const period of periods) {
        if (keys.has(period.key)) continue;
        candidates.push(issuedInvoice.parse({ ...period, studentId, versionId: plan.versionId }));
        keys.add(period.key);
        for (const session of period.sessionIds) consumed.add(session);
      }
      continue;
    }

    // Do not issue a fractional cycle implicitly when a plan changes mid-period.
    // Any agreed prorating belongs in a separate, explicit billing adjustment.
    for (let cycle = 0; cycle <= 1200; cycle++) {
      const period = monthlyBillingPeriod(plan, cycle);
      if (period.closesOn > limit) break;
      if (keys.has(period.key)) continue;
      candidates.push(
        issuedInvoice.parse({ ...period, studentId, versionId: plan.versionId, sessionIds: [] }),
      );
      keys.add(period.key);
    }
  }
  return candidates;
}
