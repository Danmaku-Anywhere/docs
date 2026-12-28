import type { BrowserContext, Page } from 'playwright'
import { animeIdOf, type Catalog, da, openSite, SITE } from './preview.ts'

type Danmaku = Record<string, { t: number; text: string }[]>
type Row = Record<string, unknown> & { id: number }

interface Manifest {
  id: string
  name: string
  hosts?: string[]
  locales?: Record<string, { name?: string }>
}

export interface SeedInput {
  catalog: Catalog
  danmaku: Danmaku
  /** Lines that take the place of an episode's own. */
  lines?: Record<string, string[]>
  locale: string
}

const LIVELY = [
  'freelancer/1/1',
  'freelancer/1/2',
  'freelancer/1/3',
  'freelancer/1/4',
  'freelancer/1/5',
]

// Someone here posts where the opening ends, which brings up the skip button.
const SKIPPABLE = 'freelancer/1/4'
const SKIP_LINE = '空降坐标 1:50'

// Names in the extension's own texts that belong to other companies.
const OTHER_COMPANIES = ['OpenAI', 'Microsoft']

// Shows already in the library, with how many of their episodes are saved.
const LIBRARY: [show: string, episodes: number][] = [
  ['freelancer', 5],
  ['high-queue', 6],
  ['detective-corgi', 3],
  ['bocchi-rocking-chair', 5],
  ['kobayashi-robot-vacuum', 2],
]

const VIDEO_SECONDS = 120

const COLORS = ['FFFFFF', 'FFFFFF', 'FFFFFF', 'FFFFFF', 'FFFFFF', 'FFD302', '89D5FF', 'FF7EB6', 'A0EE00', 'FF9F43']

function random(seed: number) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

function comment(time: number, text: string, next: () => number) {
  const color = Number.parseInt(COLORS[Math.floor(next() * COLORS.length)], 16)
  return { p: `${time.toFixed(2)},1,${color}`, m: text }
}

// The preview's own episodes hold about one comment every two seconds. These
// gather the lines of a whole show and thicken around a few moments.
function livelyComments(danmaku: Danmaku, key: string, seconds: number, ownLines?: string[]) {
  const show = key.split('/')[0]
  const lines = ownLines ?? Object.entries(danmaku)
    .filter(([episode]) => episode.startsWith(`${show}/`))
    .flatMap(([, list]) => list.map(({ text }) => text))
    .filter((text) => text.length <= 14)
  const next = random(key.length + seconds)
  const videos = seconds / VIDEO_SECONDS
  const peaks = [4, 20, 32, 54, 79, 100]
  const comments = Array.from({ length: Math.round(seconds * 2.1) }, (_, i) => {
    const time =
      next() < 0.45
        ? peaks[i % peaks.length] + (Math.floor(i / peaks.length) % videos) * VIDEO_SECONDS + (next() + next() - 1) * 7
        : next() * seconds
    return comment(Math.max(0, time), lines[Math.floor(next() * lines.length)], next)
  })
  if (key === SKIPPABLE) {
    comments.push(comment(24, SKIP_LINE, next))
  }
  comments.sort((a, b) => Number.parseFloat(a.p) - Number.parseFloat(b.p))
  // Taking turns keeps the same line from being on screen twice.
  return ownLines ? comments.map(({ p, m }, i) => ({ p, m: m === SKIP_LINE ? m : ownLines[i % ownLines.length] })) : comments
}

function episodeComments(danmaku: Danmaku, key: string, seconds: number, lines?: string[]) {
  if (LIVELY.includes(key)) {
    return livelyComments(danmaku, key, seconds, lines)
  }
  const next = random(key.length)
  return danmaku[key].map(({ t, text }) => comment(t, text, next))
}

async function seedLibrary(page: Page, { catalog, danmaku, lines, locale }: SeedInput) {
  const seasons = await da<Row[]>(page, 'season.list')
  const sample = await da<Row>(page, 'episode.get', 1)
  for (const [showId, saved] of LIBRARY) {
    const show = catalog.shows.find(({ id }) => id === showId)!
    const animeId = animeIdOf(showId, 1)
    const { id: _, ...season } = seasons.find(({ indexedId }) => indexedId === String(animeId))!
    const { id: seasonId } = await da<Row>(page, 'season.add', { ...season, title: show.title[locale] })
    for (const [index, episode] of show.seasons[0].episodes.slice(0, saved).entries()) {
      const number = index + 1
      const parts = Array.isArray(episode.video) ? episode.video.length : 1
      const key = `${showId}/1/${number}`
      const comments = episodeComments(danmaku, key, parts * VIDEO_SECONDS, lines?.[key])
      const label = locale === 'zh' ? `第${number}话 ` : `E${number} `
      await da(page, 'episode.add', {
        providerIds: { episodeId: animeId * 1000 + number, animeId, bangumiId: String(animeId) },
        indexedId: String(animeId * 1000 + number),
        title: label + episode.title[locale],
        episodeNumber: number,
        schemaVersion: sample.schemaVersion,
        lastChecked: Date.now(),
        seasonId,
        comments,
        commentCount: comments.length,
      })
    }
  }
}

// The extension reloads the page when some of its options change, so they are
// edited in the preview's storage while the extension is not running.
async function edit<T>(page: Page, key: string, change: (value: T) => T | void) {
  const item = `danmaku-anywhere:storage:${key}`
  const value = JSON.parse(await page.evaluate((item) => localStorage.getItem(item) ?? 'null', item)) as T
  const next = change(value) ?? value
  await page.evaluate(([item, json]) => localStorage.setItem(item, json), [item, JSON.stringify(next)] as const)
}

/**
 * Renames every danmaku source except DanDanPlay to a neutral placeholder and
 * returns the names, ids and hosts that must not show up in a picture.
 */
async function replaceSourceNames(page: Page, locale: string): Promise<string[]> {
  const prefix = locale === 'zh' ? '示例视频源' : 'Example source'
  const brands = new Set(OTHER_COMPANIES)
  await edit<Record<string, { manifest: Manifest }>>(page, 'local:manifests', (stored) => {
    const others = Object.values(stored).filter(({ manifest }) => manifest.id !== 'dandanplay')
    for (const [index, { manifest }] of others.entries()) {
      brands.add(manifest.id).add(manifest.name)
      Object.values(manifest.locales ?? {}).forEach(({ name }) => name && brands.add(name))
      manifest.hosts?.forEach((host) => brands.add(host.replace(/^\*\.?/, '')))
      manifest.name = `${prefix} ${String.fromCharCode(65 + index)}`
      manifest.locales = {}
    }
  })
  brands.delete('')
  return [...brands]
}

async function seedOptions(page: Page, { locale }: SeedInput) {
  const zh = locale === 'zh'

  await edit<{ data: object }>(page, 'sync:extensionOptions', (stored) => {
    Object.assign(stored.data, { lang: locale, theme: { colorMode: 'light' }, infoPanel: { enabled: false } })
  })

  await edit<{ data: { style: object; filters: object[] } }>(page, 'sync:danmakuOptions', ({ data }) => {
    Object.assign(data.style, { opacity: 0.95 })
    // The preview adds its own time marks, such as "S1E1 10s", to every episode.
    data.filters = [{ type: 'regex', value: 'S\\dE\\d+ \\d+s$', enabled: true }]
  })

  await edit<{ data: Record<string, unknown>[] }>(page, 'sync:mountConfig', ({ data }) => {
    data[0].name = zh ? '空见' : 'Sorami'
    data.push(
      {
        ...data[0],
        id: '3f0c5b0e-6a57-4c39-9d5e-0f3f4b1c7a01',
        name: zh ? '示例动画站' : 'Example anime site',
        patterns: ['https://video.example.com/watch/*'],
        mediaQuery: 'video',
        mode: 'ai',
        integration: undefined,
      },
      {
        ...data[0],
        id: '3f0c5b0e-6a57-4c39-9d5e-0f3f4b1c7a02',
        name: zh ? '家庭影音库' : 'Home media library',
        patterns: ['http://media.example.net:8096/*'],
        mediaQuery: 'video',
        mode: 'manual',
        integration: undefined,
      }
    )
  })

  await edit<{ data: { name: string; policy: Record<string, object> }[] }>(page, 'local:xpathPolicy', ({ data }) => {
    data[0].name = zh ? '空见' : 'Sorami'
    const rule = (value: string) => ({ selector: [{ value, quick: true }], regex: [] })
    Object.assign(data[0].policy, {
      title: rule('//h1[@class="ms-watch-title"]//span'),
      season: rule('//p[@class="ms-episode-line"]/span[1]'),
      episode: rule('//p[@class="ms-episode-line"]/span[2]'),
    })
  })

  await edit<{ data: object[] }>(page, 'sync:aiProviderConfig', ({ data }) => {
    data.push({
      id: '3f0c5b0e-6a57-4c39-9d5e-0f3f4b1c7a03',
      isBuiltIn: false,
      name: zh ? '自建模型' : 'Self-hosted model',
      enabled: true,
      provider: 'openai-compatible',
      settings: { baseUrl: 'https://llm.example.com/v1', apiKey: 'example', model: 'example-model' },
    })
  })

  // Only DanDanPlay answers in the preview, so it is the only one searched.
  await edit<{ data: { id: string }[] }>(page, 'sync:providerConfig', (stored) => {
    stored.data = stored.data.filter(({ id }) => id === 'dandanplay')
  })
}

/** Fills a fresh preview with believable content and returns the forbidden names. */
export async function seed(context: BrowserContext, input: SeedInput): Promise<string[]> {
  // The first visit alone creates the preview's own site configuration.
  const page = await openSite(context, '/watch/freelancer/1/1')
  await da(page, 'mount.waitForMount')

  // Watching an episode is what creates a title mapping.
  await Promise.all(
    LIBRARY.slice(1).map(async ([show]) => {
      const other = await openSite(context, `/watch/${show}/1/1`)
      await da(other, 'mount.waitForMount')
      await other.close()
    })
  )

  await seedLibrary(page, input)
  await page.close()

  const still = await context.newPage()
  await still.goto(`${SITE}/normal_32.png`)
  const brands = await replaceSourceNames(still, input.locale)
  await seedOptions(still, input)
  await still.close()
  return brands
}
