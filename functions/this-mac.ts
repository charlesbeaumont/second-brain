import { BlockList, isIP } from 'node:net'
import { networkInterfaces } from 'node:os'

const matches = (list: BlockList, ip: string): boolean =>
  list.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4')

const loopback = new BlockList()
loopback.addSubnet('127.0.0.0', 8, 'ipv4')
loopback.addAddress('::1', 'ipv6')

// `based dev` listens on every interface and has no option to bind loopback only
export const isThisMac = (ip: string): boolean => {
  if (!isIP(ip)) return false
  if (matches(loopback, ip)) return true
  const own = new BlockList()
  for (const addrs of Object.values(networkInterfaces())) {
    for (const a of addrs ?? []) {
      own.addAddress(a.address, a.family === 'IPv6' ? 'ipv6' : 'ipv4')
    }
  }
  return matches(own, ip)
}
