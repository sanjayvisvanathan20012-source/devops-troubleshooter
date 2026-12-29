import { Terminal } from 'lucide-react'

function App() {
  return (
    <main className="min-h-screen bg-[#0F172A] text-[#F8FAFC] flex items-center justify-center p-4 sm:p-6">
      <section className="w-full max-w-lg rounded-2xl bg-[#1E293B] border border-slate-700/60 p-8 sm:p-10 shadow-xl text-center">
        <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-xl bg-[#0F172A] border border-slate-700/80 text-[#38BDF8]">
          <Terminal className="h-7 w-7" aria-hidden="true" />
        </div>

        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F8FAFC]">
          ShellAid
        </h1>

        <p className="mt-3 text-base sm:text-lg text-slate-300">
          Linux &amp; DevOps Command Troubleshooter
        </p>

        <div className="mt-8 inline-flex items-center gap-2 rounded-full bg-[#0F172A] border border-[#38BDF8]/30 px-4 py-1.5 text-sm font-medium text-[#38BDF8]">
          <span className="h-2 w-2 rounded-full bg-[#38BDF8]" aria-hidden="true" />
          Foundation Ready
        </div>
      </section>
    </main>
  )
}

export default App
