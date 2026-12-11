import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { McpBrainApp } from './App.js'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <McpBrainApp />
  </StrictMode>,
)
