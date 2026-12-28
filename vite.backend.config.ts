import fs from 'node:fs/promises'
import path from 'node:path'

import { defineConfig, type Plugin } from 'vite'

import metadata from './package.json' with { type: 'json' }

function runtimeResources(): Plugin {
  let source = ''
  let target = ''

  return {
    name: 'backend-runtime-resources',
    configResolved: (config) => {
      source = path.join(config.root, 'resources')
      target = path.resolve(config.root, config.build.outDir, 'resources')
    },
    closeBundle: async () => {
      await fs.mkdir(target, { recursive: true })
      await Promise.all(
        ['process.ps1', 'secret-storage.ps1'].map((name) =>
          fs.copyFile(path.join(source, name), path.join(target, name)),
        ),
      )
    },
  }
}

export default defineConfig({
  plugins: [runtimeResources()],
  publicDir: false,
  define: { GATE_VERSION: JSON.stringify(metadata.version) },
  build: {
    ssr: 'src/backend/index.ts',
    outDir: 'out/backend',
    target: 'node24',
    emptyOutDir: true,
  },
})
