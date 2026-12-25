import type { CSSProperties } from 'react'
import styles from './danmaku.module.css'

interface MockDanmakuProps {
  text: string
  mode: 'top' | 'bottom' | 'ltr' | 'rtl'
  color: string
  gradient?: {
    start: string
    end: string
    stroke?: boolean
  }
  collapse?: {
    label: string
    count: number
  }
  style?: CSSProperties
}

function getGradientStyle(
  gradient: MockDanmakuProps['gradient']
): CSSProperties {
  if (!gradient) return {}

  const { start, end, stroke } = gradient

  return {
    '--gradient-start': start,
    '--gradient-end': end,
    '--gradient-stroke': stroke ? '2px' : '0px',
  } as CSSProperties
}

function getGradientClass(gradient: MockDanmakuProps['gradient']) {
  if (!gradient) return ''

  const { stroke } = gradient

  return stroke ? 'da-danmaku-gradient-stroke' : 'da-danmaku-gradient'
}

// get the css module class for gradient
function getGradientModuleClass(gradient: MockDanmakuProps['gradient']) {
  if (!gradient) return ''

  const { stroke } = gradient

  return stroke ? styles.daDanmakuGradientStroke : styles.daDanmakuGradient
}

function getCollapseClass(collapse: MockDanmakuProps['collapse']) {
  if (!collapse) return ''

  return `dan-collapsed dan-collapsed--${collapse.label} ${styles.danCollapsed}`
}

// same as the real DanmakuComponent
export const MockDanmaku = ({
  text,
  mode,
  color,
  gradient,
  collapse,
  style = {},
}: MockDanmakuProps) => {
  return (
    <div
      style={
        {
          pointerEvents: 'none',
          '--color': color,
          ...getGradientStyle(gradient),
          ...style,
        } as CSSProperties
      }
      className={`da-danmaku da-danmaku-${mode} da-danmaku-text-shadow ${styles.daDanmaku} ${styles.daDanmakuTextShadow} ${getGradientClass(gradient)} ${getGradientModuleClass(gradient)} ${getCollapseClass(collapse)}`}
      data-text={text}
      data-collapse-label={collapse?.label}
    >
      {collapse ? collapse.label : text}
      {collapse && (
        <span className={`dan-collapsed__count ${styles.danCollapsedCount}`}>
          ×{collapse.count}
        </span>
      )}
    </div>
  )
}
