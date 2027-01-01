/**
 * Prix du paywall : on éprouve la dérivation depuis le magasin.
 *
 * Le défaut d'origine, trouvé le 20/08/2026 : l'app affichait 7,99 EUR et
 * 49,99 EUR en dur pendant que Google Play encaissait 9,49 EUR et 59,99 EUR.
 * Les valeurs des tests sont donc les VRAIES, relevées par l'API Play.
 */

import {
  INTRO_ELIGIBLE,
  annualPerMonthLabel,
  applyTrialEligibility,
  findPlanPackage,
  legalDisclosure,
  planPriceLabel,
  renewLine,
  savingsPercent,
  trialLabel,
  trialOffer,
  trialReminderDays,
  type PackageLike,
} from '@/lib/paywall/prices'

const monthly: PackageLike = {
  identifier: '$rc_monthly',
  packageType: 'MONTHLY',
  product: { price: 9.49, priceString: '9,49 €', currencyCode: 'EUR' },
}

const yearly: PackageLike = {
  identifier: '$rc_annual',
  packageType: 'ANNUAL',
  product: {
    price: 59.99,
    priceString: '59,99 €',
    pricePerMonthString: '5,00 €',
    pricePerMonth: 4.999,
    currencyCode: 'EUR',
  },
}

describe('findPlanPackage', () => {
  it('trouve par packageType', () => {
    expect(findPlanPackage([monthly, yearly], 'yearly')).toBe(yearly)
    expect(findPlanPackage([monthly, yearly], 'monthly')).toBe(monthly)
  })

  it('se rabat sur l identifiant quand le type est inconnu', () => {
    const pkgs: PackageLike[] = [
      { ...monthly, packageType: 'CUSTOM', identifier: 'premium_mensuel' },
      { ...yearly, packageType: 'CUSTOM', identifier: 'premium_annuel' },
    ]
    expect(findPlanPackage(pkgs, 'yearly')?.identifier).toBe('premium_annuel')
    expect(findPlanPackage(pkgs, 'monthly')?.identifier).toBe('premium_mensuel')
  })

  it('reconnait aussi "year" et "month" en anglais', () => {
    const pkgs: PackageLike[] = [
      { ...monthly, packageType: 'CUSTOM', identifier: 'one_month' },
      { ...yearly, packageType: 'CUSTOM', identifier: 'one_year' },
    ]
    expect(findPlanPackage(pkgs, 'yearly')?.identifier).toBe('one_year')
    expect(findPlanPackage(pkgs, 'monthly')?.identifier).toBe('one_month')
  })

  it('ne rend RIEN plutot que le premier package venu', () => {
    // Le coeur du correctif : jamais debiter pour un plan non affiche.
    const pkgs: PackageLike[] = [{ ...monthly, packageType: 'WEEKLY', identifier: 'hebdo' }]
    expect(findPlanPackage(pkgs, 'yearly')).toBeNull()
    expect(findPlanPackage([], 'monthly')).toBeNull()
  })
})

describe('planPriceLabel', () => {
  it('rend le prix formate par le magasin', () => {
    expect(planPriceLabel(yearly)).toBe('59,99 €')
    expect(planPriceLabel(monthly)).toBe('9,49 €')
  })

  it('rend null sans package, sans prix, ou sur une chaine vide', () => {
    expect(planPriceLabel(null)).toBeNull()
    expect(planPriceLabel(undefined)).toBeNull()
    expect(planPriceLabel({ ...yearly, product: { price: 0, priceString: '   ' } })).toBeNull()
  })
})

describe('annualPerMonthLabel', () => {
  it('prefere la chaine fournie par le magasin', () => {
    expect(annualPerMonthLabel(yearly)).toBe('5,00 €')
  })

  it('calcule depuis pricePerMonth quand la chaine manque', () => {
    const pkg = {
      ...yearly,
      product: { ...yearly.product, pricePerMonthString: null, pricePerMonth: 5 },
    }
    expect(annualPerMonthLabel(pkg)?.replace(/ | /g, ' ')).toBe('5,00 €')
  })

  it('divise le prix annuel par douze en dernier recours', () => {
    const pkg = {
      ...yearly,
      product: { price: 59.99, priceString: '59,99 €', currencyCode: 'EUR' },
    }
    // 59,99 / 12 = 4,999 -> arrondi a 5,00 par le formatage monetaire.
    expect(annualPerMonthLabel(pkg)?.replace(/ | /g, ' ')).toBe('5,00 €')
  })

  it('rend null sans devise, sans prix, ou sans package', () => {
    expect(annualPerMonthLabel(null)).toBeNull()
    expect(
      annualPerMonthLabel({ ...yearly, product: { price: 59.99, priceString: '59,99 €' } }),
    ).toBeNull()
    expect(
      annualPerMonthLabel({
        ...yearly,
        product: { price: 0, priceString: '0 €', currencyCode: 'EUR' },
      }),
    ).toBeNull()
  })
})

describe('savingsPercent', () => {
  it('calcule l economie reelle sur les prix du magasin', () => {
    // 1 - 59,99 / (9,49 x 12) = 47,3 %
    expect(savingsPercent(monthly, yearly)).toBe(47)
  })

  it('rendait 48 % sur les anciens prix ecrits en dur, d ou le badge jamais recalcule', () => {
    const faux = {
      m: { ...monthly, product: { ...monthly.product, price: 7.99 } },
      y: { ...yearly, product: { ...yearly.product, price: 49.99 } },
    }
    expect(savingsPercent(faux.m, faux.y)).toBe(48)
  })

  it('rend null si un plan manque', () => {
    expect(savingsPercent(null, yearly)).toBeNull()
    expect(savingsPercent(monthly, null)).toBeNull()
  })

  it('rend null si les devises diffèrent', () => {
    const usd = { ...yearly, product: { ...yearly.product, currencyCode: 'USD' } }
    expect(savingsPercent(monthly, usd)).toBeNull()
  })

  it('rend null quand l annuel n est pas avantageux', () => {
    const cher = { ...yearly, product: { ...yearly.product, price: 9.49 * 12 } }
    expect(savingsPercent(monthly, cher)).toBeNull()
    const pire = { ...yearly, product: { ...yearly.product, price: 200 } }
    expect(savingsPercent(monthly, pire)).toBeNull()
  })

  it('rend null sur des prix absurdes', () => {
    const zero = { ...monthly, product: { ...monthly.product, price: 0 } }
    expect(savingsPercent(zero, yearly)).toBeNull()
    const nan = { ...monthly, product: { ...monthly.product, price: Number.NaN } }
    expect(savingsPercent(nan, yearly)).toBeNull()
  })
})

describe('trialLabel', () => {
  const avecEssai = (intro: unknown): PackageLike => ({
    ...yearly,
    product: { ...yearly.product, introPrice: intro as never },
  })

  it('lit la duree annoncee par le magasin', () => {
    expect(trialLabel(avecEssai({ price: 0, periodUnit: 'DAY', periodNumberOfUnits: 3 }))).toBe(
      '3 jours',
    )
    expect(trialLabel(avecEssai({ price: 0, periodUnit: 'DAY', periodNumberOfUnits: 1 }))).toBe(
      '1 jour',
    )
    expect(trialLabel(avecEssai({ price: 0, periodUnit: 'WEEK', periodNumberOfUnits: 2 }))).toBe(
      '14 jours',
    )
    expect(trialLabel(avecEssai({ price: 0, periodUnit: 'MONTH', periodNumberOfUnits: 1 }))).toBe(
      '1 mois',
    )
  })

  it('rend null quand la personne n a PAS droit a l essai', () => {
    // Le coeur de l'affaire : un ancien abonne ne doit pas lire une promesse
    // d'essai gratuit qu'il n'obtiendra pas.
    expect(trialLabel(avecEssai(null))).toBeNull()
    expect(trialLabel(yearly)).toBeNull()
    expect(trialLabel(null)).toBeNull()
  })

  it('rend null si l offre d introduction est payante', () => {
    // Une remise de lancement n'est pas un essai gratuit.
    expect(
      trialLabel(avecEssai({ price: 2.99, periodUnit: 'MONTH', periodNumberOfUnits: 1 })),
    ).toBeNull()
  })

  it('rend null sur une unite inconnue ou une duree absurde', () => {
    expect(
      trialLabel(avecEssai({ price: 0, periodUnit: 'FORTNIGHT', periodNumberOfUnits: 1 })),
    ).toBeNull()
    expect(trialLabel(avecEssai({ price: 0, periodUnit: 'DAY', periodNumberOfUnits: 0 }))).toBeNull()
  })
})

describe('legalDisclosure', () => {
  it('nomme l abonnement, sa duree, son prix et le magasin', () => {
    const t = legalDisclosure('yearly', yearly, 'App Store')
    expect(t).toContain('Cosme Check Premium')
    expect(t).toContain('abonnement annuel')
    expect(t).toContain('59,99 €')
    expect(t).toContain('24 h')
    expect(t.match(/App Store/g)).toHaveLength(2)
    expect(t).not.toContain('Google Play')
  })

  it('parle du bon magasin selon la plateforme', () => {
    expect(legalDisclosure('monthly', monthly, 'Google Play')).not.toContain('App Store')
  })

  it('reste une phrase valide quand le prix est inconnu', () => {
    const t = legalDisclosure('monthly', null, 'App Store')
    expect(t).toContain('abonnement mensuel.')
    expect(t).not.toContain('undefined')
    expect(t).not.toContain('à .')
  })
})

describe('renewLine', () => {
  it('accorde la periode au plan', () => {
    expect(renewLine('yearly', yearly)).toBe('Puis 59,99 €/an.')
    expect(renewLine('monthly', monthly)).toBe('Puis 9,49 €/mois.')
  })

  it('rend null sans prix, pour ne pas afficher de phrase tronquee', () => {
    expect(renewLine('yearly', null)).toBeNull()
  })
})

describe('applyTrialEligibility (iOS)', () => {
  const essai3j = { ...yearly, product: { ...yearly.product, introPrice: { price: 0, periodUnit: 'DAY', periodNumberOfUnits: 3 } } }

  it("garde l'essai quand le magasin confirme l'éligibilité", () => {
    const plan = applyTrialEligibility(essai3j, INTRO_ELIGIBLE)
    expect(plan).toBe(essai3j)
    expect(trialLabel(plan)).toBe('3 jours')
  })

  it("retire l'essai d'un ancien abonné (statut « non éligible » = 1)", () => {
    expect(trialLabel(applyTrialEligibility(essai3j, 1))).toBeNull()
  })

  it("retire l'essai quand l'éligibilité est inconnue (0) ou sans réponse", () => {
    expect(trialLabel(applyTrialEligibility(essai3j, 0))).toBeNull()
    expect(trialLabel(applyTrialEligibility(essai3j, null))).toBeNull()
    expect(trialLabel(applyTrialEligibility(essai3j, undefined))).toBeNull()
  })

  it("ne touche ni au prix ni au plan d'origine", () => {
    const plan = applyTrialEligibility(essai3j, 1)
    expect(plan.product.priceString).toBe('59,99 €')
    expect(plan.identifier).toBe(essai3j.identifier)
    expect(essai3j.product.introPrice).not.toBeNull()
  })

  it("rend le plan tel quel quand il n'a pas d'essai", () => {
    expect(applyTrialEligibility(yearly, 1)).toBe(yearly)
  })
})

describe('trialOffer : ce que le paywall dit de l essai (24/12/2026)', () => {
  const avec = (periodUnit: string, periodNumberOfUnits: number, price = 0): PackageLike => ({
    ...yearly,
    product: { ...yearly.product, introPrice: { price, periodUnit, periodNumberOfUnits } },
  })
  // Midi, heure de l'appareil : la date affichée ne dépend pas du fuseau du test.
  const noel = new Date(2026, 11, 24, 12, 0, 0).getTime()

  it('3 jours sur l annuel : durée, prix prélevé ensuite et jour du premier paiement', () => {
    expect(trialOffer('yearly', avec('DAY', 3), noel)).toEqual({
      duration: '3 jours',
      free: '3 jours gratuits',
      cta: 'Commencer mes 3 jours gratuits',
      then: '3 jours gratuits, puis 59,99 € par an',
      price: '59,99 €',
      firstPayment: '27 décembre',
      reminder: '25 décembre',
      days: 3,
    })
  })

  it('le premier du mois s écrit « 1er janvier », au changement d année', () => {
    const o = trialOffer('yearly', avec('DAY', 3), new Date(2026, 11, 29, 12).getTime())
    expect(o?.firstPayment).toBe('1er janvier')
  })

  it('accorde les autres durées', () => {
    expect(trialOffer('yearly', avec('DAY', 1), noel)?.cta).toBe('Commencer mon jour gratuit')
    expect(trialOffer('yearly', avec('WEEK', 2), noel)?.free).toBe('14 jours gratuits')
    expect(trialOffer('monthly', avec('MONTH', 1), noel)?.then).toBe('1 mois gratuit, puis 59,99 € par mois')
  })

  it('le même essai de 7 jours se lit pareil sur iPhone (1 semaine) et sur Android (7 jours)', () => {
    const iphone = trialOffer('yearly', avec('WEEK', 1), noel)
    expect(iphone).toEqual(trialOffer('yearly', avec('DAY', 7), noel))
    expect(iphone).toMatchObject({
      duration: '7 jours',
      cta: 'Commencer mes 7 jours gratuits',
      firstPayment: '31 décembre',
      reminder: '29 décembre',
      days: 7,
    })
    expect(legalDisclosure('yearly', avec('WEEK', 1), 'App Store')).toContain("L'essai gratuit dure 7 jours")
  })

  it('sans date sûre, n en invente pas', () => {
    expect(trialOffer('yearly', avec('MONTH', 1), noel)?.firstPayment).toBeNull()
  })

  it('rien sans essai accordé, avec une remise payante, ou sans prix à annoncer ensuite', () => {
    expect(trialOffer('yearly', yearly, noel)).toBeNull()
    expect(trialOffer('yearly', null, noel)).toBeNull()
    expect(trialOffer('yearly', avec('MONTH', 1, 2.99), noel)).toBeNull()
    const sansPrix = avec('DAY', 3)
    expect(trialOffer('yearly', { ...sansPrix, product: { ...sansPrix.product, priceString: ' ' } }, noel)).toBeNull()
  })

  it('ancien abonné (iOS) : aucun essai annoncé nulle part', () => {
    const plan = applyTrialEligibility(avec('DAY', 3), 1)
    expect(trialOffer('yearly', plan, noel)).toBeNull()
    expect(legalDisclosure('yearly', plan, 'App Store')).not.toContain('essai')
  })

  it('mention légale : avec un essai, le paiement est à la FIN de l essai', () => {
    const t = legalDisclosure('yearly', avec('DAY', 3), 'App Store')
    expect(t).toContain("L'essai gratuit dure 3 jours")
    expect(t).toContain("à la fin de l'essai")
    expect(t).toContain('59,99 €')
    expect(t).not.toContain("à la confirmation de l'achat")
  })

  it('aucun tiret long dans les textes d essai', () => {
    const o = trialOffer('yearly', avec('DAY', 3), noel)
    const t = Object.values(o ?? {}).join(' ') + legalDisclosure('yearly', avec('DAY', 3), 'Google Play')
    expect(t).not.toMatch(/[\u2013\u2014]/)
  })
})

describe('trialReminderDays', () => {
  it('prévient deux jours avant la fin : Apple prélève si l on annule à moins de 24 h', () => {
    expect(trialReminderDays(3)).toBe(1)
    expect(trialReminderDays(7)).toBe(5)
  })

  it('ne promet rien pour un essai trop court', () => {
    expect(trialReminderDays(2)).toBeNull()
    expect(trialReminderDays(Number.NaN)).toBeNull()
  })
})
