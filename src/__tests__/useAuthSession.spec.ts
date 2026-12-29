import { beforeEach, describe, expect, it, vi } from 'vitest'

const verifyToken = vi.fn()

vi.mock('../api/index', () => ({
  verifyToken,
}))

describe('useAuthSession', () => {
  beforeEach(() => {
    vi.resetModules()
    verifyToken.mockReset()
  })

  it('marks the session as root when verify-token returns the root role', async () => {
    verifyToken.mockResolvedValue({
      data: {
        data: {
          id: 1,
          username: 'root',
          roles: ['root', 'admin'],
        },
      },
    })

    const { useAuthSession } = await import('../composables/useAuthSession')
    const session = useAuthSession()

    await session.fetchSession(true)

    expect(session.user.value).toEqual({
      id: 1,
      username: 'root',
      roles: ['root', 'admin'],
    })
    expect(session.isRootUser.value).toBe(true)
    expect(session.isManagerUser.value).toBe(false)
    expect(session.hasManagerAccess.value).toBe(true)
  })

  it('marks the session as manager-capable when verify-token returns the manager role', async () => {
    verifyToken.mockResolvedValue({
      data: {
        data: {
          id: 8,
          username: 'manager',
          roles: ['manager'],
        },
      },
    })

    const { useAuthSession } = await import('../composables/useAuthSession')
    const session = useAuthSession()

    await session.fetchSession(true)

    expect(session.user.value).toEqual({
      id: 8,
      username: 'manager',
      roles: ['manager'],
    })
    expect(session.isRootUser.value).toBe(false)
    expect(session.isManagerUser.value).toBe(true)
    expect(session.hasManagerAccess.value).toBe(true)
  })

  it('ignores a late response from a superseded verification, even if that response granted root', async () => {
    const { useAuthSession } = await import('../composables/useAuthSession')
    const session = useAuthSession()
    let finish!: (body: unknown) => void
    verifyToken.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    verifyToken.mockResolvedValueOnce({ data: { id: 2, username: 'latest', roles: ['user'] } })
    const old = session.fetchSession()
    await session.fetchSession(true)
    finish({ data: { id: 1, username: 'obsolete', roles: ['root'] } })
    await old
    expect(session.user.value?.username).toBe('latest')
    expect(session.user.value?.roles).toEqual(['user'])
    expect(session.loading.value).toBe(false)
  })

  it('shares the newest request and keeps the session cleared after teardown', async () => {
    const { useAuthSession } = await import('../composables/useAuthSession')
    const session = useAuthSession()
    let fail!: (reason: Error) => void
    let finish!: (body: unknown) => void
    verifyToken.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject
      }),
    )
    verifyToken.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const old = session.fetchSession()
    const latest = session.fetchSession(true)
    fail(new Error('expired request'))
    await old
    expect(session.loading.value).toBe(true)
    const shared = session.fetchSession()
    expect(verifyToken).toHaveBeenCalledTimes(2)
    session.resetSession()
    finish({ data: { id: 2, username: 'obsolete', roles: ['root'] } })
    await Promise.all([shared, latest])
    expect(session.loaded.value).toBe(false)
    expect(session.loading.value).toBe(false)
    expect(session.failed.value).toBe(false)
    expect(session.user.value).toBeNull()
  })

  it.each([
    { code: 1, data: { id: 2, roles: ['root'] } },
    { code: 0, data: { roles: ['root'] } },
    { code: 0, data: { id: -1, roles: ['root'] } },
  ])('keeps invalid verification responses out of the session', async (body) => {
    const { useAuthSession } = await import('../composables/useAuthSession')
    const session = useAuthSession()
    verifyToken.mockResolvedValueOnce({ data: body })
    await expect(session.fetchSession()).rejects.toThrow()
    expect(session.user.value).toBeNull()
    expect(session.loaded.value).toBe(false)
    expect(session.failed.value).toBe(true)
  })
})
