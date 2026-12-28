# AGENTS.md

The Danmaku Anywhere documentation site: Astro with Starlight, content in `src/content/docs/` (Chinese first). The extension's code lives in `Danmaku-Anywhere/danmaku-anywhere`.

- `pnpm build` runs `astro check` and the production build. Run it before opening a PR.
- Use pnpm, never npm or yarn. Run CLI tools with `pnpx`, not `npx`.
- Don't edit `src/content/docs/change-log.mdx` by hand. It is regenerated from the extension's releases by `scripts/sync-changelog.ts`; change the release notes instead.
- Name a button or label of the app with `<Ui k="providers.name" />`, never with typed-out text. The key comes from `src/data/app-labels.json`, a copy of the extension's Chinese strings with the browser's right-click menu as `contextMenu`, and the build fails when it is gone.
- Show the app with `<Shot name="library" alt="..." />`, and `small` for the popup, or `<Clip>` for a video. The files are in `src/assets/shots`, drawn by `pnpm shots` from the scenes in `scripts/shots`. Never replace one with a screenshot of your own; change its scene and run `pnpm shots --only <name>`, which needs ffmpeg for clips.
- A page about the app lists the code it describes under `sources` in its frontmatter, one glob per line, relative to the root of the extension's repository. Keep the globs narrow: any change to a matching file puts the page on the list to reread after a release.
- Don't edit `src/data` by hand. After each release `.github/workflows/sync-app.yml` runs `scripts/sync-app.ts` and opens a PR with the new labels and pictures and the pages to reread. Work through its list on the `sync-app` branch. Running the workflow by hand, or the next release, overwrites that branch.
- PR titles: `(docs) <description> [DA-XXX]`. Never put a `DA-XXX` id in the content or code.
- No em dashes (U+2014) in new text, in any language.
