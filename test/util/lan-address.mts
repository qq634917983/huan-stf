import {expect} from 'chai'
import {lanAddress} from '../../lib/util/lan-address.js'

const address = (ip: string, internal = false) => ({
  address: ip, internal, family: 'IPv4' as const
  , netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: `${ip}/24`
})

describe('LAN public address selection', function() {
  it('prefers the LAN over loopback and a TUN interface', function() {
    expect(lanAddress({lo: [address('127.0.0.1', true)]
      , tun: [address('198.18.0.1')], ethernet: [address('192.168.50.6')]}))
      .to.equal('192.168.50.6')
  })
  it('supports private corporate addresses', function() {
    expect(lanAddress({ethernet: [address('172.20.1.2')]})).to.equal('172.20.1.2')
  })
  it('falls back to localhost when no usable interface exists', function() {
    expect(lanAddress({lo: [address('127.0.0.1', true)], tun: [address('198.18.0.1')]}))
      .to.equal('localhost')
  })
})
