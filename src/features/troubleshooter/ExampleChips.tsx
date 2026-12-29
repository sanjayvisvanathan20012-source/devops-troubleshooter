import { Box, GitBranch, Network, Terminal } from 'lucide-react'
import type { ExampleCategory, ExamplePrompt } from '../../types/troubleshoot'

interface ExampleChipsProps {
  examples: readonly ExamplePrompt[]
  selectedExampleId: string | null
  disabled?: boolean
  onSelect: (example: ExamplePrompt) => void
}

function CategoryIcon({ category }: { category: ExampleCategory }) {
  switch (category) {
    case 'Linux':
      return <Terminal className="h-4 w-4 shrink-0 text-[#38BDF8]" aria-hidden="true" />
    case 'Docker':
      return <Box className="h-4 w-4 shrink-0 text-[#38BDF8]" aria-hidden="true" />
    case 'Git':
      return <GitBranch className="h-4 w-4 shrink-0 text-[#38BDF8]" aria-hidden="true" />
    case 'Networking':
      return <Network className="h-4 w-4 shrink-0 text-[#38BDF8]" aria-hidden="true" />
  }
}

export function ExampleChips({
  examples,
  selectedExampleId,
  disabled = false,
  onSelect,
}: ExampleChipsProps) {
  return (
    <section aria-labelledby="example-prompts-heading" className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="example-prompts-heading"
          className="text-xs font-semibold uppercase tracking-wider text-slate-300"
        >
          Try an example
        </h2>
        <span className="text-xs text-slate-300">Fills an editable prompt</span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {examples.map((example) => {
          const isSelected = selectedExampleId === example.id
          return (
            <button
              key={example.id}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => onSelect(example)}
              className={`flex w-full items-center gap-2.5 rounded-lg border px-3.5 py-3 text-left text-sm leading-snug transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none sm:py-2.5 ${
                isSelected
                  ? 'border-[#38BDF8]/80 bg-[#38BDF8]/12 text-[#F8FAFC]'
                  : 'border-slate-700/80 bg-[#1E293B] text-slate-200 hover:border-slate-500 hover:bg-slate-800'
              }`}
            >
              <CategoryIcon category={example.category} />
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-[#F8FAFC]">{example.category}:</span>{' '}
                <span className="text-slate-200">{example.label}</span>
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
