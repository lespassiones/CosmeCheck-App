import { deleteBrevoContact } from '../brevo'

/** Brevo est simulé : aucun contact réel n'est touché par ces tests. */
const vraiFetch = global.fetch
const appels: { url: string; method?: string }[] = []

function brevoRepond(...reponses: (number | Error)[]) {
  appels.length = 0
  global.fetch = (async (url: string, init?: RequestInit) => {
    appels.push({ url: String(url), method: init?.method })
    const r = reponses[Math.min(appels.length, reponses.length) - 1]
    if (r instanceof Error) throw r
    return { ok: r >= 200 && r < 300, status: r }
  }) as unknown as typeof fetch
}

afterAll(() => {
  global.fetch = vraiFetch
})

describe('delete-account : contact Brevo', () => {
  it("supprime le contact de l'adresse donnée, encodée, et lui seul", async () => {
    brevoRepond(204)
    expect(await deleteBrevoContact('lea+test@mail.fr', 'cle')).toEqual({ ok: true })
    expect(appels).toEqual([
      {
        url: 'https://api.brevo.com/v3/contacts/lea%2Btest%40mail.fr?identifierType=email_id',
        method: 'DELETE',
      },
    ])
  })

  it('un contact déjà absent (404) compte comme effacé', async () => {
    brevoRepond(404)
    expect(await deleteBrevoContact('lea@mail.fr', 'cle')).toEqual({ ok: true })
    expect(appels).toHaveLength(1)
  })

  it('réessaie une fois après une panne passagère', async () => {
    brevoRepond(503, 204)
    expect(await deleteBrevoContact('lea@mail.fr', 'cle')).toEqual({ ok: true })
    expect(appels).toHaveLength(2)
  })

  it('Brevo en panne : rend un échec, ne jette jamais', async () => {
    brevoRepond(new TypeError('fetch failed'))
    expect(await deleteBrevoContact('lea@mail.fr', 'cle')).toEqual({ ok: false, reason: 'TypeError' })
    brevoRepond(500)
    expect(await deleteBrevoContact('lea@mail.fr', 'cle')).toEqual({ ok: false, reason: 'HTTP 500' })
  })

  it('un refus net (401) ne se réessaie pas', async () => {
    brevoRepond(401)
    expect(await deleteBrevoContact('lea@mail.fr', 'cle')).toEqual({ ok: false, reason: 'HTTP 401' })
    expect(appels).toHaveLength(1)
  })

  it("sans e-mail ou sans clé, n'appelle pas Brevo", async () => {
    brevoRepond(204)
    expect(await deleteBrevoContact(undefined, 'cle')).toEqual({ ok: true })
    expect(await deleteBrevoContact('  ', 'cle')).toEqual({ ok: true })
    expect((await deleteBrevoContact('lea@mail.fr', undefined)).ok).toBe(false)
    expect(appels).toHaveLength(0)
  })
})
