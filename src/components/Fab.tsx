interface FabProps {
  mounted?: boolean
}

const IDLE = 'bg-[#E86A8E] text-white dark:bg-[#F48FB1] dark:text-[#2A0F1A]'
const MOUNTED = 'bg-[#2FAE78] text-black/87 dark:bg-[#6DD7A6]'

export const Fab = ({ mounted = false }: FabProps) => {
  return (
    <span
      role="img"
      aria-label={mounted ? '绿色悬浮按钮' : '悬浮按钮'}
      className={`not-content mx-1 inline-flex size-10 items-center justify-center rounded-full align-middle shadow-md ${mounted ? MOUNTED : IDLE}`}
    >
      <svg className="size-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
      </svg>
    </span>
  )
}
