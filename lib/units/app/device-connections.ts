import {execFile} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {isIP} from 'node:net'
import express from 'express'
import QRCode from 'qrcode'
import {resolveAdbPath} from '../../util/adb-config.js'

export function deviceConnections(options: {adbHost: string, adbPort: number}) {
  // Express exposes Router as a factory.
  // eslint-disable-next-line new-cap
  const router = express.Router()
  const sessions = new Map<string, {owner: string, password: string, expires: number}>()
  const adbPath = resolveAdbPath()
  function adb(args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      execFile(adbPath, [
        '-H', options.adbHost, '-P', String(options.adbPort), ...args
      ], {timeout: 20000, maxBuffer: 1024 * 1024}, (error, stdout, stderr) => {
        if (error) {
          const message = error.message.includes('ENOENT') ?
            '服务器未安装 ADB，请安装 Android Platform Tools。' :
            (stderr.trim() || stdout.trim() || 'ADB 执行失败或超时，请检查设备与服务器连接。')
          reject(new Error(message))
        }
        else if (/failed|cannot|unable|error:/i.test(stdout + stderr)) {
          reject(new Error((stdout + stderr).trim()))
        }
        else {
          resolve(stdout.trim())
        }
      })
    })
  }
  function endpoint(value: unknown, defaultPort?: number): string {
    const match = typeof value === 'string' &&
      value.trim().match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?$/)
    const port = match && (match[2] ? Number(match[2]) : defaultPort)
    if (!match || !isIP(match[1]!) || !port || port < 1 || port > 65535) {
      throw new Error('请输入有效的 IPv4 地址和端口。')
    }
    return `${match[1]}:${port}`
  }
  router.post('/', async(req, res) => {
    try {
      const {mode, address, code, connectAddress} = req.body || {}
      let description: string
      if (mode === 'usb') {
        const devices = await adb(['devices', '-l'])
        description = devices.split('\n').filter((line) => line &&
          !line.startsWith('List of devices') && !/^\d+\.\d+\.\d+\.\d+:/.test(line) &&
          !line.includes('_adb-tls-connect._tcp')).join('\n')
        if (!description) {
          throw new Error('未发现 USB 设备，请连接服务器 USB、开启 USB 调试并在手机上允许授权。')
        }
        if (!description.split('\n').some((line) => /^\S+\s+device\b/.test(line))) {
          throw new Error('USB 设备尚未就绪，请在手机上允许 USB 调试授权并检查连接。\n' + description)
        }
      }
      else if (mode === 'ip') {
        description = await adb(['connect', endpoint(address, 5555)])
      }
      else if (mode === 'pair') {
        if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
          throw new Error('请输入手机显示的六位配对码。')
        }
        // Validate both addresses before pairing to avoid partial invalid requests.
        const target = endpoint(address)
        const connect = connectAddress ? endpoint(connectAddress) : undefined
        description = await adb(['pair', target, code])
        if (connect) {
          description += '\n' + await adb(['connect', connect])
        }
        else {
          description += '\n配对成功，等待 ADB 自动连接；若设备未出现，请使用无线调试首页的 IP 和连接端口直连。'
        }
      }
      else {
        throw new Error('不支持的连接方式。')
      }
      res.json({description})
    }
    catch (error) {
      res.status(400).json({description: (error as Error).message})
    }
  })
  router.post('/qr', async(req, res) => {
    for (const [id, session] of sessions) {
      if (session.expires < Date.now()) {
        sessions.delete(id)
      }
    }
    const owner = req.user?.email
    if (!owner) {
      res.status(401).json({description: '请先登录。'})
      return
    }
    for (const [id, session] of sessions) {
      if (session.owner === owner) {
        sessions.delete(id)
      }
    }
    const id = 'studio-' + randomBytes(12).toString('hex')
    const password = randomBytes(16).toString('hex')
    sessions.set(id, {owner, password, expires: Date.now() + 120000})
    res.json({id, image: await QRCode.toDataURL(`WIFI:T:ADB;S:${id};P:${password};;`)})
  })
  router.post('/qr/:id', async(req, res) => {
    const id = String(req.params.id)
    const session = sessions.get(id)
    if (!session || session.owner !== req.user!.email || session.expires < Date.now()) {
      res.status(400).json({description: '二维码已过期，请重新生成。'})
      return
    }
    try {
      const services = await adb(['mdns', 'services'])
      const service = services.split('\n').map((line) => line.trim().split(/\s+/))
        .find((parts) => (parts[0] === id || parts[0] === `${id}._adb-tls-pairing._tcp`) &&
          parts[1]?.includes('_adb-tls-pairing._tcp'))
      if (!service?.[2]) {
        res.json({pending: true})
        return
      }
      const description = await adb(['pair', endpoint(service[2]), session.password])
      sessions.delete(id)
      res.json({pending: false, description: description + '\n等待 ADB 自动连接；若未出现，请使用 IP 直连。'})
    }
    catch (error) {
      res.status(400).json({description: (error as Error).message})
    }
  })
  return router
}
