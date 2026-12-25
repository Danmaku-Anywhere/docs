import type { Stage } from './stage.ts'

export interface Clip {
  name: string
  path?: string
  /** Height of the 1280 pixel wide picture, 800 by default. */
  height?: number
  /** Gets everything in place before filming starts. */
  before: (stage: Stage) => Promise<unknown>
  film: (stage: Stage) => Promise<unknown>
}

export const clips: Clip[] = [
  {
    name: 'clip-match',
    before: (s) => s.play(12, 7),
    film: async (s) => {
      await s.rest(1)
      await s.point(s.page.locator('.ms-watch-actions .ms-cta'), { click: true })
      await s.rest(6.5)
    },
  },
  {
    name: 'clip-offset',
    height: 720,
    before: async (s) => {
      await s.fullscreen()
      await s.play(30, 7)
      await s.wakePlayer()
    },
    film: async (s) => {
      await s.point(s.chip('').getByRole('slider'))
      await s.page.mouse.down()
      await s.slide(70, 1.8)
      await s.rest(0.8)
      await s.slide(-50, 1.5)
      await s.page.mouse.up()
      await s.rest(1.5)
    },
  },
  {
    name: 'clip-search',
    path: '/watch/freelancer/1/5',
    before: async (s) => {
      await s.switchToManualMode()
      await s.page.getByTestId('floating-button').click()
      await s.panel.getByRole('tab', { name: s.text('tabs.search'), exact: true }).click()
      await s.movePanelAside()
      await s.play(14, 1)
    },
    film: async (s) => {
      const input = s.panel.getByTestId('search-input')
      await s.point(input, { click: true })
      await input.pressSequentially(s.show, { delay: 600 / s.show.length })
      await s.point(s.panel.getByTestId('search-submit'), { click: true })
      await s.rest(0.6)
      await s.point(s.panel.getByTestId('season-card-action').first(), { click: true })
      await s.rest(0.4)
      await s.point(s.panel.locator('[data-testid^="episode-list-item-"]').nth(4), { click: true })
      await s.rest(4)
    },
  },
  {
    name: 'clip-segment',
    path: '/watch/freelancer/1/3',
    height: 720,
    before: async (s) => {
      await s.chooseInChipMenu('densityPlot.segmentOn')
      await s.fullscreen()
      await s.play(107, 8)
    },
    film: async (s) => {
      for (let second = 0; second < 9; second++) {
        await s.wakePlayer()
        await s.rest(1)
      }
      await s.page.waitForURL('**/2')
    },
  },
]
