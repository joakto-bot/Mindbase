---
name: payments-stripe
description: Add payments to a prototype with Stripe Checkout or Payment Links in test mode, with webhooks and test cards. Use when the demo needs a purchase, subscription or donation flow.
metadata:
  pack: hackathon
  version: 1
---
# Payments with Stripe

## Fastest paths
1. **Payment Link** (no code): create in the Stripe dashboard, link a button to it. Good enough for most demos.
2. **Checkout Session** (some code): server route creates a session with the price ID and success/cancel URLs; redirect the browser to `session.url`.
3. **Subscriptions**: Checkout in `subscription` mode + Customer Portal link for management.

## Fulfilment
- Never trust the success page alone. Handle the `checkout.session.completed` webhook on the server, verify the signature with the webhook secret, then mark the order paid.
- Locally: `stripe listen --forward-to localhost:3000/api/stripe/webhook`.

## Test mode
- Keys start with `sk_test_` / `pk_test_`. Card `4242 4242 4242 4242`, any future date, any CVC.
- Keep the demo in test mode and say so; it is expected.

## UX
- Show the price and what the user gets before redirecting.
- After success, show a receipt-like confirmation in your own UI, driven by the webhook state.
