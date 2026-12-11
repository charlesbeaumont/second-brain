import type { BasedAppFunction } from '@based'
import favicon from './favicon.svg'

// The HTML shell only — the app renders in the browser (client.tsx). Styles are
// inlined for first paint. type="module" is required: Nav lazy-loads the auth
// modal via import(), which makes the app bundle an ES module.
const app: BasedAppFunction = async (_based, assets) => `<!doctype html>
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>Second Brain</title>
      <link rel="icon" href="${favicon}" />
      <style>${assets.cssContent}</style>
    </head>
    <body>
      <div id="root"></div>
      <script type="module" src="${assets.js}"></script>
    </body>
  </html>`

export default app
