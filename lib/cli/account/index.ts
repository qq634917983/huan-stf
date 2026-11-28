import fs from 'node:fs/promises'
import path from 'node:path'
import {randomBytes} from 'node:crypto'
import r from 'rethinkdb'
import type {Argv} from 'yargs'
import type {CommandArgv} from '../../types/cli.js'
import type {UserDocument} from '../../types/stf.js'
import {hashPassword, normalizeUsername} from '../../util/password.js'
import type {LocalAccount} from '../../units/auth/local-account.js'

export const command = 'account [username]'
export const describe = 'Create or reset a local login account, or initialize existing users.'
export function builder(yargs: Argv) {
  return yargs.positional('username', {type: 'string'})
    .option('email', {type: 'string', describe: 'Existing user email to preserve permissions.'})
    .option('password-stdin', {type: 'boolean', default: false
      , describe: 'Read the new password from stdin instead of generating one.'})
    .option('bootstrap', {type: 'boolean', default: false
      , describe: 'Initialize logins for existing users without replacing configured passwords.'})
}

export async function handler(argv: CommandArgv<typeof builder>) {
  const {default: db} = await import('../../db/index.js')
  const {default: dbapi} = await import('../../db/api.js')
  await db.setup()
  try {
    const credentials: string[] = []
    async function save(username: string, email: string, password: string) {
      const passwordHash = await hashPassword(password)
      const result = await db.run(r.table('localAccounts').insert({
        username, email, passwordHash
      }, {conflict: 'replace'}))
      if (result.errors) {
        throw new Error(String(result.first_error))
      }
    }
    if (argv.bootstrap) {
      const users = await db.run(r.table('users').coerceTo('array')) as unknown as UserDocument[]
      const accounts = await db.run(r.table('localAccounts').coerceTo('array')) as
        unknown as LocalAccount[]
      const names = new Set(accounts.map((account) => account.username))
      for (const user of users) {
        if (accounts.some((account) => account.email === user.email)) {
          continue
        }
        const base = normalizeUsername(user.name).slice(0, 48) || 'user'
        let username = base
        while (names.has(username)) {
          username = base + '-' + randomBytes(3).toString('hex')
        }
        names.add(username)
        const password = randomBytes(18).toString('base64url')
        await save(username, user.email, password)
        credentials.push(`用户名: ${username}\n初始密码: ${password}\n`)
      }
    }
    else {
      const username = normalizeUsername(argv.username || '')
      if (!username || username.length > 64) {
        throw new Error('请输入 1–64 个字符的用户名。')
      }
      const existing = await db.run(r.table('localAccounts').get<LocalAccount>(username))
      if (existing && argv.email && existing.email !== argv.email) {
        throw new Error('此用户名已绑定其他账号。')
      }
      const email = existing?.email || argv.email ||
        Buffer.from(username).toString('hex') + '@local.stf.invalid'
      if (!await dbapi.loadUser(email)) {
        if (argv.email) {
          throw new Error('指定的原账号不存在。')
        }
        await dbapi.saveUserAfterLogin({email, name: username, ip: '127.0.0.1'})
      }
      let password = randomBytes(18).toString('base64url')
      if (argv.passwordStdin) {
        password = ''
        for await (const chunk of process.stdin) {
          password += chunk.toString()
          if (password.length > 258) {
            throw new Error('密码过长。')
          }
        }
        password = password.replace(/\r?\n$/, '')
      }
      await save(username, email, password)
      if (!argv.passwordStdin) {
        credentials.push(`用户名: ${username}\n初始密码: ${password}\n`)
      }
    }
    if (credentials.length) {
      const file = path.resolve('.stf', 'initial-accounts.txt')
      await fs.mkdir(path.dirname(file), {recursive: true})
      await fs.appendFile(file, credentials.join('\n') + '\n', {mode: 0o600})
      process.stdout.write(`账号已配置，初始凭据保存在本机文件：${file}\n`)
    }
    else {
      process.stdout.write('账号配置完成；已有密码未改动。\n')
    }
  }
  catch (error) {
    process.stderr.write((error as Error).message + '\n')
    process.exit(1)
  }
  process.exit(0)
}
