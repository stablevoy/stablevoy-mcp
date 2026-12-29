import { z } from 'zod';

/** The refund id every refund tool takes, from list_refunds or create_refund. */
export const refundIdArgument = z.uuid().describe('The refund id (UUID), from list_refunds or the answer of create_refund.');
