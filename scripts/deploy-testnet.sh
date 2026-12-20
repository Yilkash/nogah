#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CONTRACTS_DIR="$ROOT_DIR/contracts"
DEPLOY_DIR="$ROOT_DIR/deployments"
mkdir -p "$DEPLOY_DIR"

IDENTITY="stelpay-testnet-deployer"
AGENT_ID="stelpay-testnet-agent"
MERCHANT_ID="stelpay-testnet-merchant"

echo "==> Ensuring Stellar Testnet identities exist & are funded via Friendbot..."
for id in "$IDENTITY" "$AGENT_ID" "$MERCHANT_ID"; do
  if ! stellar keys address "$id" >/dev/null 2>&1; then
    stellar keys generate "$id" --network testnet --fund
  else
    stellar keys fund "$id" --network testnet >/dev/null 2>&1 || true
  fi
done

DEPLOYER_ADDR=$(stellar keys address "$IDENTITY")
AGENT_ADDR=$(stellar keys address "$AGENT_ID")
MERCHANT_ADDR=$(stellar keys address "$MERCHANT_ID")
XLM_SAC="CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"

echo "Deployer: $DEPLOYER_ADDR"
echo "Agent:    $AGENT_ADDR"
echo "Merchant: $MERCHANT_ADDR"

echo "==> Building optimized Soroban WASM contracts..."
cd "$CONTRACTS_DIR"
stellar contract build

REG_WASM="$CONTRACTS_DIR/target/wasm32v1-none/release/stelpay_payee_registry.wasm"
VAULT_WASM="$CONTRACTS_DIR/target/wasm32v1-none/release/stelpay_spend_policy_vault.wasm"

echo "==> Deploying PayeeRegistry to Stellar Testnet..."
REGISTRY_ID=$(stellar contract deploy \
  --wasm "$REG_WASM" \
  --source "$IDENTITY" \
  --network testnet)
echo "PayeeRegistry ID: $REGISTRY_ID"

echo "==> Deploying SpendPolicyVault to Stellar Testnet..."
VAULT_ID=$(stellar contract deploy \
  --wasm "$VAULT_WASM" \
  --source "$IDENTITY" \
  --network testnet)
echo "SpendPolicyVault ID: $VAULT_ID"

echo "==> Initializing PayeeRegistry & SpendPolicyVault..."
stellar contract invoke --id "$REGISTRY_ID" --source "$IDENTITY" --network testnet -- \
  init --admin "$DEPLOYER_ADDR"

stellar contract invoke --id "$VAULT_ID" --source "$IDENTITY" --network testnet -- \
  init --admin "$DEPLOYER_ADDR" --registry "$REGISTRY_ID"

echo "==> Registering & verifying demo merchants on PayeeRegistry..."
stellar contract invoke --id "$REGISTRY_ID" --source "$MERCHANT_ID" --network testnet -- \
  register_handle \
  --owner "$MERCHANT_ADDR" \
  --handle "kola_shop" \
  --display_name "Kola Provisions Lagos" \
  --category "Grocery" \
  --payout_address "$MERCHANT_ADDR"

stellar contract invoke --id "$REGISTRY_ID" --source "$IDENTITY" --network testnet -- \
  set_verified --handle "kola_shop" --verified true

stellar contract invoke --id "$REGISTRY_ID" --source "$MERCHANT_ID" --network testnet -- \
  register_handle \
  --owner "$MERCHANT_ADDR" \
  --handle "mama_put" \
  --display_name "Mama Put Kitchen" \
  --category "Food" \
  --payout_address "$MERCHANT_ADDR"

stellar contract invoke --id "$REGISTRY_ID" --source "$IDENTITY" --network testnet -- \
  set_verified --handle "mama_put" --verified true

stellar contract invoke --id "$REGISTRY_ID" --source "$MERCHANT_ID" --network testnet -- \
  register_handle \
  --owner "$MERCHANT_ADDR" \
  --handle "shady_fx" \
  --display_name "Unverified Vendor" \
  --category "Other" \
  --payout_address "$MERCHANT_ADDR"

echo "==> Depositing 100 XLM into SpendPolicyVault & setting AI Spend Policy (max 25 XLM/tx, 50 XLM/day, verified only)..."
stellar contract invoke --id "$VAULT_ID" --source "$IDENTITY" --network testnet -- \
  deposit_vault --owner "$DEPLOYER_ADDR" --token "$XLM_SAC" --amount 1000000000

stellar contract invoke --id "$VAULT_ID" --source "$IDENTITY" --network testnet -- \
  set_spend_policy \
  --owner "$DEPLOYER_ADDR" \
  --agent "$AGENT_ADDR" \
  --token "$XLM_SAC" \
  --max_per_tx 250000000 \
  --daily_cap 500000000 \
  --require_verified_payee true \
  --expires_at 0

echo "==> Executing live guardrailed AI Agent payment (10 XLM to kola_shop)..."
stellar contract invoke --id "$VAULT_ID" --source "$AGENT_ID" --network testnet -- \
  execute_agent_payment \
  --owner "$DEPLOYER_ADDR" \
  --agent "$AGENT_ADDR" \
  --token "$XLM_SAC" \
  --payee_handle "kola_shop" \
  --amount 100000000 \
  --memo "AI Grocery Order #1"

echo "==> Creating & releasing live 60-min buyer-protected Escrow (15 XLM to mama_put)..."
ESCROW_ID=$(stellar contract invoke --id "$VAULT_ID" --source "$IDENTITY" --network testnet -- \
  create_escrow \
  --buyer "$DEPLOYER_ADDR" \
  --token "$XLM_SAC" \
  --payee_handle "mama_put" \
  --amount 150000000 \
  --duration_secs 3600)
echo "Escrow ID: $ESCROW_ID"

stellar contract invoke --id "$VAULT_ID" --source "$IDENTITY" --network testnet -- \
  release_escrow --caller "$DEPLOYER_ADDR" --escrow_id "$ESCROW_ID"

cat > "$DEPLOY_DIR/testnet.json" <<JSON
{
  "network": "testnet",
  "deployedAt": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")",
  "deployer": "$DEPLOYER_ADDR",
  "agent": "$AGENT_ADDR",
  "merchant": "$MERCHANT_ADDR",
  "xlmSac": "$XLM_SAC",
  "contracts": {
    "payeeRegistry": "$REGISTRY_ID",
    "spendPolicyVault": "$VAULT_ID"
  }
}
JSON

echo "✅ Deployed and verified live on Stellar Testnet! Saved to $DEPLOY_DIR/testnet.json"
cat "$DEPLOY_DIR/testnet.json"
