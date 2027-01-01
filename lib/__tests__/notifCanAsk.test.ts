/**
 * « Je te préviens lundi ? » : peut-on encore lui poser la question du téléphone ?
 * (`canAskPermission`, lib/notifications/scheduler.ts)
 *
 * POURQUOI : depuis Android 13, `expo-notifications` répond « denied » tant que rien
 * n'est accordé, même si on n'a jamais demandé. En s'arrêtant à ce mot, la question du
 * bilan ne s'ouvrait jamais. Les réponses ci-dessous sont celles de la bibliothèque.
 */
const mockAnswer = jest.fn()

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: {} }))
jest.mock('@/lib/notifications/native', () => ({
  getNotificationsModule: () => ({ getPermissionsAsync: mockAnswer }),
}))

import { canAskPermission, getPermissionStatus } from '@/lib/notifications/scheduler'

const phone = (status: string, granted: boolean, canAskAgain: boolean): void => {
  mockAnswer.mockResolvedValue({ status, granted, canAskAgain, expires: 'never' })
}

describe('canAskPermission', () => {
  it('Android 13 et plus, jamais demandé : « denied », mais la question est possible', async () => {
    phone('denied', false, true)
    expect(await getPermissionStatus()).toBe('denied')
    expect(await canAskPermission()).toBe(true)
  })

  it('iPhone, jamais demandé : la question est possible', async () => {
    phone('undetermined', false, true)
    expect(await canAskPermission()).toBe(true)
  })

  it('refusé pour de bon : on ne repose pas une question que le téléphone ne montrera pas', async () => {
    phone('denied', false, false)
    expect(await canAskPermission()).toBe(false)
  })

  it('déjà accordé : rien à demander', async () => {
    phone('granted', true, true)
    expect(await canAskPermission()).toBe(false)
  })

  it('le module répond mal : on ne demande pas', async () => {
    mockAnswer.mockRejectedValue(new Error('absent'))
    expect(await canAskPermission()).toBe(false)
  })
})
