import { checkApiKey, type KeyCheck } from 'stablevoy';

/** Whatever its format, a key goes into a request header as it is, so it holds only these characters. */
const KEY_CHARACTERS = /^[A-Za-z0-9_-]+$/;

/**
 * How a store API key looks, for a key from the environment and for the keys of a login alike. The formats are the SDK's
 * to know (svk_ with a checksum, and the older sk_).
 */
export function checkStoreApiKey(value: string): KeyCheck {
  const check = checkApiKey(value);
  return check === 'ok' && !KEY_CHARACTERS.test(value) ? 'not_a_key' : check;
}
