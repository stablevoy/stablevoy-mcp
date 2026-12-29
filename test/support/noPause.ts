import type { Pause } from '../../src/tools/TestWebhookTool.js';

/** For servers whose test never reaches test_webhook's waiting. */
export const noPause: Pause = () => Promise.resolve();
