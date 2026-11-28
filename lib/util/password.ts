import {randomBytes, scrypt, timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'

const derive = promisify(scrypt)
export const normalizeUsername = (username: string) => username.trim().toLowerCase()

export async function hashPassword(password: string): Promise<string> {
  if (password.length < 8 || password.length > 256) {
    throw new Error('密码长度必须为 8–256 个字符。')
  }
  const salt = randomBytes(16).toString('hex')
  const key = await derive(password, salt, 64) as Buffer
  return `scrypt$${salt}$${key.toString('hex')}`
}

export async function verifyPassword(password: string, encoded?: string): Promise<boolean> {
  const parts = encoded?.split('$')
  const valid = parts?.[0] === 'scrypt' && /^[a-f0-9]{32}$/.test(parts[1] || '') &&
    /^[a-f0-9]{128}$/.test(parts[2] || '')
  const salt = valid ? parts![1]! : '00000000000000000000000000000000'
  const key = await derive(password, salt, 64) as Buffer
  const expected = valid ? Buffer.from(parts![2]!, 'hex') : Buffer.alloc(64)
  return timingSafeEqual(key, expected) && !!valid
}
