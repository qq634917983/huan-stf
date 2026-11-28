import {useEffect, useRef, useState} from 'react'
import {ActionIcon, Tooltip} from '@mantine/core'
import {notifications} from '@mantine/notifications'
import {IconRefresh} from '@tabler/icons-react'
import {api, csrfHeaders} from '@/core/api'
import {isAdmin} from '@/core/app-state'

const base = '/app/api/v1/project'

export function RestartProjectButton() {
  const admin = isAdmin()
  const [busy, setBusy] = useState(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  async function restart() {
    if (busy) {
      return
    }
    setBusy(true)
    try {
      const previous = await api.post<{instanceId: string}>(`${base}/restart`)
      const deadline = Date.now() + 90000
      while (mounted.current && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 1500))
        try {
          const response = await fetch(`${base}/status`, {
            credentials: 'same-origin', cache: 'no-store', headers: csrfHeaders()
            , signal: AbortSignal.timeout(3000), redirect: 'error'
          })
          if (response.ok) {
            const status = await response.json() as {instanceId: string}
            if (mounted.current && status.instanceId !== previous.instanceId) {
              window.location.reload()
              return
            }
          }
        }
        catch {
          // Connections may be refused while services are restarting.
        }
      }
      throw new Error('等待项目重新启动超时，请检查服务器日志并刷新页面。')
    }
    catch (error) {
      if (mounted.current) {
        notifications.show({color: 'red', title: '重新启动项目失败', message: (error as Error).message})
        setBusy(false)
      }
    }
  }

  return (
    <Tooltip label={admin ? '重新启动项目' : '仅管理员可重新启动项目'}>
      <ActionIcon variant='subtle' color='gray' size='lg' aria-label='重新启动项目'
        className='stf-restart-project' disabled={!admin} loading={busy} onClick={restart}>
        <IconRefresh size={18} />
      </ActionIcon>
    </Tooltip>
  )
}
