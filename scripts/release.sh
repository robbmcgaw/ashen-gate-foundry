#!/usr/bin/env bash
# Publish every module version that is not released yet, from the current main checkout.
#
# For each modules/<id>/ whose `<id>-v<version>` folder is missing on the `releases` branch:
#   - build <id>.zip from the committed files with `git archive` (test-only files stay out; needs only git and node, so it
#     runs the same in Git Bash on Windows and on Linux),
#   - write releases/<id>-v<version>/<id>.zip and module.json,
#   - tag the main commit `<id>-v<version>` (unless that tag already exists).
# Then commit the releases branch once. Nothing is pushed: push `releases`, `main` and the new tags afterwards.
# Forge reads module.json from main and downloads the zip from the releases branch (raw.githubusercontent.com, public repo).
# Never re-release a version: an existing folder is left alone.
#
# Before anything is built it fetches origin, then refuses (non-zero exit) when local main differs from origin/main, when the local
# `releases` branch is ahead of or has diverged from origin/releases, or when a tag it would create already exists.
# The `releases` branch used is origin's (the local one is moved forward to it).
#
# Usage: scripts/release.sh [--dry-run]   (run from the repo root on a clean main)
#   --dry-run: fetch and run the origin checks, list what would be released, then stop without building, tagging or committing.
set -euo pipefail

dry=0
case "${1:-}" in
  "") ;;
  --dry-run) dry=1 ;;
  *) echo "usage: scripts/release.sh [--dry-run]" >&2; exit 2 ;;
esac

root=$(git rev-parse --show-toplevel)
cd "$root"
[ "$(git rev-parse --abbrev-ref HEAD)" = main ] || { echo "release.sh: run on main" >&2; exit 1; }
# Zips are built from the commit, and module.json is copied from the working tree, so the two must agree: no change to a tracked file, and no untracked file under modules/
# (it would ship). Untracked files elsewhere (tool folders, scratch files at the root) cannot reach a zip and do not block a release.
dirty="$(git status --porcelain --untracked-files=all | grep -v '^?? ' || true)$(git status --porcelain --untracked-files=all -- modules | grep '^?? ' || true)"
[ -z "$dirty" ] || { echo "release.sh: working tree not clean:" >&2; echo "$dirty" | head -20 >&2; exit 1; }

git fetch --quiet --tags origin || { echo "release.sh: git fetch origin failed" >&2; exit 1; }
head=$(git rev-parse HEAD)
git show-ref --verify --quiet refs/remotes/origin/main || { echo "release.sh: origin/main not found" >&2; exit 1; }
if [ "$head" != "$(git rev-parse origin/main)" ]; then
  echo "release.sh: local main is not equal to origin/main (push or pull main first):" >&2
  echo "  ahead $(git rev-list --count origin/main..main), behind $(git rev-list --count main..origin/main)" >&2
  exit 1
fi

# Which commit says what is already released: origin's releases branch, else a local one that was never pushed.
relref=""
if git show-ref --verify --quiet refs/remotes/origin/releases; then
  relref=origin/releases
  if git show-ref --verify --quiet refs/heads/releases && ! git merge-base --is-ancestor releases origin/releases; then
    echo "release.sh: local releases has commits that origin/releases lacks (unpushed or diverged); push or reconcile it first" >&2
    exit 1
  fi
elif git show-ref --verify --quiet refs/heads/releases; then
  relref=releases
fi

pending=()
existing=()
for dir in modules/*/; do
  id=$(basename "$dir")
  version=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).version' "$dir/module.json")
  tag="$id-v$version"
  if [ -n "$relref" ] && [ -n "$(git ls-tree --name-only "$relref" -- "$tag")" ]; then
    continue
  fi
  pending+=("$tag")
  if git show-ref --verify --quiet "refs/tags/$tag"; then existing+=("$tag"); fi
done
if [ ${#existing[@]} -gt 0 ]; then
  echo "release.sh: tag(s) already exist but are not on the releases branch; refusing (never re-release a version):" >&2
  printf '  %s\n' "${existing[@]}" >&2
  exit 1
fi
if [ $dry -eq 1 ]; then
  echo "Dry run: all checks passed. Would release ${#pending[@]}: ${pending[*]:-nothing}"
  exit 0
fi

node scripts/check.mjs

wt=$(mktemp -d)
trap 'git worktree remove --force "$wt" >/dev/null 2>&1 || true; rm -rf "$wt"' EXIT

if [ "$relref" = origin/releases ]; then
  if git show-ref --verify --quiet refs/heads/releases; then
    git branch -f releases origin/releases
    git worktree add --quiet "$wt" releases
  else
    git worktree add --quiet -b releases "$wt" origin/releases
  fi
elif [ "$relref" = releases ]; then
  git worktree add --quiet "$wt" releases
else
  git worktree add --quiet --detach "$wt"
  (cd "$wt" && git checkout --quiet --orphan releases && git rm -rq --cached . && git clean -fdxq)
  printf '# Ashen Gate module releases\n\nOne folder per released version: `<module-id>-v<version>/` holds `<module-id>.zip` and its `module.json`.\nForge downloads the zip from here (see each module.json `download`). Folders are never changed once published.\n' > "$wt/README.md"
fi

released=()
for dir in modules/*/; do
  id=$(basename "$dir")
  version=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).version' "$dir/module.json")
  tag="$id-v$version"
  if [ -d "$wt/$tag" ]; then
    continue
  fi
  echo "Releasing $tag"
  # Per-module extras: only folders nothing reads at runtime and no documented console test step imports
  # (so NOT fixtures/, samples/ or locations examples/, which are used).
  extra=()
  case "$id" in
    ashen-gate-profession-ledger) extra=(':(exclude)data' ':(exclude)BETA_CHECKLIST.md') ;;
    ashen-gate-headquarters) extra=(':(exclude)examples') ;;
    ashen-gate-factions) extra=(':(exclude)TEST_CASES.tsv') ;;
  esac
  mkdir -p "$wt/$tag"
  git archive --format=zip -o "$wt/$tag/$id.zip" "$head:modules/$id" -- . ':(exclude)tests' ':(exclude)test' ':(exclude)qa' ':(exclude)package.json' "${extra[@]}"
  cp "$dir/module.json" "$wt/$tag/module.json"
  git tag "$tag" "$head"
  released+=("$tag")
done

if [ ${#released[@]} -eq 0 ]; then
  echo "Nothing to release."
  exit 0
fi

(cd "$wt" && git add -A && git commit --quiet -m "Release ${#released[@]} module version(s) from main ${head:0:8}" -m "$(printf '%s\n' "${released[@]}")")
echo
echo "Released ${#released[@]}: ${released[*]}"
echo "Now push: git push origin main releases ${released[*]/#/refs/tags/}"
