#!/usr/bin/env bash
# Install the pinned Hugo and Dart Sass and print their bin directories.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/install-toolchain.sh [--versions FILE] DEST

Installs the Hugo and Dart Sass versions pinned in FILE (default: toolchain.env
at the repository root) under DEST, reusing an earlier install of the same
version, and prints the two directories to put on PATH, one per line, ready
for appending to $GITHUB_PATH.

On Linux x86-64 it downloads the same release archives CI uses and checks
them against the pinned SHA-256 sums. On any other platform it instead
requires the exact pinned versions of `hugo` and `sass` on PATH.
EOF
}

die() {
  printf 'install-toolchain: %s\n' "$*" >&2
  exit 2
}

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
versions_file="${script_dir}/../toolchain.env"
dest=

while [ "$#" -gt 0 ]; do
  case "$1" in
    --versions)
      [ "$#" -ge 2 ] || die "--versions needs a file"
      versions_file=$2
      shift 2
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    -*) die "unknown option: $1" ;;
    *)
      [ -z "${dest}" ] || die "unexpected argument: $1"
      dest=$1
      shift
      ;;
  esac
done
[ -n "${dest}" ] || {
  usage >&2
  exit 2
}
[ -f "${versions_file}" ] || die "no versions file at ${versions_file}"

# Parse rather than source, so a versions file from any commit cannot run code.
HUGO_VERSION=
HUGO_LINUX_AMD64_SHA256=
DART_SASS_VERSION=
DART_SASS_LINUX_X64_SHA256=
while IFS= read -r line || [ -n "${line}" ]; do
  case "${line}" in '' | '#'*) continue ;; esac
  [[ "${line}" =~ ^([A-Z][A-Z0-9_]*)=([A-Za-z0-9._-]*)$ ]] ||
    die "malformed line in ${versions_file}: ${line}"
  case "${BASH_REMATCH[1]}" in
    HUGO_VERSION | HUGO_LINUX_AMD64_SHA256 | DART_SASS_VERSION | DART_SASS_LINUX_X64_SHA256)
      printf -v "${BASH_REMATCH[1]}" '%s' "${BASH_REMATCH[2]}"
      ;;
  esac
done <"${versions_file}"
[ -n "${HUGO_VERSION}" ] || die "HUGO_VERSION is not set in ${versions_file}"
[ -n "${DART_SASS_VERSION}" ] || die "DART_SASS_VERSION is not set in ${versions_file}"

# `hugo version` prints e.g. "hugo v0.164.0-<commit> linux/amd64 BuildDate=...".
hugo_matches() {
  local out
  out=$("$1" version 2>/dev/null) || return 1
  [[ "${out}" == "hugo v${HUGO_VERSION}-"* || "${out}" == "hugo v${HUGO_VERSION}+"* || "${out}" == "hugo v${HUGO_VERSION} "* ]]
}

sass_matches() {
  [ "$("$1" --version 2>/dev/null)" = "${DART_SASS_VERSION}" ]
}

# install <name> <url> <sha256> <final-dir>: download, verify and unpack one archive.
install() {
  local name=$1 url=$2 sum=$3 final=$4 tmp
  [ -n "${sum}" ] || die "no pinned SHA-256 for ${name} in ${versions_file}"
  # Only reached when nothing usable is installed there, so a partial copy goes.
  rm -rf "${final}"
  mkdir -p "${dest}"
  tmp=$(mktemp -d "${dest}/.${name}.XXXXXX")
  printf 'install-toolchain: downloading %s\n' "${url}" >&2
  if ! curl --fail --silent --show-error --location --retry 3 --output "${tmp}/archive.tar.gz" "${url}"; then
    rm -rf "${tmp}"
    die "download failed: ${url}"
  fi
  if ! printf '%s  %s\n' "${sum}" "${tmp}/archive.tar.gz" | sha256sum --check --status; then
    rm -rf "${tmp}"
    die "SHA-256 mismatch for ${url}"
  fi
  mkdir "${tmp}/root"
  tar --directory="${tmp}/root" --extract --file="${tmp}/archive.tar.gz"
  # Another process may have finished the same install first; either copy is good.
  mv -T "${tmp}/root" "${final}" 2>/dev/null || true
  rm -rf "${tmp}"
}

if [ "$(uname -s)-$(uname -m)" = "Linux-x86_64" ]; then
  hugo_dir="${dest}/hugo-${HUGO_VERSION}"
  if ! hugo_matches "${hugo_dir}/hugo"; then
    install hugo \
      "https://github.com/gohugoio/hugo/releases/download/v${HUGO_VERSION}/hugo_${HUGO_VERSION}_linux-amd64.tar.gz" \
      "${HUGO_LINUX_AMD64_SHA256}" "${hugo_dir}"
  fi
  sass_dir="${dest}/dart-sass-${DART_SASS_VERSION}/dart-sass"
  if ! sass_matches "${sass_dir}/sass"; then
    install dart-sass \
      "https://github.com/sass/dart-sass/releases/download/${DART_SASS_VERSION}/dart-sass-${DART_SASS_VERSION}-linux-x64.tar.gz" \
      "${DART_SASS_LINUX_X64_SHA256}" "${dest}/dart-sass-${DART_SASS_VERSION}"
  fi
else
  hugo_bin=$(command -v hugo) || die "install Hugo ${HUGO_VERSION} on PATH (no download for $(uname -s)-$(uname -m))"
  sass_bin=$(command -v sass) || die "install Dart Sass ${DART_SASS_VERSION} on PATH (no download for $(uname -s)-$(uname -m))"
  hugo_dir=$(dirname "${hugo_bin}")
  sass_dir=$(dirname "${sass_bin}")
fi

hugo_matches "${hugo_dir}/hugo" ||
  die "${hugo_dir}/hugo is not Hugo ${HUGO_VERSION}: $("${hugo_dir}/hugo" version 2>&1 || true)"
sass_matches "${sass_dir}/sass" ||
  die "${sass_dir}/sass is not Dart Sass ${DART_SASS_VERSION}: $("${sass_dir}/sass" --version 2>&1 || true)"

printf '%s\n' "$(cd "${hugo_dir}" && pwd -P)" "$(cd "${sass_dir}" && pwd -P)"
