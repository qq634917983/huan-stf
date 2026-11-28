import {MantineProvider} from '@mantine/core'
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import {api} from '@/core/api'
import AccountsSettings from './AccountsSettings'

vi.mock('@/core/api', () => ({api: {get: vi.fn(), post: vi.fn(), put: vi.fn()}}))
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  vi.stubGlobal('matchMedia', vi.fn(() => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn()
  })))
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})
function show(canCreate: boolean) {
  vi.mocked(api.get).mockResolvedValue({canCreate, accounts: [
    {username: 'alice', privilege: 'user', own: true, name: 'alice'}
  ]})
  render(<MantineProvider env='test'><AccountsSettings /></MantineProvider>)
}

it('lets an administrator create an account with matching passwords', async() => {
  show(true)
  vi.mocked(api.post).mockResolvedValue({username: 'bob'})
  fireEvent.click(await screen.findByRole('button', {name: '创建账号'}))
  fireEvent.change(screen.getByLabelText(/^用户名/), {target: {value: 'bob'}})
  fireEvent.change(screen.getByLabelText(/^密码/), {target: {value: 'new-password'}})
  fireEvent.change(screen.getByLabelText(/^确认密码/), {target: {value: 'new-password'}})
  fireEvent.click(screen.getByRole('button', {name: '保存'}))
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/app/api/v1/accounts', {
    username: 'bob', password: 'new-password', currentPassword: ''
  }))
  expect(await screen.findByText('账号已创建，可以使用用户名和密码登录。')).toBeTruthy()
})

it('offers self-service editing and validates password confirmation', async() => {
  show(false)
  vi.mocked(api.put).mockResolvedValue({username: 'alice2'})
  fireEvent.click(await screen.findByRole('button', {name: '修改账号'}))
  expect(screen.queryByRole('button', {name: '创建账号'})).toBeNull()
  fireEvent.change(screen.getByLabelText(/^用户名/), {target: {value: 'alice2'}})
  fireEvent.change(screen.getByLabelText(/^当前密码/), {target: {value: 'old-password'}})
  fireEvent.change(screen.getByLabelText(/^新密码/), {target: {value: 'new-password'}})
  fireEvent.change(screen.getByLabelText(/^确认密码/), {target: {value: 'different'}})
  fireEvent.click(screen.getByRole('button', {name: '保存'}))
  expect(await screen.findByText('两次输入的密码不一致。')).toBeTruthy()
  expect(api.put).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText(/^确认密码/), {target: {value: 'new-password'}})
  fireEvent.click(screen.getByRole('button', {name: '保存'}))
  await waitFor(() => expect(api.put).toHaveBeenCalledWith('/app/api/v1/accounts/alice', {
    username: 'alice2', password: 'new-password', currentPassword: 'old-password'
  }))
})
