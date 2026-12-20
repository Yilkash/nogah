#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# StelPay — Guarded Stellar Mainnet Soroban Deployment Script
# Requires:
#   1. A funded Stellar Mainnet identity (e.g. ~10-15 XLM) imported via:
#      stellar keys add stelpay-mainnet --secret-key
#   2. CONFIRM_MAINNET=YES environment variable set explicitly.
# ==============================================================================

if [[ "${CONFIRM_MAINNET:-}" != "YES" ]]; then
  echo "Refusing Mainnet deploy without explicit confirmation."
  echo "Run: CONFIRM_MAINNET=YES MAINNET_IDENTITY=stelpay-mainnet ./scripts/deploy-mainnet.sh"
  exit 1
fi

IDENTITY="${MAINNET_IDENTITY:-stelpay-mainnet}"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CONTRACTS_DIR="$ROOT_DIR/contracts"
DEPLOY_DIR="$ROOT_DIR/deployments"
mkdir -p "$DEPLOY_DIR"

ADMIN_ADDR=$(stellar keys address "$IDENTITY")
echo "==> Deploying StelPay contracts to STELLAR MAINNET using: $ADMIN_ADDR"

cd "$CONTRACTS_DIR"
stellar contract build

REG_WASM="$CONTRACTS_DIR/target/wasm32v1-none/release/stelpay_payee_registry.wasm"
VAULT_WASM="$CONTRACTS_DIR/target/wasm32v1-none/release/stelpay_spend_policy_vault.wasm"

REGISTRY_ID=$(stellar contract deploy \
  --wasm "$REG_WASM" \
  --source "$IDENTITY" \
  --network mainnet)
echo "Mainnet PayeeRegistry ID: $REGISTRY_ID"

VAULT_ID=$(stellar contract deploy \
  --wasm "$VAULT_WASM" \
  --source "$IDENTITY" \
  --network mainnet)
echo "Mainnet SpendPolicyVault ID: $VAULT_ID"

stellar contract invoke --id "$REGISTRY_ID" --source "$IDENTITY" --network mainnet -- \
  init --admin "$ADMIN_ADDR"

stellar contract invoke --id "$VAULT_ID" --source "$IDENTITY" --network mainnet -- \
  init --admin "$ADMIN_ADDR" --registry "$REGISTRY_ID"

cat > "$DEPLOY_DIR/mainnet.json" <<JSON
{
  "network": "mainnet",
  "deployedAt": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")",
  "admin": "$ADMIN_ADDR",
  "usdcSac": "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
  "xlmSac": "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA",
  "contracts": {
    "payeeRegistry": "$REGISTRY_ID",
    "spendPolicyVault": "$VAULT_ID"
  }
}
JSON

echo "✅ Mainnet deployment complete! Update NEXT_PUBLIC_MAINNET_* env vars:"
echo "NEXT_PUBLIC_MAINNET_REGISTRY_CONTRACT=$REGISTRY_ID"
echo "NEXT_PUBLIC_MAINNET_VAULT_CONTRACT=$VAULT_ID"
