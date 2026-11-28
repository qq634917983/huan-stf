import {expect} from 'chai'
import {hashPassword, normalizeUsername, verifyPassword} from '../../lib/util/password.js'

describe('local account passwords', function() {
  it('hashes with a random salt and verifies passwords', async function() {
    const first = await hashPassword('test-password-123')
    const second = await hashPassword('test-password-123')
    expect(first).not.to.equal(second)
    expect(first).not.to.include('test-password-123')
    expect(await verifyPassword('test-password-123', first)).to.equal(true)
    expect(await verifyPassword('wrong-password', first)).to.equal(false)
    expect(await verifyPassword('test-password-123')).to.equal(false)
    expect(await verifyPassword('test-password-123', 'invalid')).to.equal(false)
  })
  it('rejects short passwords and normalizes usernames', async function() {
    let rejected = false
    try {
      await hashPassword('short')
    }
    catch {
      rejected = true
    }
    expect(rejected).to.equal(true)
    expect(normalizeUsername('  Alice  ')).to.equal('alice')
  })
})
