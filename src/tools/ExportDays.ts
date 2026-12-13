import { z } from 'zod';

/** The UTC days of a CSV export, both included; the API refuses more than 366 days. */
export const exportDays = {
  createdFrom: z.iso.date().describe('First UTC day, YYYY-MM-DD.'),
  createdTo: z.iso.date().describe('Last UTC day, YYYY-MM-DD, included. At most 366 days after createdFrom.'),
};
