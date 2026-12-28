#!/usr/bin/env node

import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { type Browser, type BrowserContextOptions, chromium } from 'playwright'
import sharp from 'sharp'
import { type Clip, clips } from './clips.ts'
import { type Catalog, da, openSite, PreviewServer, readContent, replaceText, repositoryFile } from './preview.ts'
import { record } from './record.ts'
import { seed } from './seed.ts'
import { type Shot, shots as docsShots } from './shots.ts'
import { Stage } from './stage.ts'

const PARALLEL = 4
const START = '/watch/freelancer/1/1'
const TOASTS = '[data-testid="toast-pile"], [data-testid="snackbar"]'

const { values: options } = parseArgs({
  options: {
    'base-url': { type: 'string', default: 'https://preview.danmaku.weeblify.app' },
    out: { type: 'string', default: 'src/assets/shots' },
    locale: { type: 'string', default: 'zh' },
    only: { type: 'string' },
    // For the store graphics: a module with their own shots, and other shows.
    shots: { type: 'string' },
    content: { type: 'string' },
  },
})

const only = options.only?.split(',')
const isWanted = ({ name }: { name: string }) => !only || only.includes(name)
const content = readContent(options.content ?? path.join(import.meta.dirname, 'content', `${options.locale}.json`))
const server = new PreviewServer(options['base-url'].replace(/\/$/, ''), content)
const { shots } = options.shots ? ((await import(path.resolve(options.shots))) as { shots: Shot[] }) : { shots: docsShots }
const view: BrowserContextOptions = {
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 2,
  locale: options.locale === 'zh' ? 'zh-CN' : 'en-US',
  colorScheme: 'light',
}

async function prepare(browser: Browser) {
  const context = await browser.newContext(view)
  await server.attach(context)
  const page = await openSite(context, '/')
  const version = await da<string>(page, 'runtime.version')
  await page.close()
  const [original, danmaku, translation] = await Promise.all([
    repositoryFile<Catalog>(version, 'packages/mock-site/src/catalog.json'),
    repositoryFile<never>(version, 'packages/mock-site/src/danmaku.json'),
    repositoryFile<object>(version, `packages/danmaku-anywhere/src/common/localization/locales/${options.locale}/translation.json`),
  ])
  const catalog = JSON.parse(replaceText(JSON.stringify(original), content)) as Catalog
  const brands = await seed(context, { catalog, danmaku, lines: content.danmaku, locale: options.locale })
  const storageState = await context.storageState({ indexedDB: true })
  await context.close()

  function text(key: string): string {
    const value = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], translation)
    if (typeof value !== 'string') {
      throw new Error(`The extension has no text ${key}`)
    }
    return value
  }
  // The shows of the preview are parodies of real ones.
  const parodies = options.content ? [] : textsOf(original)
  const show = catalog.shows.find(({ id }) => START.includes(id))!.title[options.locale]
  return { version, banned: [...brands, ...parodies], storageState, text, show }
}

function textsOf({ shows }: Catalog): string[] {
  return shows
    .flatMap((show) => [show, ...show.seasons.flatMap(({ episodes }) => episodes)])
    .flatMap(({ title, synopsis }) => [title[options.locale], synopsis[options.locale]])
}

/** All text a reader could see in the page, its shadow roots and its frames. */
async function visibleText(stage: Stage): Promise<string> {
  const texts = await Promise.all(
    stage.page.frames().map((frame) =>
      frame.evaluate(() => {
        const found: string[] = [document.body.innerText]
        for (const element of document.querySelectorAll('*')) {
          for (const child of element.shadowRoot?.children ?? []) {
            found.push((child as HTMLElement).innerText ?? '')
          }
        }
        for (const field of document.querySelectorAll('input, textarea')) {
          found.push((field as HTMLInputElement).value, (field as HTMLInputElement).placeholder)
        }
        return found.join('\n')
      })
    )
  )
  return texts.join('\n').toLowerCase()
}

async function failOnBanned(stage: Stage) {
  const visible = await visibleText(stage)
  const found = banned.filter((name) => visible.includes(name.toLowerCase()))
  if (found.length > 0) {
    throw new Error(`These names must not be visible: ${found.join(', ')}`)
  }
}

// Without a graphics card, Chromium on Linux skips the blur behind translucent panels.
const args = process.platform === 'linux' ? ['--use-angle=swiftshader'] : []
const browser = await chromium.launch({ channel: 'chromium', args })
const started = Date.now()
const elapsed = () => `${((Date.now() - started) / 1000).toFixed(1)}s`
const { version, banned, storageState, text, show } = await prepare(browser)
console.log(`${elapsed()} preview ${version} seeded, ${banned.length} names banned`)
fs.mkdirSync(options.out, { recursive: true })

async function capture(shot: Shot) {
  const context = await browser.newContext({ ...view, viewport: shot.viewport ?? view.viewport, storageState })
  await server.attach(context)
  try {
    const page = await openSite(context, shot.path ?? START)
    const stage = new Stage(page, text, show)
    await shot.steps?.(stage)
    await stage.settle()
    if (!shot.crop) {
      await stage.release()
      await stage.settle()
    }
    await failOnBanned(stage)
    const target = shot.crop?.(stage) ?? page.locator('.preview-popup')
    const hidden = [shot.hide, shot.toasts ? '' : TOASTS].filter(Boolean).join(',')
    const png = await target.screenshot({ animations: 'allow', style: `${hidden} { display: none !important }` })
    await sharp(png).webp({ quality: 86, effort: 6 }).toFile(path.join(options.out, `${shot.name}.webp`))
  } finally {
    await context.close()
  }
}

async function film(clip: Clip) {
  const context = await browser.newContext({ ...view, viewport: { width: 1280, height: clip.height ?? 800 }, deviceScaleFactor: 1, storageState })
  await server.attach(context)
  try {
    const page = await openSite(context, clip.path ?? START)
    const stage = new Stage(page, text, show)
    await clip.before(stage)
    await record(page, path.join(options.out, clip.name), async () => {
      let filming = true
      const watch = async () => {
        while (filming) {
          await failOnBanned(stage)
          await stage.rest(0.5)
        }
      }
      await Promise.all([watch(), clip.film(stage).finally(() => (filming = false))])
    })
  } finally {
    await context.close()
  }
}

const failures: string[] = []
async function run<T extends { name: string }>(items: T[], parallel: number, make: (item: T) => Promise<void>) {
  const queue = items.filter(isWanted)
  const work = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const { name } = item
      await make(item).then(
        () => console.log(`${elapsed()} ${name}`),
        (error: Error) => {
          failures.push(name)
          console.error(`${elapsed()} ${name} failed: ${error.message}`)
        }
      )
    }
  }
  await Promise.all(Array.from({ length: parallel }, work))
}

await run(shots, PARALLEL, capture)
// One at a time, because a busy machine drops frames.
await run(options.shots ? [] : clips, 1, film)
await browser.close()

if (failures.length > 0) {
  console.error(`Failed: ${failures.join(', ')}`)
  process.exitCode = 1
}
