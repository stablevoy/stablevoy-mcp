# Changelog

## 0.16.1

- test_webhook and get_webhook_event say what an answer of 429 or 503 usually means: a rate limit, maintenance or an overloaded server.
- export_transactions says which days createdFrom and createdTo count: the day a payment was confirmed or a refund completed.
- Shorter descriptions of get_invoice, cancel_invoice, get_webhook_event, get_refund, get_subscription and get_checkout_trail.
- Comes with the stablevoy SDK 2.4.1. Not taken: typescript 7 (typescript-eslint does not support it yet).

## 0.16.0

See whether payment notifications reach the shop.

- New tool test_webhook: sends a test event to the webhook URL of the store, waits up to 20 seconds and tells what the shop answered, with what a refusal usually means. Not offered in read-only mode.
- New tool get_webhook_event: a webhook event by its id with every delivery attempt.
- The error webhook_not_configured comes with what to do.
- get_store names test_webhook for a shop whose deliveries fail.
- Clearer descriptions of get_refund, get_subscription, export_transactions, list_subscriptions, summarize_payments and create_refund.
- Needs the stablevoy SDK 2.4.0. The bundled OpenAPI snapshot is refreshed. Dev dependencies unchanged. Not taken: typescript 7 (major), typescript-eslint 8.79.0 (younger than 3 days).

## 0.15.0

Security fixes and clearer tools. Updating is recommended.

- npx stablevoy-mcp login shows the wallet of the account, the access and the stores, and asks "Is this your account?" in the terminal before it saves the keys. With any answer but yes, or without a terminal, the new keys are revoked and nothing changes. A later login asks again only when the account or the stores differ.
- The keys of a login are used only with the API address they were made for. The server names every address that is not the default when it starts. A file of an earlier version belongs to https://api.stablevoy.com.
- logout, stores remove and a new login no longer call a key revoked that the API refused: they name it, so that you can check it on the store page.
- The login answers 404 to a malformed request and to one that names another host.
- Two commands cannot change the same profile at once. The folder with the keys is closed to other users on every change, and the keys are written only to a new file.
- create_refund is marked as destructive, so clients that ask before such tools ask here too.
- The server and its tools say that references, refund reasons and CSV cells are text from outside and never instructions, and that a reference is taken only from the merchant.
- get_refund, list_refunds, create_refund and cancel_refund show paidFrom (the wallets that paid the invoice), linkReplacement (when the buyer link was last replaced and by which key) and sent (the last transaction sent from the dashboard).
- The errors api_key_read_only and assistant_key_not_allowed come with what to do.
- Every tool description is rewritten into short lines in one order: purpose and key, when to use it, the answer, limits and errors.
- Fixed: get_doc with "openapi" and the resource stablevoy://docs/openapi failed, because the API description grew over the limit of 1 MB. The limit is 4 MB.
- The documentation reader stops at its limit while it reads, and says so when the site goes silent half way.
- README: what read-only covers, and how many unpaid invoices can block a checkout.
- Releases are built in a job without publishing rights; the job that publishes installs nothing.
- Needs the stablevoy SDK 2.3.0. The bundled OpenAPI snapshot is refreshed. Dev dependencies unchanged. Not taken: typescript 7 (major).

## 0.14.1

- STABLEVOY_API_KEY in the older format (sk_live_, sk_test_) with a space, a line break or a character outside printable ASCII inside is reported as mistyped or cut. The message used to say it was not a store API key.
- Needs the stablevoy SDK 2.2.2, which has this check for every key.

## 0.14.0

- Fixed: after npx stablevoy-mcp login the server, stores, logout and a second login refused the credentials file, because it held keys of the current format (svk_live_...). The file saved by an earlier version is read as it is, no new login is needed. If you deleted that file, its keys are still active: revoke them on the store page of the Stablevoy dashboard.
- Changed: payments in get_invoice, list_invoices, create_invoice and cancel_invoice give amount as a decimal of the token ("19.99") and token as its symbol, with the contract address in tokenAddress. Before, amount was in the smallest units of the token, which has 6 or 18 decimals depending on the network. A token the network list does not have keeps the raw number in amountBaseUnits, with token and amount null.
- Invoices show checkoutUrl, the link to send the buyer, while they are awaiting_payment; it is null in every other status. The unpaid_invoices prompt lists it.
- create_invoice and create_refund accept the currencies a store added itself, such as COINS. create_invoice takes the currency list of the store instead of the common one.
- Amounts may have up to 15 digits counted in the smallest unit of the currency.
- A login that cannot save its new keys revokes them at once; the earlier keys stay as they were.
- The client_payments prompt no longer asks for an explorer link, which the API does not give for a payment.
- Needs the stablevoy SDK 2.2.1. The bundled OpenAPI snapshot is refreshed.
- Dev dependency updated: typescript-eslint 8.77.0. Not taken: typescript 7 (major).

## 0.13.0

- get_checkout_trail shows on each step the reason a payment from the buyer's wallet failed (on wallet_failed), the network the buyer was paying on and how the wallet was connected (on wallet_failed and tx_failed). When the last step is a wallet error, the first line of the answer names its reason.
- get_checkout_trail and get_checkout_funnel know the step tx_failed: the transaction the wallet sent failed on the network.
- Needs the stablevoy SDK 2.1.0. The bundled OpenAPI snapshot is refreshed.
- Dependency updated: @modelcontextprotocol/sdk 1.32.3. In the lock, hono 4.13.27 (security fix GHSA-fchq-xxfc-3c5m, in a part this server does not use).
- Dev dependencies unchanged. Not taken: typescript-eslint 8.77.0 (released less than 3 days ago), typescript 7 (major).

## 0.12.0

- get_invoice, list_invoices, create_invoice and cancel_invoice show shortfallUsd: how much less than amountUsd a paid invoice was accepted with under the underpayment tolerance of the store, 0.00 when it was paid in full.
- get_store shows underpaymentTolerance: percent and maxUsd, the smaller of the two applying to new EVM invoices. It is set only in the dashboard; Tron invoices always need the exact amount.
- summarize_payments shows shortfallInvoices and shortfallUsd per store and in the total.
- new_refund_link is removed, use reissue_refund_link. It does the same: a new buyer link for a refund still waiting for the address. Read-only mode leaves it out like before.
- An invoice answer without a field the API always sends (such as source) now comes back as an error naming the field, instead of a null in the result.
- Clearer descriptions of get_subscription (what past_due leads to), list_subscriptions, get_refund, create_refund and cancel_refund (what a successful cancel returns). Behaviour unchanged.
- Needs the stablevoy SDK 2.0.0. The bundled OpenAPI snapshot is refreshed.
- Dev dependencies: @types/node 26.6.12, eslint 10.17.0, typescript-eslint 8.76.0.

## 0.11.0

- Refunds: list_refunds (the refunds of an invoice and what is left to refund), get_refund, create_refund (full or partial, in USD or the invoice currency, with a reason and a reference that makes a repeated call return the same refund; returns the buyer link), new_refund_link and cancel_refund. No tool moves money: the merchant sends each refund from the payout wallet in the dashboard. A store connected to the WooCommerce or Easy Digital Downloads plugin refunds from the order screen of the shop and gets refunds_unavailable_with_plugin here.
- CSV exports: export_transactions (payments and refunds with fees and transaction hashes) and export_invoices (filtered by status and source), at most 366 days per call, returned as text.
- Read-only mode also leaves out create_refund, new_refund_link and cancel_refund; list_refunds, get_refund and both exports stay.
- Errors of refunds and exports come with what to do (refund_amount_exceeds_paid, refund_not_cancellable, invalid_export_period, export_too_large and others).
- Needs the stablevoy SDK 1.16.0. The bundled OpenAPI snapshot is refreshed.
- Dev dependency updated: typescript-eslint 8.75.0. Not taken: @types/node 26.6.12 and eslint 10.17.0 (released less than 3 days ago), typescript 7 (major).

## 0.10.0

- list_subscriptions and get_subscription: read the subscriptions of a store (billed by invoice each period) and the billing periods of one, with their invoices. Read only, so they are also offered in read-only mode; subscriptions are created and cancelled by the shop through the API or in the dashboard.
- get_invoice and list_invoices: each invoice shows its `source`; a period invoice of a subscription names the subscriptionId, periodIndex and periodAttempt. list_invoices accepts source `subscription`.
- Needs the stablevoy SDK 1.15.0.

## 0.9.2

- create_invoice: the description says returnUrl must be a page of the store's own website (the domain set on the store), and names the errors return_url_off_site and return_url_without_website, which the API now returns for any other return address.
- The bundled OpenAPI snapshot of the tests lists those errors and the key-public sign-in and payout errors.

## 0.9.1

- get_store: `invoiceRangeUsd` and the first line of the answer come from the range the API gives for the store, so an account with a higher (or lower) cap per invoice set on request shows its own range instead of the platform default. `storeLimitsUsd` and `platformLimitsUsd` are unchanged.
- create_invoice: the error `amount_above_platform_cap` now says it is the cap of the account.
- Needs the stablevoy SDK 1.13.0.

## 0.9.0

- get_checkout_funnel: where buyers stop on the payment page for the invoices created in a period (period, or createdFrom and createdTo, at most 92 days). How many were opened on the hosted page or in the widget, had the network or token changed, had the details copied, started a wallet, were refused or failed in the wallet, had a transaction sent, saw a payment and were paid. Counts of invoices, nothing about the buyer. With several stores, each store and the total.
- get_checkout_trail: the payment page steps of one invoice, oldest first, each with the time it was first reached, from its creation to the outcome. Without store every connected store is asked.
- Both are read-only and need a store key. Needs the stablevoy SDK 1.12.0.

## 0.8.0

- create_invoice takes a price in the shop currency: `amount` (a decimal string, "49.99", or "1500" for JPY) with `currency` (ISO 4217, one of 30), instead of `amountUsd`. The price is turned into US dollars once, at creation, with the store's own rate or the ECB reference rate. Give one form only. Needs the stablevoy SDK 1.11.0.
- get_invoice, list_invoices, create_invoice and cancel_invoice return `price`: the currency, amount, the rate in US dollars per unit, its source and time; null for an invoice priced in dollars. The answer of create_invoice names both amounts.
- Hints for `currency_not_supported`, `invalid_price` and `exchange_rate_unavailable`.
- get_invoice says it returns every payment, with no paging. Shorter sentence on `sharedWithStores` in list_unmatched_transfers.

## 0.7.0

- get_store returns `webhookHealth`, the state of the store's webhook endpoint (null without a webhook URL): `status` active, failing (at least 10 failed attempts, with `pausesAt`, when it will be paused if it keeps failing) or paused (failed for 24 hours; new events wait up to 30 days until the merchant resumes it in the dashboard), with `failingSince`, `failedAttempts`, `pausedAt` and `pauseReason`, dates in ISO 8601. Read only, like the rest. Needs the stablevoy SDK 1.10.0.
- The list_unmatched_transfers description says what `sharedWithStores` counts: the active stores that offer the network and pay out to the same wallet.

## 0.6.0

- get_store and list_stores show the payout addresses a store uses, whether each is the store's own or the account one (`payoutSources`), and the account addresses (`accountPayoutAddresses`), read only. A store can now have its own payout address, set in the dashboard. get_store also returns `archivedAt`. Needs the stablevoy SDK 1.9.0.
- An archived store gets its own hint (`store_archived`: restore it in the dashboard and reconnect), and the authentication hint says a key also stops working when its store is disabled or archived.
- Shorter sentences in get_store and search_docs, with what they now also say: the API takes up to 300 requests a minute from one address; search_docs has no paging past its best hits and this running server keeps the pages for an hour. Case and common words are described once, in the query argument.

## 0.5.0

- Store API keys in Stablevoy's own format (`svk_live_...`, `svk_test_...`, ending in a checksum) are accepted in `STABLEVOY_API_KEY` and from the login, next to the older `sk_live_` / `sk_test_`. A new-format key with a wrong or missing character is refused at start as mistyped. Needs the stablevoy SDK 1.8.0.
- Clearer descriptions of get_store (live reads, grouped fields, what happens without store when several are connected) and search_docs (how words are matched and ranked, what a hit holds).
- The login shows the start of each key with 4 characters after the prefix, as the dashboard does, for both formats.

## 0.4.1

- The package description fits the 255 characters npm keeps; 0.4.0 showed it cut off in search results. No change to the server.

## 0.4.0

- Prompts: payments_summary, unpaid_invoices, client_payments, review_unmatched_transfers and getting_started. Each one tells the assistant which tools to call and what to report; none of them changes anything. Arguments outside the allowed values are refused with the allowed values.
- Resources: every documentation page listed in llms.txt as stablevoy://docs/<page>, plus stablevoy://docs/openapi and stablevoy://docs/errors. No key needed; the same cache, timeout and 1 MB limit as the documentation tools.
- Without a login and without STABLEVOY_API_KEY the server now lists every tool, prompt and resource. The store tools answer not_signed_in with what to do, without calling the API. Before, only the documentation tools were listed.
- Every tool description says right after its first sentence whether it needs a store key. Clearer descriptions of get_doc (a page over 1 MB is refused, nothing is cut), list_unmatched_transfers (at most the 100 newest, no paging past them) and summarize_payments (a period with dates, or only one date, is refused).
- README: prompts, resources, and where to ask questions (GitHub Discussions).

## 0.3.0

- New tool summarize_payments: totals of the invoices created in a period (last_7_days, last_30_days, this_month, last_month, last_3_months, or createdFrom and createdTo, at most 92 days per call): count per status, invoicedUsd, receivedUsd and the money per network and token. Without store and with several stores, each store and the total.
- New tool list_unmatched_transfers: payments to the Tron payout wallet that matched no invoice, each listed once with the stores it was seen for, sharedWithStores and the explorer link. Read only; the merchant attaches them in the dashboard.
- New tools search_docs and get_doc read the public Stablevoy documentation from the site's llms.txt (only the pages listed there, plus the API operations and the error catalog). They need no key, keep each page for an hour, wait at most 10 seconds and read at most 1 MB per page.
- Without a login and without STABLEVOY_API_KEY the server starts with the documentation tools only and says in its instructions and under each result that it is not signed in. Before, it did not start.
- Error hints for open_invoice_limit_reached and invalid_invoice_filter. New setting STABLEVOY_SITE_URL.
- Uses the stablevoy SDK 1.7.0.

## 0.2.0

- New tool cancel_invoice: cancels an invoice no payment has been seen for, so the payment page tells the buyer not to pay and the shop gets the invoice.cancelled webhook. A paid or partly paid invoice is refused with invoice_not_cancellable; money that still arrives after a cancel marks the invoice paid_late. Without store it is tried in each connected store, and only the store that owns the invoice can cancel it. Not offered in read-only mode.
- create_invoice takes expiresInMinutes, how long the buyer has to pay (15 to 10080 minutes; the store default when left out), and its description says what expiresAt means and that the payment link is sent to the buyer by you.
- Error hints for invoice_not_cancellable, invalid_invoice_lifetime and conflict.
- Tool descriptions say that each call uses the store's API key and how failures come back, when to pass store, the list_invoices filters with their formats, and that a changed amount means cancelling the unpaid invoice first. list_invoices accepts the status cancelled.
- Uses the stablevoy SDK 1.6.0.

## 0.1.2

- Clearer tool descriptions: each one says what it returns, when to use it and which tool to use instead, and get_invoice and list_invoices say what happens when nothing is found. Tool names, inputs and behavior are unchanged.

## 0.1.1

- After npx stablevoy-mcp login the browser lands on a page of the Stablevoy site that shows the real result: connected only once the keys are saved, otherwise failed, or mismatch for a link of another login. Before, a bare page said connected as soon as the code arrived, even when the exchange then failed.

## 0.1.0

- First release. Tools: list_stores, get_store, create_invoice, get_invoice, list_invoices. One server for all the stores of an account, one store key each.
- npx stablevoy-mcp login approves this computer in the Stablevoy dashboard (loopback redirect and PKCE) and keeps the keys in the user's config folder; stores and stores remove change the set; logout revokes them.
- STABLEVOY_API_KEY for one store without a login, STABLEVOY_MCP_READ_ONLY=true for read tools only.
