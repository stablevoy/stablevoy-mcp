# stablevoy-mcp

[![stablevoy-mcp MCP server - quality and maintenance score on Glama](https://glama.ai/mcp/servers/stablevoy/stablevoy-mcp/badges/score.svg)](https://glama.ai/mcp/servers/stablevoy/stablevoy-mcp)
[![Stablevoy MCP server](https://mcprush.com/badge/stablevoy-mcp/card.svg)](https://mcprush.com/to/stablevoy-mcp?ref=badge)
[![MCP Badge](https://lobehub.com/badge/mcp/stablevoy-stablevoy-mcp)](https://lobehub.com/mcp/stablevoy-stablevoy-mcp)

An MCP server for [Stablevoy](https://stablevoy.com), the non-custodial USDT and USDC payment gateway. Ask your AI assistant to bill a client, check whether an invoice is paid or sum up the week, across all your stores:

- "Bill Acme 250 dollars for the October work" gives a payment link.
- "Has Acme paid?" gives the status and the transactions.
- "What came in this week in the Main store?" gives the totals per network.
- "Do payment notifications reach my shop?" sends a test webhook and tells what the shop answered.
- "How do I verify a Stablevoy webhook in PHP?" answers from the documentation.

It works with Claude Desktop, Claude Code, Cursor and any client that speaks the Model Context Protocol. It runs on your computer and talks only to the Stablevoy API.

## What it can and cannot do

The server holds store API keys only. With them it can create invoices to receive money, cancel unpaid ones, start and cancel refunds, read your stores, invoices, refunds and subscriptions, export transactions and invoices as CSV, sum up a period, list transfers that matched no invoice, send a test webhook to your shop and read how a webhook event was delivered. It also searches the public Stablevoy documentation, which needs no key. It cannot move funds, change your payout address, your webhooks, your limits, your keys or your stores: those need your wallet signature in the Stablevoy dashboard. Stablevoy never holds your money, so there is nothing to withdraw.

So even an assistant tricked by a malicious web page or document can only create invoices that pay you, cancel an unpaid one (the buyer is told not to pay it and your shop gets the invoice.cancelled webhook), start or cancel a refund, send a test webhook to your own shop, and read your invoices. A refund it starts moves nothing: the money leaves only when you send it from your payout wallet in the dashboard, so check the order and the buyer address of every refund before you send it. Reading is the real exposure: invoice amounts and your references. Keep that in mind before you connect the server to an assistant that also reads untrusted content, or approve it read-only (below).

Three more things to know when the assistant may write:

- Many unpaid invoices can block your checkout. A store has a limit of invoices open at once; when an assistant fills it, your shop gets `open_invoice_limit_reached` until they are cancelled or expire. The keys of the login create at most 500 invoices in 24 hours per store, all of them together.
- Whoever opens the buyer link of a refund names the wallet the money goes to. The server can replace the link only of a refund it started itself. Before you send a refund, compare its address with the wallets that paid the invoice: the dashboard and get_refund (`paidFrom`) show them.
- An invoice carries the reference it was created with. If your own integration ships an order when an invoice is paid, compare the invoice id and the amount with those you saved for the order, not the reference alone.

## Connect

Requires Node.js 22.12 or later.

```sh
npx stablevoy-mcp login
```

This opens the Stablevoy dashboard in your browser. Sign in with your wallet, tick the stores the assistant may use and approve. The browser hands a one-time code back to the command on this computer, which exchanges it for one API key per store and keeps them in your config folder (`~/.config/stablevoy-mcp` on Linux, `~/Library/Application Support/stablevoy-mcp` on macOS, `%APPDATA%\stablevoy-mcp` on Windows), readable by you only. Before it saves them, the command shows the wallet of the account, the access and the stores, and asks whether this is your account: answer in the terminal. With any answer but yes the new keys are revoked and nothing changes. A later login asks again only when the account or the stores differ. The keys are named "MCP (your computer)" on the store pages of the dashboard, where you can revoke any of them.

Then add the server to your client.

Claude Desktop (`claude_desktop_config.json`), Cursor (`.cursor/mcp.json`) and most clients:

```json
{
  "mcpServers": {
    "stablevoy": { "command": "npx", "args": ["-y", "stablevoy-mcp"] }
  }
}
```

Claude Code:

```sh
claude mcp add stablevoy -- npx -y stablevoy-mcp
```

### One store without a login

Create a key on the store page of the dashboard and pass it instead:

```json
{
  "mcpServers": {
    "stablevoy": { "command": "npx", "args": ["-y", "stablevoy-mcp"], "env": { "STABLEVOY_API_KEY": "svk_live_..." } }
  }
}
```

### Without a key

With no login and no `STABLEVOY_API_KEY` the server still starts and lists every tool, prompt and resource, and tells the assistant it is not signed in. The store tools then answer `not_signed_in` with what to do, without calling the API; the documentation tools, the docs resources and the getting_started prompt work. Run `npx stablevoy-mcp login` to work with invoices.

### Read-only

There are two ways, and the first one is the stronger:

- Choose "Read only" on the approval page of `npx stablevoy-mcp login`. The keys themselves can then only read: the API refuses every change with `api_key_read_only`, whoever uses the key.
- Add `"STABLEVOY_MCP_READ_ONLY": "true"` to `env`: create_invoice, cancel_invoice, create_refund, reissue_refund_link, cancel_refund and test_webhook are then not offered at all. This limits the tools, not the key: an assistant that can also read files or run commands on this computer could use the saved key without them.

## Change the stores

- `npx stablevoy-mcp login` again: the stores this computer has are ticked; untick the ones to drop. Their keys are revoked, the new selection replaces the old one.
- `npx stablevoy-mcp stores` lists the stores of this computer; `npx stablevoy-mcp stores remove "Main"` drops one and revokes its key.
- `npx stablevoy-mcp logout` revokes every key of this computer and deletes the file. A key the API refuses is named: check on the store page of the dashboard that it is gone.

Adding a store always goes through the browser, since it needs your wallet. The assistant cannot change the set. Several accounts or sets: `--profile work` on these commands, and `"STABLEVOY_MCP_PROFILE": "work"` in the client config.

## Tools

| Tool | What it does |
| --- | --- |
| list_stores | The connected stores, whether each can take payments and its EVM payout status. |
| get_store | A store's settings: networks, payout addresses, the EVM payout status, invoice limits, fee, the underpayment tolerance (how much less than the amount due new EVM invoices accept), website, return and webhook URLs, and the state of the webhook endpoint (active, failing or paused). Read only. |
| create_invoice | An invoice for an amount in dollars ("19.99"), or in a shop currency (amount "49.99" with currency "EUR", turned into dollars once at creation), including a currency the store added itself with its own rate (such as COINS), with an optional reference, return URL and payment window (expiresInMinutes, 15 to 10080; the store default when left out); returns the payment link, which you send to the buyer yourself. The same price and reference return the same invoice instead of a second one. |
| cancel_invoice | Cancels an invoice no payment has been seen for, so the buyer is told not to pay it. Money that still arrives later marks it paid_late. The keys of the login cannot cancel an invoice of a shop plugin, since that cancels the order. |
| get_invoice | An invoice by id, with the payment link while it waits for payment, the payments received (network, token, amount and transaction hash), where it came from (for a subscription period, the subscription and period) and the shortfall a paid invoice was accepted with under the underpayment tolerance. |
| list_invoices | Invoices newest first, filtered by status, source (subscription for the invoices of billing periods), search and the days they were created. |
| summarize_payments | Totals for a period (last_7_days, last_30_days, this_month, last_month, last_3_months, or your own days, at most 92 per call): invoices per status, the amount invoiced, the money received per network and token, and how many paid invoices were accepted below their amount under the underpayment tolerance and by how much. With several stores, each store and the total. |
| get_checkout_funnel | Where buyers stop on the payment page for a period (the same periods and days as summarize_payments): how many invoices were opened on the page or in the widget, had a wallet started, a transaction sent or a transaction failed on the network, saw a payment and were paid. Counts of invoices, nothing about the buyer. With several stores, each store and the total. |
| get_checkout_trail | The payment page steps of one invoice, oldest first, from its creation to the outcome, each with the time it was first reached. A wallet error comes with its reason, the network and how the wallet was connected. |
| list_unmatched_transfers | Payments to your Tron wallet that matched no invoice, usually an exchange that took its fee out of the amount. Read only: you attach them to invoices in the dashboard. |
| list_subscriptions | Subscriptions newest first, filtered by status and reference. Read only: the shop creates and cancels them through the API or in the dashboard. |
| get_subscription | A subscription by id with its last 24 billing periods, each with its status and invoices. Read only. |
| list_refunds | The refunds of an invoice and what is left to refund on each network and token. |
| get_refund | A refund by id: status, amount in the token, buyer address, the wallets that paid the invoice, whether the buyer link was replaced and by which key, the payout wallets the refund must come from, and the transfer once seen. |
| create_refund | Starts a full or partial refund (an amount in USD or in the invoice currency, with an optional reason and reference) and returns the link where the buyer gives the wallet. You send the money yourself from your payout wallet in the dashboard. A store connected to the WooCommerce or Easy Digital Downloads plugin refunds from the order screen of the shop instead. |
| reissue_refund_link | A new buyer link for a refund still waiting for the address; the old one stops working. With the keys of the login only for a refund they created. |
| cancel_refund | Cancels a refund whose transfer was not seen yet, so the amount can be refunded again. |
| export_transactions | The payments and refunds of a period as CSV, with fees and transaction hashes, at most 366 days per call. |
| export_invoices | The invoices created in a period as CSV, filtered by status and source, at most 366 days per call. |
| test_webhook | Sends a test event to the webhook URL of a store, waits up to 20 seconds and tells what the shop answered, with the usual reason of a refusal (403: a firewall, CDN or country blocking). At most 10 an hour per store. A delivered test resumes a paused endpoint. |
| get_webhook_event | A webhook event by id with every delivery attempt: the status the shop answered, the error, how long it took and when it is sent again. Read only. |
| search_docs | Up to five matching sections of the Stablevoy documentation. No key needed. |
| get_doc | One whole documentation page as Markdown, or `openapi` (every API endpoint) or `errors` (every error code with what to do). Only Stablevoy pages are read. No key needed. |

With several stores, tools take a `store` argument (the id or the exact name from list_stores); the server asks for it rather than guessing.

Every tool description says whether it needs a store key.

## Prompts

Ready-made tasks your MCP client can offer in its prompt or slash-command menu. Each one tells the assistant which tools to call and what to report; none of them changes anything.

| Prompt | Arguments | What you get |
| --- | --- | --- |
| payments_summary | period, store (optional) | Paid and unpaid invoices of the period per store and in total, the money per network and token, and the change against the period before. |
| unpaid_invoices | store (optional) | Invoices still waiting for payment, the ones expiring within 24 hours first, with the payment link to send the buyer again. |
| client_payments | reference, store (optional) | Every invoice of one order or client by its reference, with what was paid and the transactions. |
| review_unmatched_transfers | store (optional) | For each transfer that matched no invoice, the invoice it most likely belongs to, as a suggestion you then assign in the dashboard. |
| getting_started | none | How to start taking USDT and USDC, from the documentation, and how to connect this server. Needs no key. |

## Resources

The public Stablevoy documentation as read-only resources, no key needed: every page listed in [llms.txt](https://stablevoy.com/llms.txt) as `stablevoy://docs/<page>` (for example `stablevoy://docs/webhooks`), plus `stablevoy://docs/openapi` (every API endpoint) and `stablevoy://docs/errors` (every error code with what to do). Nothing is read until a resource is asked for; if the site cannot be read, the client gets the reason, never an empty list.

## Configuration

| Variable | Meaning |
| --- | --- |
| STABLEVOY_API_KEY | One store key; when set, the login keys are not used. |
| STABLEVOY_MCP_PROFILE | Which login profile to use, `default` by default. |
| STABLEVOY_MCP_READ_ONLY | `true` leaves create_invoice, cancel_invoice, create_refund, reissue_refund_link, cancel_refund and test_webhook out. |
| STABLEVOY_API_URL | The API, `https://api.stablevoy.com` by default. |
| STABLEVOY_SITE_URL | The site the documentation tools read and the payment links open, `https://stablevoy.com` by default. Set it together with STABLEVOY_API_URL. |
| STABLEVOY_CONNECT_URL | The approval page the login opens, `https://stablevoy.com/app/connect-app/` by default. |

The last three are for testing against another installation. The server names every changed address in its log when it starts, and the keys of a login are used only with the API address they were made for.

The documentation tools and resources keep each page in memory for an hour, wait at most 10 seconds for an answer and read at most 4 MB per page.

## Questions and bugs

Ask questions in [GitHub Discussions](https://github.com/orgs/stablevoy/discussions/categories/mcp-server), category MCP server. Open an issue in this repository for a bug, with the version and the smallest example that shows it. Never paste a key, not even a test one.

## License

MIT
