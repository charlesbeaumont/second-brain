import type { BasedTestFunctionConfig } from '@based'

export default {
  type: 'test',
  name: 'oplog',
  sequential: true,
  isolatedOnly: true,
} satisfies BasedTestFunctionConfig
