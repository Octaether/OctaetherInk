#!/usr/bin/env bash
# The end of a build's log as a GitHub annotation, which anyone can read (the log needs a sign-in). log-end.sh <log>
text=$(grep -iE 'error|fail|panicked|closed by itself' "$1" | tail -15; echo ---; tail -25 "$1")
echo "::error title=Native build::$(printf '%s' "$text" | node -e '
	const text = require("fs").readFileSync(0, "utf8").replace(/\x1b\[[0-9;]*m/g, "").slice(-6000);
	process.stdout.write(text.replace(/%/g, "%25").replace(/\r/g, "").replace(/\n/g, "%0A"));
')"
