import {MantineProvider} from '@mantine/core'
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import {api, ApiError} from '@/core/api'
import {SignInForm} from './SignInForm'

vi.mock('@/core/contact', () => ({useContactEmail: () => undefined}))
beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn()
  })))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('submits a username and password instead of name and email', async() => {
  const post = vi.spyOn(api, 'post').mockRejectedValue(
    new ApiError(401, 'Unauthorized', {error: 'InvalidCredentialsError'}))
  const {container} = render(<MantineProvider env='test'><SignInForm mode='mock' /></MantineProvider>)
  expect(container.querySelector('input[type="email"]')).toBeNull()
  fireEvent.change(container.querySelector('input[name="username"]')!, {target: {value: 'alice'}})
  fireEvent.change(container.querySelector('input[name="password"]')!, {target: {value: 'secret-123'}})
  fireEvent.submit(container.querySelector('form')!)
  await waitFor(() => expect(post).toHaveBeenCalledWith('/auth/api/v1/mock', {
    username: 'alice', password: 'secret-123'
  }))
  expect(await screen.findByText('Incorrect login details')).toBeTruthy()
})
