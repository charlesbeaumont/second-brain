import type { BasedFunctionConfig } from '@based'

export default {
  type: 'function',
  name: 'capture-snippet',
  path: 'capture-snippet',
  public: true,
  maxPayloadSize: 10_000_000,
} satisfies BasedFunctionConfig
