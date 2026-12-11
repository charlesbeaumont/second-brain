import type { BasedAppFunctionConfig } from '@based'

export default {
  type: 'app',
  name: 'web',
  // the browser entry; this folder's index.ts serves the HTML shell around it
  main: './client.tsx',
  // catch-all: this app serves every path no other function claims
  path: '*',
  public: true,
} satisfies BasedAppFunctionConfig
