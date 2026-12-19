#!/usr/bin/env bash
# Prove a deployment from outside: the public URL answers, a seeded seller can
# sign in and read their own store, a customer can place an order and read it
# back, and a seller's uploaded document is not reachable without a token.
#
#   ./scripts/deploy/verify-deployment.sh https://130-61-12-34.sslip.io
#   ./scripts/deploy/verify-deployment.sh http://localhost:4000     # local run
#
# Prints one PASS/FAIL line per check and exits non-zero if anything failed.
set -uo pipefail

BASE="${1:-}"
if [ -z "$BASE" ]; then
  echo "usage: $0 https://host  (the API is expected at <host>/api/v1)" >&2
  exit 2
fi
BASE="${BASE%/}"
API="${BASE}/api/v1"

SELLER_PHONE="${GARI_SELLER_PHONE:-+201000000001}"
CUSTOMER_PHONE="${GARI_CUSTOMER_PHONE:-+201200000001}"

# A deployed host has its own demo password (the README one is local only), so
# take it from the file the deploy wrote unless it was passed in.
CRED="${GARI_CONF_DIR:-/etc/gari-go}/demo-credentials.txt"
if [ -z "${GARI_SEED_PASSWORD:-}" ] && [ -r "$CRED" ]; then
  GARI_SEED_PASSWORD="$(sed -n 's/^password=//p' "$CRED" | head -1)"
fi
PASSWORD="${GARI_SEED_PASSWORD:-Passw0rd!23}"
STORE_SLUG="${GARI_STORE_SLUG:-sohag-fresh-market}"

FAILS=0
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

pass() { printf 'PASS  %s\n' "$*"; }
fail() { printf 'FAIL  %s\n' "$*"; FAILS=$((FAILS + 1)); }
# The API throttles sign-in. If this script is run several times in a row the
# limit, not the deployment, is what answers.
throttled() {
  [ "$1" = "429" ] && printf '      (429: sign-in is rate limited, wait a minute and run this again)\n'
}

# status_of URL [curl args...] -> prints the HTTP status
status_of() {
  local url="$1"; shift
  curl -s -o "$TMP/body" -w '%{http_code}' --max-time 20 "$@" "$url" || echo "000"
}

echo "verifying $API"
echo

# 1. health
code="$(status_of "$API/health")"
status="$(jq -r '.status // empty' <"$TMP/body" 2>/dev/null)"
database="$(jq -r '.database // empty' <"$TMP/body" 2>/dev/null)"
governorates="$(jq -r '.governorates // 0' <"$TMP/body" 2>/dev/null)"
if [ "$code" = "200" ] && [ "$status" = "ok" ] && [ "$database" = "up" ] && [ "$governorates" -ge 27 ]; then
  pass "health: 200 ok, database up, $governorates governorates seeded"
else
  fail "health: got $code status=$status database=$database governorates=$governorates"
fi

# 2. HTTPS, not plain HTTP, once a hostname is used
case "$BASE" in
  https://*) pass "transport: https" ;;
  http://localhost*|http://127.0.0.1*) pass "transport: local http (allowed only for a local run)" ;;
  *) fail "transport: $BASE is not https, a phone build will refuse it on Android 9+" ;;
esac

# 3. seeded seller signs in
code="$(status_of "$API/auth/login" -H 'content-type: application/json' \
  -d "{\"phone\":\"$SELLER_PHONE\",\"password\":\"$PASSWORD\"}")"
SELLER_TOKEN="$(jq -r '.accessToken // empty' <"$TMP/body" 2>/dev/null)"
MERCHANT_ID="$(jq -r '.user.merchantIds[0] // empty' <"$TMP/body" 2>/dev/null)"
if { [ "$code" = "200" ] || [ "$code" = "201" ]; } && [ -n "$SELLER_TOKEN" ] && [ -n "$MERCHANT_ID" ]; then
  pass "seller sign-in: $code, merchant ${MERCHANT_ID:0:8}…"
else
  fail "seller sign-in: got $code token=${SELLER_TOKEN:+yes}"
  throttled "$code"
fi

# 4. the seller sees their own store through the public URL
code="$(status_of "$API/merchant/me" -H "authorization: Bearer $SELLER_TOKEN" -H "x-merchant-id: $MERCHANT_ID")"
store="$(jq -r '.nameAr // empty' <"$TMP/body" 2>/dev/null)"
if [ "$code" = "200" ] && [ -n "$store" ]; then
  pass "seller store: 200, $store"
else
  fail "seller store: got $code name=$store"
fi

# 5. a customer places a real order
code="$(status_of "$API/auth/login" -H 'content-type: application/json' \
  -d "{\"phone\":\"$CUSTOMER_PHONE\",\"password\":\"$PASSWORD\"}")"
CUSTOMER_TOKEN="$(jq -r '.accessToken // empty' <"$TMP/body" 2>/dev/null)"
if { [ "$code" = "200" ] || [ "$code" = "201" ]; } && [ -n "$CUSTOMER_TOKEN" ]; then pass "customer sign-in: $code"; else fail "customer sign-in: got $code"; fi

code="$(status_of "$API/auth/me/addresses" -H "authorization: Bearer $CUSTOMER_TOKEN")"
ADDRESS_ID="$(jq -r '.[0].id // empty' <"$TMP/body" 2>/dev/null)"
if [ "$code" = "200" ] && [ -n "$ADDRESS_ID" ]; then
  pass "customer address: 200, one saved address"
else
  fail "customer address: got $code (the seeded customer should already have one)"
fi

code="$(status_of "$API/catalog/merchants/$STORE_SLUG")"
PRODUCT_ID="$(jq -r '.products[0].id // empty' <"$TMP/body" 2>/dev/null)"
[ -n "$PRODUCT_ID" ] && pass "catalog: 200, store and products readable" || fail "catalog: got $code"

code="$(status_of "$API/orders" -H "authorization: Bearer $CUSTOMER_TOKEN" \
  -H 'content-type: application/json' -H "idempotency-key: verify-$(date +%s)" \
  -d "{\"merchantSlug\":\"$STORE_SLUG\",\"addressId\":\"$ADDRESS_ID\",\"items\":[{\"productId\":\"$PRODUCT_ID\",\"quantity\":1}],\"paymentMethod\":\"CASH_ON_DELIVERY\"}")"
ORDER_ID="$(jq -r '.id // empty' <"$TMP/body" 2>/dev/null)"
ORDER_CODE="$(jq -r '.code // empty' <"$TMP/body" 2>/dev/null)"
if [ "$code" = "201" ] && [ -n "$ORDER_ID" ]; then
  pass "order placed: 201, $ORDER_CODE"
else
  fail "order placed: got $code $(jq -r '.message // empty' <"$TMP/body" 2>/dev/null | head -c 120)"
fi

code="$(status_of "$API/orders/$ORDER_ID" -H "authorization: Bearer $CUSTOMER_TOKEN")"
read_back="$(jq -r '.id // empty' <"$TMP/body" 2>/dev/null)"
if [ "$code" = "200" ] && [ "$read_back" = "$ORDER_ID" ]; then
  pass "order read back: 200, same order"
else
  fail "order read back: got $code"
fi

# 6. the seller's document gate, on the deployed instance
printf '%%PDF-1.4\n%% gari-go deployment check\n' >"$TMP/probe.pdf"
code="$(status_of "$API/merchant/verifications/STORE_FRONT_PHOTO/file" \
  -H "authorization: Bearer $SELLER_TOKEN" -H "x-merchant-id: $MERCHANT_ID" \
  -H 'content-type: application/pdf' -H 'x-file-name: deploy-check.pdf' \
  --data-binary "@$TMP/probe.pdf")"
if [ "$code" = "201" ]; then
  pass "document upload: 201"
else
  fail "document upload: got $code $(jq -r '.message // empty' <"$TMP/body" 2>/dev/null | head -c 120)"
fi

code="$(status_of "$API/merchant/verifications/STORE_FRONT_PHOTO/file" \
  -H "authorization: Bearer $SELLER_TOKEN" -H "x-merchant-id: $MERCHANT_ID")"
[ "$code" = "200" ] && pass "document read as its seller: 200" || fail "document read as its seller: got $code"

code="$(status_of "$API/merchant/verifications/STORE_FRONT_PHOTO/file")"
case "$code" in
  401|403) pass "document without a token: $code refused" ;;
  *) fail "document without a token: got $code, expected 401 or 403" ;;
esac

code="$(status_of "$API/merchant/verifications/STORE_FRONT_PHOTO/file" -H "authorization: Bearer $CUSTOMER_TOKEN")"
case "$code" in
  401|403|404) pass "document as another customer: $code refused" ;;
  *) fail "document as another customer: got $code, expected 401, 403 or 404" ;;
esac

# 7. the file must not be reachable as a plain static file anywhere
leaked=0
for path in "media/products/deploy-check.pdf" "uploads/deploy-check.pdf" "uploads/sellers/deploy-check.pdf" "files/deploy-check.pdf"; do
  code="$(status_of "$API/$path")"
  if [ "$code" = "200" ]; then
    fail "static file leak: $API/$path returned 200"
    leaked=1
  fi
done
[ "$leaked" -eq 0 ] && pass "no static path serves an uploaded document"

echo
if [ "$FAILS" -eq 0 ]; then
  echo "ALL CHECKS PASSED"
  exit 0
fi
echo "$FAILS CHECK(S) FAILED"
exit 1
