#!/usr/bin/env bash
# Build two commits of the site exactly as CI does and list the published files that differ.
set -eEuo pipefail
trap 'exit 2' ERR

usage() {
  cat <<'EOF'
Usage: scripts/diff-build.sh [options] BASE_REF [HEAD_REF]

Builds BASE_REF and HEAD_REF (default: HEAD) the way CI builds a deploy, once as
published and once with --buildDrafts, and lists every output file that was
added, removed or changed between the two.
"Published build: identical" means the change cannot alter the public site.

Each ref is built in its own temporary git worktree, so enableGitInfo sees the
full history and this checkout is never touched; uncommitted changes are not
built. Each ref is built with its own `npm run build` script, the production
environment, and the Hugo and Dart Sass versions pinned in that ref's
toolchain.env (this checkout's pins for a ref that predates the file).
Building needs full history (not a shallow clone), npm, git and curl; any
submodules a ref has (such as the theme, before it was vendored) are fetched
into its worktree.

Options:
  -o, --out DIR          keep the four builds in DIR (which must be empty or
                         absent) as base/, head/, base-drafts/ and head-drafts/
  --markdown FILE        also write the summary as Markdown to FILE
  --toolchain-dir DIR    where pinned toolchains are cached
                         (default: ${XDG_CACHE_HOME:-~/.cache}/swbuchanan-site/toolchain)
  -h, --help             show this help

Exit status: 0 if both builds are identical, 1 if either differs, 2 on error.

Example: scripts/diff-build.sh origin/master
EOF
}

die() {
  printf 'diff-build: %s\n' "$*" >&2
  exit 2
}

note() {
  printf 'diff-build: %s\n' "$*" >&2
}

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
out_dir=
markdown_file=
toolchain_dir="${XDG_CACHE_HOME:-${HOME}/.cache}/swbuchanan-site/toolchain"
refs=()

while [ "$#" -gt 0 ]; do
  case "$1" in
    -o | --out | --markdown | --toolchain-dir)
      [ "$#" -ge 2 ] || die "$1 needs an argument"
      case "$1" in
        -o | --out) out_dir=$2 ;;
        --markdown) markdown_file=$2 ;;
        --toolchain-dir) toolchain_dir=$2 ;;
      esac
      shift 2
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    --)
      shift
      refs+=("$@")
      break
      ;;
    -*) die "unknown option: $1 (see --help)" ;;
    *)
      refs+=("$1")
      shift
      ;;
  esac
done
case "${#refs[@]}" in
  1) refs+=(HEAD) ;;
  2) ;;
  *)
    usage >&2
    exit 2
    ;;
esac
base_ref=${refs[0]}
head_ref=${refs[1]}

for tool in git npm curl cmp comm; do
  command -v "${tool}" >/dev/null || die "${tool} is required"
done

repo=$(git -C "${script_dir}" rev-parse --show-toplevel)
[ "$(git -C "${repo}" rev-parse --is-shallow-repository)" = false ] ||
  die "this clone is shallow; enableGitInfo needs full history (git fetch --unshallow)"

base_sha=$(git -C "${repo}" rev-parse --verify --quiet "${base_ref}^{commit}") || die "not a commit: ${base_ref}"
head_sha=$(git -C "${repo}" rev-parse --verify --quiet "${head_ref}^{commit}") || die "not a commit: ${head_ref}"
base_short=$(git -C "${repo}" rev-parse --short "${base_sha}")
head_short=$(git -C "${repo}" rev-parse --short "${head_sha}")

if [ "${head_sha}" = "$(git -C "${repo}" rev-parse HEAD)" ] &&
  [ -n "$(git -C "${repo}" status --porcelain --untracked-files=no --ignore-submodules=all)" ]; then
  note "uncommitted changes are not part of HEAD and are not built"
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/diff-build.XXXXXX")
worktrees=()
# shellcheck disable=SC2329 # Reached through the EXIT trap.
cleanup() {
  local wt
  for wt in ${worktrees[@]+"${worktrees[@]}"}; do
    git -C "${repo}" worktree remove --force "${wt}" >/dev/null 2>&1 ||
      note "could not remove the temporary worktree ${wt}; 'git worktree prune' clears its record once it is gone"
  done
  rm -rf "${work}"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [ -n "${out_dir}" ]; then
  if [ -e "${out_dir}" ]; then
    [ -d "${out_dir}" ] || die "--out ${out_dir} is not a directory"
    [ -z "$(ls -A "${out_dir}")" ] || die "--out ${out_dir} is not empty"
  fi
  mkdir -p "${out_dir}"
  out_dir=$(cd "${out_dir}" && pwd -P)
else
  out_dir="${work}/out"
  mkdir "${out_dir}"
fi

# versions_value <file> <key>: the value a toolchain.env file pins for key.
versions_value() {
  sed -n "s/^$2=//p" "$1" | tail -n 1
}

# prepare <side> <sha>: check out the ref, fetch its submodules, install its toolchain.
prepare() {
  local side=$1 sha=$2 wt="${work}/wt-$1" versions="${work}/toolchain-$1.env" bins
  note "checking out ${side} $(git -C "${repo}" rev-parse --short "${sha}")"
  git -C "${repo}" worktree add --detach --quiet "${wt}" "${sha}"
  worktrees+=("${wt}")
  git -C "${wt}" submodule --quiet update --init --recursive
  if git -C "${repo}" cat-file -e "${sha}:toolchain.env" 2>/dev/null; then
    git -C "${repo}" show "${sha}:toolchain.env" >"${versions}"
  else
    note "${side} has no toolchain.env; using this checkout's pins"
    cp "${repo}/toolchain.env" "${versions}"
  fi
  bins=$("${script_dir}/install-toolchain.sh" --versions "${versions}" "${toolchain_dir}")
  printf '%s\n' "${bins}" | tr '\n' ':' >"${work}/path-${side}"
}

# build <side> <name> [hugo flags...]: build one variant into out_dir/<name>.
build() {
  local side=$1 name=$2 log="${work}/build-$2.log"
  shift 2
  note "building ${name}"
  git -C "${work}/wt-${side}" clean -ffdxq
  # A subshell, so the HUGO_* overrides and the PATH change stay local to this build.
  if ! (
    cd "${work}/wt-${side}" || exit 2
    while IFS= read -r var; do unset "${var}"; done < <(compgen -e | grep '^HUGO_' || true)
    PATH="$(cat "${work}/path-${side}")${PATH}"
    export PATH HUGO_ENVIRONMENT=production
    npm run --silent build -- "$@" --destination "${out_dir}/${name}" --cacheDir "${work}/cache-${name}"
  ) >"${log}" 2>&1; then
    cat "${log}" >&2
    die "the ${name} build failed"
  fi
}

prepare base "${base_sha}"
prepare head "${head_sha}"
build base base
build head head
build base base-drafts --buildDrafts
build head head-drafts --buildDrafts

# compare <name> <base-dir> <head-dir>: write "<status> <path>" lines to work/<name>.changes
# and "<base files> <head files> <changed> <added> <removed>" to work/<name>.counts.
compare() {
  local name=$1 base_dir=$2 head_dir=$3 changes="${work}/$1.changes" path
  (cd "${base_dir}" && find . ! -type d | sed 's#^\./##' | LC_ALL=C sort) >"${work}/$1.base-files"
  (cd "${head_dir}" && find . ! -type d | sed 's#^\./##' | LC_ALL=C sort) >"${work}/$1.head-files"
  {
    LC_ALL=C comm -12 "${work}/$1.base-files" "${work}/$1.head-files" | while IFS= read -r path; do
      cmp -s "${base_dir}/${path}" "${head_dir}/${path}" || printf 'changed  %s\n' "${path}"
    done
    LC_ALL=C comm -13 "${work}/$1.base-files" "${work}/$1.head-files" | sed 's/^/added    /'
    LC_ALL=C comm -23 "${work}/$1.base-files" "${work}/$1.head-files" | sed 's/^/removed  /'
  } | LC_ALL=C sort -b -k2 >"${changes}"
  printf '%s %s %s %s %s\n' \
    "$(wc -l <"${work}/$1.base-files")" "$(wc -l <"${work}/$1.head-files")" \
    "$(grep -c '^changed' "${changes}" || true)" "$(grep -c '^added' "${changes}" || true)" \
    "$(grep -c '^removed' "${changes}" || true)" | tr -s ' ' >"${work}/$1.counts"
}

# verdict <changed> <added> <removed>
verdict() {
  if [ $(($1 + $2 + $3)) -eq 0 ]; then
    echo identical
  elif [ $(($1 + $2)) -eq 0 ]; then
    echo "files removed only"
  else
    echo differs
  fi
}

compare published "${out_dir}/base" "${out_dir}/head"
compare drafts "${out_dir}/base-drafts" "${out_dir}/head-drafts"

base_toolchain="Hugo $(versions_value "${work}/toolchain-base.env" HUGO_VERSION), Dart Sass $(versions_value "${work}/toolchain-base.env" DART_SASS_VERSION)"
head_toolchain="Hugo $(versions_value "${work}/toolchain-head.env" HUGO_VERSION), Dart Sass $(versions_value "${work}/toolchain-head.env" DART_SASS_VERSION)"
if [ "${base_toolchain}" = "${head_toolchain}" ]; then
  toolchain="${head_toolchain}"
else
  toolchain="base ${base_toolchain}; head ${head_toolchain}"
fi

status=0
printf '\nBase %s (%s), head %s (%s); %s.\n' "${base_short}" "${base_ref}" "${head_short}" "${head_ref}" "${toolchain}"
for name in published drafts; do
  read -r base_n head_n changed added removed <"${work}/${name}.counts"
  label="Published build:"
  [ "${name}" = drafts ] && label="Drafts build:   "
  if [ $((changed + added + removed)) -eq 0 ]; then
    printf '%s identical (%s files)\n' "${label}" "${head_n}"
  else
    status=1
    printf '%s %s: %s changed, %s added, %s removed (%s -> %s files)\n' \
      "${label}" "$(verdict "${changed}" "${added}" "${removed}")" "${changed}" "${added}" "${removed}" "${base_n}" "${head_n}"
    sed 's/^/  /' "${work}/${name}.changes"
  fi
done
[ "${out_dir}" = "${work}/out" ] || printf 'Builds kept in %s\n' "${out_dir}"

if [ -n "${markdown_file}" ]; then
  max_lines=300
  {
    printf '### Build diff against the base branch\n\n'
    # shellcheck disable=SC2016 # The backticks are Markdown.
    printf 'Base `%s`, head `%s`; %s; production environment and flags.\n\n' "${base_short}" "${head_short}" "${toolchain}"
    printf '| Build | Base files | Head files | Changed | Added | Removed | Result |\n'
    printf '| --- | ---: | ---: | ---: | ---: | ---: | --- |\n'
    for name in published drafts; do
      read -r base_n head_n changed added removed <"${work}/${name}.counts"
      label=Published
      [ "${name}" = drafts ] && label="With drafts"
      printf '| %s | %s | %s | %s | %s | %s | %s |\n' "${label}" "${base_n}" "${head_n}" \
        "${changed}" "${added}" "${removed}" "$(verdict "${changed}" "${added}" "${removed}")"
    done
    for name in published drafts; do
      [ -s "${work}/${name}.changes" ] || continue
      total=$(wc -l <"${work}/${name}.changes" | tr -d ' ')
      label=Published
      [ "${name}" = drafts ] && label="With drafts"
      printf '\n<details><summary>%s build: %s files differ</summary>\n\n```text\n' "${label}" "${total}"
      head -n "${max_lines}" "${work}/${name}.changes"
      [ "${total}" -le "${max_lines}" ] || printf '... and %s more\n' $((total - max_lines))
      printf '```\n\n</details>\n'
    done
  } >"${markdown_file}"
fi

exit "${status}"
