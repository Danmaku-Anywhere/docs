import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Page } from 'playwright'
import sharp from 'sharp'

const MAX_BYTES = 1_500_000

/** Films the page while `action` runs and writes `<file>.mp4` with a WebP poster. */
export async function record(page: Page, file: string, action: () => Promise<unknown>) {
  const frames: { time: number; data: Buffer }[] = []
  const cdp = await page.context().newCDPSession(page)
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ time: metadata.timestamp ?? Date.now() / 1000, data: Buffer.from(data, 'base64') })
    void cdp.send('Page.screencastFrameAck', { sessionId })
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95 })
  await action()
  await cdp.send('Page.stopScreencast')

  const pauses = frames.slice(1).map(({ time }, i) => time - frames[i].time)
  if (Math.max(...pauses) > 0.6) {
    throw new Error('The recording stood still for a while. Film this clip again on a less busy machine.')
  }

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'shots-'))
  const list = frames.map(({ time, data }, i) => {
    fs.writeFileSync(path.join(folder, `${i}.jpg`), data)
    const next = frames[i + 1]?.time ?? time + 1 / 30
    return `file '${i}.jpg'\nduration ${(next - time).toFixed(4)}`
  })
  fs.writeFileSync(path.join(folder, 'frames.txt'), list.join('\n'))

  for (const quality of ['22', '25', '28', '31', '34']) {
    execFileSync('ffmpeg', [
      ...['-y', '-v', 'error', '-f', 'concat', '-i', path.join(folder, 'frames.txt')],
      ...['-vf', 'fps=30,scale=out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', quality],
      ...['-movflags', '+faststart', '-an', `${file}.mp4`],
    ])
    if (fs.statSync(`${file}.mp4`).size <= MAX_BYTES) {
      break
    }
  }
  await sharp(frames.at(-1)!.data).webp({ quality: 86 }).toFile(`${file}.webp`)
  fs.rmSync(folder, { recursive: true })
}
