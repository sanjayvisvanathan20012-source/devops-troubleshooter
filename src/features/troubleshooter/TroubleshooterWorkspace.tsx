import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { EXAMPLE_PROMPTS } from '../../services/demoData'
import {
  troubleshootCommand,
  TroubleshootServiceError,
} from '../../services/troubleshootService'
import type {
  ExamplePrompt,
  TroubleshootResult,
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
  const [input, setInput] = useState('')
  const [selectedExampleId, setSelectedExampleId] = useState<string | null>(null)
  const [status, setStatus] = useState<TroubleshootStatus>('idle')
  const [result, setResult] = useState<TroubleshootResult | null>(null)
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
  }, [status, result, errorMessage])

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
    setResult(null)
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
    setResult(null)
    setAnnouncement('Analyzing terminal input in Demo Mode.')

    try {
      const nextResult = await troubleshootCommand({
        input,
        signal: controller.signal,
      })

      if (requestId !== activeRequestIdRef.current) {
        return
      }

      setResult(nextResult)
      setStatus('success')
      setAnnouncement('Sample troubleshooting result ready.')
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
            <span>Matching against Demo Mode troubleshooting examples...</span>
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
                No live AI response available
              </h2>
              <p className="leading-relaxed text-slate-100">{errorMessage}</p>
            </div>
          </section>
        )}

        {status === 'success' && result && (
          <ResultCard result={result} headingRef={resultHeadingRef} />
        )}
      </div>
    </main>
  )
}
