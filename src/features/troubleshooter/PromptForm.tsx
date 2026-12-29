import type { FormEvent, KeyboardEvent, RefObject } from 'react'
import { Loader2, Lock, RotateCcw, Send } from 'lucide-react'
import { isDemoMode } from '../../config/appMode'
import { MAX_INPUT_LENGTH } from '../../services/demoData'

interface PromptFormProps {
  value: string
  isLoading: boolean
  textareaRef: RefObject<HTMLTextAreaElement | null>
  onChange: (value: string) => void
  onSubmit: () => void
  onClear: () => void
}

export function PromptForm({
  value,
  isLoading,
  textareaRef,
  onChange,
  onSubmit,
  onClear,
}: PromptFormProps) {
  const demoMode = isDemoMode()
  const isBlank = value.trim().length === 0
  const isNearLimit = value.length >= MAX_INPUT_LENGTH - 200
  const isSubmitDisabled = isBlank || isLoading

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!isSubmitDisabled) {
      onSubmit()
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      if (!isSubmitDisabled) {
        onSubmit()
      }
    }
  }

  return (
    <form
      onSubmit={handleFormSubmit}
      className="rounded-xl border border-slate-700/80 bg-[#1E293B] p-4 shadow-sm sm:p-5"
      noValidate
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <label
          htmlFor="terminal-input"
          className="text-sm font-medium text-[#F8FAFC]"
        >
          Paste an error message or describe your command issue
        </label>
        <span
          id="char-counter"
          className={`shrink-0 font-mono text-xs tabular-nums ${
            isNearLimit ? 'text-[#FBBF24]' : 'text-slate-300'
          }`}
          aria-live="polite"
        >
          {value.length} / {MAX_INPUT_LENGTH}
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-700 bg-[#0B1120] focus-within:border-[#38BDF8] focus-within:ring-1 focus-within:ring-[#38BDF8]">
        <div className="flex items-center gap-2 border-b border-slate-800 bg-slate-900/90 px-3.5 py-2 text-xs text-slate-300">
          <span className="font-mono text-[#38BDF8]" aria-hidden="true">
            ~$
          </span>
          <span>shell-input</span>
          <span className="ml-auto hidden text-[11px] text-slate-300 sm:inline">
            Cmd/Ctrl + Enter to submit
          </span>
        </div>

        <textarea
          ref={textareaRef}
          id="terminal-input"
          name="terminal-input"
          rows={5}
          maxLength={MAX_INPUT_LENGTH}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          aria-describedby="char-counter secrets-reminder"
          placeholder="e.g., bash: ./deploy.sh: Permission denied"
          className="block w-full resize-y bg-transparent px-3.5 py-3 font-mono text-sm leading-relaxed text-[#F8FAFC] placeholder:text-slate-400 focus:outline-none"
        />
      </div>

      <p
        id="secrets-reminder"
        className="mt-2.5 flex items-start gap-1.5 text-xs leading-relaxed text-slate-300"
      >
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FBBF24]" aria-hidden="true" />
        <span>
          {demoMode
            ? 'Remove passwords, access tokens, and API keys before pasting terminal logs. Demo Mode stays local and does not save input.'
            : 'Remove passwords, access tokens, and API keys before pasting terminal logs. Live requests are processed by Adaption through the ShellAid server API.'}
        </span>
      </p>

      <div className="mt-4 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onClear}
          disabled={value.length === 0 && !isLoading}
          aria-label="Clear input and results"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900/60 px-4 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:border-slate-400 hover:text-[#F8FAFC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none sm:py-2"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>Clear</span>
        </button>

        <button
          type="submit"
          disabled={isSubmitDisabled}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#38BDF8] px-5 py-2.5 text-sm font-semibold text-[#0F172A] transition-colors hover:bg-sky-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-300 motion-reduce:transition-none sm:py-2"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              <span>Analyzing...</span>
            </>
          ) : (
            <>
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>Troubleshoot</span>
            </>
          )}
        </button>
      </div>
    </form>
  )
}
