import {randomUUID} from 'node:crypto'
import express from 'express'
import type {LocalAccount} from '../auth/local-account.js'
import {hashPassword, normalizeUsername, verifyPassword} from '../../util/password.js'

export interface AccountStore {
  list(email?: string): Promise<LocalAccount[]>
  get(username: string): Promise<LocalAccount | null>
  user(email: string): Promise<{name: string, privilege: string} | null>
  createUser(email: string, name: string): Promise<void>
  insert(account: LocalAccount): Promise<void>
  discard(account: LocalAccount): Promise<void>
  update(previous: LocalAccount, next: LocalAccount): Promise<void>
}

export class AccountError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export function accountManagement(dependencies?: AccountStore) {
  // eslint-disable-next-line new-cap
  const router = express.Router()
  async function store(): Promise<AccountStore> {
    return dependencies || (await import('./account-store.js')).accountStore
  }
  function username(value: unknown): string {
    if (typeof value !== 'string') {
      throw new AccountError(400, '请输入用户名。')
    }
    const name = normalizeUsername(value)
    const invalid = [...name].some((character) => character.charCodeAt(0) < 32 ||
      character.charCodeAt(0) === 127 || character === '/' || character === '\\')
    if (!name || name.length > 64 || invalid) {
      throw new AccountError(400, '用户名需为 1–64 个字符，不能包含斜线或控制字符。')
    }
    return name
  }
  async function passwordHash(value: unknown) {
    if (typeof value !== 'string' || value.length < 8 || value.length > 256) {
      throw new AccountError(400, '密码长度必须为 8–256 个字符。')
    }
    return hashPassword(value)
  }
  router.use((req, res, next) => {
    if (!req.user?.email) {
      res.status(401).json({description: '请先登录。'})
      return
    }
    next()
  })
  router.get('/', async(req, res, next) => {
    try {
      const repository = await store()
      const admin = (req.user as {privilege?: string}).privilege === 'admin'
      const accounts = await repository.list(admin ? undefined : req.user!.email)
      const result = await Promise.all(accounts.map(async(account) => {
        const user = await repository.user(account.email)
        return {username: account.username, name: user?.name || account.username
          , privilege: user?.privilege || 'user', own: account.email === req.user!.email}
      }))
      res.set('Cache-Control', 'no-store').json({accounts: result, canCreate: admin})
    }
    catch (error) {
      next(error)
    }
  })
  router.post('/', async(req, res, next) => {
    try {
      if ((req.user as {privilege?: string}).privilege !== 'admin') {
        throw new AccountError(403, '只有管理员可以创建账号。')
      }
      const name = username(req.body?.username)
      const hash = await passwordHash(req.body?.password)
      const repository = await store()
      if (await repository.get(name)) {
        throw new AccountError(409, '用户名已存在。')
      }
      const email = randomUUID() + '@local.stf.invalid'
      // Reserve the unique username first. An incomplete account cannot log in.
      const account = {username: name, email, passwordHash: hash}
      await repository.insert(account)
      try {
        await repository.createUser(email, name)
      }
      catch (error) {
        await repository.discard(account)
        throw error
      }
      res.status(201).json({username: name})
    }
    catch (error) {
      next(error)
    }
  })
  router.put('/:username', async(req, res, next) => {
    try {
      const repository = await store()
      const previous = await repository.get(username(req.params.username))
      const admin = (req.user as {privilege?: string}).privilege === 'admin'
      if (!previous || (!admin && previous.email !== req.user!.email)) {
        throw new AccountError(404, '账号不存在。')
      }
      if (previous.email === req.user!.email) {
        const current = req.body?.currentPassword
        if (typeof current !== 'string' || current.length > 256 ||
            !await verifyPassword(current, previous.passwordHash)) {
          throw new AccountError(400, '当前密码不正确。')
        }
      }
      const name = username(req.body?.username)
      const hash = req.body?.password ?
        await passwordHash(req.body.password) : previous.passwordHash
      if (name !== previous.username && await repository.get(name)) {
        throw new AccountError(409, '用户名已存在。')
      }
      await repository.update(previous, {...previous, username: name, passwordHash: hash})
      res.json({username: name})
    }
    catch (error) {
      next(error)
    }
  })
  router.use((error: Error, _req: express.Request, res: express.Response,
    _next: express.NextFunction) => {
    res.status(error instanceof AccountError ? error.status : 500)
      .json({description: error instanceof AccountError ? error.message : '账号保存失败，请重试。'})
  })
  return router
}
