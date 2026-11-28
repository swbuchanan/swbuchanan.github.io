# Steven Buchanan's website

This repository contains the Hugo source for [stevenbuchanan.net](https://stevenbuchanan.net/).
It includes articles, research notes, and browser-based interactive demonstrations.

## Toolchain

Use exactly the versions that CI pins in `.github/workflows/hugo.yaml`:

- Hugo 0.164.0, exactly.
  CI uses the standard edition; the extended edition builds identical output.
- Dart Sass 1.101.0.
- Node.js 20 or later, and npm.
- A Java runtime, for `npm run validate`.

The exact versions matter because builds are byte-for-byte reproducible for a given commit and toolchain, which is how a change is shown to leave the public site untouched.
Even the `generator` meta tag differs between Hugo versions.
Distribution packages are not a substitute: Ubuntu 24.04's `hugo` is 0.123.7, which cannot build the site at all (it fails on `.Site.Language.Locale`).
Download the release archives that the workflow's install steps use, and put `hugo` and `sass` first on your `PATH`.

## Local development

Clone the theme submodule if it is not already present, then install the Node dependencies and start the development server:

```sh
git submodule update --init --recursive
npm ci
npm run dev
```

The development server includes draft posts.
Before opening a pull request, run the same checks used by CI:

```sh
npm run typecheck
npm run build -- --destination .hugo-output
npm run validate
npm run check:links
```

`npm run validate` runs the Nu Html Checker over the build, exactly as CI does.
The checker is a Java program, so it needs a Java runtime (for example `apt install default-jre-headless`) as well as the `html5validator-2` package; the script tells you how to get them if they are missing.
It catches structural mistakes the Hugo build happily accepts, such as a `figcaption` that is neither the first nor the last child of its `figure`.

Hugo compiles the interactive demonstrations from `assets/ts/`.
The TypeScript command validates them in strict mode without emitting files.

## Branches and deployment

Pull requests target `master`.
The `development` branch holds old experiments; it is not a staging branch.

GitHub Actions is the only deployment path.
Every push to `master` (and any manual run of the workflow on `master`) builds the site into a fresh directory, validates the generated HTML and internal links, and deploys the result to GitHub Pages.
Pull requests run the same build and checks without deploying.
The Pages source is set to GitHub Actions rather than to a branch, so a committed `public/` directory would never be served.

The custom domain, `stevenbuchanan.net`, is configured in the repository's Pages settings, so there is no `CNAME` file.
`baseURL` in `hugo.toml` must match it.

## Refreshing the Melbourne running data

The Melbourne progress page is generated in the private `melbourne-run-project` repository.
Regenerate its output there, then copy it into this site:

```sh
# In a melbourne-run-project checkout:
uv run python -m melbourne_run.strava_sync   # optional: pull new runs
uv run python -m melbourne_run.publish       # writes publish/

# In this repository:
scripts/update-melbourne-runs.sh /path/to/melbourne-run-project/publish
```

The script updates two files:

- `static/melbourne_progress.html`, the standalone route map embedded on the page.
- `data/melbourne_progress.json`, the summary figures that the `melbourne_progress` shortcode renders.

Commit both files and push to `master`; CI rebuilds and deploys the site.

## Proving the public site is unchanged

For a change that should not alter the public site, build the commit its branch was cut from and its head commit with the pinned toolchain and compare the output.
Use a checkout with full history, because `enableGitInfo` feeds each page's last-modified date into the sitemap.
The recipe checks out each ref in turn, so start from a clean working tree.

```sh
build() {  # build <ref> <output-dir> [extra hugo flags]
  git checkout --quiet "$1" && git submodule update --quiet --init &&
    HUGO_ENVIRONMENT=production hugo --gc --minify --cleanDestinationDir \
      --destination "$2" "${@:3}"
}
base=$(git merge-base origin/master my-branch)  # resolve before any checkout moves HEAD
build "$base" /tmp/site-base
build my-branch /tmp/site-head
diff -r /tmp/site-base /tmp/site-head   # no output means byte-identical
```

Repeat both builds with `--buildDrafts` so that shortcodes used only by drafts are covered too.

## Repository layout

- `content/` contains pages and posts.
- `layouts/` contains site-owned templates, partials, and shortcodes.
- `assets/` contains Hugo-pipeline assets and TypeScript source.
- `static/` contains files copied directly into the published site.
- `data/` contains generated data read by templates.
- `scripts/` contains explicit helpers for updating generated source data.
- `sources/` contains Inkscape source drawings for published images; Hugo
  does not read it.
- `themes/hugo-texify3s/` is the Hugo theme submodule.

Hugo output (`public/` and `.hugo-output/`), generated resource caches, and Node dependencies are ignored and never committed.
