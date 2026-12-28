import type { Locator } from 'playwright'
import { da } from './preview.ts'
import type { Stage } from './stage.ts'

export interface Shot {
  name: string
  /** Page of the fictional streaming site. */
  path?: string
  /** Brings the page into the state to show. */
  steps?: (stage: Stage) => Promise<unknown>
  /** What ends up in the picture. The popup by default. */
  crop?: (stage: Stage) => Locator
  /** Selector of parts to leave out of this picture. */
  hide?: string
  /** Keeps the extension's messages, which are left out otherwise. */
  toasts?: boolean
  /** Size of the window, 1280 by 800 by default. A smaller one makes the interface larger. */
  viewport?: { width: number; height: number }
}

const player = (stage: Stage) => stage.player
const wholePage = (stage: Stage) => stage.page.locator('body')
const panel = (stage: Stage) => stage.panel
const siteControls = '.ms-controls, .ms-progress-line'
const floatingButton = '[data-testid="floating-button"]'
const popup = (route: string) => (stage: Stage) => stage.openPopup(route)

export const shots: Shot[] = [
  { name: 'hero', crop: player, hide: siteControls, steps: (s) => s.stopAt(37.5) },
  {
    name: 'fab',
    crop: wholePage,
    steps: async (s) => {
      await s.stopAt(25)
      await s.page.getByTestId('floating-button').click({ button: 'right' })
    },
  },
  {
    name: 'panel',
    crop: wholePage,
    steps: async (s) => {
      await s.stopAt(25)
      await s.openPanel('tabs.danmaku')
    },
  },
  {
    name: 'offset-menu',
    crop: player,
    steps: async (s) => {
      await s.stopAt(58)
      await s.dragOffset(18)
      await s.openChipMenu()
    },
  },
  {
    name: 'align',
    crop: player,
    steps: async (s) => {
      await s.stopAt(58)
      await s.chooseInChipMenu('densityPlot.menuOpenStrip')
    },
  },
  {
    name: 'density',
    crop: player,
    hide: `${siteControls}, [data-testid="danmaku-offset-chip"]`,
    steps: async (s) => {
      await s.stopAt(84)
      await s.wakePlayer()
    },
  },
  {
    name: 'info-panel',
    crop: player,
    hide: siteControls,
    steps: async (s) => {
      await s.stopAt(37.5)
      await da(s.page, 'extensionOptions.update', { infoPanel: { enabled: true } })
      // The panel opens only for a pointer that comes from outside the page,
      // because the preview's site and the extension share one copy of React.
      const box = (await s.page.locator('.da-ip--visible').boundingBox())!
      await s.page.mouse.move(box.x + 100, box.y + 20)
      await s.page.locator('.da-ip-count').waitFor()
    },
  },
  {
    name: 'skip-button',
    path: '/watch/freelancer/1/4',
    crop: player,
    hide: siteControls,
    steps: async (s) => {
      await s.stopAt(36)
      await s.page.locator('.da-skip-button-wrapper').waitFor()
    },
  },
  { name: 'library', steps: popup('/mount') },
  {
    name: 'library-expanded',
    steps: async (s) => {
      await s.openPopup('/mount')
      await s.popup.locator('[data-testid^="tree-item-expand-season-"]').first().click()
    },
  },
  { name: 'search', steps: popup('/search') },
  {
    name: 'search-results',
    steps: async (s) => {
      await s.openPopup('/search')
      await s.search(s.show)
    },
  },
  {
    name: 'season',
    steps: async (s) => {
      await s.openPopup('/search')
      await s.search(s.show)
      await s.popup.getByTestId('season-card-action').first().click()
      await s.popup.locator('[data-testid^="episode-"]').first().waitFor()
    },
  },
  { name: 'styles', steps: popup('/styles') },
  {
    name: 'styles-block',
    steps: async (s) => {
      await s.setBlockRules(['剧透', '/^(第一|前排|沙发)$/', '/\\d{4}年.*打卡/', '哈哈哈哈哈'])
      await s.openPopup('/styles')
      await s.popup.getByRole('tab', { name: s.text('danmakuFilter.blockTab') }).click()
    },
  },
  {
    name: 'styles-collapse',
    steps: async (s) => {
      await s.openPopup('/styles')
      await s.popup.getByRole('tab', { name: s.text('danmakuFilter.collapseTab') }).click()
    },
  },
  { name: 'configs', steps: popup('/config') },
  {
    name: 'config-edit',
    steps: async (s) => {
      await s.openPopup('/config')
      await s.popup.getByText('https://video.example.com/watch/*').click()
    },
  },
  {
    name: 'sources',
    steps: async (s) => {
      await s.installSources()
      await s.openPopup('/providers')
    },
  },
  {
    name: 'source-add',
    steps: async (s) => {
      await s.installSources()
      await s.openPopup('/providers')
      await s.popup.getByRole('button', { name: s.text('common.add'), exact: true }).click()
    },
  },
  {
    name: 'manifest-editor',
    steps: async (s) => {
      await s.openPopup('/providers')
      await s.popup.getByRole('button', { name: s.text('common.add'), exact: true }).click()
      await s.popup.getByTestId('drilldown-menu-item-author-manifest').click()
      const json = s.popup.locator('textarea:not([aria-hidden])').first()
      const manifest = JSON.parse(await json.inputValue())
      Object.assign(manifest, { id: 'user:my-source', hosts: ['danmaku.example.com'] })
      await json.fill(JSON.stringify(manifest, null, 2))
    },
  },
  {
    name: 'ai-sources',
    steps: async (s) => {
      await s.openPopup('/ai-providers')
      await s.conceal(s.popup.locator('.MuiChip-root', { hasText: s.text('ai.providerType.openAICompatible') }))
    },
  },
  { name: 'title-mapping', steps: popup('/title-mapping') },
  { name: 'options', steps: popup('/options') },
  { name: 'options-player', steps: popup('/options/player') },
  { name: 'hotkeys', steps: popup('/options/hotkeys') },
  { name: 'data', steps: popup('/options/data-management') },
  { name: 'backup', steps: popup('/options/backup') },
  {
    name: 'advanced',
    steps: async (s) => {
      await s.openPopup('/options/advanced')
      const label = s.popup.getByText(s.text('optionsPage.enableAnalytics'), { exact: true })
      await s.conceal(label.locator('xpath=ancestor::*[.//*[@role="switch"]][1]'))
    },
  },
  {
    name: 'import',
    hide: '.MuiBackdrop-root',
    steps: async (s) => {
      await s.openPopup('/import')
      await s.popup.getByTestId('danmaku-import-file-input').setInputFiles(
        ['01', '02', '03'].map((number) => ({
          name: `${s.show} ${number}.xml`,
          mimeType: 'text/xml',
          buffer: Buffer.from('<i><d p="1.5,1,25,16777215,0,0,0,0">来了来了</d></i>'),
        }))
      )
    },
  },
  {
    name: 'automation',
    crop: panel,
    hide: floatingButton,
    steps: (s) => s.openPanel('tabs.integration'),
  },
  {
    name: 'automation-editor',
    crop: panel,
    hide: floatingButton,
    steps: async (s) => {
      await s.openPanel('tabs.integration')
      await s.panel.getByRole('button', { name: s.text('integration.editConfig') }).click()
    },
  },
]
