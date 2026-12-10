import {execFile} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {readFile, stat} from 'node:fs/promises'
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
  const discoveryFile = process.env.STF_ADB_MDNS_FILE
  async function mdnsServices() {
    let services: string
    if (discoveryFile) {
      try {
        const info = await stat(discoveryFile)
        if (Date.now() - info.mtimeMs < 10000) {
          services = await readFile(discoveryFile, 'utf8')
          return parseServices(services)
        }
      }
      catch {
        // The host discovery cache may be unavailable during startup.
      }
    }
    services = await adb(['mdns', 'services'])
    return parseServices(services)
  }

  function parseServices(services: string) {
    return services.split('\n').flatMap((line) => {
      const [name, type, address] = line.trim().split(/\s+/)
      if (!name || !address || (type !== '_adb-tls-pairing._tcp' && type !== '_adb-tls-connect._tcp')) {
        return []
      }
      try {
        return [{name: name.replace(`.${type}`, ''), type, address: endpoint(address)}]
      }
      catch {
        return []
      }
    })
  }

  async function pairAndConnect(target: string, password: string, connect?: string, name?: string) {
    let description: string
    try {
      description = await adb(['pair', target, password])
    }
    catch (error) {
      const message = (error as Error).message
      if (/protocol fault|failed to start pairing|connection refused|no route to host|timed out/i.test(message)) {
        throw new Error('连接配对端口失败。请保持手机配对弹窗打开，核对弹窗里的 IP、临时端口和六位码后再试。')
      }
      throw error
    }
    try {
      if (!connect) {
        const ip = target.split(':')[0]
        const candidates = (await mdnsServices()).filter((service) =>
          service.type === '_adb-tls-connect._tcp' && service.address.startsWith(ip + ':'))
        const match = candidates.find((service) => service.name === name)
        const addresses = [...new Set(candidates.map((service) => service.address))]
        connect = match?.address || (addresses.length === 1 ? addresses[0] : undefined)
      }
      if (connect) {
        const result = await adb(['connect', connect])
        return description + '\n' + result +
          '\n无线 ADB 已连接。请等待 STF 初始化后，在设备列表中点击「使用」。'
      }
    }
    catch (error) {
      return description + '\n配对已完成，连接失败：' + (error as Error).message +
        '\n请使用无线调试首页的 IP 和连接端口直连。'
    }
    return description + '\n配对已完成。若设备未上线，请使用无线调试首页的 IP 和连接端口直连。'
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
        description = await pairAndConnect(target, code, connect)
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
  router.post('/disconnect', async(req, res) => {
    if ((req.user as {privilege?: string} | undefined)?.privilege !== 'admin') {
      res.status(403).json({description: '只有管理员可以删除设备。'})
      return
    }
    try {
      const address = endpoint(req.body?.address)
      const devices = await adb(['devices'])
      if (devices.split('\n').some(line => line.split(/\s+/)[0] === address)) {
        await adb(['disconnect', address])
      }
      res.json({success: true})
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
      const service = (await mdnsServices()).find((entry) =>
        entry.name === id && entry.type === '_adb-tls-pairing._tcp')
      if (!service) {
        res.json({pending: true})
        return
      }
      const description = await pairAndConnect(service.address, session.password, undefined, service.name)
      sessions.delete(id)
      res.json({pending: false, description})
    }
    catch (error) {
      res.status(400).json({description: (error as Error).message})
    }
  })
  return router
}
