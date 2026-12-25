#!/bin/bash
# Fleet runs this only for the Mini's standalone installation. HCN checks
# the resulting version. Keep the Homebrew fallback and daemon independent.
set -u

die() {
	printf 'update-standalone-codex: %s\n' "$*" >&2
	exit 1
}

home=${HOME:-}
[ -n "$home" ] || die "HOME is not set"

codex_home=$home/.codex
standalone=$codex_home/packages/standalone
daemon_root=$codex_home/packages/app-server-daemon
releases=$standalone/releases
current=$standalone/current
bin_dir=$home/.local/bin
selected=$bin_dir/codex

# These name the one install this script understands. Anything else would
# move the install somewhere this script did not check.
if [ -n "${CODEX_HOME:-}" ] && [ "$CODEX_HOME" != "$codex_home" ]; then
	die "unexpected CODEX_HOME"
fi
if [ -n "${CODEX_INSTALL_DIR:-}" ] && [ "$CODEX_INSTALL_DIR" != "$bin_dir" ]; then
	die "unexpected CODEX_INSTALL_DIR"
fi
if [ "${CODEX_INSTALL_DAEMON_ONLY:-0}" = "1" ]; then
	die "the app-server daemon owns the Codex packages, not the standalone install"
fi
if [ "${CODEX_INSTALL_DEFER_SELECTION:-0}" = "1" ]; then
	die "the Codex selection belongs to the app-server daemon"
fi

# The Codex that PATH selects has to be the standalone one. A Homebrew cask
# or a copy of another machine's install is a different Codex.
if [ ! -d "$standalone" ]; then
	if [ -d "$daemon_root" ]; then
		die "the Codex packages belong to the app-server daemon, not a standalone install"
	fi
	die "there is no standalone Codex install under $standalone"
fi
found=$(command -v codex 2>/dev/null) || die "codex is not on PATH"
[ "$found" = "$selected" ] ||
	die "the selected codex is $found, not $selected"

[ ! -L "$standalone" ] || die "$standalone is a link, not the real package directory"
[ -d "$releases" ] || die "there are no releases under $releases"
[ ! -L "$releases" ] || die "$releases is a link, not the real release directory"
[ -L "$current" ] || die "$current does not point at a release"

[ -L "$selected" ] || die "$selected is not a link to the standalone install"
link=$(readlink "$selected")
[ "$link" = "$current/bin/codex" ] || die "$selected points at $link, not $current/bin/codex"

# The release the selection points at has to sit inside the real releases
# directory, under its versioned name.
physical=$(cd -P "$current" 2>/dev/null && pwd -P) || die "$current does not resolve to a release directory"
releases_real=$(cd -P "$releases" && pwd -P) || die "cannot resolve releases"
[ "$releases_real" = "$(cd -P "$home" && pwd -P)/.codex/packages/standalone/releases" ] || die "unexpected standalone root"
case $physical in
"$releases_real"/*) ;;
*) die "$current resolves to $physical, outside $releases_real" ;;
esac
[ "${physical%/*}" = "$releases_real" ] || die "release must be a direct child of releases"
[ ! -L "$physical/bin" ] || die "linked bin directory"
name=${physical##*/}
[[ $name =~ ^([0-9]+\.[0-9]+\.[0-9]+)-aarch64-apple-darwin$ ]] ||
	die "the release directory is $name, not a versioned aarch64-apple-darwin release"
version=${BASH_REMATCH[1]}

package=$physical/codex-package.json
[ -f "$package" ] || die "the release has no codex-package.json"
[ ! -L "$package" ] || die "the package metadata is a link"
command -v jq >/dev/null 2>&1 || die "jq is not installed"
jq -e --arg version "$version" '
	.version == $version and .target == "aarch64-apple-darwin" and .entrypoint == "bin/codex"
' "$package" >/dev/null 2>&1 ||
	die "the package metadata does not match the release ($version, aarch64-apple-darwin, bin/codex)"

for helper in codex codex-code-mode-host codex-exec-server; do
	path=$physical/bin/$helper
	[ -f "$path" ] || die "the release has no bin/$helper"
	[ ! -L "$path" ] || die "bin/$helper is a link, not a file in the release"
	[ -x "$path" ] || die "bin/$helper is not executable"
done

printf 'update-standalone-codex: updating the standalone Codex in %s\n' "$physical"
# The bin folder leads PATH, so the installer leaves the shell profile
# alone, and the Codex it sees is the one this script checked.
CODEX_HOME=$codex_home CODEX_INSTALL_DIR=$bin_dir CODEX_NON_INTERACTIVE=1 \
	PATH="$bin_dir:$PATH" "$physical/bin/codex" update </dev/null ||
	die "the Codex update failed"
printf 'update-standalone-codex: the standalone Codex update finished\n'
