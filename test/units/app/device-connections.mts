import http from 'node:http'
import type {AddressInfo} from 'node:net'
import express from 'express'
import {expect} from 'chai'
import {importFresh, mockModule} from '../../helpers/module-mock.mts'

describe('device connection endpoints', function() {
  let server: http.Server
   , origin: string
  let owner = 'user@example.com'
  let output = ''
  let commands: string[][] = []

  before(async function() {
    const restore = mockModule(new URL('node:child_process'), {
      execFile(_file: string, args: string[], _options: unknown,
        callback: (error: null, stdout: string, stderr: string) => void) {
        commands.push(args)
        callback(null, output, '')
      }
    })
    try {
      const {deviceConnections} = await importFresh(
        new URL('../../../lib/units/app/device-connections.js', import.meta.url))
      const app = express()
      app.use(express.json())
      app.use((req, _res, next) => {
        req.user = {email: owner}
        next()
      })
      app.use('/connections', deviceConnections({adbHost: '127.0.0.2', adbPort: 5038}))
      server = app.listen(0)
      await new Promise<void>((resolve) => server.once('listening', resolve))
      origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/connections`
    }
    finally {
      restore()
    }
  })
  after((done) => server.close(done))
  beforeEach(function() {
    commands = []
    output = ''
    owner = 'user@example.com'
  })
  async function post(path: string, body: unknown = {}) {
    const response = await fetch(origin + path, {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
    })
    return {status: response.status, body: await response.json() as any}
  }
  it('connects an IP with the configured ADB server and default device port', async function() {
    output = 'connected to 192.168.1.2:5555'
    expect((await post('', {mode: 'ip', address: '192.168.1.2'})).status).to.equal(200)
    expect(commands).to.deep.equal([
      ['-H', '127.0.0.2', '-P', '5038', 'connect', '192.168.1.2:5555']
    ])
  })
  it('rejects invalid addresses, ports and codes before running ADB', async function() {
    for (const body of [
      {mode: 'ip', address: '192.168.1.2;whoami'}
      , {mode: 'ip', address: '999.1.1.1:5555'}
      , {mode: 'ip', address: '192.168.1.2:65536'}
      , {mode: 'pair', address: '192.168.1.2:12345', code: '123'}
      , {mode: 'pair', address: '192.168.1.2:12345', code: '123456', connectAddress: 'bad'}
    ]) {
      expect((await post('', body)).status).to.equal(400)
    }
    expect(commands).to.have.length(0)
  })
  it('pairs then connects with separate ports', async function() {
    output = 'Successfully paired'
    const result = await post('', {mode: 'pair', address: '192.168.1.2:12345'
      , code: '123456', connectAddress: '192.168.1.2:54321'})
    expect(result.status).to.equal(200)
    expect(commands.map((args) => args.slice(4))).to.deep.equal([
      ['pair', '192.168.1.2:12345', '123456'], ['connect', '192.168.1.2:54321']
    ])
  })
  it('reports unauthorized USB devices and failed ADB connections as errors', async function() {
    output = 'List of devices attached\nABC123\tunauthorized usb:1-1'
    expect((await post('', {mode: 'usb'})).status).to.equal(400)
    output = 'failed to connect to 192.168.1.2:5555'
    expect((await post('', {mode: 'ip', address: '192.168.1.2'})).status).to.equal(400)
  })
  it('isolates QR sessions and pairs only the matching advertised service', async function() {
    const qr = await post('/qr')
    expect(qr.body.image).to.match(/^data:image\/png;base64,/)
    owner = 'other@example.com'
    expect((await post('/qr/' + qr.body.id)).status).to.equal(400)
    owner = 'user@example.com'
    output = 'other _adb-tls-pairing._tcp 192.168.1.3:12345'
    expect((await post('/qr/' + qr.body.id)).body.pending).to.equal(true)
    output = `${qr.body.id} _adb-tls-pairing._tcp 192.168.1.2:12345`
    expect((await post('/qr/' + qr.body.id)).body.pending).to.equal(false)
    expect(commands.at(-1)?.slice(4, 6)).to.deep.equal(['pair', '192.168.1.2:12345'])
    expect((await post('/qr/' + qr.body.id)).status).to.equal(400)
  })
})
