# Steven Buchanan's website

This repository contains the Hugo source for [stevenbuchanan.net](https://stevenbuchanan.net/).
It includes articles, research notes, and browser-based interactive demonstrations.

## Toolchain

Use exactly the versions pinned in `toolchain.env`, which CI reads too:

- Hugo (`HUGO_VERSION`), exactly.
  CI uses the standard edition; the extended edition builds identical output.
- Dart Sass (`DART_SASS_VERSION`).
- shellcheck (`SHELLCHECK_VERSION`) and actionlint (`ACTIONLINT_VERSION`), for `npm run lint`.
- Node.js 22.18 or later, and npm.
- A Java runtime, for `npm run validate`.

The exact versions matter because builds are byte-for-byte reproducible for a given commit and toolchain, which is how a change is shown to leave the public site untouched.
Even the `generator` meta tag differs between Hugo versions.
Distribution packages are not a substitute: Ubuntu 24.04's `hugo` is 0.123.7, which cannot build the site at all (it fails on `.Site.Language.Locale`).
On Linux x86-64, `scripts/install-toolchain.sh DEST` downloads the same release archives CI uses and prints the directories to put first on your `PATH`.
It checks each archive against the SHA-256 pinned in `toolchain.env`, so a version bump must update those sums too; the comments in `toolchain.env` say where to find them.
`scripts/install-toolchain.sh --lint DEST` does the same for shellcheck and actionlint.

## Local development

Install the Node dependencies and start the development server:

```sh
npm ci
npm run dev
```

The development server includes draft posts.
Before opening a pull request, run the same checks used by CI:

```sh
npm run lint
npm run typecheck
npm test
npm run build -- --destination .hugo-output
npm run validate
npm run check:links
```

`npm run validate` runs the Nu Html Checker over the build, exactly as CI does.
The checker is a Java program, so it needs a Java runtime (for example `apt install default-jre-headless`) as well as the `html5validator-2` package; the script tells you how to get them if they are missing.
It catches structural mistakes the Hugo build happily accepts, such as a `figcaption` that is neither the first nor the last child of its `figure`.

`npm run lint` checks formatting with Prettier, then runs shellcheck over `scripts/*.sh` and actionlint over the workflow, as CI's lint job does.
`npm run format` rewrites files in Prettier's style.
Prettier is pinned in `package.json`; it skips what `.prettierignore` lists: prose under `content/`, Go templates, and files that are published or generated verbatim, such as everything under `static/`.

Hugo compiles the interactive demonstrations, the comments loader and the YouTube player loader from `assets/ts/`.
The TypeScript command validates them in strict mode without emitting files.

## Branches and deployment

Pull requests target `master`.
The `development` branch holds old experiments; it is not a staging branch.

GitHub Actions is the only deployment path.
Every push to `master` (and any manual run of the workflow on `master`) builds the site into a fresh directory, validates the generated HTML and internal links, and deploys the result to GitHub Pages.
Pull requests run the same build and checks without deploying.
They also get a job summary of how they change the built site, including a non-blocking HTML check of the drafts build.
A separate lint job checks formatting, shell scripts and the workflows on every run; deploys do not wait for it.
The Pages source is set to GitHub Actions rather than to a branch, so a committed `public/` directory would never be served.

The custom domain, `stevenbuchanan.net`, is configured in the repository's Pages settings, so there is no `CNAME` file.
`baseURL` in `hugo.toml` must match it.

## Comments

Posts end with a comments section served by a self-hosted [Isso](https://isso-comments.de/) 0.14.0 at `https://comments.stevenbuchanan.net`.
The server, its configuration and its database live on that machine, not in this repository; nothing here holds a secret.

- `[params.comments] endpoint` in `hugo.toml` points the site at the server; an empty value removes the section from every page.
- `layouts/partials/comments.html` renders the section on posts only; a post opts out with `comments: false` in its front matter.
- A thread is keyed by the post's path; if a post's URL changes, set `comments_id` to its old path (for example `/posts/old-name/`) to keep its comments.
- `assets/ts/comments.ts` loads Isso's script and stylesheet from the server only when the reader presses "Show comments", or straight away for a link to one comment (`#isso-N`).
  It also hides and clears Isso's email and website fields, so the form asks only for an optional name.
- `static/css/site.css` points Isso's colour variables at the site's theme, so the widget follows dark mode.

New comments wait for approval and nothing announces them: approve or delete them at <https://comments.stevenbuchanan.net/admin/>, whose password is kept outside this repository.
The server answers only pages served from `https://stevenbuchanan.net`, so in a local build pressing the button ends, after ten seconds, in "Comments are unavailable at the moment."
To try the widget locally, run Isso with `host` set to the local origin and start the site with `HUGO_PARAMS_COMMENTS_ENDPOINT=http://127.0.0.1:8080 npm run dev`.

## Embedding YouTube videos

Put a video in a post with the `yt` shortcode, on a line of its own:

```md
{{< yt id="dQw4w9WgXcQ" title="Never Gonna Give You Up" >}}
{{< yt id="dQw4w9WgXcQ" title="Never Gonna Give You Up" start="90" >}}
```

- `id` is the video's id: the 11 characters after `watch?v=` in its URL, or after `youtu.be/`.
- `title` names the video; screen readers announce it, and the player carries it once it loads.
- `start` is optional: where to start playing, in whole seconds.

The video shows as its thumbnail with a play button, and nothing from YouTube's player, and none of its cookies, loads until the reader presses it.
Pressing it swaps in YouTube's privacy-enhanced (`youtube-nocookie.com`) player and starts it playing (some phone browsers wait for a second tap); a ctrl- or cmd-click, or a reader without JavaScript, opens the video on YouTube instead.
A missing title or a malformed id or start fails the build.
The shortcode is `layouts/shortcodes/yt.html`; it adds `assets/sass/youtube.scss` and `assets/ts/youtube.ts` only to pages that use it.

## Refreshing the Melbourne running data

The Melbourne progress page is generated in the public `melbourne-run-project` repository.
Its daily "Update runs" workflow (12:23 UTC) fetches new runs from Strava and puts the two generated files on its `published` branch.

`.github/workflows/melbourne-runs.yml` pulls them into this site every day at 14:23 UTC, two hours later, and can also be run by hand from the Actions tab.
It copies the files in with `scripts/update-melbourne-runs.sh`, and only when they changed does it commit them to `master` and start the deploy workflow.
It has to start the deploy itself, because a push made with the workflow's own token does not trigger other workflows.
If the `published` branch does not exist yet, the run fails with a message saying so.
If a run commits the files but fails to start the deploy, the next run sees nothing new and does not deploy either: run "Build and deploy Hugo site" by hand from the Actions tab.
GitHub disables scheduled workflows in a public repository after 60 days with no activity in it, so after a long break with no new runs and no other commits, re-enable the workflow from the Actions tab.

To refresh by hand instead, regenerate the output in a `melbourne-run-project` checkout, then copy it into this site:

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

For a change that should not alter the public site, compare its head with the commit its branch was cut from:

```sh
scripts/diff-build.sh "$(git merge-base origin/master HEAD)"
```

It builds that commit and `HEAD` with and without drafts, each with its pinned toolchain, and lists every output file that differs.
Each ref is built in a temporary `git worktree`, so it needs a checkout with full history (`enableGitInfo` feeds each page's last-modified date into the sitemap), but it never touches your working tree.
`--help` describes its options.

## Repository layout

- `content/` contains pages and posts.
- `layouts/` contains the site's templates, partials, shortcodes, and render hooks.
- `assets/` contains Hugo-pipeline assets: the Sass and CSS stylesheets, the TypeScript source of the interactive demonstrations, the comments loader and the YouTube player loader, and site JavaScript.
- `static/` contains files copied directly into the published site, including the Latin Modern web fonts, KaTeX, and the favicons.
- `data/` contains generated data read by templates.
- `scripts/` contains explicit helpers for updating generated source data, installing the pinned toolchain, checking links, and diffing builds.
- `tests/` contains the Node unit tests that `npm test` runs.
- `sources/` contains Inkscape source drawings for published images; Hugo does not read it.
- `LICENSES/` contains the licences of vendored third-party code.

The site uses no Hugo theme.
The Sass stylesheets, the theme's static files (the Latin Modern fonts, KaTeX, and the favicons), `layouts/robots.txt`, and the Mermaid render hook were vendored from the [hugo-texify3s](https://github.com/swbuchanan/hugo-texify3s) theme, a fork of TeXify3, at commit `bb54129`, and are now maintained here.
`LICENSES/hugo-texify3s.txt` is that theme's MIT licence.

Hugo output (`public/` and `.hugo-output/`), generated resource caches, and Node dependencies are ignored and never committed.
