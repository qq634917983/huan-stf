import {useEffect, useState, type FormEvent} from 'react'
import {Alert, Badge, Button, Group, Loader, Modal, Paper, PasswordInput,
  Stack, Table, Text, TextInput, Title} from '@mantine/core'
import {IconPlus} from '@tabler/icons-react'
import {api} from '@/core/api'

interface Account {
  username: string
  name: string
  privilege: string
  own: boolean
}
interface AccountList {accounts: Account[], canCreate: boolean}
const base = '/app/api/v1/accounts'

export default function AccountsSettings() {
  const [data, setData] = useState<AccountList | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [opened, setOpened] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    api.get<AccountList>(base).then((result) => {
      if (active) {
        setData(result)
      }
    }).catch((cause: Error) => {
      if (active) {
        setError(cause.message)
      }
    })
    return () => {
 active = false
}
  }, [])

  function open(account: Account | null) {
    setEditing(account)
    setUsername(account?.username || '')
    setPassword('')
    setConfirmation('')
    setCurrentPassword('')
    setFormError('')
    setSuccess('')
    setOpened(true)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    setFormError('')
    if (password !== confirmation) {
      setFormError('两次输入的密码不一致。')
      return
    }
    if ((!editing || password) && (password.length < 8 || password.length > 256)) {
      setFormError('密码长度必须为 8–256 个字符。')
      return
    }
    setBusy(true)
    try {
      const body = {username: username.trim(), password, currentPassword}
      if (editing) {
        await api.put(`${base}/${encodeURIComponent(editing.username)}`, body)
      }
      else {
        await api.post(base, body)
      }
      setOpened(false)
      setPassword('')
      setConfirmation('')
      setCurrentPassword('')
      setSuccess(editing ? '账号已更新，下次登录请使用新的登录信息。' : '账号已创建，可以使用用户名和密码登录。')
      try {
        setData(await api.get<AccountList>(base))
        setError('')
      }
      catch (cause) {
        setError((cause as Error).message)
      }
    }
    catch (cause) {
      setFormError((cause as Error).message)
    }
    finally {
      setBusy(false)
    }
  }

  return (
    <Stack>
      <Group justify='space-between'>
        <div>
          <Title order={3}>账号管理</Title>
          <Text size='sm' c='dimmed'>修改登录用户名和密码，原有设备权限保持不变。</Text>
        </div>
        {data?.canCreate && <Button leftSection={<IconPlus size={16} />}
          onClick={() => open(null)}>创建账号</Button>}
      </Group>
      {error && <Alert color='red' role='alert'>{error}</Alert>}
      {success && <Alert color='green' role='status'>{success}</Alert>}
      {!data && !error && <Loader />}
      {data && <Paper withBorder p='md'>
        <Table.ScrollContainer minWidth={480}>
          <Table>
            <Table.Thead>
              <Table.Tr><Table.Th>用户名</Table.Th><Table.Th>权限</Table.Th><Table.Th>操作</Table.Th></Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.accounts.map((account) => <Table.Tr key={account.username}>
                <Table.Td>{account.username} {account.own && <Badge size='xs'>当前账号</Badge>}</Table.Td>
                <Table.Td>{account.privilege === 'admin' ? '管理员' : '普通用户'}</Table.Td>
                <Table.Td><Button variant='light' size='xs' onClick={() => open(account)}>修改账号</Button></Table.Td>
              </Table.Tr>)}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        {!data.accounts.length && <Text c='dimmed' py='md'>当前用户没有本地登录账号。请联系管理员配置。</Text>}
      </Paper>}
      <Modal opened={opened} onClose={() => {
 if (!busy) {
 setOpened(false)
}
}}
        title={editing ? '修改账号' : '创建账号'} centered>
        <form onSubmit={save}>
          <Stack>
            <TextInput label='用户名' required maxLength={64} autoComplete='off'
              value={username} onChange={(event) => setUsername(event.currentTarget.value)} />
            {editing?.own && <PasswordInput label='当前密码' required autoComplete='current-password'
              value={currentPassword} onChange={(event) => setCurrentPassword(event.currentTarget.value)} />}
            <PasswordInput label={editing ? '新密码（留空则不修改）' : '密码'} required={!editing}
              description='8–256 个字符' autoComplete='new-password' maxLength={256}
              value={password} onChange={(event) => setPassword(event.currentTarget.value)} />
            <PasswordInput label='确认密码' required={!editing || !!password} autoComplete='new-password'
              value={confirmation} onChange={(event) => setConfirmation(event.currentTarget.value)} />
            {!editing && <Text size='sm' c='dimmed'>新建账号默认为普通用户。</Text>}
            {formError && <Alert color='red' role='alert'>{formError}</Alert>}
            <Button type='submit' loading={busy}>保存</Button>
          </Stack>
        </form>
      </Modal>
    </Stack>
  )
}
