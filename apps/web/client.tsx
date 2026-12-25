import './tokens.css'
import './global.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { based } from '@based'
import basedOpts from '../../based.js'
import App from './App.js'
import { localClientOpts } from './connection.js'

// The CLI rewrites the based.js import per target: `based dev` injects the
// local url, a deploy injects the env.
const client = based(localClientOpts(basedOpts, window.location))
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App basedClient={client} />
  </StrictMode>,
)
