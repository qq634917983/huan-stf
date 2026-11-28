import {MantineProvider} from '@mantine/core'
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import {api} from '@/core/api'
import {notifications} from '@mantine/notifications'
import {RestartProjectButton} from './RestartProjectButton'

vi.mock('@/core/api', () => ({api: {post: vi.fn()}, csrfHeaders: () => ({})}))
vi.mock('@mantine/notifications', () => ({notifications: {show: vi.fn()}}))
beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn()
  })))
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

it('enables restart for logged-in users without administrator gating', () => {
  render(<MantineProvider env='test'><RestartProjectButton /></MantineProvider>)
  const button = screen.getByRole('button', {name: '重新启动项目'}) as HTMLButtonElement
  expect(button.disabled).toBe(false)
})

it('requests a project restart and displays server errors', async() => {
  vi.mocked(api.post).mockRejectedValueOnce(new Error('当前部署不支持网页重启'))
  render(<MantineProvider env='test'><RestartProjectButton /></MantineProvider>)
  fireEvent.click(screen.getByRole('button', {name: '重新启动项目'}))
  expect(api.post).toHaveBeenCalledWith('/app/api/v1/project/restart')
  await waitFor(() => expect(notifications.show).toHaveBeenCalledWith({
    color: 'red', title: '重新启动项目失败', message: '当前部署不支持网页重启'
  }))
})
