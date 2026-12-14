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
  /** Last day of the tuition. No later cycle or class is billed. */
  endsOn: enrollmentDate.optional(),
  /** Each tuition of a student has its own chain of plan versions. */
  enrollmentId: id.optional(),
  /** Already taken off amountMinor; kept so the teacher can see it. */
  discountMinor: minorUnits.optional(),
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

export const billableClass = z.strictObject({
  id,
  on: enrollmentDate,
  enrollmentId: id.optional(),
});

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

export const billingPause = z
  .strictObject({
    id,
    studentId: id,
    startsOn: enrollmentDate,
    endsOn: enrollmentDate,
    reason: z.string().trim().min(1).max(500),
  })
  .refine(
    (entry) => entry.endsOn >= entry.startsOn,
    'End date must be on or after the start date.',
  );
export type BillingPause = z.output<typeof billingPause>;

export function nextBillingPause(
  input: BillingPause,
  existing: readonly BillingPause[],
  issued: readonly IssuedInvoice[],
) {
  const record = billingPause.parse(input);
  const prior = existing.find(
    (entry) => entry.studentId === record.studentId && entry.id === record.id,
  );
  if (prior) {
    if (JSON.stringify(prior) !== JSON.stringify(record))
      throw new Error('This request already saved a different pause.');
    return null;
  }
  if (
    issued.some(
      (row) =>
        row.studentId === record.studentId &&
        record.startsOn <= row.closesOn &&
        record.endsOn >= row.opensOn,
    )
  ) {
    throw new Error('A pause cannot change issued invoices. Use an invoice adjustment instead.');
  }
  return record;
}

function fullyPaused(from: string, through: string, ranges: readonly BillingPause[]) {
  let nextActive = from;
  for (const pause of ranges) {
    if (pause.endsOn < nextActive) continue;
    if (pause.startsOn > nextActive) return false;
    if (pause.endsOn >= through) return true;
    nextActive = addCalendarDays(pause.endsOn, 1);
  }
  return false;
}

export function invoicesThrough(
  studentId: string,
  plans: readonly BillingPlan[],
  alreadyIssued: readonly IssuedInvoice[],
  sessions: readonly z.input<typeof billableClass>[],
  through: string,
  pauses: readonly BillingPause[] = [],
  /** Last day of each stopped tuition, by enrollment. */
  ends: Readonly<Record<string, string>> = {},
): IssuedInvoice[] {
  id.parse(studentId);
  enrollmentDate.parse(through);
  const issued = alreadyIssued.filter((row) => row.studentId === studentId);
  const keys = new Set(issued.map((row) => row.key));
  const paused = pauses
    .filter((row) => row.studentId === studentId)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const consumed = new Set(issued.flatMap((row) => row.sessionIds));
  const candidates: IssuedInvoice[] = [];
  const tuitions = new Set(plans.map((plan) => plan.enrollmentId ?? ''));
  for (const tuition of tuitions) {
    const versions = plans
      .filter((plan) => (plan.enrollmentId ?? '') === tuition)
      .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
    // With a single tuition every class counts, including ones saved before tuitions existed.
    const own =
      tuitions.size === 1
        ? sessions
        : sessions.filter((row) => (row.enrollmentId ?? '') === tuition);
    const stopped = ends[tuition];
    for (const [index, plan] of versions.entries()) {
      if (plan.startsOn > through) break;
      const next = versions[index + 1];
      const replaced =
        next && next.startsOn <= through ? addCalendarDays(next.startsOn, -1) : through;
      const last =
        stopped && (!plan.endsOn || stopped < plan.endsOn) ? stopped : (plan.endsOn ?? undefined);
      if (plan.kind === 'class-based') {
        const limit = last && last < replaced ? last : replaced;
        const periods = classBillingPeriods(
          plan,
          own.filter(
            (row) =>
              row.on <= limit &&
              !consumed.has(row.id) &&
              !paused.some((pause) => pause.startsOn <= row.on && row.on <= pause.endsOn),
          ),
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
        if (period.closesOn > replaced || (last && period.opensOn > last)) break;
        if (keys.has(period.key) || fullyPaused(period.opensOn, period.closesOn, paused)) continue;
        candidates.push(
          issuedInvoice.parse({ ...period, studentId, versionId: plan.versionId, sessionIds: [] }),
        );
        keys.add(period.key);
      }
    }
  }
  return candidates;
}
