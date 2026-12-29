import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { TroubleshooterWorkspace } from './features/troubleshooter/TroubleshooterWorkspace'

function App() {
  return (
    <div className="flex min-h-screen flex-col bg-[#0F172A] text-[#F8FAFC]">
      <Header />
      <TroubleshooterWorkspace />
      <Footer />
    </div>
  )
}

export default App
