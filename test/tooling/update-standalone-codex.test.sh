#!/bin/bash
# Tests update-standalone-codex.sh against a fake standalone Codex install in
# a temporary HOME. Touches no network and no real Codex.
# Run: bash test/tooling/update-standalone-codex.test.sh (the .test.ts beside it does)

set -u

here=$(cd "$(dirname "$0")" && pwd -P)
script="$here/../../scripts/update-standalone-codex.sh"
tmp=$(mktemp -d) || exit 1
tmp=$(cd "$tmp" && pwd -P) || exit 1
trap 'rm -rf "$tmp"' EXIT

export PATH="/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
command -v jq >/dev/null 2>&1 || {
	echo "update_standalone_codex_test: jq not found"
	exit 1
}

failures=0
fail() {
	echo "FAIL: $*"
	failures=$((failures + 1))
}

version=0.178.0
target=aarch64-apple-darwin

# make_tree builds a standalone Codex install under $1 and points $1/.local/bin
# at it. The fake codex records how it was called.
make_tree() {
	home=$1
	release=$home/.codex/packages/standalone/releases/$version-$target
	rm -rf "$home"
	mkdir -p "$release/bin" "$home/.local/bin"
	cat >"$release/codex-package.json" <<JSON
{
  "layoutVersion": 1,
  "version": "$version",
  "target": "$target",
  "variant": "codex",
  "entrypoint": "bin/codex",
  "execServer": "bin/codex-exec-server"
}
JSON
	cat >"$release/bin/codex" <<'FAKE'
#!/bin/bash
printf '%s\n' "$*" >>"$FAKE_LOG"
printf 'CODEX_HOME=%s\n' "${CODEX_HOME:-}" >>"$FAKE_LOG"
printf 'CODEX_INSTALL_DIR=%s\n' "${CODEX_INSTALL_DIR:-}" >>"$FAKE_LOG"
printf 'CODEX_NON_INTERACTIVE=%s\n' "${CODEX_NON_INTERACTIVE:-}" >>"$FAKE_LOG"
printf 'PATH=%s\n' "${PATH:-}" >>"$FAKE_LOG"
exit "${FAKE_UPDATE_STATUS:-0}"
FAKE
	chmod +x "$release/bin/codex"
	for helper in codex-code-mode-host codex-exec-server; do
		printf '#!/bin/bash\nexit 0\n' >"$release/bin/$helper"
		chmod +x "$release/bin/$helper"
	done
	ln -s "$release" "$home/.codex/packages/standalone/current"
	ln -s "$home/.codex/packages/standalone/current/bin/codex" "$home/.local/bin/codex"
}

# run NAME WANT_RC WANT_TEXT runs the script against the tree in $home and
# checks its exit status and that WANT_TEXT is in its output.
run() {
	name=$1 want_rc=$2 want_text=$3
	shift 3
	out=$("$@" /bin/bash "$script" 2>&1)
	rc=$?
	if [ "$rc" != "$want_rc" ]; then
		fail "$name: exit $rc, want $want_rc; output: $out"
		return
	fi
	case $out in
	*"$want_text"*) ;;
	*) fail "$name: output lacks '$want_text'; output: $out" ;;
	esac
}

home=$tmp/home
log=$tmp/codex.log
export FAKE_LOG=$log
# The machine's own Codex settings must not reach the script under test.
unset CODEX_HOME CODEX_INSTALL_DIR

make_tree "$home"
export HOME=$home
export PATH="$home/.local/bin:$PATH"

# The successful run calls the standalone updater and nothing else.
: >"$log"
run success 0 "the standalone Codex update finished"
if ! grep -qx 'update' "$log"; then
	fail "success: the updater was not called with 'update'; log: $(cat "$log")"
fi
if ! grep -qx 'CODEX_NON_INTERACTIVE=1' "$log"; then
	fail "success: the updater was not run noninteractively; log: $(cat "$log")"
fi
if ! grep -qx "CODEX_HOME=$home/.codex" "$log"; then
	fail "success: the updater did not get the checked Codex home; log: $(cat "$log")"
fi
if ! grep -qx "PATH=$home/.local/bin:$PATH" "$log"; then
	fail "success: the updater did not get the checked bin folder first on PATH; log: $(cat "$log")"
fi

# A missing install is refused.
rm -rf "$home"
run missing 1 "no standalone Codex install"

# Homebrew's codex in front of the standalone one is refused.
make_tree "$home"
mkdir -p "$tmp/brew/bin"
printf '#!/bin/bash\nexit 0\n' >"$tmp/brew/bin/codex"
chmod +x "$tmp/brew/bin/codex"
out=$(PATH="$tmp/brew/bin:$PATH" /bin/bash "$script" 2>&1)
rc=$?
[ "$rc" = 1 ] || fail "homebrew: exit $rc, want 1; output: $out"
case $out in
*"not $home/.local/bin/codex"*) ;;
*) fail "homebrew: output lacks the selected-codex message; output: $out" ;;
esac

# A daemon that owns the packages is refused.
make_tree "$home"
out=$(CODEX_INSTALL_DAEMON_ONLY=1 /bin/bash "$script" 2>&1)
rc=$?
[ "$rc" = 1 ] || fail "daemon: exit $rc, want 1; output: $out"
case $out in
*"app-server daemon owns the Codex packages"*) ;;
*) fail "daemon: output lacks the daemon message; output: $out" ;;
esac

# Another codex in front of the standalone one is a shadow and is refused.
make_tree "$home"
mkdir -p "$tmp/shadow/bin"
printf '#!/bin/bash\nexit 0\n' >"$tmp/shadow/bin/codex"
chmod +x "$tmp/shadow/bin/codex"
out=$(PATH="$tmp/shadow/bin:$PATH" /bin/bash "$script" 2>&1)
rc=$?
[ "$rc" = 1 ] || fail "shadow: exit $rc, want 1; output: $out"
case $out in
*"not $home/.local/bin/codex"*) ;;
*) fail "shadow: output lacks the selected-codex message; output: $out" ;;
esac

# A link that points out of the standalone tree is refused.
make_tree "$home"
mkdir -p "$tmp/elsewhere/bin"
cp "$home/.codex/packages/standalone/releases/$version-$target/bin/codex" "$tmp/elsewhere/bin/codex"
ln -sfn "$tmp/elsewhere/bin/codex" "$home/.local/bin/codex"
run escape 1 "not $home/.codex/packages/standalone/current/bin/codex"

# A selection that resolves out of the releases folder is refused.
make_tree "$home"
mkdir -p "$tmp/elsewhere/bin"
cp "$home/.codex/packages/standalone/releases/$version-$target/bin/codex" "$tmp/elsewhere/bin/codex"
ln -sfn "$tmp/elsewhere" "$home/.codex/packages/standalone/current"
run outside 1 "outside"

# Metadata that does not match the release is refused.
make_tree "$home"
sed -i '' "s/\"$version\"/\"0.177.3\"/" "$home/.codex/packages/standalone/releases/$version-$target/codex-package.json"
run metadata 1 "package metadata does not match the release"

# A helper that is missing from the release is refused.
make_tree "$home"
rm "$home/.codex/packages/standalone/releases/$version-$target/bin/codex-exec-server"
run helper 1 "no bin/codex-exec-server"

# An unexpected Codex home or install folder is refused.
make_tree "$home"
out=$(CODEX_HOME=/tmp/other /bin/bash "$script" 2>&1)
rc=$?
[ "$rc" = 1 ] || fail "codex-home: exit $rc, want 1; output: $out"
case $out in
*"unexpected CODEX_HOME"*) ;;
*) fail "codex-home: output lacks the CODEX_HOME message; output: $out" ;;
esac
out=$(CODEX_INSTALL_DIR=/tmp/other /bin/bash "$script" 2>&1)
rc=$?
[ "$rc" = 1 ] || fail "install-dir: exit $rc, want 1; output: $out"
case $out in
*"unexpected CODEX_INSTALL_DIR"*) ;;
*) fail "install-dir: output lacks the CODEX_INSTALL_DIR message; output: $out" ;;
esac

make_tree "$home"
mv "$release/bin" "$tmp/other-bin"
ln -s "$tmp/other-bin" "$release/bin"
run linked-bin 1 "linked bin"

make_tree "$home"
mkdir "$release/nested"
mv "$release/bin" "$release/codex-package.json" "$release/nested/"
mv "$release/nested" "$release/$version-$target"
ln -sfn "$release/$version-$target" "$home/.codex/packages/standalone/current"
run nested 1 "direct child"

# A failing update is reported as a failure.
make_tree "$home"
out=$(FAKE_UPDATE_STATUS=1 /bin/bash "$script" 2>&1)
rc=$?
[ "$rc" = 1 ] || fail "update-failure: exit $rc, want 1; output: $out"
case $out in
*"the Codex update failed"*) ;;
*) fail "update-failure: output lacks the failure message; output: $out" ;;
esac

if [ "$failures" -eq 0 ]; then
	echo "update_standalone_codex_test: OK"
else
	echo "update_standalone_codex_test: $failures failure(s)"
	exit 1
fi
