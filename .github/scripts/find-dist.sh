#!/usr/bin/env bash
set -euo pipefail

# Only completed main runs of this workflow can certify a build.
api="repos/$GITHUB_REPOSITORY/actions"
runs=$(gh api --paginate "$api/workflows/deploy.yml/runs?branch=main&head_sha=$GITHUB_SHA&status=success&per_page=100" |
  jq -r '.workflow_runs[] | select(
    .head_repository.full_name == env.GITHUB_REPOSITORY and
    .head_sha == env.GITHUB_SHA and .head_branch == "main" and
    .path == ".github/workflows/deploy.yml" and
    (.event == "push" or .event == "workflow_dispatch") and
    .status == "completed" and .conclusion == "success"
  ) | [.id, .run_attempt] | @tsv')

while read -r run attempt; do
  [[ -n "$run" ]] || continue
  name=$(gh api "$api/runs/$run/artifacts" |
    jq -r --arg prefix "dist-$attempt-" '.artifacts[] |
      select(.expired == false and (.name | startswith($prefix))) | .name')
  [[ -n "$name" ]] || continue
  [[ "$name" =~ ^dist-[0-9]+-[0-9a-f]{64}$ ]] || exit 1
  echo "run=$run"
  echo "name=$name"
  exit 0
done <<< "$runs"
