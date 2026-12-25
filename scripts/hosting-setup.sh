#!/usr/bin/env bash
# One-time Google Cloud setup for the hosted browser version (docs/hosting.md). Run it signed in to gcloud as the project owner.
# Safe to run again: it skips what already exists. It prints no secrets and creates no keys.
#
# It creates, in the project below:
#   - a service account the server runs as, `speech-craft-runtime`, which may do nothing but the three things below
#   - a small storage bucket for the saved worlds (private, old copies kept for 7 days)
#   - three secrets: an invite code and an owner code (made here, at random) and the phone alert topic
# and it lets the server read those secrets and use that bucket, and the deploy account deploy as the server.
#
# Usage: bash scripts/hosting-setup.sh [path to the voice-notification script that holds the ntfy topic]
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-portfolio-demos-517703}"
REGION="${REGION:-us-central1}"
TOPIC_FILE="${1:-$HOME/.claude/skills/voice-notification/notify.ps1}"

export CLOUDSDK_CORE_PROJECT="$PROJECT_ID" CLOUDSDK_CORE_DISABLE_PROMPTS=1
NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
RUNTIME="speech-craft-runtime@$PROJECT_ID.iam.gserviceaccount.com"
DEPLOYER="demo-deployer@$PROJECT_ID.iam.gserviceaccount.com"
BUCKET="speech-craft-saves-$NUMBER"

echo "1/4 The account the server runs as"
gcloud iam service-accounts describe "$RUNTIME" >/dev/null 2>&1 || gcloud iam service-accounts create speech-craft-runtime --display-name="speech-craft-runtime" >/dev/null
gcloud iam service-accounts add-iam-policy-binding "$RUNTIME" --member="serviceAccount:$DEPLOYER" --role=roles/iam.serviceAccountUser >/dev/null

echo "2/4 The bucket for saved worlds: gs://$BUCKET"
gcloud storage buckets describe "gs://$BUCKET" >/dev/null 2>&1 ||
  gcloud storage buckets create "gs://$BUCKET" --location="$REGION" --default-storage-class=STANDARD --uniform-bucket-level-access --public-access-prevention >/dev/null
RULES="$(mktemp)"
echo '{"rule":[{"action":{"type":"Delete"},"condition":{"daysSinceNoncurrentTime":7}},{"action":{"type":"Delete"},"condition":{"numNewerVersions":20}}]}' > "$RULES"
gcloud storage buckets update "gs://$BUCKET" --versioning --lifecycle-file="$RULES" >/dev/null
rm -f "$RULES"
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:$RUNTIME" --role=roles/storage.objectUser >/dev/null

echo "3/4 The secrets (made here, never shown)"
make_secret() { # name; the value comes on stdin
  if gcloud secrets describe "$1" >/dev/null 2>&1; then echo "  $1 is already there"; cat >/dev/null; return; fi
  gcloud secrets create "$1" --replication-policy=automatic --data-file=- >/dev/null
  echo "  made $1"
}
# Letters and digits that are hard to mix up. 12 of them for friends, 20 for the owner.
code() { node -e "const c=require('crypto'),a='abcdefghjkmnpqrstuvwxyz23456789';const g=()=>{let s='';while(s.length<+process.argv[2]){const b=c.randomBytes(1)[0];if(b<a.length*8)s+=a[b%a.length]}return s};process.stdout.write(Array.from({length:+process.argv[1]},g).join('-'))" "$1" "$2"; }
code 3 4 | make_secret speech-craft-invite-code
code 4 5 | make_secret speech-craft-owner-code
if [ -f "$TOPIC_FILE" ]; then
  node -e "const m=require('fs').readFileSync(process.argv[1],'utf8').match(/^\\\$topic\s*=\s*[\"']([^\"']+)[\"']/m);if(!m){console.error('  no topic found in that file');process.exit(1)}process.stdout.write(m[1])" "$TOPIC_FILE" | make_secret speech-craft-ntfy-topic
else
  echo "  no file at $TOPIC_FILE: make the secret speech-craft-ntfy-topic by hand" >&2
fi

echo "4/4 Who may read them"
for secret in speech-craft-invite-code speech-craft-owner-code speech-craft-ntfy-topic; do
  gcloud secrets add-iam-policy-binding "$secret" --member="serviceAccount:$RUNTIME" --role=roles/secretmanager.secretAccessor --condition=None >/dev/null
done
# The deploy reads the invite code for its two-bot check of the live server.
gcloud secrets add-iam-policy-binding speech-craft-invite-code --member="serviceAccount:$DEPLOYER" --role=roles/secretmanager.secretAccessor --condition=None >/dev/null

echo
echo "Done. Bucket: $BUCKET. Server account: $RUNTIME."
echo "To see the codes:"
echo "  gcloud secrets versions access latest --secret speech-craft-invite-code --project $PROJECT_ID"
echo "  gcloud secrets versions access latest --secret speech-craft-owner-code --project $PROJECT_ID"
