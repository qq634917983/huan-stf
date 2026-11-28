import {useState, type FormEvent} from 'react'
import {
  Alert
  , Anchor
  , Box
  , Button
  , Center
  , Group
  , Paper
  , PasswordInput
  , Stack
  , Text
  , TextInput
  , Title
  , Tooltip
} from '@mantine/core'
import {IconAlertCircle, IconLock, IconUser} from '@tabler/icons-react'
import {api, ApiError} from '@/core/api'
import {useContactEmail} from '@/core/contact'
import {useTranslation} from '@/core/i18n'
import {StfLogo} from '@/ui/StfLogo'
import classes from './SignInForm.module.css'

type Mode = 'mock' | 'ldap'

type SignInError = 'invalid' | 'incorrect' | 'server' | null

export function SignInForm({mode}: {mode: Mode}) {
  const {t} = useTranslation()
  const [username, setUsername] = useState('')
  const [secret, setSecret] = useState('')
  const [touched, setTouched] = useState({username: false, secret: false})
  const [error, setError] = useState<SignInError>(null)
  const [submitting, setSubmitting] = useState(false)
  const contactEmail = useContactEmail()

  const usernameError = touched.username && !username ?
    t(mode === 'mock' ? '请输入用户名' : 'Please enter your LDAP username') :
    null

  let secretError: string | null = null
  if (touched.secret) {
    if (!secret) {
      secretError = t('Please enter your password')
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setTouched({username: true, secret: true})
    if (!username.trim() || !secret) {
      setError('invalid')
      return
    }
    setSubmitting(true)
    const body = {username: username.trim(), password: secret}
    try {
      const response = await api.post<{redirect: string}>(`/auth/api/v1/${mode}`, body)
      setError(null)
      window.location.replace(response.redirect)
    }
    catch (caught) {
      const code = caught instanceof ApiError ? caught.data?.error : null
      if (code === 'ValidationError') {
        setError('invalid')
      }
      else if (code === 'InvalidCredentialsError') {
        setError('incorrect')
      }
      else {
        setError('server')
      }
      setSubmitting(false)
    }
  }

  const errorText = {
    invalid: t('Check errors below')
    , incorrect: t('Incorrect login details')
    , server: t('Server error. Check log output.')
  }

  return (
    <Center className={classes.page}>
      <Paper className={classes.card} shadow='xl' p='xl' withBorder>
        <Stack align='center' gap='xs' mb='lg'>
          <StfLogo size={88} alt='DeviceFarmer' />
          <Title order={2}>{t('Smartphone Test Farm')}</Title>
          <Text c='dimmed' size='sm'>
            {mode === 'ldap' ? t('Sign in with your LDAP account') : t('Sign in to continue')}
          </Text>
        </Stack>
        <form name='signin' noValidate onSubmit={submit}>
          <Stack>
            {error && (
              <Alert color='red' variant='light' icon={<IconAlertCircle size={18} />}
                className='alert alert-danger'>
                {errorText[error]}
              </Alert>
            )}
            <TextInput
              name='username'
              label={mode === 'mock' ? t('用户名') : t('LDAP Username')}
              placeholder={mode === 'mock' ? t('用户名') : t('LDAP Username')}
              leftSection={<IconUser size={16} />}
              value={username}
              onChange={(event) => setUsername(event.currentTarget.value)}
              onBlur={() => setTouched((state) => ({...state, username: true}))}
              error={usernameError}
              autoComplete='section-login username'
              autoCapitalize='off'
              autoCorrect='off'
              spellCheck={false}
              required
              size='md'
            />
            <PasswordInput
                name='password'
                label={t('Password')}
                placeholder={t('Password')}
                leftSection={<IconLock size={16} />}
                value={secret}
                onChange={(event) => setSecret(event.currentTarget.value)}
                onBlur={() => setTouched((state) => ({...state, secret: true}))}
                error={secretError}
                autoComplete='section-login current-password'
                required
                size='md'
              />
            <Button type='submit' size='md' variant='filled' fullWidth loading={submitting}>
              {t('Log In')}
            </Button>
          </Stack>
        </form>
        <Box mt='lg'>
          <Group justify='center'>
            {contactEmail ?
              <Tooltip label={t('Write a mail to the support team')}>
                <Anchor href={`mailto:${contactEmail}`} size='sm' c='dimmed'>
                  {t('Contact Support')}
                </Anchor>
              </Tooltip> :
              <Text size='sm' c='dimmed'>{t('Contact Support')}</Text>}
          </Group>
        </Box>
      </Paper>
    </Center>
  )
}
