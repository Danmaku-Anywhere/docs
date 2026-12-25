# Danmaku Anywhere docs

The documentation site for [Danmaku Anywhere](https://github.com/Danmaku-Anywhere/danmaku-anywhere), built with Astro and Starlight and served at https://docs.danmaku.weeblify.app from the `danmaku-anywhere-docs` Cloudflare Worker.

Run it locally with `pnpm install` and `pnpm dev`.

Cloudflare builds a preview for every PR and deploys `master`.

The changelog page (`src/content/docs/change-log.mdx`) is generated from the extension's GitHub releases. A daily workflow regenerates it and opens a PR when it changed; run `pnpm sync-changelog` to do the same locally.

Labels and pictures of the app follow its releases. When a new version is out, a daily workflow updates `src/data`, redraws `src/assets/shots` and opens a PR that lists the pages to reread. A picture is only replaced when it looks different, so small differences between fonts don't count, and neither does a changed word or two: redraw those yourself with `pnpm shots --only <name>`. To see the list for a release locally, run it against a checkout of the extension that has its tags:

```sh
pnpm sync-app --app-dir ../danmaku-anywhere --tag v1.7.0 --report /tmp/report.md
```
