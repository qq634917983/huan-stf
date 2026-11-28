import {networkInterfaces} from 'node:os'

export function lanAddress(interfaces = networkInterfaces()): string {
  const addresses = Object.values(interfaces).flatMap((entries) => entries || [])
    .filter((entry) => entry.family === 'IPv4' && !entry.internal)
    .map((entry) => entry.address)
  // Prefer private LAN addresses over VPN/TUN and public interfaces.
  const privateAddress = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/
  return addresses.find((address) => privateAddress.test(address)) ||
    addresses.find((address) => !/^(169\.254\.|198\.(18|19)\.)/.test(address)) || 'localhost'
}
