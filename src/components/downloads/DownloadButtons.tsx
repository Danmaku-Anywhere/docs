import type { Asset } from './types.ts'

const LARGE =
  'inline-flex justify-center rounded-lg bg-accent-600 px-5 py-2 text-white no-underline hover:bg-accent-700'
const SMALL =
  'rounded-md border border-current px-2 py-0.5 text-center text-xs font-semibold whitespace-nowrap text-accent-600 no-underline dark:text-accent-300'

export const DownloadButtons = ({
  assets,
  type,
}: {
  assets: Asset[]
  type?: 'chromium' | 'firefox' | 'android'
}) => {
  const chromeZip = assets.find((a) => a.name.includes('chrome.zip'))
  const chromeCrx = assets.find((a) => a.name.endsWith('.crx'))
  const firefoxZip = assets.find((a) => a.name.includes('firefox.zip'))

  if (type) {
    if (type === 'chromium' && chromeZip) {
      return (
        <a
          href={chromeZip.browser_download_url}
          className={SMALL}
          title="下载 Chrome/Edge 压缩包"
        >
          Chrome (.zip)
        </a>
      )
    }
    if (type === 'firefox' && firefoxZip) {
      return (
        <a
          href={firefoxZip.browser_download_url}
          className={SMALL}
          title="下载 Firefox 压缩包"
        >
          Firefox (.zip)
        </a>
      )
    }
    if (type === 'android' && chromeCrx) {
      return (
        <a
          href={chromeCrx.browser_download_url}
          className={SMALL}
          title="下载 Android CRX"
        >
          安卓 (.crx)
        </a>
      )
    }
    return <span className="text-xs opacity-20">-</span>
  }

  return (
    <div className="flex flex-col sm:flex-row gap-4 mt-2">
      {chromeZip && (
        <a
          href={chromeZip.browser_download_url}
          className={LARGE}
        >
          <span className="flex flex-col items-center">
            <span>Chrome / Edge</span>
            <span className="text-xs opacity-70 font-normal">
              桌面端 .zip
            </span>
          </span>
        </a>
      )}
      {chromeCrx && (
        <a
          href={chromeCrx.browser_download_url}
          className={LARGE}
        >
          <span className="flex flex-col items-center">
            <span>安卓浏览器</span>
            <span className="text-xs opacity-70 font-normal">.crx</span>
          </span>
        </a>
      )}
      {firefoxZip && (
        <a
          href={firefoxZip.browser_download_url}
          className={LARGE}
        >
          <span className="flex flex-col items-center">
            <span>Firefox</span>
            <span className="text-xs opacity-70 font-normal">
              仅临时载入 .zip
            </span>
          </span>
        </a>
      )}
    </div>
  )
}
