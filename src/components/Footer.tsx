import { ShieldAlert } from 'lucide-react'

export function Footer() {
  return (
    <footer className="border-t border-slate-800 bg-[#0F172A]">
      <div className="mx-auto flex w-full max-w-[960px] flex-col gap-2 px-4 py-6 text-xs text-slate-300 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="font-medium text-slate-200">
          ShellAid — Linux &amp; DevOps Command Troubleshooter
        </p>
        <p className="inline-flex items-start gap-1.5 sm:items-center">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FBBF24] sm:mt-0" aria-hidden="true" />
          <span>Always review commands and verify targets before executing them.</span>
        </p>
      </div>
    </footer>
  )
}
