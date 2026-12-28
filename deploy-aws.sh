#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
cd "$REPO_ROOT"

usage() {
  cat <<'EOF'
Usage: ./deploy-aws.sh --region <aws-region> [options]

Builds LevelScope and deploys the frugal, fully tagged serverless stack from
template.yaml to a real AWS account (S3 + CloudFront PriceClass_100/OAC +
HTTP API v2 + Lambda arm64/nodejs22.x + DynamoDB PAY_PER_REQUEST + 14-day logs).

Required (unless --help or --dry-run):
  --region <region>          Target AWS region (e.g. us-east-1, us-west-2)

Options:
  --env <name>               Environment: dev | staging | prod (default: prod)
  --stack-name <name>        CloudFormation stack name (default: levelscope-<env>)
  --owner <owner>            Owner tag value (default: sethusrinivasan)
  --cost-center <value>      CostCenter tag value (default: levelscope-app)
  --google-client-id <id>    Optional Google OAuth Web Client ID for /api/profile
  --budget-email <email>     Optional email for $5/mo AWS Budgets alert (80% threshold)
  --github-repo <owner/repo> GitHub repo for consented feedback (default: sethusrinivasan/levelscope)
  --skip-build               Skip `pnpm run build:web` and upload existing dist/
  --skip-tests               Skip `pnpm run test` preflight
  --guided                   Pass --guided to `sam deploy`
  --dry-run                  Print resolved deployment commands without deploying
  -h, --help                 Show this help message

Examples:
  ./deploy-aws.sh --region us-east-1 --env prod --budget-email you@example.com
  ./deploy-aws.sh --region us-west-2 --env staging --dry-run
EOF
}

AWS_REGION_ARG="${AWS_REGION:-${AWS_DEFAULT_REGION:-}}"
ENV_NAME="${ENVIRONMENT:-prod}"
STACK_NAME=""
OWNER="${OWNER:-sethusrinivasan}"
COST_CENTER="${COST_CENTER:-levelscope-app}"
GOOGLE_CLIENT_ID="${GOOGLE_CLIENT_ID:-}"
BUDGET_EMAIL="${BUDGET_EMAIL:-}"
GITHUB_REPO="${GITHUB_FEEDBACK_REPO:-sethusrinivasan/levelscope}"
SKIP_BUILD=0
SKIP_TESTS=0
GUIDED=0
DRY_RUN=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --region)
      AWS_REGION_ARG="${2:?--region requires a value}"
      shift 2
      ;;
    --env)
      ENV_NAME="${2:?--env requires a value}"
      shift 2
      ;;
    --stack-name)
      STACK_NAME="${2:?--stack-name requires a value}"
      shift 2
      ;;
    --owner)
      OWNER="${2:?--owner requires a value}"
      shift 2
      ;;
    --cost-center)
      COST_CENTER="${2:?--cost-center requires a value}"
      shift 2
      ;;
    --google-client-id)
      GOOGLE_CLIENT_ID="${2:?--google-client-id requires a value}"
      shift 2
      ;;
    --budget-email)
      BUDGET_EMAIL="${2:?--budget-email requires a value}"
      shift 2
      ;;
    --github-repo)
      GITHUB_REPO="${2:?--github-repo requires a value}"
      shift 2
      ;;
    --skip-build)
      SKIP_BUILD=1
      shift
      ;;
    --skip-tests)
      SKIP_TESTS=1
      shift
      ;;
    --guided)
      GUIDED=1
      shift
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

case "$ENV_NAME" in
  dev|staging|prod) ;;
  *)
    echo "Error: --env must be one of: dev, staging, prod (got '$ENV_NAME')." >&2
    exit 1
    ;;
esac

if [[ -z "$AWS_REGION_ARG" ]]; then
  echo "Error: --region <aws-region> is required (e.g. us-east-1 or us-west-2)." >&2
  usage >&2
  exit 1
fi

if [[ ! "$AWS_REGION_ARG" =~ ^[a-z]{2}-[a-z]+-[0-9]+$ ]]; then
  echo "Error: invalid AWS region format '$AWS_REGION_ARG' (expected e.g. us-east-1)." >&2
  exit 1
fi

if [[ -z "$STACK_NAME" ]]; then
  STACK_NAME="levelscope-${ENV_NAME}"
fi

PARAM_OVERRIDES=(
  "Environment=${ENV_NAME}"
  "Owner=${OWNER}"
  "CostCenter=${COST_CENTER}"
  "GitHubFeedbackRepo=${GITHUB_REPO}"
  "GoogleClientId=${GOOGLE_CLIENT_ID}"
  "BudgetAlertEmail=${BUDGET_EMAIL}"
)

STACK_TAGS=(
  "Project=LevelScope"
  "Application=levelscope"
  "Environment=${ENV_NAME}"
  "ManagedBy=SAM-CloudFormation"
  "Owner=${OWNER}"
  "CostCenter=${COST_CENTER}"
)

echo "=== LevelScope AWS Deployment Plan ==="
echo "  Region      : ${AWS_REGION_ARG}"
echo "  Environment : ${ENV_NAME}"
echo "  Stack Name  : ${STACK_NAME}"
echo "  Tags        : ${STACK_TAGS[*]}"
echo "  Budget Alert: ${BUDGET_EMAIL:-disabled (pass --budget-email to enable \$5/mo alert)}"

if [[ "$DRY_RUN" == "1" ]]; then
  echo ""
  echo "[dry-run] Would run:"
  [[ "$SKIP_TESTS" != "1" ]] && echo "  pnpm run test"
  [[ "$SKIP_BUILD" != "1" ]] && echo "  EXPO_PUBLIC_DEPLOY_TARGET=aws EXPO_PUBLIC_AWS_REGION=${AWS_REGION_ARG} pnpm run build:web"
  echo "  sam build --template-file template.yaml"
  echo "  sam deploy --stack-name ${STACK_NAME} --region ${AWS_REGION_ARG} --capabilities CAPABILITY_IAM --resolve-s3 --no-confirm-changeset --tags ${STACK_TAGS[*]} --parameter-overrides ${PARAM_OVERRIDES[*]}$([[ "$GUIDED" == "1" ]] && echo " --guided")"
  echo "  aws s3 sync artifacts/levelscope/dist s3://<BucketName> --delete --region ${AWS_REGION_ARG}"
  echo "  aws cloudfront create-invalidation --distribution-id <DistributionId> --paths '/*'"
  exit 0
fi

for cmd in aws sam pnpm; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Error: required CLI '$cmd' was not found in PATH." >&2
    exit 1
  fi
done

echo "Checking AWS caller identity..."
aws sts get-caller-identity --region "$AWS_REGION_ARG"

if [[ "$SKIP_TESTS" != "1" ]]; then
  echo "Running preflight test suites..."
  pnpm run test
fi

if [[ "$SKIP_BUILD" != "1" ]]; then
  export EXPO_PUBLIC_BUILD_NUMBER="${EXPO_PUBLIC_BUILD_NUMBER:-$(git rev-list --count HEAD 2>/dev/null || echo 1)}"
  export EXPO_PUBLIC_BUILD_TIMESTAMP="${EXPO_PUBLIC_BUILD_TIMESTAMP:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"
  export EXPO_PUBLIC_DEPLOY_TARGET="aws"
  export EXPO_PUBLIC_AWS_REGION="$AWS_REGION_ARG"
  echo "Building Expo web export (Build #${EXPO_PUBLIC_BUILD_NUMBER} @ ${EXPO_PUBLIC_BUILD_TIMESTAMP}, AWS ${AWS_REGION_ARG})..."
  pnpm run build:web
fi

DIST_DIR="$REPO_ROOT/artifacts/levelscope/dist"
if [[ ! -f "$DIST_DIR/index.html" ]]; then
  echo "Error: $DIST_DIR/index.html not found. Run without --skip-build." >&2
  exit 1
fi
if [[ -f "$DIST_DIR/+not-found.html" && ! -f "$DIST_DIR/404.html" ]]; then
  cp "$DIST_DIR/+not-found.html" "$DIST_DIR/404.html"
fi

echo "Building SAM serverless package..."
sam build --template-file "$REPO_ROOT/template.yaml"

DEPLOY_ARGS=(
  --stack-name "$STACK_NAME"
  --region "$AWS_REGION_ARG"
  --capabilities CAPABILITY_IAM
  --resolve-s3
  --tags "${STACK_TAGS[@]}"
  --parameter-overrides "${PARAM_OVERRIDES[@]}"
)
if [[ "$GUIDED" == "1" ]]; then
  DEPLOY_ARGS+=(--guided)
else
  DEPLOY_ARGS+=(--no-confirm-changeset --no-fail-on-empty-changeset)
fi

echo "Deploying CloudFormation stack '${STACK_NAME}' to ${AWS_REGION_ARG}..."
sam deploy "${DEPLOY_ARGS[@]}"

BUCKET_NAME="$(aws cloudformation describe-stacks \
  --stack-name "$STACK_NAME" \
  --region "$AWS_REGION_ARG" \
  --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" \
  --output text)"
DISTRIBUTION_ID="$(aws cloudformation describe-stacks \
  --stack-name "$STACK_NAME" \
  --region "$AWS_REGION_ARG" \
  --query "Stacks[0].Outputs[?OutputKey=='DistributionId'].OutputValue" \
  --output text)"
WEBSITE_URL="$(aws cloudformation describe-stacks \
  --stack-name "$STACK_NAME" \
  --region "$AWS_REGION_ARG" \
  --query "Stacks[0].Outputs[?OutputKey=='WebsiteUrl'].OutputValue" \
  --output text)"
API_URL="$(aws cloudformation describe-stacks \
  --stack-name "$STACK_NAME" \
  --region "$AWS_REGION_ARG" \
  --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" \
  --output text)"

echo "Syncing static web bundle to s3://${BUCKET_NAME} ..."
# Long-cache hashed static bundles, short-cache HTML routes
aws s3 sync "$DIST_DIR" "s3://${BUCKET_NAME}" \
  --delete \
  --region "$AWS_REGION_ARG" \
  --exclude "*.html" \
  --cache-control "public, max-age=31536000, immutable"
aws s3 sync "$DIST_DIR" "s3://${BUCKET_NAME}" \
  --region "$AWS_REGION_ARG" \
  --exclude "*" \
  --include "*.html" \
  --cache-control "public, max-age=60, must-revalidate"

echo "Invalidating CloudFront cache (${DISTRIBUTION_ID})..."
aws cloudfront create-invalidation \
  --distribution-id "$DISTRIBUTION_ID" \
  --paths "/*" >/dev/null

echo ""
echo "=== Deployment Complete ==="
echo "  Website URL : ${WEBSITE_URL}"
echo "  API URL     : ${API_URL}"
echo "  S3 Bucket   : ${BUCKET_NAME}"
echo "  CloudFront  : ${DISTRIBUTION_ID}"
echo "  Region      : ${AWS_REGION_ARG}"
