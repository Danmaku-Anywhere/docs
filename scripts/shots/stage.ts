import type { FrameLocator, Locator, Page } from 'playwright'
import { da } from './preview.ts'

type Text = (key: string) => string

function drawPointer({ x, y }: { x: number; y: number }) {
  let pointer = document.querySelector<HTMLElement>('#shots-pointer')
  if (!pointer) {
    pointer = document.createElement('div')
    pointer.id = 'shots-pointer'
    pointer.popover = 'manual'
    pointer.style.cssText = 'margin: 0; padding: 0; border: 0; background: none; overflow: visible; pointer-events: none; inset: 0 auto auto 0'
    pointer.innerHTML =
      '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M5 2l14 11-6.500.8 3.600 7-2.900 1.400-3.500-7.100L5 19z" fill="#111" stroke="#fff" stroke-width="1.600"/></svg>'
    document.body.append(pointer)
  }
  // Whatever opened last lies on top, so the pointer is opened again each time.
  if (pointer.matches(':popover-open')) {
    pointer.hidePopover()
  }
  pointer.showPopover()
  pointer.style.transform = `translate(${x - 5}px, ${y - 2}px)`
}

/** One open page of the preview, with the moves the shots are built from. */
export class Stage {
  readonly page: Page
  readonly text: Text
  readonly show: string
  readonly player: Locator
  readonly video: Locator
  readonly panel: Locator
  readonly popup: FrameLocator
  private pointer = { x: 700, y: 420 }

  constructor(page: Page, text: Text, show: string) {
    this.page = page
    this.text = text
    this.show = show
    this.player = page.locator('.ms-player')
    this.video = page.locator('.ms-player video')
    this.panel = page.getByTestId('controller-window')
    this.popup = page.frameLocator('.preview-popup iframe')
  }

  /** Plays up to a moment and stops there, with the comments of the seconds before on screen. */
  async stopAt(seconds: number, lead = 9) {
    await da(this.page, 'mount.waitForMount')
    await this.video.evaluate(
      async (video: HTMLVideoElement, [from, to]) => {
        video.loop = false
        video.currentTime = from
        await video.play()
        await new Promise<void>((resolve) => {
          const check = () => {
            if (video.currentTime >= to) {
              video.pause()
              resolve()
            } else {
              requestAnimationFrame(check)
            }
          }
          check()
        })
      },
      [Math.max(0, seconds - lead), seconds]
    )
  }

  /** Moves the pointer over the video, which wakes the controls drawn on it. */
  async wakePlayer() {
    const box = (await this.video.boundingBox())!
    await this.page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4)
    await this.page.mouse.move(box.x + box.width * 0.6 + 5, box.y + box.height * 0.4)
  }

  /** Seeks and lets the video run, for a number of seconds before going on. */
  async play(from: number, seconds = 0) {
    await this.video.evaluate((video: HTMLVideoElement, from) => {
      video.currentTime = from
      return video.play()
    }, from)
    await this.rest(seconds)
  }

  rest(seconds: number) {
    return this.page.waitForTimeout(seconds * 1000)
  }

  async fullscreen() {
    await this.wakePlayer()
    await this.player.locator('.ms-controls-row button').last().click()
    await this.page.waitForFunction(() => document.fullscreenElement !== null)
  }

  /** Glides a drawn pointer, which a headless browser lacks, onto an element. */
  async point(target: Locator, { click = false } = {}) {
    await target.waitFor()
    const box = (await target.boundingBox())!
    await this.glide(box.x + box.width / 2, box.y + box.height / 2, 0.6)
    if (click) {
      await this.rest(0.15)
      await this.page.mouse.down()
      await this.page.mouse.up()
    }
  }

  /** Moves the pointer sideways, dragging when the button is held down. */
  slide(pixels: number, seconds: number) {
    return this.glide(this.pointer.x + pixels, this.pointer.y, seconds)
  }

  private async glide(x: number, y: number, seconds: number) {
    const from = this.pointer
    const started = Date.now()
    for (let done = 0; done < 1; ) {
      done = Math.min(1, (Date.now() - started) / (seconds * 1000))
      const eased = done * done * (3 - 2 * done)
      this.pointer = { x: from.x + (x - from.x) * eased, y: from.y + (y - from.y) * eased }
      await this.page.evaluate(drawPointer, this.pointer)
      await this.page.mouse.move(this.pointer.x, this.pointer.y)
      await this.rest(0.012)
    }
  }

  chip(part: string): Locator {
    return this.page.getByTestId(`danmaku-offset-chip${part}`)
  }

  async openChipMenu() {
    await this.wakePlayer()
    await this.chip('-options').click()
    await this.chip('-menu').waitFor()
  }

  async chooseInChipMenu(key: string) {
    await this.openChipMenu()
    await this.chip('-menu').getByRole('menuitem', { name: this.text(key), exact: true }).click()
  }

  /** Drags the offset chip by a number of pixels, which shifts the comments in time. */
  async dragOffset(pixels: number) {
    await this.wakePlayer()
    const box = (await this.chip('').getByRole('slider').boundingBox())!
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    await this.page.mouse.move(x, y)
    await this.page.mouse.down()
    await this.page.mouse.move(x + pixels, y, { steps: 12 })
    await this.page.mouse.up()
  }

  /** Has the viewer pick the danmaku, instead of finding it from the page's title. */
  async switchToManualMode() {
    const configs = await da<{ data: { mode: string }[] }>(this.page, 'storage.get', 'sync', 'mountConfig')
    configs.data[0].mode = 'manual'
    await da(this.page, 'storage.setRaw', 'sync', 'mountConfig', configs)
    await this.page.reload()
  }

  async setBlockRules(rules: string[]) {
    const styles = await da<{ data: { filters: object[] } }>(this.page, 'storage.get', 'sync', 'danmakuOptions')
    styles.data.filters = rules.map((rule) => {
      const regex = /^\/(.+)\/$/.exec(rule)
      return { type: regex ? 'regex' : 'text', value: regex?.[1] ?? rule, enabled: true }
    })
    await da(this.page, 'storage.setRaw', 'sync', 'danmakuOptions', styles)
  }

  /** Adds more danmaku sources than the one that answers in the preview. */
  async installSources() {
    const [dandanplay] = await da<object[]>(this.page, 'providerConfig.list')
    const manifests = await da<Record<string, { manifest: { name: string } }>>(this.page, 'storage.get', 'local', 'manifests')
    const others = Object.entries(manifests).filter(([id]) => id !== 'dandanplay').slice(0, 2)
    await da(this.page, 'providerConfig.set', [
      { ...dandanplay, configValues: { baseUrl: 'https://api.danmaku.weeblify.app/ddp', chConvert: 0 } },
      {
        ...dandanplay,
        id: '3f0c5b0e-6a57-4c39-9d5e-0f3f4b1c7a04',
        name: this.text('providers.add.dandanplay'),
        configValues: { baseUrl: 'https://danmaku.example.com', chConvert: 0 },
      },
      ...others.map(([id, { manifest }]) => ({ id, manifestId: id, name: manifest.name, enabled: true, configValues: {} })),
    ])
  }

  async openPanel(tab: string) {
    await da(this.page, 'mount.waitForMount')
    await this.page.getByTestId('floating-button').click()
    await this.panel.getByRole('tab', { name: this.text(tab), exact: true }).click()
  }

  /** Drags the floating panel to the right edge, off the video. */
  async movePanelAside() {
    const box = (await this.panel.boundingBox())!
    await this.page.mouse.move(box.x + box.width / 2, box.y + 20)
    await this.page.mouse.down()
    await this.page.mouse.move(1280 - box.width / 2, 80, { steps: 12 })
    await this.page.mouse.up()
  }

  async openPopup(route: string) {
    const button = this.page.locator('[data-preview-action="popup"]:enabled')
    await button.waitFor({ state: 'attached' })
    await button.evaluate((element: HTMLButtonElement) => element.click())
    await this.popup.getByTestId('popup-layout').waitFor()
    await this.popup.locator('body').evaluate((_, hash) => {
      location.hash = hash
    }, route)
  }

  async search(keyword: string) {
    await this.popup.getByTestId('search-input').fill(keyword)
    await this.popup.getByTestId('search-submit').click()
    await this.popup.getByTestId('season-card-action').first().waitFor()
  }

  /** Leaves an element out of the picture, for names that must not be shown. */
  async conceal(locator: Locator) {
    await locator.evaluate((element: HTMLElement) => {
      element.style.display = 'none'
    })
  }

  /** Takes the pointer and the focus away, so no control looks half used. */
  async release() {
    await this.page.mouse.move(0, 0)
    for (const frame of this.page.frames()) {
      await frame.evaluate(() => {
        const focused = document.activeElement?.shadowRoot?.activeElement ?? document.activeElement
        ;(focused as HTMLElement | null)?.blur()
      })
    }
  }

  /** Waits until loading and transitions have been over for a moment. */
  async settle() {
    await Promise.all(
      this.page.frames().map((frame) =>
        frame.evaluate(async () => {
          const loading = '[role="progressbar"], .MuiSkeleton-root'
          const isBusy = () => {
            const roots = [document, ...[...document.querySelectorAll('*')].flatMap(({ shadowRoot }) => shadowRoot ?? [])]
            return (
              document.fonts.status !== 'loaded' ||
              document.getAnimations().some((animation) => animation instanceof CSSTransition) ||
              roots.some((root) =>
                [...root.querySelectorAll(loading)].some((element) => element.checkVisibility({ opacityProperty: true }))
              )
            )
          }
          let quietSince = performance.now()
          while (performance.now() - quietSince < 350) {
            await new Promise((resolve) => setTimeout(resolve, 50))
            if (isBusy()) {
              quietSince = performance.now()
            }
          }
        })
      )
    )
  }
}
