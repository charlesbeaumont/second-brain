import { useEffect, useState } from 'react'
import { useConnected, type BasedOpts } from '@based'

const OFFLINE_AFTER_MS = 1500
const SYNC_TIMEOUT_MS = 120_000

// `based dev` bakes this Mac's network address at boot into the bundle. That
// address dies when the network changes, while the page's own host keeps working.
export const localClientOpts = (
  opts: BasedOpts,
  location: { protocol: string; host: string },
): BasedOpts =>
  opts.url
    ? {
        ...opts,
        url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`,
      }
    : opts

export const useOffline = (): boolean => {
  const { connected } = useConnected()
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    if (connected) {
      setOffline(false)
      return
    }
    const timer = setTimeout(() => setOffline(true), OFFLINE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [connected])
  return offline
}

// The client queues calls while disconnected and never rejects them
export const withSyncTimeout = <T>(
  call: Promise<T>,
  timeoutMs = SYNC_TIMEOUT_MS,
): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([
    call,
    new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Sync timed out')), timeoutMs)
    }),
  ]).finally(() => clearTimeout(timer))
}
