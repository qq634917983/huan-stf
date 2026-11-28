import {expect} from 'chai'
import {hashPassword} from '../../lib/util/password.js'
import {importFresh, mockModule} from '../helpers/module-mock.mts'

describe('local account authentication', function() {
  it('verifies passwords and preserves existing identity', async function() {
    const hash = await hashPassword('correct-password')
    let stored: unknown = {username: 'alice', email: 'original@example.com', passwordHash: hash}
    const restoreDb = mockModule(new URL('../../lib/db/index.js', import.meta.url), {
      default: {run: async() => stored}
    })
    const restoreApi = mockModule(new URL('../../lib/db/api.js', import.meta.url), {
      default: {
        loadUser: async(email: string) => ({email, name: 'Original Name', privilege: 'user'})
      }
    })
    try {
      const {authenticateLocalAccount} = await importFresh(
        new URL('../../lib/units/auth/local-account.js', import.meta.url))
      expect(await authenticateLocalAccount('Alice', 'correct-password')).to.deep.equal({
        email: 'original@example.com', name: 'Original Name'
      })
      expect(await authenticateLocalAccount('alice', 'wrong-password')).to.equal(null)
      stored = null
      expect(await authenticateLocalAccount('missing', 'correct-password')).to.equal(null)
    }
    finally {
      restoreDb()
      restoreApi()
    }
  })
})
