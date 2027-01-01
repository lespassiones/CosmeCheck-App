/**
 * Etat des pistes Google Play, en LECTURE SEULE.
 *
 * Affiche pour com.cosmecheck.app : les abonnements, l'etat reel des versions (en
 * examen, publiee), les quatre pistes avec leur version diffusee, les binaires
 * deposes, et l'etat de la fiche (langues, longueurs de description, visuels).
 *
 * Ne modifie rien. L'API Play impose d'ouvrir une "edition" pour lire les pistes :
 * elle est supprimee dans un `finally`, y compris en cas d'erreur. Deux editions
 * ouvertes en meme temps se marchent dessus et Google refuse la seconde validation,
 * d'ou la fermeture systematique.
 *
 * Usage :  node scripts/play-etat.mjs
 * Requiert : la cle du compte de service (secret, gitignore). Elle est cherchee,
 * dans l'ordre, dans secrets/ (emplacement depuis le 07/09/2026, comme
 * scripts/asc-etat.mjs) puis a la racine (ancien emplacement).
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const PKG = 'com.cosmecheck.app'
const CANDIDATS = [
  'c:/Projet/CosmeCheck-App/secrets/play-service-account.json',
  path.resolve(process.cwd(), 'secrets/play-service-account.json'),
  // Ancien emplacement, garde pour ne pas casser un poste pas encore aligne.
  path.resolve(process.cwd(), 'play-service-account.json'),
]
const KEY_PATH = CANDIDATS.find((p) => fs.existsSync(p))

if (!KEY_PATH) {
  console.error(`Cle absente. Cherchee ici :\n  ${CANDIDATS.join('\n  ')}`)
  process.exit(1)
}
const key = JSON.parse(fs.readFileSync(KEY_PATH, 'utf8'))

const b64url = (buf) =>
  Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Jeton OAuth : une assertion JWT signee localement, aucune dependance ajoutee. */
async function accessToken() {
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claim = b64url(
    JSON.stringify({
      iss: key.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  )
  const signer = crypto.createSign('RSA-SHA256')
  signer.update(`${header}.${claim}`)
  const assertion = `${header}.${claim}.${b64url(signer.sign(key.private_key))}`

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  })
  const json = await res.json()
  if (!json.access_token) throw new Error(`jeton refuse : ${JSON.stringify(json)}`)
  return json.access_token
}

const token = await accessToken()
const H = { authorization: `Bearer ${token}` }
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}`

async function get(url) {
  const res = await fetch(url, { headers: H })
  const text = await res.text()
  try {
    return { status: res.status, body: JSON.parse(text) }
  } catch {
    return { status: res.status, body: text }
  }
}

// ── Abonnements (pas besoin d'edition) ────────────────────────────────────────
const subs = await get(`${API}/subscriptions?pageSize=50`)
console.log('\nABONNEMENTS')
for (const s of subs.body?.subscriptions ?? []) {
  const plans = (s.basePlans ?? []).map((b) => `${b.basePlanId}:${b.state}`).join(', ')
  console.log(`  ${s.productId.padEnd(20)} ${plans}`)
}
if (!subs.body?.subscriptions) console.log(' ', JSON.stringify(subs.body))

// ── Etat reel : « completed » sur une piste veut dire envoye, pas publie ───────
// Google limite cette lecture sans dire a combien (refusee le 01/01/2027 apres un releve toutes les quelques minutes) :
// ne pas boucler dessus. La page publique, elle, dit toujours ce que les gens recoivent.
const VIE = { IN_REVIEW: 'en examen', PUBLISHED: 'publiee' }
console.log('\nETAT REEL')
const page = await fetch('https://play.google.com/store/apps/details?id=com.cosmecheck.app&hl=fr&gl=FR').then((r) => r.text()).catch(() => '')
console.log(`  page du Play Store (ce que le public recoit)  ${page.match(/\[\[\["(\d+\.\d+\.\d+)"\]\]/)?.[1] ?? 'illisible'}`)
for (const piste of ['production', 'internal']) {
  const { status, body } = await get(`${API}/tracks/${piste}/releases`)
  if (status !== 200) console.log(`  ${piste.padEnd(12)} lecture refusee par Google : ${body?.error?.message ?? status}`)
  for (const r of body?.releases ?? []) {
    const vie = r.releaseLifecycleState.replace('RELEASE_LIFECYCLE_STATE_', '')
    const codes = (r.activeArtifacts ?? []).map((a) => a.versionCode).join(', ')
    console.log(`  ${piste.padEnd(12)} ${r.releaseName} (${codes})  ${VIE[vie] ?? vie}`)
  }
}

// ── Pistes, binaires, fiche (edition temporaire) ──────────────────────────────
const created = await fetch(`${API}/edits`, { method: 'POST', headers: H })
const edit = await created.json()
if (!edit.id) {
  console.error('\nOuverture d edition refusee :', JSON.stringify(edit))
  process.exit(1)
}

try {
  const tracks = await get(`${API}/edits/${edit.id}/tracks`)
  console.log('\nPISTES')
  for (const t of tracks.body?.tracks ?? []) {
    const rel = t.releases?.[0]
    console.log(
      `  ${t.track.padEnd(12)} ${rel ? `${rel.name} [${rel.status}]` : '(vide)'}`,
    )
  }

  const bundles = await get(`${API}/edits/${edit.id}/bundles`)
  const codes = (bundles.body?.bundles ?? []).map((b) => b.versionCode)
  console.log(`\nBINAIRES  ${codes.length} deposes, du ${codes[0]} au ${codes.at(-1)}`)

  const listings = await get(`${API}/edits/${edit.id}/listings`)
  console.log('\nFICHE')
  for (const l of listings.body?.listings ?? []) {
    console.log(
      `  ${l.language}  "${l.title}"  courte ${(l.shortDescription || '').length} car.  longue ${(l.fullDescription || '').length} car.`,
    )
    for (const kind of [
      'phoneScreenshots',
      'sevenInchScreenshots',
      'tenInchScreenshots',
      'featureGraphic',
      'icon',
    ]) {
      const im = await get(`${API}/edits/${edit.id}/listings/${l.language}/${kind}`)
      if (im.status === 200) console.log(`    ${kind.padEnd(22)} ${(im.body?.images ?? []).length}`)
    }
  }

  const details = await get(`${API}/edits/${edit.id}/details`)
  console.log('\nCONTACTS', JSON.stringify(details.body))
} finally {
  await fetch(`${API}/edits/${edit.id}`, { method: 'DELETE', headers: H })
  console.log('\n(edition temporaire supprimee)')
}
