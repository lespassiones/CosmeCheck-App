/**
 * Envoi d'une version aux magasins, par leurs API.
 *
 *   node scripts/publier-store.mjs play <fichier.aab>   depose l'AAB et le met en
 *                                                       production a 100 %, notes fr-FR
 *   node scripts/publier-store.mjs apple-lire           version d'app.json : etat, build,
 *                                                       fiche de verification (lecture seule)
 *   node scripts/publier-store.mjs apple-soumettre      rattache le build d'app.json, pose
 *                                                       les notes au verificateur, soumet
 *
 * Avant `apple-soumettre` : `node scripts/fiches-store.mjs --appliquer --sans-fr-ca`
 * (cree la version et ses textes). Le build iOS part par
 * `npx eas-cli build -p ios --profile production --auto-submit --non-interactive --no-wait`.
 * Textes a relire a chaque version : NOTES_PLAY et NOTES_ACHAT ci-dessous.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const EXPO = JSON.parse(fs.readFileSync(path.join(RACINE, 'app.json'), 'utf8')).expo
const VERSION = EXPO.version
const BUILD_IOS = EXPO.ios.buildNumber
const CODE_ANDROID = EXPO.android.versionCode

/** 500 caracteres au plus. */
const NOTES_PLAY = `Un diagnostic de peau plus complet, dès l'ouverture.
• De meilleures questions : ce qui t'est déjà arrivé, depuis quand, ce que tu as déjà essayé.
• Ton score de compatibilité te dit aussi ce qui est à surveiller pour toi.
• Le premier scan est offert. Pour les nouveaux comptes, la suite fonctionne avec l'abonnement Premium. Si tu as déjà un compte, rien ne change.`

/**
 * Section « IN-APP PURCHASE » des notes au verificateur, remplacee a chaque envoi
 * (le reste des notes est garde). Elle doit dire EXACTEMENT ce que verra un
 * nouveau compte : le compte de demonstration, deja Premium, voit une sortie que
 * les autres n'ont pas.
 */
const NOTES_ACHAT = `IN-APP PURCHASE
Two mutually exclusive auto-renewable subscriptions: Premium Monthly and Premium Yearly. No free trial: the subscription starts at purchase.
NEW IN 1.0.8, SUBSCRIPTION REQUIRED FOR NEW ACCOUNTS. A new user answers the onboarding questions, scans ONE product for free, is told on the last onboarding screen that the app then needs a subscription, creates an account, and reaches the offer screen. There the user can subscribe, restore purchases, read the Terms and Privacy Policy, sign out or delete the account. Accounts created before 1.0.8 keep their free access.
The demo account already exists and is Premium, so it can close the offer ("Plus tard"). To see it exactly as a new user does, create a new account at the end of the onboarding; a sandbox purchase unlocks the app.
Prices come from StoreKit. Before purchase, the screen shows each plan title, length, price (the yearly plan also shows its price per day and the amount billed per year), Restore Purchases, the Terms of Use (https://cosme-check.com/cgu) and Privacy Policy (https://cosme-check.com/privacy).
`

const b64url = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

// ── Google Play ──────────────────────────────────────────────────────────────
async function play(aab) {
  if ([...NOTES_PLAY].length > 500) throw new Error(`notes Play : ${[...NOTES_PLAY].length} / 500`)
  const key = JSON.parse(fs.readFileSync(path.join(RACINE, 'secrets/play-service-account.json'), 'utf8'))
  const now = Math.floor(Date.now() / 1000)
  const h = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const c = b64url(JSON.stringify({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }))
  const s = crypto.createSign('RSA-SHA256')
  s.update(`${h}.${c}`)
  const tok = await (await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${h}.${c}.${b64url(s.sign(key.private_key))}` }),
  })).json()
  if (!tok.access_token) throw new Error(`jeton Play refuse : ${JSON.stringify(tok)}`)
  const auth = { authorization: `Bearer ${tok.access_token}` }
  const PKG = EXPO.android.package
  const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}`
  const appel = async (methode, url, corps) => {
    const r = await fetch(url, { method: methode, headers: { ...auth, 'content-type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`Play ${methode} ${url} -> ${r.status} ${JSON.stringify(j.error ?? j)}`)
    return j
  }
  const edit = await appel('POST', `${API}/edits`)
  let valide = false
  try {
    const octets = fs.readFileSync(aab)
    console.log(`envoi de ${path.basename(aab)} (${(octets.length / 1e6).toFixed(1)} Mo)`)
    const r = await fetch(`https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PKG}/edits/${edit.id}/bundles?uploadType=media`, {
      method: 'POST', headers: { ...auth, 'content-type': 'application/octet-stream' }, body: octets,
    })
    const depot = await r.json()
    if (!r.ok) throw new Error(`depot refuse : ${r.status} ${JSON.stringify(depot.error ?? depot)}`)
    console.log('depose, versionCode', depot.versionCode)
    if (depot.versionCode !== CODE_ANDROID) throw new Error(`versionCode ${depot.versionCode}, attendu ${CODE_ANDROID}`)
    await appel('PUT', `${API}/edits/${edit.id}/tracks/production`, {
      track: 'production',
      releases: [{ name: VERSION, versionCodes: [String(depot.versionCode)], status: 'completed', releaseNotes: [{ language: 'fr-FR', text: NOTES_PLAY }] }],
    })
    await appel('POST', `${API}/edits/${edit.id}:commit`)
    valide = true
    console.log(`OK : ${VERSION} (${depot.versionCode}) envoyee en production`)
  } finally {
    if (!valide) await fetch(`${API}/edits/${edit.id}`, { method: 'DELETE', headers: auth }).catch(() => {})
  }
}

// ── App Store Connect ────────────────────────────────────────────────────────
const ASC_APP = '6803527040'
function jetonApple() {
  const cle = fs.readFileSync(path.join(RACINE, 'secrets/AuthKey_V8UJ847B48.p8'), 'utf8')
  const now = Math.floor(Date.now() / 1000)
  const h = b64url(JSON.stringify({ alg: 'ES256', kid: 'V8UJ847B48', typ: 'JWT' }))
  const p = b64url(JSON.stringify({ iss: '7ff0f8c5-16e0-4ba8-8dad-76b2a629c4e3', iat: now, exp: now + 900, aud: 'appstoreconnect-v1' }))
  return `${h}.${p}.${b64url(crypto.sign('sha256', Buffer.from(`${h}.${p}`), { key: cle, dsaEncoding: 'ieee-p1363' }))}`
}
let H
async function asc(methode, chemin, corps) {
  H ??= { authorization: `Bearer ${jetonApple()}`, 'content-type': 'application/json' }
  const r = await fetch(`https://api.appstoreconnect.apple.com/v1/${chemin}`, { method: methode, headers: H, body: corps ? JSON.stringify(corps) : undefined })
  const j = r.status === 204 ? {} : await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`Apple ${methode} ${chemin} -> ${r.status} ${JSON.stringify(j.errors ?? j)}`)
  return j
}

async function lireApple() {
  const versions = (await asc('GET', `apps/${ASC_APP}/appStoreVersions?limit=5`)).data
  const v = versions.find((x) => x.attributes.versionString === VERSION)
  const ref = v ?? versions[0]
  console.log(v ? `version ${VERSION} : ${v.attributes.appStoreState}, sortie ${v.attributes.releaseType}` : `version ${VERSION} absente, fiche lue sur la ${ref.attributes.versionString}`)
  const build = (await asc('GET', `builds?filter[app]=${ASC_APP}&filter[version]=${BUILD_IOS}&limit=1`)).data[0]
  console.log(`build ${BUILD_IOS} :`, build ? `${build.attributes.processingState}, chiffrement ${build.attributes.usesNonExemptEncryption}` : 'pas encore arrive')
  const detail = (await asc('GET', `appStoreVersions/${ref.id}/appStoreReviewDetail`)).data
  const a = detail?.attributes ?? {}
  console.log(`verification : compte demo ${a.demoAccountRequired ? 'oui' : 'non'}, identifiant ${a.demoAccountName ? 'rempli' : 'VIDE'}, mot de passe ${a.demoAccountPassword ? 'rempli' : 'VIDE'}`)
  console.log(`notes (${(a.notes ?? '').length} / 4000) :\n${a.notes ?? ''}`)
  return { v, build, detail }
}

async function soumettreApple() {
  const { v, build, detail } = await lireApple()
  if (!v) throw new Error(`version ${VERSION} absente : lancer fiches-store.mjs --appliquer`)
  if (build?.attributes.processingState !== 'VALID') throw new Error(`build ${BUILD_IOS} pas pret`)
  await asc('PATCH', `appStoreVersions/${v.id}/relationships/build`, { data: { type: 'builds', id: build.id } })
  console.log(`build ${BUILD_IOS} rattache`)
  const avant = detail?.attributes.notes ?? ''
  if (!detail) throw new Error('fiche de verification absente')
  const section = /IN-APP PURCHASE\n[\s\S]*?\n(?=\nEXTERNAL SERVICES)/
  if (!section.test(avant)) throw new Error('section IN-APP PURCHASE introuvable dans les notes : a relire a la main')
  const notes = avant.replace(section, NOTES_ACHAT).replace('so no purchase is needed to review the whole app. One account type only.', 'so no purchase is needed to review the whole app.')
  if (notes.length > 4000) throw new Error(`notes au verificateur : ${notes.length} / 4000`)
  if (notes !== avant) {
    await asc('PATCH', `appStoreReviewDetails/${detail.id}`, { data: { type: 'appStoreReviewDetails', id: detail.id, attributes: { notes } } })
    console.log(`notes au verificateur posees (${notes.length} car.)`)
  }
  const ouvertes = (await asc('GET', `reviewSubmissions?filter[app]=${ASC_APP}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW`)).data
  const sub = ouvertes[0] ?? (await asc('POST', 'reviewSubmissions', { data: { type: 'reviewSubmissions', attributes: { platform: 'IOS' }, relationships: { app: { data: { type: 'apps', id: ASC_APP } } } } })).data
  const items = (await asc('GET', `reviewSubmissions/${sub.id}/items`)).data
  if (items.length === 0) {
    await asc('POST', 'reviewSubmissionItems', { data: { type: 'reviewSubmissionItems', relationships: { reviewSubmission: { data: { type: 'reviewSubmissions', id: sub.id } }, appStoreVersion: { data: { type: 'appStoreVersions', id: v.id } } } } })
  }
  const fin = await asc('PATCH', `reviewSubmissions/${sub.id}`, { data: { type: 'reviewSubmissions', id: sub.id, attributes: { submitted: true } } })
  console.log(`OK : soumise, etat ${fin.data.attributes.state}`)
}

const [commande, arg] = process.argv.slice(2)
if (commande === 'play' && arg) await play(arg)
else if (commande === 'apple-lire') await lireApple()
else if (commande === 'apple-soumettre') await soumettreApple()
else console.log('usage : play <aab> | apple-lire | apple-soumettre')
