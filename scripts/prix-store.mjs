/**
 * Prix et essai gratuit de l'abonnement ANNUEL, chez Apple et Google, par leurs API.
 *
 *   node scripts/prix-store.mjs lire [dossier]     lit tout, ne change rien ; avec un
 *                                                  dossier, y garde les deux etats
 *   node scripts/prix-store.mjs simuler            ce qui changerait, pays par pays
 *   node scripts/prix-store.mjs google             prix puis essai chez Google
 *   node scripts/prix-store.mjs apple-prix <PAYS|tous> [AAAA-MM-JJ]   prix chez Apple
 *                                                  (alpha-3), demain si rien n'est dit
 *   node scripts/prix-store.mjs apple-essai <PAYS|tous>   essai chez Apple
 *   node scripts/prix-store.mjs google-retour <google.json garde par lire>
 *
 * Chaque commande relit l'etat et ne fait que ce qui manque : elle se relance sans risque.
 *
 * Decide le 01/01/2027 : 29,99 EUR par an (au lieu de 59,99), 9 900 F CFA par an en
 * Afrique, 7 jours d'essai (au lieu de 3). Le mois ne bouge pas.
 *
 * Les abonnes en cours : chez Google, ils gardent leur ancien prix tant qu'on ne lance pas
 * `migratePrices` (ce script ne le fait jamais). Chez Apple, une BAISSE leur profite toute
 * seule au renouvellement suivant, sans choix possible, et ne s'annule pas : on ne
 * remonte ensuite que par une hausse.
 *
 * Apres un changement chez Apple : `node scripts/fetch_appstore_prices.js` (prix de repli).
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const b64url = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const PKG = 'com.cosmecheck.app'
const ASC_APP = '6803527040'

// ── Google ───────────────────────────────────────────────────────────────────
async function google() {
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
  if (!tok.access_token) throw new Error('jeton Google refuse')
  const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}`
  return async (methode, chemin, corps) => {
    const r = await fetch(`${API}/${chemin}`, { method: methode, headers: { authorization: `Bearer ${tok.access_token}`, 'content-type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`Google ${methode} ${chemin} -> ${r.status} ${JSON.stringify(j.error ?? j)}`)
    return j
  }
}

// ── Apple ────────────────────────────────────────────────────────────────────
function jetonApple() {
  const cle = fs.readFileSync(path.join(RACINE, 'secrets/AuthKey_V8UJ847B48.p8'), 'utf8')
  const now = Math.floor(Date.now() / 1000)
  const h = b64url(JSON.stringify({ alg: 'ES256', kid: 'V8UJ847B48', typ: 'JWT' }))
  const p = b64url(JSON.stringify({ iss: '7ff0f8c5-16e0-4ba8-8dad-76b2a629c4e3', iat: now, exp: now + 900, aud: 'appstoreconnect-v1' }))
  return `${h}.${p}.${b64url(crypto.sign('sha256', Buffer.from(`${h}.${p}`), { key: cle, dsaEncoding: 'ieee-p1363' }))}`
}
async function apple(methode, chemin, corps) {
  const url = chemin.startsWith('http') ? chemin : `https://api.appstoreconnect.apple.com/v1/${chemin}`
  const r = await fetch(url, { method: methode, headers: { authorization: `Bearer ${jetonApple()}`, 'content-type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`Apple ${methode} ${chemin.slice(0, 160)} -> ${r.status} ${JSON.stringify(j.errors ?? j)}`)
  return j
}
async function applePages(chemin) {
  const data = [], included = []
  for (let suite = chemin; suite; ) {
    const page = await apple('GET', suite)
    data.push(...(page.data ?? [])); included.push(...(page.included ?? []))
    suite = page.links?.next ?? null
  }
  return { data, included: new Map(included.map((i) => [`${i.type}:${i.id}`, i])) }
}

async function lireApple() {
  const etat = {}
  for (const groupe of (await apple('GET', `apps/${ASC_APP}/subscriptionGroups?limit=10`)).data ?? []) {
    for (const abo of (await apple('GET', `subscriptionGroups/${groupe.id}/subscriptions?limit=20`)).data ?? []) {
      const prix = await applePages(`subscriptions/${abo.id}/prices?include=subscriptionPricePoint,territory&limit=200`)
      const essais = await applePages(`subscriptions/${abo.id}/introductoryOffers?include=territory&limit=200`)
      etat[abo.attributes.productId] = {
        id: abo.id, etat: abo.attributes.state,
        prix: prix.data.map((p) => {
          const point = prix.included.get(`subscriptionPricePoints:${p.relationships.subscriptionPricePoint?.data?.id}`)
          const t = p.relationships.territory?.data?.id
          return { id: p.id, territoire: t, devise: prix.included.get(`territories:${t}`)?.attributes?.currency, prix: point?.attributes?.customerPrice, point: point?.id, debut: p.attributes?.startDate ?? null, garde: p.attributes?.preserved ?? null }
        }),
        essais: essais.data.map((e) => ({ id: e.id, territoire: e.relationships.territory?.data?.id ?? null, ...e.attributes })),
      }
    }
  }
  return etat
}

// ── Ce qu'on veut ────────────────────────────────────────────────────────────
const ESSAI = { jours: 7, apple: 'ONE_WEEK', google: 'P7D' }
const FRANCE = '29.99'
/** 9 900 F CFA et son equivalent au taux du 01/01/2027, au prix rond le plus proche (1 % pres). */
const AFRIQUE = {
  XOF: 9900, XAF: 9900, EUR: 14.99, USD: 15.99, EGP: 849.99, NGN: 21900, ZAR: 289.99,
  TZS: { apple: 43900, google: 44000 }, DZD: 2250, MAD: 164.99, ETB: 2750, GHS: 190, KES: 2100,
}
/** Tout le continent, Maghreb et iles compris : alpha-3 (Apple) puis alpha-2 (Google). */
const PAYS_AFRIQUE = Object.fromEntries(
  `DZA:DZ AGO:AO BEN:BJ BWA:BW BFA:BF BDI:BI CMR:CM CPV:CV CAF:CF TCD:TD COM:KM COG:CG COD:CD CIV:CI DJI:DJ EGY:EG GNQ:GQ ERI:ER SWZ:SZ ETH:ET GAB:GA GMB:GM GHA:GH GIN:GN GNB:GW KEN:KE LSO:LS LBR:LR LBY:LY MDG:MG MWI:MW MLI:ML MRT:MR MUS:MU MAR:MA MOZ:MZ NAM:NA NER:NE NGA:NG RWA:RW STP:ST SEN:SN SYC:SC SLE:SL SOM:SO ZAF:ZA SSD:SS SDN:SD TZA:TZ TGO:TG TUN:TN UGA:UG ZMB:ZM ZWE:ZW`
    .split(' ').map((x) => x.split(':')),
)
const AFRIQUE_2 = new Set(Object.values(PAYS_AFRIQUE))
const prixAfrique = (devise, magasin) => {
  const p = AFRIQUE[devise]
  const n = typeof p === 'object' ? p[magasin] : p
  if (!n) throw new Error(`pas de prix Afrique prevu en ${devise}`)
  return n
}

// ── Google : le plan ─────────────────────────────────────────────────────────
const enNombre = (m) => Number(m.units ?? 0) + (m.nanos ?? 0) / 1e9
const enMontant = (devise, n) => ({ currencyCode: devise, units: String(Math.floor(n + 1e-9)), nanos: Math.round((n - Math.floor(n + 1e-9)) * 100) * 1e7 })
async function planGoogle(g) {
  const abo = await g('GET', 'subscriptions/premium_yearly')
  const base = abo.basePlans.find((b) => b.basePlanId === 'yearly')
  // Google attend un prix hors taxe : 24,99 font 29,99 en France.
  const conv = await g('POST', 'pricing:convertRegionPrices', { price: enMontant('EUR', 24.99) })
  const regions = base.regionalConfigs.map((r) => {
    const devise = r.price.currencyCode
    const c = conv.convertedRegionPrices[r.regionCode]
    const n = AFRIQUE_2.has(r.regionCode) ? prixAfrique(devise, 'google') : devise === 'EUR' ? Number(FRANCE) : c ? enNombre(c.price) : null
    if (n === null || (c && c.price.currencyCode !== devise)) throw new Error(`Google ${r.regionCode} : pas de prix calcule`)
    return { ...r, price: enMontant(devise, n), avant: enNombre(r.price), apres: n }
  })
  return { abo, base, regions, version: conv.regionVersion.version, autres: conv.convertedOtherRegionsPrice }
}

async function googleAppliquer() {
  const g = await google()
  const p = await planGoogle(g)
  if (p.regions.some((r) => r.avant !== r.apres)) {
    await g('PATCH', `subscriptions/premium_yearly?updateMask=basePlans&regionsVersion.version=${encodeURIComponent(p.version)}`, {
      packageName: PKG, productId: 'premium_yearly',
      basePlans: p.abo.basePlans.map((b) => b.basePlanId !== 'yearly' ? b : {
        ...b,
        regionalConfigs: p.regions.map(({ avant, apres, ...r }) => r),
        otherRegionsConfig: { ...b.otherRegionsConfig, ...p.autres },
      }),
    })
    console.log('Google : prix envoyes')
  } else console.log('Google : prix deja bons')
  const offre = await g('GET', 'subscriptions/premium_yearly/basePlans/yearly/offers/free-trial')
  if (offre.phases[0].duration !== ESSAI.google) {
    await g('PATCH', `subscriptions/premium_yearly/basePlans/yearly/offers/free-trial?updateMask=phases&regionsVersion.version=${encodeURIComponent(p.version)}`, {
      ...offre, phases: [{ ...offre.phases[0], duration: ESSAI.google }],
    })
    console.log('Google : essai envoye')
  } else console.log('Google : essai deja bon')
}

async function googleRetour(fichier) {
  const g = await google()
  const garde = JSON.parse(fs.readFileSync(fichier, 'utf8')).find((s) => s.productId === 'premium_yearly')
  const version = (await g('POST', 'pricing:convertRegionPrices', { price: enMontant('EUR', 24.99) })).regionVersion.version
  const { offres, ...abo } = garde
  await g('PATCH', `subscriptions/premium_yearly?updateMask=basePlans&regionsVersion.version=${encodeURIComponent(version)}`, abo)
  const offre = offres.find((o) => o.offerId === 'free-trial')
  await g('PATCH', `subscriptions/premium_yearly/basePlans/yearly/offers/free-trial?updateMask=phases&regionsVersion.version=${encodeURIComponent(version)}`, offre)
  console.log('Google : ancien prix et ancien essai remis')
}

// ── Apple : le plan ──────────────────────────────────────────────────────────
async function planApple() {
  const abo = (await lireApple()).premium_yearly
  const france = (await applePages(`subscriptions/${abo.id}/pricePoints?filter[territory]=FRA&limit=200`)).data.find((p) => p.attributes.customerPrice === FRANCE)
  const equivalents = new Map([['FRA', { prix: FRANCE, point: france.id }]])
  for (const p of (await applePages(`subscriptionPricePoints/${encodeURIComponent(france.id)}/equalizations?include=territory&limit=200`)).data)
    equivalents.set(p.relationships.territory.data.id, { prix: p.attributes.customerPrice, point: p.id })
  const lignes = []
  for (const p of abo.prix) {
    let but = equivalents.get(p.territoire)
    if (PAYS_AFRIQUE[p.territoire]) {
      const n = prixAfrique(p.devise, 'apple')
      if (Number(p.prix) === n) but = { prix: p.prix, point: p.point }
      else {
        const point = (await applePages(`subscriptions/${abo.id}/pricePoints?filter[territory]=${p.territoire}&limit=200`)).data.find((x) => Number(x.attributes.customerPrice) === n)
        if (!point) throw new Error(`Apple ${p.territoire} : pas de prix ${n} ${p.devise}`)
        but = { prix: point.attributes.customerPrice, point: point.id }
      }
    }
    if (!but) throw new Error(`Apple ${p.territoire} : pas d'equivalent`)
    lignes.push({ ...p, ...{ avant: p.prix, apres: but.prix, but: but.point } })
  }
  return { abo, lignes }
}

/** Un abonnement deja approuve exige une date de debut (« Initial price cannot be created again »). */
async function applePrix(pays, debut) {
  const { abo, lignes } = await planApple()
  let faits = 0
  for (const l of lignes.filter((x) => (pays === 'tous' || x.territoire === pays) && Number(x.avant) !== Number(x.apres))) {
    if (lignes.some((x) => x.territoire === l.territoire && Number(x.avant) === Number(l.apres))) continue // deja programme
    await apple('POST', 'subscriptionPrices', {
      data: {
        type: 'subscriptionPrices', attributes: { preserveCurrentPrice: false, startDate: debut },
        relationships: {
          subscription: { data: { type: 'subscriptions', id: abo.id } },
          subscriptionPricePoint: { data: { type: 'subscriptionPricePoints', id: l.but } },
          territory: { data: { type: 'territories', id: l.territoire } },
        },
      },
    })
    faits++
    console.log(`Apple ${l.territoire} : ${l.avant} -> ${l.apres} ${l.devise}, a partir du ${debut}`)
  }
  console.log(`Apple : ${faits} prix envoyes`)
}

async function appleEssai(pays) {
  const abo = (await lireApple()).premium_yearly
  const creer = (territoire, duree) => apple('POST', 'subscriptionIntroductoryOffers', {
    data: {
      type: 'subscriptionIntroductoryOffers',
      attributes: { duration: duree, offerMode: 'FREE_TRIAL', numberOfPeriods: 1 },
      relationships: {
        subscription: { data: { type: 'subscriptions', id: abo.id } },
        territory: { data: { type: 'territories', id: territoire } },
      },
    },
  })
  let faits = 0
  for (const t of abo.prix.map((p) => p.territoire).filter((x, i, l) => l.indexOf(x) === i && (pays === 'tous' || x === pays))) {
    const eux = abo.essais.filter((e) => e.territoire === t)
    if (eux.length === 1 && eux[0].duration === ESSAI.apple) continue
    // Un pays n'a qu'un essai a la fois : on retire l'ancien, on pose le nouveau aussitot.
    for (const e of eux) await apple('DELETE', `subscriptionIntroductoryOffers/${encodeURIComponent(e.id)}`)
    try {
      await creer(t, ESSAI.apple)
    } catch (err) {
      if (eux.length) await creer(t, eux[0].duration) // jamais un pays sans essai
      throw err
    }
    faits++
    console.log(`Apple ${t} : essai ${eux.map((e) => e.duration).join('+') || 'aucun'} -> ${ESSAI.apple}`)
  }
  console.log(`Apple : ${faits} essais changes`)
}

const [commande, dossier, date] = process.argv.slice(2)
if (commande === 'lire') {
  const a = await lireApple()
  const g = await google()
  const subs = []
  for (const s of (await g('GET', 'subscriptions?pageSize=50')).subscriptions ?? []) {
    const offres = []
    for (const b of s.basePlans ?? []) offres.push(...((await g('GET', `subscriptions/${s.productId}/basePlans/${b.basePlanId}/offers`)).subscriptionOffers ?? []))
    subs.push({ ...s, offres })
  }
  if (dossier) {
    fs.mkdirSync(dossier, { recursive: true })
    fs.writeFileSync(path.join(dossier, 'apple.json'), JSON.stringify(a, null, 1))
    fs.writeFileSync(path.join(dossier, 'google.json'), JSON.stringify(subs, null, 1))
  }
  for (const [nom, x] of Object.entries(a)) console.log(`Apple ${nom} : ${x.etat}, ${x.prix.length} prix, ${x.essais.length} essais ${[...new Set(x.essais.map((e) => `${e.duration}/${e.offerMode}/${e.numberOfPeriods}/${e.startDate}/${e.endDate}`))].join(' ')}`)
  for (const s of subs) console.log(`Google ${s.productId} : ${(s.basePlans ?? []).map((b) => `${b.basePlanId} ${b.state} ${b.regionalConfigs?.length} pays`).join(', ')} ; offres ${s.offres.map((o) => `${o.offerId} ${o.state} ${o.phases?.map((p) => p.duration).join('+')}`).join(', ') || 'aucune'}`)
} else if (commande === 'simuler') {
  const p = await planGoogle(await google())
  console.log(`Google : ${p.regions.filter((r) => r.avant !== r.apres).length} prix a changer sur ${p.regions.length}, pays version ${p.version}`)
  for (const r of p.regions) console.log(`  ${r.regionCode} ${r.price.currencyCode} ${r.avant} -> ${r.apres}${AFRIQUE_2.has(r.regionCode) ? '  (Afrique)' : ''}`)
  const a = await planApple()
  console.log(`Apple : ${a.lignes.filter((l) => Number(l.avant) !== Number(l.apres)).length} prix a changer sur ${a.lignes.length}`)
  for (const l of a.lignes) console.log(`  ${l.territoire} ${l.devise} ${l.avant} -> ${l.apres}${PAYS_AFRIQUE[l.territoire] ? '  (Afrique)' : ''}`)
} else if (commande === 'google') await googleAppliquer()
else if (commande === 'google-retour' && dossier) await googleRetour(dossier)
else if (commande === 'apple-prix' && dossier) await applePrix(dossier, date ?? new Date(Date.now() + 864e5).toISOString().slice(0, 10))
else if (commande === 'apple-essai' && dossier) await appleEssai(dossier)
else console.log('lire [dossier] | simuler | google | apple-prix <PAYS|tous> | apple-essai <PAYS|tous> | google-retour <fichier>')
