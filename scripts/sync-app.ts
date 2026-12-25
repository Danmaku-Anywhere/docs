#!/usr/bin/env node

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import sharp from 'sharp'
import { clips } from './shots/clips.ts'
import { shots } from './shots/shots.ts'

const PAGES = 'src/content/docs'
const PICTURES = 'src/assets/shots'
const LABELS = 'src/data/app-labels.json'
const VERSION = 'src/data/app.json'

const REPOSITORY = 'https://github.com/Danmaku-Anywhere/danmaku-anywhere'
const EXTENSION = 'packages/danmaku-anywhere/src'
const TRANSLATION = `${EXTENSION}/common/localization/locales/zh/translation.json`
// The browser itself reads the text of the right-click menu from here.
const MESSAGES = 'packages/danmaku-anywhere/_locales/zh_CN/messages.json'
const ROUTES = {
  Popup: `${EXTENSION}/popup/router/router.tsx`,
  Panel: `${EXTENSION}/content/controller/ui/router/routes.tsx`,
}
// The frame around the popup's pages, which has nothing of its own to document.
const POPUP_FRAME = `${EXTENSION}/popup/pages/home/Home.tsx`

// Pictures are compared as average colours of squares this many pixels wide.
// There the fonts of macOS and Linux differ by up to 14 of 255 in the popup's
// pictures, and a missing menu entry or a new accent colour by 18 or more.
const SQUARE = 60
const VISIBLE = 16

// GitHub allows 65536 characters in a PR.
const COMMITS_PER_PAGE = 20

const NOT_COUNTED = /\.(test|spec)\.\w+$|\/(tests|e2e)\/|\/locales\//

interface Page {
  file: string
  sources: string[]
}

interface Commit {
  hash: string
  subject: string
  files: string[]
}

type Labels = Record<string, unknown>

const { values: options } = parseArgs({
  options: {
    'app-dir': { type: 'string' },
    tag: { type: 'string' },
    report: { type: 'string' },
    shots: { type: 'string' },
  },
})
const { 'app-dir': appDir, tag, report: reportFile } = options
if (!appDir || !reportFile || !tag || !/^v\d+\.\d+\.\d+$/.test(tag)) {
  console.error(
    'Usage: node scripts/sync-app.ts --app-dir <extension checkout> --tag vX.Y.Z --report <file> [--shots <folder of new pictures>]'
  )
  process.exit(1)
}

function git(...args: string[]): string {
  return execFileSync('git', ['-C', appDir!, '-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 1024 ** 3,
  })
}

const lines = (text: string) => text.split('\n').filter(Boolean)
const matches = (file: string, globs: string[]) => globs.some((glob) => path.posix.matchesGlob(file, glob))

// Code spans keep GitHub from turning names and numbers in the text into mentions and links.
const code = (text: string) => `\`${text.replaceAll('`', "'")}\``

function readPage(file: string): Page {
  const text = fs.readFileSync(file, 'utf8')
  const frontmatter = /^---\n(.*?)\n---/s.exec(text)?.[1] ?? ''
  const list = /^sources:[^\n]*((?:\n\s*- .+)*)/m.exec(frontmatter)
  const sources = [...(list?.[1] ?? '').matchAll(/- +(["']?)(.+?)\1 *$/gm)].map(([, , glob]) => glob)
  if (list && sources.length === 0) {
    throw new Error(`${file}: write sources as a list with one glob per line`)
  }
  return { file, sources }
}

function readCommits(from: string, to: string): Commit[] {
  const log = git('log', '--no-merges', '--no-renames', '--name-only', '--format=%x00%h%x09%s', `${from}..${to}`)
  return log
    .split('\0')
    .slice(1)
    .map((entry) => {
      const [head, ...files] = lines(entry)
      const [hash, subject] = head.split('\t')
      return { hash, files, subject: subject.replace(/ *\[DA-\d+\]/g, '') }
    })
}

function findLabel(labels: Labels, key: string): string | undefined {
  const value = key
    .split('.')
    .reduce<unknown>((node, part) => (node instanceof Object && Object.hasOwn(node, part) ? (node as Labels)[part] : undefined), labels)
  return typeof value === 'string' ? value : undefined
}

function findUsedLabels(): Map<string, string[]> {
  const used = new Map<string, string[]>()
  for (const file of fs.globSync('src/**/*.{mdx,astro}').sort()) {
    const keys = fs.readFileSync(file, 'utf8').matchAll(/<Ui\s[^>]*?\bk=\{?["'`]([^"'`]+)/g)
    for (const key of new Set([...keys].map((match) => match[1]))) {
      used.set(key, [...(used.get(key) ?? []), file])
    }
  }
  return used
}

/** Finds the components a routes file shows, with the files they come from. */
function findScreens(routesFile: string, tree: Set<string>): { component: string; file?: string }[] {
  const source = tree.has(routesFile) ? git('show', `${tag}:${routesFile}`) : ''
  const routes = source.split('export const routes')[1] ?? ''
  const components = [...routes.matchAll(/\b(?:Component|element):[\s(]*<?(\w+)/g)].map((match) => match[1])
  return [...new Set(components)].map((component) => {
    const from = new RegExp(`import [^']*\\b${component}\\b[^']* from '([^']+)'`).exec(source)?.[1] ?? ''
    const base = from.startsWith('@/')
      ? path.posix.join(EXTENSION, from.slice(2))
      : path.posix.join(path.posix.dirname(routesFile), from)
    const file = ['.tsx', '.ts', '/index.tsx', '/index.ts'].map((end) => base + end).find((name) => tree.has(name))
    return { component, file }
  })
}

async function looksDifferent(before: string, after: string): Promise<boolean> {
  if (!fs.existsSync(before)) {
    return true
  }
  const [a, b] = await Promise.all([sharp(before).metadata(), sharp(after).metadata()])
  if (a.width !== b.width || a.height !== b.height) {
    return true
  }
  const [width, height] = [Math.round(a.width / SQUARE), Math.round(a.height / SQUARE)]
  const [old, now] = await Promise.all(
    [before, after].map((file) => sharp(file).removeAlpha().resize(width, height, { fit: 'fill' }).raw().toBuffer())
  )
  return old.some((value, i) => Math.abs(value - now[i]) > VISIBLE)
}

async function updatePictures(folder: string) {
  const replaced: string[] = []
  const failed: string[] = []
  const wanted = [
    ...shots.map(({ name }) => ({ name, files: [`${name}.webp`] })),
    ...clips.map(({ name }) => ({ name, files: [`${name}.webp`, `${name}.mp4`] })),
  ]
  for (const { name, files } of wanted) {
    if (!files.every((file) => fs.existsSync(path.join(folder, file)))) {
      failed.push(name)
      continue
    }
    const [picture] = files
    if (await looksDifferent(path.join(PICTURES, picture), path.join(folder, picture))) {
      for (const file of files) {
        fs.copyFileSync(path.join(folder, file), path.join(PICTURES, file))
      }
      replaced.push(name)
    }
  }
  return { replaced, failed }
}

const recorded = `v${JSON.parse(fs.readFileSync(VERSION, 'utf8')).version}`
const tree = new Set(lines(git('ls-tree', '-r', '--name-only', tag)))
const changed = new Set(
  lines(git('diff', '--no-renames', '--name-only', recorded, tag)).filter((file) => !NOT_COUNTED.test(file))
)
const commits = readCommits(recorded, tag)
const pages = fs.globSync(`${PAGES}/**/*.{md,mdx}`).sort().map(readPage)
const sections: string[] = []

function addSection(title: string, note: string, items: string[]) {
  if (items.length > 0) {
    sections.push(`## ${title}\n\n${note}\n\n${items.join('\n')}`)
  }
}

const before: Labels = JSON.parse(fs.readFileSync(LABELS, 'utf8'))
const messages = JSON.parse(git('show', `${tag}:${MESSAGES}`))
const after: Labels = {
  ...JSON.parse(git('show', `${tag}:${TRANSLATION}`)),
  contextMenu: { enableOnSite: messages.menuEnableOnSite?.message },
}
const goneLabels: string[] = []
const changedLabels: string[] = []
for (const [key, files] of findUsedLabels()) {
  const [oldText, newText] = [findLabel(before, key), findLabel(after, key)]
  const where = files.map(code).join(', ')
  if (newText === undefined) {
    goneLabels.push(`- [ ] ${code(key)}${oldText ? `, was ${code(oldText)}` : ''}, in ${where}`)
  } else if (newText !== oldText) {
    changedLabels.push(`- [ ] ${code(key)}: ${code(oldText ?? '')} is now ${code(newText)}, in ${where}`)
  }
}
addSection('Labels that are gone', 'The app no longer has these, so the build of this PR fails until the pages stop using them.', goneLabels)

addSection(
  'Pages to reread',
  'The code these pages describe has changed. Tests and translations are not counted.',
  pages.flatMap(({ file, sources }) => {
    const touching = commits.filter(({ files }) => files.some((name) => changed.has(name) && matches(name, sources)))
    if (touching.length === 0) {
      return []
    }
    const count = touching.length === 1 ? '1 commit' : `${touching.length} commits`
    const shown = touching
      .slice(0, COMMITS_PER_PAGE)
      .map(({ hash, subject }) => `  - [${hash}](${REPOSITORY}/commit/${hash}) ${code(subject)}`)
    if (touching.length > shown.length) {
      shown.push(`  - and ${touching.length - shown.length} older ones`)
    }
    return [`- [ ] ${code(file)}, ${count}`, ...shown]
  })
)
addSection('Labels that read differently', 'The pages show the new text by themselves. Check that the sentences around it still fit, and that no picture shows the old text. A few changed words are too small a difference to replace a picture.', changedLabels)

addSection(
  'Sources that match nothing',
  'These globs in the frontmatter match no file of the app any more. Point them at where the code went.',
  pages.flatMap(({ file, sources }) =>
    sources
      .filter((glob) => ![...tree].some((name) => path.posix.matchesGlob(name, glob)))
      .map((glob) => `- [ ] ${code(glob)} in ${code(file)}`)
  )
)

const globs = pages.flatMap(({ sources }) => sources)
addSection(
  'Parts of the app without a page',
  'No page lists the source of these screens in its frontmatter.',
  Object.entries(ROUTES).flatMap(([area, routesFile]) => {
    const screens = findScreens(routesFile, tree)
    if (screens.length === 0) {
      return [`- [ ] ${area}: no screens found in ${code(routesFile)}. Update ${code('scripts/sync-app.ts')}.`]
    }
    return screens
      .filter(({ file }) => file !== POPUP_FRAME && !(file && matches(file, globs)))
      .map(({ component, file }) => `- [ ] ${area}: ${code(file ?? component)}`)
  })
)

if (options.shots) {
  const { replaced, failed } = await updatePictures(options.shots)
  addSection('Pictures that could not be drawn', 'The old ones are still in place. The log of the workflow says why.', failed.map((name) => `- [ ] ${code(name)}`))
  addSection('New pictures', 'These look different from before. Check that they still show what the page says.', replaced.map((name) => `- [ ] ${code(name)}`))
}

fs.writeFileSync(LABELS, `${JSON.stringify(after, null, 2)}\n`)
fs.writeFileSync(VERSION, `${JSON.stringify({ version: tag.slice(1) })}\n`)
const intro = `Brings the docs from ${recorded} to ${tag} of the extension ([all changes](${REPOSITORY}/compare/${recorded}...${tag})).`
fs.writeFileSync(reportFile, `${[intro, ...sections].join('\n\n')}\n`)
console.log(`Synced ${recorded} to ${tag}`)
