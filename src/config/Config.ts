import { checkApiKey } from 'stablevoy';
import { McpConfigError } from './McpConfigError.js';
import { profileName } from './ProfileName.js';
import { serviceUrl } from './ServiceUrl.js';

export type KeySource = { readonly kind: 'key'; readonly apiKey: string } | { readonly kind: 'profile'; readonly profile: string };

export const DEFAULT_API_URL = 'https://api.stablevoy.com';
const DEFAULT_SITE_URL = 'https://stablevoy.com';
const DEFAULT_CONNECT_URL = `${DEFAULT_SITE_URL}/app/connect-app/`;

/** Everything the server and the CLI read from the environment, once, at start (spec SPEC-mcp-server 3.2). */
export interface Config {
  readonly apiUrl: string;
  /** The site whose llms.txt and Markdown pages the docs tools read, and whose payment page the invoice links open. */
  readonly siteUrl: string;
  /** The dashboard page npx stablevoy-mcp login opens. */
  readonly connectUrl: string;
  /** The page of the site the browser lands on when the login has finished: done/ under connectUrl. */
  readonly loginDoneUrl: string;
  readonly readOnly: boolean;
  /** STABLEVOY_API_KEY when set, else the login profile. */
  readonly source: KeySource;
  readonly profile: string;
  /** One line per address that is not the default, printed at start: a changed address decides where keys and buyers go. */
  readonly addressNotices: readonly string[];
}

export function configFrom(env: Readonly<Record<string, string | undefined>>): Config {
  const readOnly = env['STABLEVOY_MCP_READ_ONLY'];
  if (readOnly !== undefined && readOnly !== '' && readOnly !== 'true' && readOnly !== 'false') throw new McpConfigError('STABLEVOY_MCP_READ_ONLY must be true or false');
  const profile = profileName(env['STABLEVOY_MCP_PROFILE']);
  const apiKey = env['STABLEVOY_API_KEY'];
  if (apiKey !== undefined && apiKey !== '') {
    const check = checkApiKey(apiKey);
    if (check === 'mistyped') throw new McpConfigError('STABLEVOY_API_KEY looks mistyped or cut: copy the key again from the dashboard');
    if (check === 'not_a_key') throw new McpConfigError('STABLEVOY_API_KEY must be a store API key (svk_live_... or svk_test_..., or the older sk_live_... or sk_test_...)');
  }
  const apiUrl = serviceUrl('STABLEVOY_API_URL', env['STABLEVOY_API_URL'], DEFAULT_API_URL, true);
  const siteUrl = serviceUrl('STABLEVOY_SITE_URL', env['STABLEVOY_SITE_URL'], DEFAULT_SITE_URL, true);
  const connectUrl = serviceUrl('STABLEVOY_CONNECT_URL', env['STABLEVOY_CONNECT_URL'], DEFAULT_CONNECT_URL, false);
  const connectPage = new URL(connectUrl);
  connectPage.search = '';
  if (!connectPage.pathname.endsWith('/')) connectPage.pathname += '/';
  return {
    apiUrl,
    siteUrl,
    connectUrl,
    loginDoneUrl: new URL('done/', connectPage).toString(),
    readOnly: readOnly === 'true',
    source: apiKey === undefined || apiKey === '' ? { kind: 'profile', profile } : { kind: 'key', apiKey },
    profile,
    addressNotices: [
      { name: 'STABLEVOY_API_URL', used: apiUrl, normal: DEFAULT_API_URL },
      { name: 'STABLEVOY_SITE_URL', used: siteUrl, normal: DEFAULT_SITE_URL },
      { name: 'STABLEVOY_CONNECT_URL', used: connectUrl, normal: DEFAULT_CONNECT_URL },
    ]
      .filter((address) => address.used !== address.normal)
      .map((address) => `${address.name} is ${address.used}, not ${address.normal}. Go on only if you set it yourself.`),
  };
}
