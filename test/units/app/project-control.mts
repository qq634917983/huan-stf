import http from 'node:http'
import type {AddressInfo} from 'node:net'
import express from 'express'
import {expect} from 'chai'
import {projectControl} from '../../../lib/units/app/project-control.js'

describe('project restart control', function() {
  let server: http.Server
    , origin: string
  let restarts = 0
  before(async function() {
    const app = express()
    app.use((req, _res, next) => {
      req.user = {email: req.headers['x-test-role'] === 'anonymous' ? '' : 'test@example.com'
        , ...{privilege: req.headers['x-test-role'] || 'user'}}
      next()
    })
    app.use('/local', projectControl(true, () => {
 restarts++
}, 'boot-one'))
    app.use('/distributed', projectControl(false, () => {
 restarts++
}))
    server = app.listen(0)
    await new Promise<void>((resolve) => server.once('listening', resolve))
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  after((done) => server.close(done))

  it('prevents anonymous users from restarting the project', async function() {
    const response = await fetch(origin + '/local/restart', {
      method: 'POST', headers: {'x-test-role': 'anonymous'}
    })
    expect(response.status).to.equal(401)
    expect(restarts).to.equal(0)
  })
  it('reports unsupported deployments without stopping anything', async function() {
    const response = await fetch(origin + '/distributed/restart', {
      method: 'POST', headers: {'x-test-role': 'admin'}
    })
    expect(response.status).to.equal(409)
    expect(restarts).to.equal(0)
  })
  it('returns an uncached boot identifier for restart detection', async function() {
    const response = await fetch(origin + '/local/status')
    expect(response.headers.get('cache-control')).to.equal('no-store')
    expect(await response.json()).to.deep.equal({
      instanceId: 'boot-one', restarting: false, supported: true
    })
  })
  it('allows a regular logged-in user to restart and rejects duplicates', async function() {
    const response = await fetch(origin + '/local/restart', {
      method: 'POST', headers: {'x-test-role': 'user'}
    })
    expect(response.status).to.equal(202)
    expect(await response.json()).to.deep.equal({instanceId: 'boot-one'})
    expect(restarts).to.equal(1)
    const duplicate = await fetch(origin + '/local/restart', {
      method: 'POST', headers: {'x-test-role': 'admin'}
    })
    expect(duplicate.status).to.equal(409)
    expect(restarts).to.equal(1)
  })
})
