#!/bin/sh
# Builds dist/endstep-tracker-<version>[-firefox|-safari].zip for the stores: runtime files only, without the Coach
# (the coach lives in Endstep-coach/extension-coach and is never in this repository; the leak check below stays as a guard).
# Usage: ./release.sh [chrome|firefox|safari]   (chrome by default; the Chrome zip also serves Edge)
# SYNC=1 keeps the sync (2.0) in the package: for qa-sync.js --firefox until 2.0 ships it.
# safari also leaves the package in dist/safari/, which the Xcode projects reference (Mac in safari/, iPhone in safari-ios/):
# run it before archiving.
set -e
cd "$(dirname "$0")"
target=${1:-chrome}
sync=${SYNC:-0}
v=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' manifest.json)
suffix=$([ "$target" = chrome ] || echo "-$target")
out="$PWD/dist/endstep-tracker-$v$suffix.zip"
mkdir -p dist && rm -f "$out"
if [ "$target" = safari ]; then stage="$PWD/dist/safari"; rm -rf "$stage"; mkdir -p "$stage"; else stage=$(mktemp -d); fi
cp -R manifest.json background.js telemetry.js hook.js tracker.js content.js dashboard.js meta.js shared.js theme.css popup.html popup.js overlay.js _locales "$stage"/
mkdir "$stage/icons" && cp icons/*.png "$stage/icons/"
[ "$target" = safari ] || rm "$stage/icons/icon-1024.png"
cp dashboard.html "$stage/"
[ "$sync" = 1 ] && cp sync.js "$stage/"
# Development-only code (the Coach loader, the decision journal) sits between "// dev-only {" and "// } dev-only":
# left out of every store build. After that no file may mention the coach, and every script must still parse.
# The sync, until 2.0, likewise: between "sync {" and "} sync" in the scripts and the dashboard, out with sync.js and its
# strings (the Xcode projects list sync.js: Safari gets an empty one); nothing may still lead to it.
for f in "$stage"/*.js; do
  sed -i '' '/\/\/ dev-only {/,/\/\/ } dev-only/d' "$f"
  [ "$sync" = 1 ] || sed -i '' '/\/\/ sync {/,/\/\/ } sync/d' "$f"
  node --check "$f"
done
if grep -ril coach "$stage" >/dev/null; then echo "coach mentioned in: $(grep -ril coach "$stage" | tr '\n' ' ')"; exit 1; fi
if [ "$sync" != 1 ]; then
  sed -i '' -e '/<!-- sync { -->/,/<!-- } sync -->/d' -e '/\/\* sync {/,/\/\* } sync \*\//d' "$stage/dashboard.html"
  node -e '
    const fs = require("fs");
    for (const l of fs.readdirSync(process.argv[1])) {
      const p = `${process.argv[1]}/${l}/messages.json`, m = JSON.parse(fs.readFileSync(p, "utf8"));
      for (const k of Object.keys(m)) if (/sync/.test(k)) delete m[k];
      fs.writeFileSync(p, JSON.stringify(m, null, 2) + "\n");
    }
  ' "$stage/_locales"
  [ "$target" = safari ] && echo '// The sync comes with 2.0.' > "$stage/sync.js"
  if grep -rlE 'EndstepSync|endstep-sync|openSync|data-action="sync"|sync\.js|sync_' "$stage" >/dev/null; then echo "sync left in: $(grep -rlE 'EndstepSync|endstep-sync|openSync|data-action="sync"|sync\.js|sync_' "$stage" | tr '\n' ' ')"; exit 1; fi
fi
if [ "$target" = firefox ]; then
  # Firefox has no background service worker (event page instead), needs a gecko id, and AMO requires the
  # data-collection declaration: nothing is required; the anonymous usage statistics (telemetry.js) are the optional
  # "technicalAndInteraction" kind, which Firefox offers at install time and telemetry.js checks before sending.
  # With the sync (2.0): "shared.js", "sync.js" before background.js, and the optional "personallyIdentifyingInfo",
  # "websiteContent" (the e-mail address and the matches, asked at sign-in by sync.js).
  SYNC=$sync node -e '
    const fs = require("fs"), p = process.argv[1], m = JSON.parse(fs.readFileSync(p, "utf8"));
    const sync = process.env.SYNC === "1";
    delete m.minimum_chrome_version;
    m.background = { scripts: ["telemetry.js", ...(sync ? ["shared.js", "sync.js"] : []), "background.js"] };
    m.browser_specific_settings = { gecko: { id: "endstep-tracker@mcouzinet.github.io", strict_min_version: "143.0", data_collection_permissions: { required: ["none"], optional: ["technicalAndInteraction", ...(sync ? ["personallyIdentifyingInfo", "websiteContent"] : [])] } }, gecko_android: { strict_min_version: "143.0" } }; // 143 for storage.getKeys
    fs.writeFileSync(p, JSON.stringify(m, null, 2) + "\n");
  ' "$stage/manifest.json"
fi
if [ "$target" = safari ]; then
  # The Xcode projects list the package's files one by one: a file they miss is silently missing from the app (telemetry.js
  # stopped the whole background script in the Safari 1.5 and 1.6).
  for f in "$stage"/*; do for x in safari safari-ios; do
    grep -qF "/* $(basename "$f") in Resources */" "$x/Endstep Tracker/Endstep Tracker.xcodeproj/project.pbxproj" || { echo "$(basename "$f") is not in the $x Xcode project"; exit 1; }
  done; done
  # Safari: 18.4 for storage.getKeys. browser_specific_settings instead of minimum_chrome_version, a 1024 px icon (Apple's
  # packager builds the app's App Store icon from the largest one), and hook.js out of the manifest: Safari ignores
  # "world" there, background.js registers it in the page world instead.
  node -e '
    const fs = require("fs"), p = process.argv[1], m = JSON.parse(fs.readFileSync(p, "utf8"));
    delete m.minimum_chrome_version;
    m.browser_specific_settings = { safari: { strict_min_version: "18.4" } };
    m.icons["1024"] = "icons/icon-1024.png";
    m.content_scripts = m.content_scripts.filter((c) => c.world !== "MAIN");
    fs.writeFileSync(p, JSON.stringify(m, null, 2) + "\n");
  ' "$stage/manifest.json"
  # No tip link in the App Store builds (guideline 3.1.1): the "Buy me a coffee" pill leaves the HTML here, instead of
  # being removed by a script once the page has loaded (Apple refused the Mac 1.5 for it), and nothing may still point there.
  perl -0pi -e 's#\s*<a class="bmc"[^>]*>.*?</a>##gs' "$stage/dashboard.html" "$stage/popup.html"
  # Nor a store review prompt of our own (guideline 5.6.1): the review line leaves the dashboard too.
  perl -0pi -e 's#\s*<div id="review"[^>]*>.*?</span></div>##s' "$stage/dashboard.html"
  if grep -q 'id="review"' "$stage/dashboard.html"; then echo "review prompt left in the Safari dashboard"; exit 1; fi
  if grep -ril buymeacoffee "$stage" >/dev/null; then echo "tip link left in: $(grep -ril buymeacoffee "$stage" | tr '\n' ' ')"; exit 1; fi
  # The App Store reads the apps' version from the Xcode projects (Mac in safari/, iPhone in safari-ios/): keep it on the manifest's.
  for x in safari safari-ios; do sed -i '' "s/MARKETING_VERSION = [^;]*;/MARKETING_VERSION = $v;/" "$x/Endstep Tracker/Endstep Tracker.xcodeproj/project.pbxproj"; done
fi
(cd "$stage" && zip -qr "$out" . -x '*/.DS_Store')
[ "$target" = safari ] || rm -rf "$stage"
unzip -l "$out" | grep -q coach && { echo "coach leaked into $out"; exit 1; }
unzip -l "$out" | tail -1 | awk -v o="$out" '{print o ": " $2 " files, " $1 " bytes"}'
