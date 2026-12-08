# Tosla İşim (payments)

[Türkçe](tosla.tr.md)

## What it does

Card payments through the Tosla İşim virtual POS, as an alternative to iyzico. The customer pays with 3D Secure on Tosla's hosted payment page (`threeDPayment` → `<base>/threeDSecure/<ThreeDSessionId>`); card data never touches OpenShelf. Always a single payment (`installmentCount: 0`, no commission/installments). Refunds from the admin order page.

**Only one payment provider can be enabled at a time:** iyzico or Tosla. Enabling the second one is refused (`409 payment_provider_conflict`). While Tosla is enabled the storefront drops the iyzico marks and shows only Visa · Mastercard · Troy (`/api/store/config` → `paymentProvider`). Payments taken by the provider you switched off keep working (callback, re-check, refund) with its stored credentials.

## Keys needed

Client ID, API User and API Pass: Tosla İşim panel → Business details → API details → "Virtual POS API details" → Send by SMS. Enter them in Admin → Integrations → Tosla İşim with the environment (Test/Live). The API Pass is stored encrypted. "Test connection" calls `GetInstallmentOptions`.

## How a payment is verified

1. Every request is signed: `hash = base64(SHA512(apiPass + clientId + apiUser + rnd + timeSpan))`, `timeSpan` = `yyyyMMddHHmmss` Turkey time, within 1 hour of Tosla's clock, fresh `rnd` per call.
2. The callback URL carries our reference (order id, Tosla order id, amount, currency) signed with HMAC-SHA256 (key: API Pass).
3. Tosla POSTs the 3D result to `<API_ORIGIN>/api/store/payment/callback/tosla`. Its `Hash` = `base64(SHA512(apiPass + ClientId + ApiUser + OrderId + MdStatus + BankResponseCode + BankResponseMessage + RequestStatus))` is checked.
4. Live: an `inquiry` (server to server) decides status and amount; our order id comes back in `ExtraParameters`. Test: Tosla has no `inquiry`/`history` in its test environment, so the hash-checked callback plus our signed reference decide.

No webhook to configure in the Tosla panel.

## Refunds

Full refund with nothing refunded before: `void` first (same day, before the bank's end of day); if the bank refuses, `refund`. Partial refunds: `refund`. A network failure on `void` is not followed by a `refund`.

## Test environment

`https://prepentegrasyon.tosla.com/api/Payment/` with the public test merchant and test cards from Tosla's developer center. Order re-check does not work there (no inquiry). Live: `https://entegrasyon.tosla.com/api/Payment/`.

## Caveats

TRY only. Requires an approved Tosla İşim merchant account. Tested against the Tosla test environment (session, hosted page, refund errors) and with unit tests; the full 3D browser flow and the live inquiry need a real store test before going live.
