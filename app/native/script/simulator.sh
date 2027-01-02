#!/usr/bin/env bash
# Opens the built app in an iPhone simulator and photographs it (screenshot/). Run on a Mac, from app/native.
set -euo pipefail

id=com.octaether.ink
app=$(find src-tauri/gen/apple/build -type d -name '*.app' -prune | head -1)
[ -n "$app" ] || { echo "No built .app under src-tauri/gen/apple/build"; exit 1; }
mkdir -p screenshot

# the newest plain iPhone the machine has
device=$(xcrun simctl list devices available --json | node -e '
	const list = Object.entries(JSON.parse(require("fs").readFileSync(0, "utf8")).devices)
		.filter(([runtime]) => /iOS/.test(runtime))
		.sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
		.flatMap(([, deviceList]) => deviceList)
		.filter((device) => /^iPhone \d+$/.test(device.name));
	if (!list.length) throw new Error("No iPhone simulator");
	const pick = list.at(-1);
	console.error(`Simulator: ${pick.name}`);
	console.log(pick.udid);
')
xcrun simctl boot "$device"
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
xcrun simctl launch "$device" "$id"
sleep 20
xcrun simctl io "$device" screenshot screenshot/start.png
xcrun simctl terminate "$device" "$id"

# used as a person would (test/page.js): a vault imported from its .zip, then the app opened anew, then a file shared, and a page printed
data=$(xcrun simctl get_app_container "$device" "$id" data)
node script/page-test.mjs "$data/tmp/oi-test"
failed=0
for step in Import Again Share Print; do
	SIMCTL_CHILD_OI_TEST_SCRIPT="$data/tmp/oi-test/$step.js" xcrun simctl launch "$device" "$id"
	report="$data/Documents/Report/$step.txt"
	for _ in $(seq 100); do [ -f "$report" ] && break; sleep 1; done
	xcrun simctl io "$device" screenshot "screenshot/$step.png"
	echo "== $step"
	cat "$report" || echo "Fail: no report (the app closed by itself, or its page never loaded)"
	head -1 "$report" 2>/dev/null | grep -qx Pass || failed=1
	# what each step saw, as an annotation: read without signing in, whether it passed or not
	echo "::notice title=$step::$(head -4 "$report" 2>/dev/null | cut -c1-900 | tr '\n' ' ')"
	xcrun simctl terminate "$device" "$id" || true
	if [ "$step" = Share ]; then
		# what the system itself said of showing it
		said=$(xcrun simctl spawn "$device" log show --last 3m --style compact --predicate 'process CONTAINS "ctaether" AND (eventMessage CONTAINS[c] "attempt to present" OR eventMessage CONTAINS[c] "presentation" OR eventMessage CONTAINS[c] "UIActivityViewController" OR messageType == fault)' 2>/dev/null | tail -12 | cut -c1-260 | tr '\n' ' ' || true)
		echo "::notice title=Share, the system::${said:-nothing}"
	fi
done
echo "== Files"
(cd "$data/Documents" && find . -type f)
cmp "$data/Documents/Study/Calendar.oi" ../../sample/Guide/Block/Calendar.oi
xcrun simctl shutdown "$device"
exit $failed
