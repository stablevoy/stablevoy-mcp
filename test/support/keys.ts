import { crc32 } from 'node:zlib';

/** The login wallet of the merchant in the tests. */
export const ACCOUNT = '0x5cc5bc5cc5bc5cc5bc5cc5bc5cc5bc5cc5bc5cc5';

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** A well-formed store key as the API issues it: `name` filled up to 30 characters and the CRC-32 of prefix and body in base 62. */
export function liveKey(name: string): string {
  const text = `svk_live_${name.padEnd(30, 'x')}`;
  let n = crc32(text);
  let checksum = '';
  for (let i = 0; i < 6; i++) {
    checksum = BASE62.charAt(n % 62) + checksum;
    n = Math.floor(n / 62);
  }
  return text + checksum;
}
