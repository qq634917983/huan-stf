import {randomUUID} from 'node:crypto'
import express from 'express'

export function projectControl(
  supported: boolean,
  restart: () => void,
  instanceId: string = randomUUID()
) {
  // eslint-disable-next-line new-cap
  const router = express.Router()
  let restarting = false
  router.get('/status', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({instanceId, restarting, supported})
  })
  router.post('/restart', (req, res) => {
    if ((req.user as {privilege?: string} | undefined)?.privilege !== 'admin') {
      res.status(403).json({description: '只有管理员可以重新启动项目。'})
      return
    }
    if (!supported) {
      res.status(409).json({description: '当前部署不支持网页重启，需要通过 stf local 启动 Android 项目。'})
      return
    }
    if (restarting) {
      res.status(409).json({description: '项目正在重新启动，请稍候。'})
      return
    }
    restarting = true
    // Send the response completely before the parent stops the web process.
    res.once('finish', restart)
    res.status(202).json({instanceId})
  })
  return router
}
