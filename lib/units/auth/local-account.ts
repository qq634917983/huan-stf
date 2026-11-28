import r from 'rethinkdb'
import db from '../../db/index.js'
import dbapi from '../../db/api.js'
import {normalizeUsername, verifyPassword} from '../../util/password.js'

export interface LocalAccount {
  username: string
  email: string
  passwordHash: string
}

export async function authenticateLocalAccount(username: string, password: string) {
  const account = await db.run(r.table('localAccounts')
    .get<LocalAccount>(normalizeUsername(username)))
  if (!await verifyPassword(password, account?.passwordHash)) {
    return null
  }
  const user = account && await dbapi.loadUser(account.email)
  return user ? {email: user.email, name: user.name} : null
}
