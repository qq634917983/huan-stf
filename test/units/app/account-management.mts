import http from 'node:http'
import type {AddressInfo} from 'node:net'
import express from 'express'
import {expect} from 'chai'
import {
  accountManagement, AccountError, type AccountStore
} from '../../../lib/units/app/account-management.js'
import type {LocalAccount} from '../../../lib/units/auth/local-account.js'
import {hashPassword, verifyPassword} from '../../../lib/util/password.js'

describe('web account management', function() {
  let server: http.Server
    , origin: string
    , hash: string
  const accounts = new Map<string, LocalAccount>()
  const users = new Map<string, {name: string, privilege: string}>()
  const store: AccountStore = {
    list: async(email) => [...accounts.values()]
      .filter((account) => !email || account.email === email)
    , get: async(name) => accounts.get(name) || null
    , user: async(email) => users.get(email) || null
    , createUser: async(email, name) => {
      users.set(email, {name, privilege: 'user'})
    }
    , insert: async(account) => {
      if (accounts.has(account.username)) {
        throw new AccountError(409, '用户名已存在。')
      }
      accounts.set(account.username, account)
    }
    , discard: async(account) => {
      accounts.delete(account.username)
    }
    , update: async(previous, next) => {
      accounts.delete(previous.username)
      accounts.set(next.username, next)
    }
  }
  before(async function() {
    hash = await hashPassword('old-password')
    const app = express()
    app.use(express.json())
    app.use((req, _res, next) => {
      const actor = req.headers['x-test-user'] || 'alice'
      if (actor !== 'anonymous') {
        req.user = {email: `${actor}@example.com`
          , ...{privilege: actor === 'admin' ? 'admin' : 'user'}}
      }
      next()
    })
    app.use('/accounts', accountManagement(store))
    server = app.listen(0)
    await new Promise<void>((resolve) => server.once('listening', resolve))
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/accounts`
  })
  after((done) => server.close(done))
  beforeEach(function() {
    accounts.clear()
    users.clear()
    for (const username of ['alice', 'bob', 'admin']) {
      accounts.set(username, {username, email: `${username}@example.com`, passwordHash: hash})
      users.set(`${username}@example.com`, {
        name: username, privilege: username === 'admin' ? 'admin' : 'user'
      })
    }
  })
  async function request(method = 'GET', path = '', body?: unknown, actor = 'alice') {
    const response = await fetch(origin + path, {method
      , headers: {'Content-Type': 'application/json', 'x-test-user': actor}
      , ...(body ? {body: JSON.stringify(body)} : {})})
    return {status: response.status, body: await response.json() as any}
  }
  it('shows only the current user account and never returns password hashes', async function() {
    const result = await request()
    expect(result.body.canCreate).to.equal(false)
    const names = result.body.accounts.map((account: {username: string}) => account.username)
    expect(names).to.deep.equal(['alice'])
    expect(JSON.stringify(result.body)).not.to.include('scrypt')
    expect((await request('GET', '', undefined, 'anonymous')).status).to.equal(401)
  })
  it('creates ordinary accounts and validates input', async function() {
    const newAccount = {username: 'new', password: 'new-password'}
    expect((await request('POST', '', newAccount, 'admin')).status).to.equal(201)
    const created = accounts.get('new')!
    expect(users.get(created.email)?.privilege).to.equal('user')
    expect(await verifyPassword('new-password', created.passwordHash)).to.equal(true)
    expect((await request('POST', '', newAccount, 'admin')).status).to.equal(409)
    const short = {username: 'short', password: '123'}
    expect((await request('POST', '', short, 'admin')).status).to.equal(400)
    expect((await request('POST', '', newAccount)).status).to.equal(403)
  })
  it('checks the current password and preserves identity on rename', async function() {
    const body = {username: 'renamed', password: 'new-password', currentPassword: 'wrong'}
    expect((await request('PUT', '/alice', body)).status).to.equal(400)
    body.currentPassword = 'old-password'
    expect((await request('PUT', '/alice', body)).status).to.equal(200)
    expect(accounts.has('alice')).to.equal(false)
    expect(accounts.get('renamed')?.email).to.equal('alice@example.com')
    const changedHash = accounts.get('renamed')!.passwordHash
    expect(await verifyPassword('new-password', changedHash)).to.equal(true)
    expect(await verifyPassword('old-password', changedHash)).to.equal(false)
  })
  it('prevents edits to another user and username collisions', async function() {
    const other = {username: 'bob', password: 'new-password', currentPassword: 'old-password'}
    expect((await request('PUT', '/bob', other)).status).to.equal(404)
    expect((await request('PUT', '/alice', other)).status).to.equal(409)
    expect(accounts.get('alice')?.passwordHash).to.equal(hash)
  })
  it('allows an admin to reset another user password', async function() {
    const reset = {username: 'bob', password: 'new-password'}
    expect((await request('PUT', '/bob', reset, 'admin')).status).to.equal(200)
    expect(await verifyPassword('new-password', accounts.get('bob')!.passwordHash)).to.equal(true)
  })
})
