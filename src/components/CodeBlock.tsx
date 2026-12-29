import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, Copy } from 'lucide-react'
import { copyToClipboard } from '../utils/clipboard'

type CopyState = 'idle' | 'copied' | 'failed'

interface CodeBlockProps {
  command: string
  label?: string
}

export function CodeBlock({ command, label = 'Recommended command' }: CodeBlockProps) {
  const [copyFeedback, setCopyFeedback] = useState<{
    command: string
    state: CopyState
  }>({ command, state: 'idle' })
  const resetTimerRef = useRef<number | null>(null)

  const copyState: CopyState =
    copyFeedback.command === command ? copyFeedback.state : 'idle'

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current)
      }
    }
  }, [command])

  async function handleCopy() {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current)
    }

    const ok = await copyToClipboard(command)
    setCopyFeedback({ command, state: ok ? 'copied' : 'failed' })

    resetTimerRef.current = window.setTimeout(() => {
      setCopyFeedback({ command, state: 'idle' })
    }, 2500)
  }

  const copyButtonLabel =
    copyState === 'copied'
      ? 'Command copied to clipboard'
      : copyState === 'failed'
        ? 'Failed to copy command to clipboard'
        : `Copy command: ${command}`

  return (
    <div className="overflow-hidden rounded-lg border border-slate-700/80 bg-[#0B1120]">
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/90 px-3.5 py-2">
        <span className="text-xs font-medium text-slate-300">{label}</span>

        <button
          type="button"
          onClick={handleCopy}
          aria-label={copyButtonLabel}
          aria-live="polite"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-600 bg-[#1E293B] px-2.5 py-1.5 text-xs font-medium text-[#F8FAFC] transition-colors hover:border-[#38BDF8]/70 hover:text-[#38BDF8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] motion-reduce:transition-none sm:py-1"
        >
          {copyState === 'copied' && (
            <>
              <Check className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
              <span className="text-[#34D399]">Copied</span>
            </>
          )}
          {copyState === 'failed' && (
            <>
              <AlertCircle className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
              <span className="text-[#FBBF24]">Copy failed</span>
            </>
          )}
          {copyState === 'idle' && (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      <pre
        className="overflow-x-auto px-3.5 py-3.5 text-[13px] leading-relaxed text-[#F8FAFC] sm:px-4 sm:text-sm"
        tabIndex={0}
        aria-label={`Command output block: ${command}`}
      >
        <code className="font-mono whitespace-pre">
          <span className="select-none pr-2 text-[#38BDF8]">$</span>
          {command}
        </code>
      </pre>
    </div>
  )
}
