import r from 'rethinkdb'
import db from '../../db/index.js'
import dbapi from '../../db/api.js'
import type {LocalAccount} from '../auth/local-account.js'
import {AccountError, type AccountStore} from './account-management.js'

function check(result: {errors: number, first_error: unknown}) {
  if (result.errors) {
    throw new AccountError(409, '账号已发生变化或用户名被占用，请刷新后重试。')
  }
}

export const accountStore: AccountStore = {
  async list(email) {
    const query = email ? r.table('localAccounts').filter({email}) : r.table('localAccounts')
    return await db.run(query.coerceTo('array')) as unknown as LocalAccount[]
  }
  , async get(username) {
    return db.run(r.table('localAccounts').get<LocalAccount>(username))
  }
  , async user(email) {
    const user = await dbapi.loadUser(email)
    return user ? {name: user.name, privilege: user.privilege} : null
  }
  , async createUser(email, name) {
    await dbapi.saveUserAfterLogin({email, name, ip: '127.0.0.1'})
  }
  , async insert(account) {
    check(await db.run(r.table('localAccounts').insert(account)))
  }
  , async discard(account) {
    await db.run(r.table('localAccounts').filter(account).delete())
  }
  , async update(previous, next) {
    const target = r.table('localAccounts').get(previous.username)
    if (previous.username === next.username) {
      if (previous.passwordHash === next.passwordHash) {
        return
      }
      const result = await db.run(target.replace(r.branch(
        r.row('passwordHash').eq(previous.passwordHash), next, r.row)))
      check(result)
      if (result.replaced !== 1) {
        throw new AccountError(409, '账号已发生变化，请刷新后重试。')
      }
      return
    }
    await this.insert(next)
    try {
      const result = await db.run(target.replace(r.branch(
        r.row('passwordHash').eq(previous.passwordHash), null, r.row)))
      check(result)
      if (result.deleted !== 1) {
        throw new AccountError(409, '账号已发生变化，请刷新后重试。')
      }
    }
    catch (error) {
      // Keep the original account usable if the rename could not finish.
      await this.discard(next)
      throw error
    }
  }
}
