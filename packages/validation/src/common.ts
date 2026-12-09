import { z } from 'zod';

export const enrollmentDate = z.iso.date();

export const minorUnits = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
