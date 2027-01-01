/**
 * (`apple-annuler` puis `apple-renommer` : remplacer une version pas encore verifiee.)
 *
 * Envoi d'une version aux magasins, par leurs API.
 *
 *   node scripts/publier-store.mjs play-interne <fichier.aab>   depose l'AAB sur la piste
 *                                                       de test interne (testeurs seulement)
 *   node scripts/publier-store.mjs play-promouvoir      la version essayee sur cette piste
 *                                                       passe en production, meme fichier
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
import { spawnSync } from 'node:child_process'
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
const NOTES_PLAY = `Une appli plus claire : chaque écran va droit au but.
• « Pour toi » : des produits trouvés pour tes objectifs, comparés côte à côte.
• « Tes remplacements » : ton produit à gauche, celui qui te va mieux à droite.
• Ton score expliqué : ce qui le fait monter, ce qui le fait baisser.
• « Autre » dans les questions : écris avec tes mots, on en tient compte.
• Ta routine et ton historique, plus simples à lire.
Le scan et les notes restent gratuits. Premium ouvre tous les produits trouvés.`

/**
 * Section « IN-APP PURCHASE » des notes au verificateur, remplacee a chaque envoi
 * (le reste des notes est garde). Elle doit dire EXACTEMENT ce que verra un
 * nouveau compte : le compte de demonstration, deja Premium, voit une sortie que
 * les autres n'ont pas.
 */
const NOTES_ACHAT = `IN-APP PURCHASE
Two auto-renewable subscriptions, Premium Yearly and Premium Monthly, both OPTIONAL.
NEW IN THIS VERSION: simpler design, "Tes remplacements" (Home or Ma routine, "Voir par quoi les remplacer") and "Pour toi" (products for your goals, card on Home). The demo account is Premium: all is open there, once a product is checked ("Vérifier") and goals are chosen.
Free: one replacement opens; others keep a readable score, photo and name blurred until Premium.
Free, no limit: scans, ratings, ingredients, alerts, history. Also free: a few AI skin checks, number shown in the app. Premium: up to 50 AI answers a day, all products found.
TO SEE THE OFFER: Profil > "Se déconnecter", then follow the first screens without signing in. "Plus tard" (Later) is always visible.
Yearly has a 7-day free trial (StoreKit introductory offer) for new subscribers; none on Monthly. The offer shows price, first payment date, how to cancel, Restore Purchases.
Each plan shows its title, length and StoreKit price, Terms of Use (https://cosme-check.com/cgu) and Privacy Policy (https://cosme-check.com/privacy).
`

const b64url = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

// ── Google Play ──────────────────────────────────────────────────────────────
/** `aab` absent : la version d'app.json est deja sur la piste interne, on ne redepose rien. */
async function play(aab, piste = 'production') {
  if ([...NOTES_PLAY].length > 500) throw new Error(`notes Play : ${[...NOTES_PLAY].length} / 500`)
  // Un paquet sans cle RevenueCat ou branche a un serveur local ne part jamais.
  if (aab && spawnSync('python', ['-X', 'utf8', path.join(RACINE, 'scripts/verifier-paquet.py'), aab], { stdio: 'inherit' }).status !== 0) {
    throw new Error('paquet refuse par scripts/verifier-paquet.py : rien n est envoye')
  }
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
    if (aab) {
      const octets = fs.readFileSync(aab)
      console.log(`envoi de ${path.basename(aab)} (${(octets.length / 1e6).toFixed(1)} Mo)`)
      const r = await fetch(`https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PKG}/edits/${edit.id}/bundles?uploadType=media`, {
        method: 'POST', headers: { ...auth, 'content-type': 'application/octet-stream' }, body: octets,
      })
      const depot = await r.json()
      if (!r.ok) throw new Error(`depot refuse : ${r.status} ${JSON.stringify(depot.error ?? depot)}`)
      console.log('depose, versionCode', depot.versionCode)
      if (depot.versionCode !== CODE_ANDROID) throw new Error(`versionCode ${depot.versionCode}, attendu ${CODE_ANDROID}`)
    } else {
      const interne = await appel('GET', `${API}/edits/${edit.id}/tracks/internal`)
      if (!interne.releases?.some((x) => x.versionCodes?.includes(String(CODE_ANDROID)))) throw new Error(`versionCode ${CODE_ANDROID} absent de la piste interne`)
    }
    await appel('PUT', `${API}/edits/${edit.id}/tracks/${piste}`, {
      track: piste,
      releases: [{ name: VERSION, versionCodes: [String(CODE_ANDROID)], status: 'completed', releaseNotes: [{ language: 'fr-FR', text: NOTES_PLAY }] }],
    })
    await appel('POST', `${API}/edits/${edit.id}:commit`)
    valide = true
    console.log(`OK : ${VERSION} (${CODE_ANDROID}) envoyee, piste ${piste}`)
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

/** Les notes de la fiche, avec la section d'achat de cette version et tous les services d'IA nommes. */
function notesPrevues(avant) {
  const section = /IN-APP PURCHASE\n[\s\S]*?\n(?=\nEXTERNAL SERVICES)/
  if (!section.test(avant)) throw new Error('section IN-APP PURCHASE introuvable dans les notes : a relire a la main')
  const notes = avant
    .replace(section, NOTES_ACHAT)
    .replace(
      'OpenAI GPT models (the technology behind ChatGPT) and Mistral AI for ingredient explanations',
      'OpenAI GPT models (the technology behind ChatGPT), with Anthropic Claude and Mistral AI as backups, for ingredient explanations',
    )
    // Depuis la 1.0.12 : Claude peut répondre en premier dans la conversation (accord version 4).
    .replace(
      'with Anthropic Claude and Mistral AI as backups, for ingredient explanations',
      'Anthropic Claude (may answer first in chat) and Mistral AI (backup), for ingredient explanations',
    )
    // La regle 5.1.2 veut que la personne sache quelles IA recoivent ses reponses, avant.
    .replace('no identifying data sent, Open Beauty Facts', 'no identifying data sent and a consent screen names all three first, Open Beauty Facts')
    // Depuis la 1.0.12 : leurs noms s'ouvrent dans la phrase posee juste au-dessus de la case (lib/legal/consent.ts).
    .replace('no identifying data sent and a consent screen names all three first', 'no identifying data sent (all three are named before consent: tap "En savoir plus" above the checkbox)')
    .replace('French-speaking general public, adults interested in skincare', 'French-speaking adults')
    .replace('None. The app behaves identically in every region, same features and same content, interface in French. Nothing is geo-gated.', 'None. Same features and content in every region, interface in French.')
    // Depuis la 1.0.12 : le bouton du milieu s'appelle « Scan » et ouvre tout de suite la caméra.
    .replace('Tap the central "Decode" button in the bottom bar, then pick one of three methods:', 'Tap the central "Scan" button in the bottom bar. The camera opens to scan a barcode; below it:')
    .replace('\n3. "Code-barres" (barcode): opens the camera to scan a physical product.', '')
    // Aucun iPhone n'essaie cette version avant l'envoi : ne pas le laisser croire.
    .replace('iOS 26.6.1, via TestFlight on a physical device.', 'iOS 26.6.1, physical device (earlier versions).')
  if (!notes.includes('Anthropic')) throw new Error('Anthropic absent des notes : a relire a la main')
  if (notes.length > 4000) throw new Error(`notes au verificateur : ${notes.length} / 4000`)
  return notes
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
  console.log(`notes en place (${(a.notes ?? '').length} / 4000) :\n${a.notes ?? ''}`)
  if (a.notes) {
    const prevues = notesPrevues(a.notes)
    console.log(prevues === a.notes ? 'notes prevues : identiques' : `notes prevues (${prevues.length} / 4000) :\n${prevues}`)
  }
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
  const notes = notesPrevues(avant)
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

/** Retire de la file de verification la version en attente ; la version redevient modifiable. */
async function annulerApple() {
  const subs = (await asc('GET', `reviewSubmissions?filter[app]=${ASC_APP}&filter[platform]=IOS&filter[state]=WAITING_FOR_REVIEW,IN_REVIEW,UNRESOLVED_ISSUES`)).data
  if (!subs.length) return console.log('rien en attente de verification')
  for (const s of subs) {
    const r = await asc('PATCH', `reviewSubmissions/${s.id}`, { data: { type: 'reviewSubmissions', id: s.id, attributes: { canceled: true } } })
    console.log(`annulee : ${s.attributes.state} -> ${r.data.attributes.state}`)
  }
}

/** Reprend la version annulee sous le numero d'app.json (une seule version modifiable a la fois). */
async function renommerApple() {
  const versions = (await asc('GET', `apps/${ASC_APP}/appStoreVersions?limit=5`)).data
  if (versions.some((v) => v.attributes.versionString === VERSION)) return console.log(`${VERSION} existe deja`)
  const v = versions.find((x) => ['DEVELOPER_REJECTED', 'PREPARE_FOR_SUBMISSION', 'REJECTED', 'METADATA_REJECTED'].includes(x.attributes.appStoreState))
  if (!v) return console.log('aucune version modifiable : fiches-store.mjs en creera une')
  await asc('PATCH', `appStoreVersions/${v.id}`, { data: { type: 'appStoreVersions', id: v.id, attributes: { versionString: VERSION } } })
  console.log(`${v.attributes.versionString} renommee ${VERSION}`)
}

const [commande, arg] = process.argv.slice(2)
if (commande === 'play' && arg) await play(arg)
else if (commande === 'play-interne' && arg) await play(arg, 'internal')
else if (commande === 'play-promouvoir') await play()
else if (commande === 'apple-lire') await lireApple()
else if (commande === 'apple-soumettre') await soumettreApple()
else if (commande === 'apple-annuler') await annulerApple()
else if (commande === 'apple-renommer') await renommerApple()
else console.log('usage : play-interne <aab> | play-promouvoir | play <aab> | apple-lire | apple-soumettre')
