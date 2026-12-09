import type { monthlyFinancialReport, outstandingByStudent } from '@tutorflow/validation';

export type PrintableFinance = {
  month: string;
  today: string;
  names: ReadonlyMap<string, string>;
  report: ReturnType<typeof monthlyFinancialReport>;
  outstanding: ReturnType<typeof outstandingByStudent>;
};
