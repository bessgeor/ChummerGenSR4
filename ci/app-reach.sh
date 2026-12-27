#!/usr/bin/env bash
# Measures with coverlet which code lines of the app's library its C# tests run, before a pull request and with it, and
# holds the pull request to the first share (app-reach.mjs). Runs in CI on the merge commit, whose first parent is the base,
# from the project's folder.
#   bash <harness>/ci/app-reach.sh <coverlet> <empty folder for the reports and the base's checkout>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
coverlet=$(realpath "$1")
mkdir -p "$2"
work=$(realpath "$2")
if git diff --quiet HEAD^1 HEAD -- Chummer Core tests; then
  echo "Nothing the app's tests reach has changed."
  exit 0
fi

measure() { # <checkout> <folder for the reports>
  mkdir -p "$2"
  (
    cd "$1"
    # Coverlet reads only this kind of symbols on every machine.
    dotnet build tests/AppTests.slnx -c Release -p:DebugType=portable --nologo -v quiet
    for project in tests/*/*.csproj; do
      name=$(basename "$project" .csproj)
      "$coverlet" "tests/$name/bin/Release/net10.0-windows/$name.dll" --target dotnet \
        --targetargs "test $project -c Release --no-build --nologo" \
        --include "[ChummerGenSR4.Core]*" --format json --output "$2/$name.json"
    done
  )
}

git worktree add --quiet --detach "$work/base" HEAD^1
measure "$work/base" "$work/before"
measure . "$work/after"
node "$here/app-reach.mjs" "$work/before" "$work/after"
