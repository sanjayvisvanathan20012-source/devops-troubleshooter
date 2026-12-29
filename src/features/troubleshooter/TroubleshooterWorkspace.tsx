import { useEffect, useRef, useState } from 'react'
import { AlertCircle, HelpCircle, Loader2, ShieldAlert } from 'lucide-react'
import { isDemoMode } from '../../config/appMode'
import { EXAMPLE_PROMPTS } from '../../services/demoData'
import {
  troubleshootCommand,
  TroubleshootServiceError,
} from '../../services/troubleshootService'
import type {
  ExamplePrompt,
  TroubleshootOutcome,
  TroubleshootStatus,
} from '../../types/troubleshoot'
import { ExampleChips } from './ExampleChips'
import { PromptForm } from './PromptForm'
import { ResultCard } from './ResultCard'
import { StatusAnnouncement } from './StatusAnnouncement'

function scrollElementIntoView(element: HTMLElement | null) {
  if (!element) {
    return
  }

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  element.scrollIntoView({
    behavior: prefersReducedMotion ? 'auto' : 'smooth',
    block: 'nearest',
  })
}

export function TroubleshooterWorkspace() {
  const demoMode = isDemoMode()
  const [input, setInput] = useState('')
  const [selectedExampleId, setSelectedExampleId] = useState<string | null>(null)
  const [status, setStatus] = useState<TroubleshootStatus>('idle')
  const [outcome, setOutcome] = useState<TroubleshootOutcome | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')

  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const resultHeadingRef = useRef<HTMLHeadingElement | null>(null)
  const errorAlertRef = useRef<HTMLElement | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)
  const activeRequestIdRef = useRef(0)

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (status === 'success' && resultHeadingRef.current) {
      scrollElementIntoView(resultHeadingRef.current)
      resultHeadingRef.current.focus({ preventScroll: true })
    } else if (status === 'error' && errorAlertRef.current) {
      scrollElementIntoView(errorAlertRef.current)
      errorAlertRef.current.focus({ preventScroll: true })
    }
  }, [status, outcome, errorMessage])

  function cancelInFlightRequest() {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    }
    activeRequestIdRef.current += 1
  }

  function handleInputChange(nextValue: string) {
    setInput(nextValue)
    if (selectedExampleId) {
      const selected = EXAMPLE_PROMPTS.find((item) => item.id === selectedExampleId)
      if (!selected || selected.prompt !== nextValue) {
        setSelectedExampleId(null)
      }
    }
  }

  function handleSelectExample(example: ExamplePrompt) {
    cancelInFlightRequest()
    setInput(example.prompt)
    setSelectedExampleId(example.id)
    setErrorMessage(null)
    if (status === 'loading') {
      setStatus('idle')
    }
    setAnnouncement(`Loaded ${example.category} example prompt.`)
    textareaRef.current?.focus()
  }

  function handleClear() {
    cancelInFlightRequest()
    setInput('')
    setSelectedExampleId(null)
    setOutcome(null)
    setErrorMessage(null)
    setStatus('idle')
    setAnnouncement('Cleared input and results.')
    textareaRef.current?.focus()
  }

  async function handleSubmit() {
    if (status === 'loading' || input.trim().length === 0) {
      return
    }

    cancelInFlightRequest()
    const requestId = activeRequestIdRef.current
    const controller = new AbortController()
    abortControllerRef.current = controller

    setStatus('loading')
    setErrorMessage(null)
    setOutcome(null)
    setAnnouncement(
      demoMode
        ? 'Analyzing terminal input in Demo Mode.'
        : 'Sending troubleshooting request to ShellAid.',
    )

    try {
      const nextOutcome = await troubleshootCommand({
        input,
        signal: controller.signal,
      })

      if (requestId !== activeRequestIdRef.current) {
        return
      }

      setOutcome(nextOutcome)
      setStatus('success')
      setAnnouncement(
        nextOutcome.kind === 'clarification'
          ? 'More information is needed before suggesting a command.'
          : nextOutcome.kind === 'refusal'
            ? 'This request cannot be fulfilled.'
            : nextOutcome.isDemo
              ? 'Sample troubleshooting result ready.'
              : 'Live troubleshooting result ready.',
      )
    } catch (error) {
      if (requestId !== activeRequestIdRef.current) {
        return
      }

      if (error instanceof TroubleshootServiceError) {
        if (error.code === 'ABORTED') {
          return
        }
        setErrorMessage(error.message)
        setStatus('error')
        setAnnouncement(error.message)
        return
      }

      const fallbackMessage = 'An unexpected error occurred while analyzing your input.'
      setErrorMessage(fallbackMessage)
      setStatus('error')
      setAnnouncement(fallbackMessage)
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null
      }
    }
  }

  return (
    <main className="mx-auto w-full max-w-[960px] flex-1 px-4 py-6 sm:px-6 sm:py-12">
      <StatusAnnouncement message={announcement} />

      <div className="space-y-6 sm:space-y-8">
        <section className="space-y-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
            Troubleshoot your terminal.
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Paste a command error to inspect a safe, explained next step with flag breakdowns and rollback guidance. Built for Linux, Docker, Git, and networking workflows.
          </p>
        </section>

        <div className="space-y-5">
          <ExampleChips
            examples={EXAMPLE_PROMPTS}
            selectedExampleId={selectedExampleId}
            disabled={status === 'loading'}
            onSelect={handleSelectExample}
          />

          <PromptForm
            value={input}
            isLoading={status === 'loading'}
            textareaRef={textareaRef}
            onChange={handleInputChange}
            onSubmit={handleSubmit}
            onClear={handleClear}
          />
        </div>

        {status === 'loading' && (
          <section
            aria-label="Analyzing command"
            className="flex items-center gap-3 rounded-xl border border-slate-700/80 bg-[#1E293B] p-5 text-sm text-slate-200"
          >
            <Loader2
              className="h-5 w-5 shrink-0 animate-spin text-[#38BDF8] motion-reduce:animate-none"
              aria-hidden="true"
            />
            <span>
              {demoMode
                ? 'Matching against Demo Mode troubleshooting examples...'
                : 'Analyzing your command issue with Adaption AI...'}
            </span>
          </section>
        )}

        {status === 'error' && errorMessage && (
          <section
            ref={errorAlertRef}
            role="alert"
            tabIndex={-1}
            className="flex items-start gap-3 rounded-xl border border-[#FBBF24]/45 bg-[#FBBF24]/10 p-5 text-sm text-[#F8FAFC] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0F172A]"
          >
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-[#FBBF24]"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h2 className="font-semibold text-[#FBBF24]">
                {demoMode ? 'No live AI response available' : 'Troubleshooting request failed'}
              </h2>
              <p className="leading-relaxed text-slate-100">{errorMessage}</p>
            </div>
          </section>
        )}

        {status === 'success' && outcome?.kind === 'command' && (
          <ResultCard result={outcome} headingRef={resultHeadingRef} />
        )}

        {status === 'success' && outcome?.kind === 'clarification' && (
          <article
            aria-labelledby="clarification-heading"
            className="space-y-4 rounded-xl border border-[#38BDF8]/40 bg-[#1E293B] p-5 shadow-sm sm:p-6"
          >
            <div className="flex items-start gap-3">
              <HelpCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-[#38BDF8]"
                aria-hidden="true"
              />
              <div className="space-y-1.5">
                <h2
                  ref={resultHeadingRef}
                  id="clarification-heading"
                  tabIndex={-1}
                  className="text-lg font-semibold text-[#F8FAFC] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                >
                  More details needed
                </h2>
                <p className="text-sm leading-relaxed text-slate-300">{outcome.message}</p>
              </div>
            </div>
            <ul className="list-disc space-y-1.5 pl-9 text-sm text-slate-200">
              {outcome.questions.map((question) => (
                <li key={question}>{question}</li>
              ))}
            </ul>
          </article>
        )}

        {status === 'success' && outcome?.kind === 'refusal' && (
          <article
            aria-labelledby="refusal-heading"
            className="flex items-start gap-3 rounded-xl border border-[#FBBF24]/40 bg-[#1E293B] p-5 shadow-sm sm:p-6"
          >
            <ShieldAlert
              className="mt-0.5 h-5 w-5 shrink-0 text-[#FBBF24]"
              aria-hidden="true"
            />
            <div className="space-y-1.5">
              <h2
                ref={resultHeadingRef}
                id="refusal-heading"
                tabIndex={-1}
                className="text-lg font-semibold text-[#F8FAFC] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
              >
                Request declined
              </h2>
              <p className="text-sm leading-relaxed text-slate-300">{outcome.message}</p>
            </div>
          </article>
        )}
      </div>
    </main>
  )
}
