import {useEffect, useRef, useState} from 'react'
import {Alert, Button, Image, Modal, SegmentedControl, Stack, Text, TextInput} from '@mantine/core'
import {api} from '@/core/api'

const base = '/app/api/v1/device-connections'
type Result = {description?: string, pending?: boolean}

export function AddDeviceModal({opened, onClose, device}: {
  opened: boolean
  onClose: () => void
  device?: {serial: string, enhancedName: string}
}) {
  const networkAddress = device?.serial.match(/^\d+(?:\.\d+){3}:\d+$/)?.[0] || ''
  const [mode, setMode] = useState(device && !networkAddress ? 'usb' : 'ip')
  const [address, setAddress] = useState(networkAddress)
  const [code, setCode] = useState('')
  const [connectAddress, setConnectAddress] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [qr, setQr] = useState<{id: string, image: string} | null>(null)
  const generation = useRef(0)

  useEffect(() => {
    generation.current++
    setMessage('')
    setError('')
    setQr(null)
    setBusy(false)
  }, [opened, mode])

  useEffect(() => {
    if (!opened || mode !== 'qr' || !qr) {
      return
    }
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const result = await api.post<Result>(`${base}/qr/${qr!.id}`)
        if (cancelled) {
          return
        }
        if (result.pending) {
          timer = setTimeout(poll, 2000)
        }
        else {
          setMessage(result.description || '配对成功')
          setQr(null)
        }
      }
      catch (cause) {
        if (!cancelled) {
          setError((cause as Error).message)
          setQr(null)
        }
      }
    }
    timer = setTimeout(poll, 1500)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [opened, mode, qr])

  async function submit() {
    const current = generation.current
    setBusy(true)
    setMessage('')
    setError('')
    try {
      if (mode === 'qr') {
        const result = await api.post<{id: string, image: string}>(`${base}/qr`)
        if (current === generation.current) {
          setQr(result)
        }
      }
      else {
        const result = await api.post<Result>(base, {mode, address, code, connectAddress})
        if (current === generation.current) {
          setMessage(result.description || '连接请求已完成')
        }
      }
    }
    catch (cause) {
      if (current === generation.current) {
        setError((cause as Error).message)
      }
    }
    finally {
      if (current === generation.current) {
        setBusy(false)
      }
    }
  }

  return (
    <Modal opened={opened} onClose={onClose} title={device ? `设置 · ${device.enhancedName}` : '添加设备'} centered size='lg'>
      <form onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}>
        <Stack gap='md'>
          <SegmentedControl value={mode} onChange={setMode} data={[
            {value: 'usb', label: 'USB'}
            , {value: 'ip', label: 'IP 直连'}
            , {value: 'pair', label: '配对码'}
            , {value: 'qr', label: '扫码连接'}
          ]} />
          <Text size='sm' c='dimmed'>设备需连接服务器 USB，或与服务器处于可互通的局域网。连接后设备会自动出现在列表中。{device && '更换 IP、端口或连接方式后，请使用列表中上线的设备。'}</Text>
          {mode === 'usb' && <Text size='sm'>将 Android 设备接入服务器 USB，开启开发者选项中的 USB 调试，并在手机上允许调试授权。点击下方按钮检测设备。</Text>}
          {(mode === 'ip' || mode === 'pair') && (
            <TextInput required label={mode === 'pair' ? '配对 IP 和端口' : '设备 IP 和连接端口'}
              placeholder={mode === 'pair' ? '192.168.1.100:37001' : '192.168.1.100:5555'}
              description={mode === 'pair' ? '无线调试 → 使用配对码配对设备中显示的地址。' : '无线调试首页显示的连接端口；省略端口时使用 5555。'}
              value={address} onChange={(event) => setAddress(event.currentTarget.value)} />
          )}
          {mode === 'pair' && <>
            <TextInput required label='六位配对码' inputMode='numeric' autoComplete='off' maxLength={6}
              value={code} onChange={(event) => setCode(event.currentTarget.value)} pattern='[0-9]{6}' />
            <TextInput label='连接 IP 和端口（可选）' placeholder='192.168.1.100:40001'
              description='配对端口与连接端口不同。填写无线调试首页的地址可在配对后立即直连。'
              value={connectAddress} onChange={(event) => setConnectAddress(event.currentTarget.value)} />
          </>}
          {mode === 'qr' && <>
            <Text size='sm'>手机打开「开发者选项 → 无线调试 → 使用二维码配对设备」，扫描下方二维码。需要 Android 11+ 和服务器 ADB 的 mDNS 支持，二维码两分钟内有效。</Text>
            {qr && <Image src={qr.image} alt='无线调试配对二维码' w={256} h={256} mx='auto' />}
          </>}
          {error && <Alert color='red' role='alert'>{error}</Alert>}
          {message && <Alert color='green' role='status' style={{whiteSpace: 'pre-wrap'}}>{message}</Alert>}
          <Button type='submit' loading={busy} disabled={!!qr}>
            {mode === 'usb' && '检测 USB 设备'}
            {mode === 'qr' && (qr ? '等待手机扫码…' : '生成配对二维码')}
            {mode === 'pair' && '配对并连接'}
            {mode === 'ip' && '连接设备'}
          </Button>
        </Stack>
      </form>
    </Modal>
  )
}
