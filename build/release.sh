#!/usr/bin/env bash
set -euo pipefail

version=$(node -p "require('./app/package.json').version")
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
installer="dist/Lobby-Setup-$version.exe"

case "$1" in
  check)
    latest=$(gh api "repos/$GITHUB_REPOSITORY/releases/latest" --jq .tag_name)
    if node -e 'process.exit(require("./app/src/updater.js").newer(process.argv[1], process.argv[2]) ? 0 : 1)' "$version" "$latest"; then
      echo 'publish=true' >> "$GITHUB_OUTPUT"
    else
      echo "Skipping $version (latest $latest)"
    fi
    ;;
  build)
    electron=$(node -p "require('./package.json').devDependencies.electron")
    zip="electron-v$electron-win32-x64.zip"
    hash=$(node -p "require('./node_modules/electron/checksums.json')['$zip']")
    mkdir -p dist
    if [[ ! -f dist/$zip ]]; then
      curl -fLsS --retry 3 "https://github.com/electron/electron/releases/download/v$electron/$zip" -o "dist/$zip.part"
      echo "$hash  dist/$zip.part" | sha256sum -c -
      mv "dist/$zip.part" "dist/$zip"
    fi
    echo "$hash  dist/$zip" | sha256sum -c -
    # Use Koffi's Windows prebuild instead of executing its installer on Linux.
    npm_config_ignore_scripts=true npm run build
    test -s "$installer"
    ;;
  publish)
    export GH_REPO="$GITHUB_REPOSITORY"
    test -s "$installer"
    [[ $(gh api "repos/$GH_REPO/commits/main" --jq .sha) == "$GITHUB_SHA" ]]
    if gh release view "$version" --json isDraft >/dev/null; then
      [[ $(gh release view "$version" --json isDraft --jq .isDraft) == true ]]
    else
      gh release create "$version" --draft --target "$GITHUB_SHA" --title "Lobby $version" --generate-notes
    fi
    gh release upload "$version" "$installer"
    release=$(gh api "repos/$GH_REPO/releases?per_page=100" | jq -e --arg v "$version" '.[] | select(.draft and .tag_name == $v)')
    digest="sha256:$(sha256sum "$installer" | cut -d' ' -f1)"
    jq -e --arg name "${installer##*/}" --arg hash "$digest" '
      [.assets[] | select(.name | test("^Lobby-Setup-.*[.]exe$"; "i"))] |
      length == 1 and .[0].name == $name and .[0].digest == $hash and .[0].state == "uploaded"
    ' <<< "$release"
    gh release edit "$version" --target "$GITHUB_SHA" --draft=false --latest
    ;;
  *) exit 2 ;;
esac
