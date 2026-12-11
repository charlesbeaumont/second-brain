import type { BasedFunctionConfig } from '@based'

export default {
  type: 'function',
  name: 'update-snippet',
  maxPayloadSize: 10_000_000,
} satisfies BasedFunctionConfig
