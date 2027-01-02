/** What the HTTP status of a refused webhook usually means (spec SPEC-missed-webhooks 11.3); null when there is nothing safe to say about it. */
export function webhookAnswerMeaning(statusCode: number | null): string | null {
  if (statusCode === null) return 'No answer was received. Check that the webhook URL is right and open to the internet; a fault on the side of Stablevoy is over by itself with a later attempt.';
  if (statusCode === 401) return 'Usually the signing secret of the shop does not match the one in Stablevoy: connect the shop again or save the current secret there.';
  if (statusCode === 403) return 'Usually something in front of the shop blocks it: a firewall, a security plugin, a CDN or country blocking at the hosting. Allow POST requests to the webhook URL from any country.';
  if (statusCode === 404) return 'Usually the webhook URL is wrong, or the REST API of WordPress is switched off.';
  if (statusCode >= 300 && statusCode < 400) return 'The webhook URL redirects, and redirects are not followed: save the final address as the webhook URL.';
  if (statusCode === 429) return 'Usually a rate limit in front of the shop: leave the webhook URL out of that limit, in the CDN, at the hosting or in the security plugin.';
  if (statusCode === 503) return 'Usually the shop is in maintenance mode, overloaded or limits requests: test again after the maintenance, or ask the hosting what answered 503.';
  if (statusCode >= 500 && statusCode < 600) return 'The shop failed while handling it: look into the error log of the shop.';
  return null;
}
