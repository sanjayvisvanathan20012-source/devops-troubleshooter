import type { RefObject } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FlaskConical,
  Info,
  RotateCcw,
  ShieldCheck,
  Wrench,
} from 'lucide-react'
import { CodeBlock } from '../../components/CodeBlock'
import type { CommandKind, RiskLevel, TroubleshootResult } from '../../types/troubleshoot'

interface ResultCardProps {
  result: TroubleshootResult
  headingRef?: RefObject<HTMLHeadingElement | null>
}

const RISK_STYLES: Readonly<
  Record<
    RiskLevel,
    { label: string; className: string; icon: typeof ShieldCheck }
  >
> = {
  low: {
    label: 'Low risk',
    className: 'border-[#34D399]/40 bg-[#34D399]/10 text-[#34D399]',
    icon: ShieldCheck,
  },
  medium: {
    label: 'Medium risk',
    className: 'border-[#FBBF24]/40 bg-[#FBBF24]/10 text-[#FBBF24]',
    icon: AlertTriangle,
  },
  high: {
    label: 'High risk',
    className: 'border-rose-400/40 bg-rose-400/10 text-rose-300',
    icon: AlertTriangle,
  },
}

const COMMAND_KIND_STYLES: Readonly<
  Record<
    CommandKind,
    { label: string; className: string; icon: typeof Eye }
  >
> = {
  diagnostic: {
    label: 'Read-only diagnostic',
    className: 'border-slate-500/60 bg-slate-800/80 text-slate-100',
    icon: Eye,
  },
  'state-changing': {
    label: 'State-changing',
    className: 'border-[#FBBF24]/45 bg-[#FBBF24]/10 text-[#FBBF24]',
    icon: Wrench,
  },
}

export function ResultCard({ result, headingRef }: ResultCardProps) {
  const risk = RISK_STYLES[result.riskLevel]
  const RiskIcon = risk.icon
  const kind = COMMAND_KIND_STYLES[result.commandKind]
  const KindIcon = kind.icon

  return (
    <article
      aria-labelledby="result-summary-heading"
      className="space-y-5 rounded-xl border border-slate-700/80 bg-[#1E293B] p-4 shadow-sm sm:space-y-6 sm:p-6"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-700/70 pb-4">
        {result.isDemo && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/45 bg-[#38BDF8]/10 px-3 py-1 text-xs font-medium text-[#38BDF8]">
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            Sample Demo Result
          </span>
        )}
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${kind.className}`}
        >
          <KindIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {kind.label}
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${risk.className}`}
        >
          <RiskIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {risk.label}
        </span>
      </div>

      <section className="space-y-2">
        <h2
          ref={headingRef}
          id="result-summary-heading"
          tabIndex={-1}
          className="text-lg font-semibold leading-snug tracking-tight text-[#F8FAFC] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1E293B]"
        >
          {result.summary}
        </h2>
        <p className="text-sm leading-relaxed text-slate-300">
          {result.explanation}
        </p>
      </section>

      <section aria-label="Recommended command">
        <CodeBlock
          command={result.command}
          label={
            result.commandKind === 'diagnostic'
              ? 'Recommended diagnostic command'
              : 'Recommended state-changing command'
          }
        />
      </section>

      {result.flags.length > 0 && (
        <section aria-labelledby="flags-heading" className="space-y-2.5">
          <h3
            id="flags-heading"
            className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300"
          >
            <Info className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
            Command breakdown
          </h3>
          <dl className="divide-y divide-slate-700/60 overflow-hidden rounded-lg border border-slate-700/70 bg-[#0F172A]/70">
            {result.flags.map((item) => (
              <div
                key={item.flag}
                className="flex flex-col gap-1 px-3.5 py-2.5 sm:flex-row sm:items-baseline sm:gap-4"
              >
                <dt className="shrink-0 font-mono text-xs font-medium text-[#38BDF8] sm:w-44 sm:break-words">
                  {item.flag}
                </dt>
                <dd className="text-sm leading-relaxed text-slate-200">{item.description}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {result.warnings.length > 0 && (
        <section
          aria-labelledby="warnings-heading"
          className="space-y-2 rounded-lg border border-[#FBBF24]/35 bg-[#FBBF24]/5 p-4"
        >
          <h3
            id="warnings-heading"
            className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FBBF24]"
          >
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Safety warnings
          </h3>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-200">
            {result.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </section>
      )}

      {result.rollback && (
        <section
          aria-labelledby="rollback-heading"
          className="space-y-1.5 rounded-lg border border-slate-700/70 bg-[#0F172A]/70 p-4"
        >
          <h3
            id="rollback-heading"
            className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
            Rollback guidance
          </h3>
          <p className="text-sm leading-relaxed text-slate-200">{result.rollback}</p>
        </section>
      )}

      {result.verificationSteps.length > 0 && (
        <section aria-labelledby="verification-heading" className="space-y-2.5">
          <h3
            id="verification-heading"
            className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
            Verification steps
          </h3>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-200">
            {result.verificationSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>
      )}
    </article>
  )
}
