import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { createTroubleshootHandler } from './server/handler.ts'

function localApiPlugin(mode: string): Plugin {
  return {
    name: 'shellaid-local-api',
    apply: 'serve',
    configureServer(server) {
      const env = loadEnv(mode, process.cwd(), '')
      const rawEnabled = (process.env.ADAPTION_ENABLED ?? env.ADAPTION_ENABLED ?? '')
        .trim()
        .toLowerCase()
      const handler = createTroubleshootHandler({
        clientOptions: {
          apiKey: process.env.ADAPTION_API_KEY ?? env.ADAPTION_API_KEY,
          model: process.env.ADAPTION_MODEL ?? env.ADAPTION_MODEL,
          enabled: rawEnabled === 'false' ? false : undefined,
        },
      })

      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '').split('?')[0]
        if (pathname === '/api/troubleshoot') {
          void handler(req, res)
          return
        }
        next()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), localApiPlugin(mode)],
}))
