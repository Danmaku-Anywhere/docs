import fs from 'node:fs'
import path from 'node:path'
import type { BrowserContext, Page } from 'playwright'

const MEDIA_DIR = path.join(import.meta.dirname, 'media')
const REPOSITORY = 'https://raw.githubusercontent.com/Danmaku-Anywhere/danmaku-anywhere'

// The preview is served to the browser under this name, so the address the
// extension shows in its own pages reads like an ordinary site.
export const SITE = 'https://anime.example.com'

// Badges and controls of the preview that a user never sees.
const HIDDEN = [
  '.preview-toolbar',
  '.ms-big-play',
  '.MuiStack-root[aria-hidden="true"]:has(> .MuiChip-root)',
]

interface Named {
  title: Record<string, string>
  synopsis: Record<string, string>
}

export interface Catalog {
  shows: (Named & {
    id: string
    year: number
    seasons: {
      number: number
      episodes: (Named & { video: string | string[] })[]
    }[]
  })[]
}

// The id the preview's search gives a season of the fictional site.
export function animeIdOf(showId: string, season: number): number {
  let hash = 0
  for (const char of showId) {
    hash = (hash * 31 + char.charCodeAt(0)) % 9973
  }
  return 900_000 + hash * 10 + season
}

/** Invented shows that take the place of the preview's own. */
export interface Content {
  /** Texts of the catalog, such as titles, and what they become. */
  replace?: Record<string, string>
  /** Cover images by show id, relative to the file this is read from. */
  covers?: Record<string, string>
  /** Comment lines of an episode, such as "freelancer/1/1". */
  danmaku?: Record<string, string[]>
}

export function readContent(file: string): Content {
  const content = JSON.parse(fs.readFileSync(file, 'utf8')) as Content
  for (const [show, cover] of Object.entries(content.covers ?? {})) {
    content.covers![show] = path.resolve(path.dirname(file), cover)
  }
  return content
}

export function replaceText(text: string, { replace = {} }: Content): string {
  // Longest first, because some synopses contain the title of an episode.
  const texts = Object.entries(replace).sort(([a], [b]) => b.length - a.length)
  return texts.reduce((result, [from, to]) => result.replaceAll(from, to), text)
}

/** Reads a file of the extension's repository at the release the preview runs. */
export async function repositoryFile<T>(version: string, file: string): Promise<T> {
  for (const ref of [`v${version.split('-')[0]}`, 'master']) {
    const response = await fetch(`${REPOSITORY}/${ref}/${file}`)
    if (response.ok) {
      return (await response.json()) as T
    }
  }
  throw new Error(`${file} was not found in the extension repository`)
}

interface Answer {
  status: number
  contentType: string
  body: Buffer
}

async function download(url: string): Promise<Answer> {
  const response = await fetch(url)
  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? '',
    body: Buffer.from(await response.arrayBuffer()),
  }
}

/** Answers every request of the browser, so nothing else is ever contacted. */
export class PreviewServer {
  private readonly answers = new Map<string, Promise<Answer>>()
  private readonly covers = new Map<string, string>()
  private readonly baseUrl: string
  private readonly content: Content

  constructor(baseUrl: string, content: Content) {
    this.baseUrl = baseUrl
    this.content = content
  }

  async attach(context: BrowserContext) {
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== SITE) {
        await route.abort()
        return
      }
      const { status, contentType, body } = await this.answer(url.pathname)
      await route.fulfill({ status, contentType, body })
    })
  }

  private answer(pathname: string): Promise<Answer> {
    const known = this.answers.get(pathname)
    if (known) {
      return known
    }
    const answer = this.load(pathname)
    this.answers.set(pathname, answer)
    return answer
  }

  private async load(pathname: string): Promise<Answer> {
    if (pathname.startsWith('/covers/')) {
      return this.answer(this.covers.get(path.basename(pathname)) ?? '/normal_128.png')
    }
    if (pathname.endsWith('.webm')) {
      return { status: 200, contentType: 'video/webm', body: fs.readFileSync(path.join(MEDIA_DIR, clipFor(pathname))) }
    }
    const cover = this.content.covers?.[/^\/assets\/(.+)-[\w-]{8}\.webp$/.exec(pathname)?.[1] ?? '']
    if (cover) {
      return { status: 200, contentType: 'image/webp', body: fs.readFileSync(cover) }
    }
    const answer = await download(this.baseUrl + pathname)
    if (pathname.endsWith('.js')) {
      answer.body = Buffer.from(replaceText(this.showCovers(answer.body.toString()), this.content))
    }
    return answer
  }

  // The preview draws a placeholder for every cover in search results. Its
  // streaming site has real cover art for the same shows.
  private showCovers(script: string): string {
    for (const [asset, show] of script.matchAll(/assets\/([a-z]+(?:-[a-z]+)*)-[\w-]{8}\.webp/g)) {
      for (let season = 1; season <= 3; season++) {
        this.covers.set(`${animeIdOf(show, season)}.jpg`, `/${asset}`)
      }
    }
    return script.replaceAll('https://ddp-cdn.invalid/anime/', `${SITE}/covers/`)
  }
}

function clipFor(pathname: string): string {
  if (pathname.includes('dusk')) {
    return 'clip-2.webm'
  }
  if (pathname.includes('sea')) {
    return 'clip-3.webm'
  }
  return 'clip-1.webm'
}

/** Opens a page of the streaming site and waits until the extension runs on it. */
export async function openSite(context: BrowserContext, pathname: string): Promise<Page> {
  context.setDefaultTimeout(20_000)
  const page = await context.newPage()
  await page.addInitScript((hidden) => {
    // A fixed seed puts every comment in the same row on every run.
    let state = 7
    Math.random = () => {
      state = (state * 1664525 + 1013904223) % 4294967296
      return state / 4294967296
    }

    const css = `${hidden} { display: none !important }`
    const attachShadow = Element.prototype.attachShadow
    Element.prototype.attachShadow = function (init) {
      const root = attachShadow.call(this, { ...init, mode: 'open' })
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(css)
      root.adoptedStyleSheets.push(sheet)
      return root
    }
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = `${css}
        .preview-popup { inset: 0 0 auto auto !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important }`
      document.head.append(style)
    })
  }, HIDDEN.join(','))
  await page.goto(SITE + pathname)
  await page.waitForFunction(() => '__da' in globalThis, undefined, { timeout: 60_000 })
  return page
}

/** Calls the preview's developer API, for example `da(page, 'season.list')`. */
export function da<T>(page: Page, method: string, ...args: unknown[]): Promise<T> {
  const [namespace, name] = method.split('.')
  return page.evaluate(
    ([namespace, name, args]) => {
      const api = (globalThis as never as { __da: Record<string, Record<string, (...args: unknown[]) => Promise<T>>> }).__da
      return api[namespace][name](...args)
    },
    [namespace, name, args] as const
  )
}
