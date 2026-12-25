import type { BasedFunctionConfig } from '@based'

export default {
  type: 'function',
  name: 'capture-snippets',
  maxPayloadSize: 10_000_000,
} satisfies BasedFunctionConfig
