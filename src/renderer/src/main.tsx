import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/cyrillic-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/cyrillic-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/cyrillic-600.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/cyrillic-400.css'
import './styles.css'
import './client/web.css'

import * as Tooltip from '@radix-ui/react-tooltip'
import { MotionConfig } from 'motion/react'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { Toaster } from 'sonner'

import { App } from './app'
import { ConfirmDialog } from './client/dialogs'
import { WebGate } from './client/web-gate'
import { configureI18n } from './locales'

configureI18n()

const root = document.getElementById('root')

if (!root) throw new Error('Root element was not found.')

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <HashRouter>
      <MotionConfig reducedMotion="user">
        <Tooltip.Provider delayDuration={350}>
          <WebGate>
            <App />
          </WebGate>
          <ConfirmDialog />
          <Toaster theme="dark" position="bottom-right" richColors />
        </Tooltip.Provider>
      </MotionConfig>
    </HashRouter>
  </React.StrictMode>,
)
