import { Terminal } from 'lucide-react'
import { isDemoMode } from '../config/appMode'

export function Header() {
  const demoMode = isDemoMode()

  return (
    <header className="border-b border-slate-800 bg-[#0F172A]">
      <div className="mx-auto flex w-full max-w-[960px] items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-[#1E293B] text-[#38BDF8]">
            <Terminal className="h-5 w-5" aria-hidden="true" />
          </div>
          <span className="truncate text-lg font-semibold tracking-tight text-[#F8FAFC]">
            ShellAid
          </span>
        </div>

        {demoMode && (
          <span
            className="inline-flex shrink-0 items-center rounded-full border border-[#FBBF24]/40 bg-[#FBBF24]/10 px-3 py-1 text-xs font-medium tracking-wide text-[#FBBF24]"
            aria-label="Running in Demo Mode with sample responses"
          >
            Demo Mode
          </span>
        )}
      </div>
    </header>
  )
}
