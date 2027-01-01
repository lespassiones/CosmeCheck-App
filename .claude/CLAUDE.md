# CosmeCheck App — Contexte projet

App mobile Expo / React Native qui décrypte les compositions cosmétiques (INCI). Twin mobile du web `cosme-check.com`. Backend Supabase.

---

## Stack

- **Expo SDK 54 + RN 0.81** (TS strict, alias `@/*` → racine, **typedRoutes** activé).
- **expo-router** (file-based, dossier `app/`).
- **Supabase JS 2** : auth + DB schéma `cosme_check` + Edge Functions Deno.
- **@tanstack/react-query 5.100** + **react-query-persist-client** + **query-async-storage-persister** (cache persisté AsyncStorage, 7j).
- **expo-image** pour les images produits (cache memory+disk).
- **react-native-svg** (anneaux/donuts), **react-native-reanimated** (anim).
- Style : `StyleSheet.create()` partout, tokens via `constants/*`. PAS de NativeWind.

---

## Layout

```
app/                          # expo-router
  (auth)/  (onboarding)/  (tabs)/{index,routine,scan,history,profil}
  analyse/[id]  ingredient/[slug]  compare/  promesses/{[id],nouvelle}
  profile/{index,restrictions}  advisor/  offre/  legal/{cgu,privacy,mentions,about}
components/
  analysis/  promesses/  routine/  history/  scan/  advisor/  compare/  home/  ingredient/
  design/      # primitives (WhiteCard, QuietButton, GlassCard = carte pleine, BackgroundGlow = fond uni, IngredientBlob)
  offer/       # l'offre, le bilan, la carte du haut de l'accueil, les remplaçants
  navigation/  shared/  onboarding/  profile/  auth/  legal/{LegalScreen}
constants/    # colors, typography, spacing, gradients, motion, routes, shadows
hooks/        # useAuth, useProfile, useCredits, useRoutine, useAnalysis
lib/
  supabase/   # client.ts (db()), types.ts (Database)
  analysis/ coherence/ essentiel/ routine/ inci/ ai/ blob/ skin/ dailyPicks/
  offer/ history/ catalog/ scan/ onboarding/ analytics/ paywall/
  storage/    # session, cacheCore, queryPersist, aiCache
  credits/ categoryLabel.ts euAllergens.ts inciCommonNames.ts tips.ts
  __tests__/  # tests Jest (env node, logique pure)
supabase/
  functions/  # 16 Edge Functions Deno
  migrations/ # SQL versionné (appliqué via MCP ou Dashboard)
```

---

## Supabase (essentiel)

- Schéma **`cosme_check`** (PostgREST exposé). Accès via `db()` (= `supabase.schema('cosme_check')`) dans `lib/supabase/client.ts`.
- RPCs **publiques** appelées via `supabase.rpc(...)`, préfixées `cosme_check_*`.
- **Project ID** : `rogesnduejmqpxolhbif`.
- Env : `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`.

### Tables clés (schéma `cosme_check`)
- `user_profiles(id, first_name, tier, preferences jsonb)` — `preferences` contient `skin`, `onboardingShown`, `restrictions`.
- `analyses(id, user_id, name, product_label, score, result_json, brand, product_type, …)`.
- `routine_items(id, user_id, analysis_id, frequency)`.
- `coherence_analyses`, `user_credits`, `daily_picks`, `idempotency`, `rate_limits`, `error_log`, `catalog`, `ingredients`, `ingredient_families`.

### Trigger inscription
`on_auth_user_created_cosmetwiki` → `cosme_check.handle_new_user()` insère `user_profiles(id, first_name)` avec ON CONFLICT DO NOTHING. **N'altère pas** `preferences` (donc `onboardingShown=false` au démarrage, correct).

### Cron jobs actifs (NE PAS recréer)
- `cosme_check_cleanup_idempotency` — **chaque heure** (TTL 24h)
- `cosme_check_cleanup_rate_limits` — chaque 15 min (TTL 1h)
- `cosme_check_cleanup_ai_logs` — 03:00 UTC (TTL 30j)
- `cosme_check_cleanup_error_log` — 03:05 UTC (TTL 14j)
- `cosme_check_ai_credits_watch` : chaque heure à :40 → Edge `ai-credits-watch` : ping OpenAI 1 token, état dans `ai_credit_watch`. Mail Brevo (clarkybrian@outlook.fr + contact@) UNIQUEMENT au changement d'état : 2 `insufficient_quota` d'affilée → « épuisés », 1er ping OK → « rétablis ». Erreurs autres (panne, réseau) ignorées. `POST {test:true}` = mail de test.

### Mistral (fallback) = `ministral-14b-latest` (26 oct 2026)
`mistral-small-latest` répond 429 en permanence sur notre clé (offre gratuite) ; `ministral-14b-latest` passe. Constante `MISTRAL_MODEL` dans `_shared/aiClient.ts` + 6 copies en dur (analyser, synthesis, advisor-chat, product-*/lib/extract.ts).

### RPCs maison utilisées par l'app
- `cosme_check_get_credits` : le solde de la période (gratuit : par semaine, Premium : par jour).
- `cosme_check_replacement_access(p_ean, p_claim)` : qui peut voir les remplaçants d'un produit, et qui a pris celui qui est offert (jamais deux).
- `cosme_check_consume_credit(p_feature)` — débit.
- `cosme_check_get_routine_tags(p_limit)` — **NEW juin 2026** : projection routine compacte pour `advisor-chat` (évite 360 KB de `result_json`). Guard `jsonb_typeof = 'array'` obligatoire (v2 après bug "cannot extract from scalar").
- `cosme_check_search_catalog(p_query, p_limit, p_offset)` — **réécrite 11 juin 2026** : plpgsql, prédicats positifs `LIKE '%token%'` par token (un AND par mot) servis par l'index GIN trigram `catalog_search_unaccent_trgm` sur `lower(f_unaccent(brand||' '||name))`. **Insensible casse + accents + ordre** (wrapper immuable `cosme_check.f_unaccent`). Tri `score DESC, count_total DESC` (le `word_similarity` a été retiré : il recalculait par ligne → +1–1,4 s sur les requêtes larges). **~40 ms à chaud vs 2 224 ms avant** (seq scan). NE garder qu'UNE surcharge 3-args. Retourne `ingredients_text` (utilisé direct par la sélection produit pour éviter un 2ᵉ fetch).
- `cosme_check_get_ingredient(p_slug)`, `cosme_check_products_for_ingredient`, `cosme_check_upsert_catalog_product`, `cosme_check_check_rate_limit`, etc.

### Edge Functions Deno (`supabase/functions/`)
analyser, advisor-chat, coherence-analyze, compare-insights, deep-fetch, ecommerce-scrape, health, ingredient-explain, ingredient-exposure, ocr-scan, product-by-barcode, product-search, product-suggest, promesse-fetch-description, promesse-identify, routine-suggest, synthesis.

---

## Auth (audité juin 2026, fonctionnel)

- **Email + password** : `lib/auth/session.ts:signUp/signIn` → trigger DB crée le profil → `SignUpForm` route vers ONBOARDING.
- **Google OAuth (PKCE)** : `lib/auth/google.ts` via `expo-web-browser` + `signInWithOAuth({provider:'google'})`. Redirect URL `cosmecheck://`. **22 users prod en Google sur 43 total** (preuve fonctionnement).
- **Confirm email = OFF** côté Supabase (V1, simplification). Le bug `emailRedirectTo` pointant vers `/reset-password` est inerte tant que c'est désactivé.
- **Redirect URLs Supabase** : `cosmecheck://`, `cosmecheck://**` ✓ + URLs web pour `cosme-check.com`.
- **Google Cloud OAuth Client (Web)** : `https://rogesnduejmqpxolhbif.supabase.co/auth/v1/callback` autorisé ✓.
- **Distinction nouveau/existant** : `needsOnboarding = !onboardingShown && !isProfileComplete` (`_layout.tsx`). Marche pour les 2 providers.
- **Apple Sign-In (iPhone uniquement)** : `lib/auth/apple.ts` (`expo-apple-authentication`, feuille système, puis `supabase.auth.signInWithIdToken({ provider: 'apple' })`), `usesAppleSignIn: true` dans `app.json`. Bouton « Continuer avec Apple » en PREMIER dans `ProviderButtons` (`components/auth/AuthProviders.tsx`), masqué sur Android. Règle 4.8 couverte.
- Depuis le 28 sept 2026, l'inscription e-mail ne navigue plus : les réponses du parcours d'onboarding s'écrivent (flusher) puis l'AuthGuard route (paywall s'il n'a pas été vu pendant le parcours, sinon l'accueil ; parcours si pas de réponses).

---

## L'offre « gratuit serré » et l'appli refaite autour (01/01/2027) : PRIME sur tout ce qui est écrit plus bas

Demande de Brian : montrer la valeur d'abord, peu de gratuit, tout mesurer. Dossier du chantier : `C:\Chantier\cosmecheck-conversion\` (`OFFRE.md` la règle et les mots, `MESURE.md` ce qu'on regarde et quand, `LIVRAISON-APPLI.md` chaque changement, avant et après).

### La règle
- **Gratuit : tu sais ce qui ne te va pas. Premium : tu sais quoi mettre à la place, pour tous tes produits.**
- **Jamais fermés** : scan, recherche, note, ingrédients, historique, favoris, routine, analyses déjà faites. **L'alerte sur un ingrédient qu'elle évite : toujours, en entier, même sans réponse.**
- 3 produits vérifiés la première semaine (1, plus 2 de bienvenue), puis 1 par semaine, et 1 remplaçant offert par compte. **Rien en dur** : `credit_tiers` et `app_config` (`free_replacements`, `free_welcome_credits`, `paywall_return_days`) lus par `useOfferRules` → `lib/offer/rules.ts`. Brian peut desserrer sans nouvelle version.
- **Une réponse gratuite ne se dépense jamais toute seule** : `usePersonalCheck` rend `ask`, c'est elle qui touche « Vérifier pour ma peau ». Partent seuls : Premium, le produit du parcours, ce qui est déjà payé. `checkForMe` : un seul appel à la fois par analyse, sinon deux réponses partent.
- **Ce qui est annoncé est exactement ce qui s'ouvre** : la même liste donne le nombre et l'écran. Zéro trouvé : pas de bloc, pas d'évènement, on le dit. Jamais de flou sur du vide.
- **Jamais « garde-le » quand ce qu'elle évite est dedans**, quel que soit le score (`KEEP_WARNED`, `compatSummary.avoids`).
- Sans l'accord santé : jamais « pour toi » ni « ta peau », la note sur 20 à la place du score.
- Anciens comptes : ce qui a été analysé avant reste ouvert en entier (`preferences.offer_since`, écrit une fois par `components/offer/OfferSince.tsx`, lu par `madeBefore`).

### Les mots
- La personne lit **« réponse de Perle »**, jamais « crédit » ; « Perle », jamais « Beauty Advisor » ni « conseillère ». Dans le code et la base, `credits` et `advisor` gardent leur nom. Garde-fou : `perleWords.test.ts` relit tout le code.
- **Tous les mots de l'offre, du bilan, de la fiche et de l'accueil sont dans `lib/offer/words.ts`**, et nulle part ailleurs. Jamais « illimité », ni compte à rebours, ni promesse sur la peau, ni « cause ».

### Où sont les choses
- **`openOffer(source, { count, below })`** (`lib/offer/openOffer.ts`) : la SEULE porte vers `/offre`. La source choisit le titre ET part avec chaque évènement de l'achat. Jamais `ROUTES.OFFRE.INDEX` en direct.
- L'écran : `OnboardingPaywall.tsx` dessine ce que rend `offerView` (`lib/offer/view.ts`), à partir de `readOfferPerson` (ses réponses), `buildBilan` (ses produits vérifiés) et `freeFinishDate` (sa vraie date). Un seul chemin pour l'invité et le membre.
- `GOOD_FOR_YOU` = 70 : à partir de là, un produit se garde. Une seule limite partout.
- **Remplaçants** : `findBetter` (`lib/onboarding/alternative.ts`), la même recherche partout (parcours, fiche, routine), sans IA : même rayon et même geste (`lib/catalog/sameUse.ts`), d'abord une marque qu'on trouve ici (`knownBrands.ts`, jamais payée), sans ce qu'elle évite. `useReplacements` ajoute le droit de voir : `askAccess` demande au serveur, `localAccess` décide s'il ne répond pas.
- **« Ton bilan »** : `CreditsExhaustedModal` → `BilanSheet`. Remplace « Plus de crédits ». « Je te préviens lundi » = une notification locale, seulement si elle dit oui (`freeAnswerReminder.ts`).
- **Accueil** : `PlanCard` (`planFor` : une seule chose à faire, un seul bouton rose), `RecentProducts` (`lib/history/recent.ts`), `HomeTools`. Sans nombre de produits déclaré, pas de « sur 5 » : son bilan, ou le scan.
- **Historique** : tous les produits scannés (`scan_events`), une ligne par produit. `lastBigDay` : 5 produits ou plus le même jour → `BigDayCard`.
- **Scan** : un code n'est accepté que lu deux fois de suite (`lib/scan/stableBarcode.ts`), 34 lectures fausses sur 39 codes « inconnus ».
- **Inscription** : le produit du parcours devient sa première analyse, vérifiée (`lib/onboarding/firstProduct.ts`).
- **Ingrédients** : `shownName` (`lib/inci/displayName.ts`) et `InciLine` : le nom français d'abord, l'INCI en petit.
- **Accord santé** : `ConsentForm` sert au parcours et à la fiche (`ConsentSheet`). Texte changé = `CONSENT_VERSION` + 1. Il nomme OpenAI, Anthropic et Mistral, l'ordre réel du relais.
- **Conseils** : `PERSONAL_BLOCKS_VERSION` doit être égale à celle du serveur (`personal-insights/prompt.ts`) : un essai compare. Serveur en ligne avant l'appli, ou en même temps.
- `useIsPremium` : abonnée d'où que vienne la preuve (serveur, magasin, achat à rattacher). Ne jamais relire `tier` seul. `useNoAnswerLine` : la phrase d'un refus là où la feuille ne peut pas s'ouvrir.

### La mesure
- **Liste blanche** `lib/analytics/events.ts` : un évènement, une propriété ou une valeur absents ne partent pas. Jamais une réponse de santé, une promesse choisie, un produit. `offer: 2` sur chaque évènement sépare avant et après.
- Un morceau fermé : `lock_viewed` quand il s'affiche, `lock_tapped` quand l'offre s'ouvre, avec la même source.
- Contrôle d'un essai : `node C:/Chantier/cosmecheck-conversion/mesure/verifier.mjs journal.txt`.
- Pas encore envoyés : sources `return` et `coach`, `how_opened {where: 'app'}`.

### Les couleurs
- **Le rose est la seule couleur d'action.** `accent` a les mêmes valeurs que `rose` : plus de violet. Vert, jaune, orange, rouge = une note, jamais un bouton. Rouge d'une note : `#DC2626`, pas le rose. Or = Premium.
- Un titre de score est en encre (`typography.cardTitle`), sa couleur est dans l'anneau. Un bouton rose ne se colle pas à une alerte rouge.
- **Un seul bouton rose par écran, en haut.** Le reste : `QuietButton` (`components/design/`).
- Fond uni (`BackgroundGlow`), cartes blanches pleines (`WhiteCard`, `GlassCard`) : ni verre, ni flou, ni ronds pastel, ni icône dans une pastille.

### Essayer sur un petit écran
375 x 667, c'est `adb shell wm size 1125x2001; wm density 480`. Une place se mesure après l'arrivée de la marge du haut : `SafeAreaView` la pose juste après la première mise en page (`useIllustrationFit`, `Hooks.tsx`).

---

## Paywall classique (31 déc 2026) : PRIME sur tout ce qui est écrit plus bas sur le paywall

- **Le mur sans sortie (1.0.8 à 1.0.10, du 12 au 31/12/2026) est RETIRÉ** : zéro vente en dix-neuf jours. Décision de Brian : retour au gratuit (5 réponses par semaine le 31/12 au soir, resserré la nuit même : voir la partie du dessus). Ne pas le remettre sans qu'il le demande. Ordre : parcours invité (un scan offert) → son score → son remplaçant offert → **offre AVANT le compte** (étape `paywall`) → s'abonner OU « Plus tard » → compte → accueil.
- **« Plus tard » est obligatoire sur chaque paywall** (`onLater` n'est pas facultatif dans `OnboardingPaywall`) et lisible (0,8 d'opacité, contraste 12:1). Le retour Android vaut « Plus tard ». Dans le parcours il pose `paywallSeen` → `preferences.paywall_shown` : l'offre ne se remontre pas après l'inscription.
- **Plus rien ne lit ni n'écrit `preferences.hard_paywall`** (garde-fou : `softPaywall.test.ts` relit toutes les sources). Côté base, un déclencheur remet la marque à faux quoi qu'écrive une ancienne version.
- **Reprise d'un parcours arrêté** : `lib/onboarding/resume.ts` (`guestResume`). Un brouillon des versions à mur, coincé devant l'offre, la retrouve avec « Plus tard ».
- **Ce que le gratuit donne et ce que Premium ajoute** : voir « L'offre gratuit serré » plus haut. Les nombres sont lus dans `credit_tiers` et `app_config`. Jamais « illimité ».
- **Essai gratuit de 3 jours sur l'ANNUEL** (24/12/2026, version 1.0.10, choix de Brian qui remplace le « pas d'essai » du 31/10) : l'essai passe par le magasin. Mensuel sans essai. App Store : offre d'introduction `FREE_TRIAL` `THREE_DAYS` sur `premium_yearly`, tous les pays, sans date de fin. Play : offre `free-trial` du forfait `yearly`, réservée à qui n'a jamais eu d'abonnement dans l'app (`anySubscriptionInApp`, même règle qu'Apple) ; celle du mensuel reste INACTIVE.
- **Affichage de l'essai** : tout vient de `trialOffer()` (`lib/paywall/prices.ts`), `null` si le magasin ne l'accorde pas à cette personne : l'écran redevient alors celui sans essai, tout seul. Avec essai : prix ANNUEL en grand sur la carte (jamais le prix par jour, Apple 3.1.2), bouton « Commencer mes 3 jours gratuits », dessous « puis 59,99 € par an » et le jour du premier paiement. Rappel local DEUX jours avant la fin (Apple prélève si l'on annule à moins de 24 h). `trial` dans les évènements PostHog : `purchase_completed` + `trial: true` = essai commencé, pas encore d'argent.
- **Échec du magasin** (`checkout_failed`, Guadeloupe 19/12) : l'alerte dit quoi vérifier et propose « Réessayer » et « Moyen de paiement » ; la boucle de réessai vit dans `handlePurchase` (et vérifie d'abord que l'abonnement n'est pas déjà passé). La mesure porte `code`, `name`, `native` et `storefront` (`purchaseErrorTrace`, jamais le message brut).
- **Achat sans compte → rattachement (ne rien simplifier)** : achat anonyme RevenueCat → note `cc-app:purchase-to-link` écrite avant toute navigation (`lib/paywall/pendingPurchase.ts`) → connexion, n'importe laquelle → `PurchaseLinker` : `attachPurchasesTo` (`logIn`, puis `syncPurchases` si le compte était déjà connu de RevenueCat) puis Edge `subscription-sync`, qui DEMANDE à RevenueCat et accorde Premium (n'enlève jamais rien). Essais répétés, à chaque retour dans l'app, jusqu'à confirmation. Tant que la note existe, `/offre` la traite comme abonnée. Webhook `TRANSFER` : un abonnement = un seul compte Premium. Secret Supabase `REVENUECAT_SECRET_API_KEY`.
- **Écriture du parcours à la connexion** (`applyDraft.ts`) : `cancelQueries` avant et après l'écriture, sinon la lecture du profil déjà en vol écrase `onboardingShown` et le questionnaire recommence (bug du 12/12, `onboardingFlushRace.test.ts`).
- **Xcode 27** exigé par Apple en avril 2027 (ITMS-90725) : ne PAS changer l'image EAS sur SDK 54, une app compilée avec Xcode 27 sans cycle de vie UIScene ne démarre pas sur iOS 27. Passer d'abord à Expo SDK 57+.
- Abonné = `tier === 'premium'` OU droit vu par le SDK (`lib/revenucat/entitlementStore.ts`), pour les secondes avant le webhook.
- Qualification (`lib/onboarding/qualify.ts`) : douleurs en choix multiple, `since`, `tried`, `price` (euros perdus = produits arrêtés × prix moyen), points à surveiller dans `compat`. Chaque chiffre vient des réponses. Repris par l'offre (`lib/offer/person.ts`).
- **Mesure du parcours et du paywall** (17/12/2026, `lib/analytics/funnel.ts`, PostHog) : `onboarding_step_viewed` → `paywall_viewed` → `checkout_started` (`_cancelled` / `_failed` / `_blocked`) → `purchase_completed` → `signup` → `purchase_linked`. Jamais une réponse de la personne : tout passe par la liste blanche `events.ts`. En dev : affiché `[mesure]`, pas envoyé. `phReset` seulement sur `SIGNED_OUT`, sinon chaque lancement d'un visiteur compte comme une nouvelle personne.
- Envoi aux magasins : `scripts/publier-store.mjs` (Play, puis Apple) et `scripts/fiches-store.mjs --appliquer --sans-fr-ca`. Monter la version aussi dans `android/app/build.gradle` ET `expo_runtime_version` de `android/app/src/main/res/values/strings.xml`.

---

## Onboarding « Le diagnostic de Perle » (28 sept 2026)

Remplace le carrousel `PreOnboardingCarousel`, l'ancien wizard 12 étapes et l'écran `/consent` (supprimés). Mascotte **Perle** (goutte 3D), assets optimisés dans `assets/images/onboarding/` (sources lourdes dans `assets/New Onboarding/`, non référencées).

- **Un parcours, deux modes** (`components/onboarding/flow/OnboardingFlow.tsx`) : `guest` sur `(preonboarding)` (personne non connectée) et `member` sur `(onboarding)` (connecté sans profil, compte review Apple rejoué).
- **Ordre depuis le 31/12/2026** (`STEP_ORDER`, 18 écrans au lieu de 29, 14 sans l'accord santé) : accroche → prénom → ses problèmes → **scan réel, au 4e écran** → ce que le flacon promet → **verdict devant et derrière, avec la pépite** → accord santé → questions selon le produit (cheveux, corps ou visage) → soucis → depuis quand et déjà essayé → ce qu'elle évite → combien de produits → arrêtés et leur prix → calcul → **score** → **« J'ai trouvé mieux pour toi »** ou « Garde-le » → **offre** (« Plus tard » toujours visible) → **compte**. Une question reste seulement si sa réponse change un écran qu'elle voit ensuite. Les 11 écrans sortis restent dans le code (`RETIRED_STEPS`) et reviennent en une ligne.
- **La promesse** (`lib/onboarding/promise.ts`, `promiseVerdict.ts`) : sans IA, avec des places dans la liste, jamais un pourcentage. « Comment je le sais ? » donne la source (`HowSheet`).
- **Score du parcours** (`steps/Compat.tsx`, `lib/onboarding/compat.ts`) : moteur `composeCompatScore` de personal-insights sur des lignes déterministes, bons points seulement. La couverture des objectifs (`goalsCoverage`, Edge `onboarding-goals`) est sortie du parcours le 31/12/2026.
- **Champs « Autre » placés bas** : jamais `autoFocus`, passer par `useFieldFocus().prepareFocus` (réserve la place du clavier avant le focus, sinon Android `adjustPan` double la remontée).
- **Paywall AVANT le compte (depuis le 28 sept 2026, comme MemoryPilot)** : achat ANONYME RevenueCat autorisé UNIQUEMENT ici (`usePaywallCheckout({ guest: true })` → `purchase(plan, { allowAnonymous: true })` ; partout ailleurs `ensurePurchaseIdentity` bloque). À la connexion, `RevenueCatInit` (`app/_layout.tsx`) appelle `Purchases.logIn(user.id)`, qui rattache l'achat anonyme au compte. Le brouillon garde `paywallSeen` + `purchased` → `preferences.paywall_shown = true` (le paywall ne se remontre pas après l'inscription) et `onboarding.purchasedBeforeAccount`. ⚠️ Trou accepté par le produit : l'événement `INITIAL_PURCHASE` part AVANT le `logIn`, ses `aliases` ne contiennent que l'ID anonyme, donc le webhook l'ignore ; `user_profiles.tier` ne passe `premium` qu'au prochain événement (conversion de l'essai, renouvellement…), dont les `aliases` portent alors l'UUID Supabase. Or l'app lit `profile.tier` (pas le SDK) : pendant l'essai de 3 jours, la personne reste affichée Gratuit. Pour fermer ce trou il faudrait un appel serveur au `logIn` (ex. relire l'abonné via l'API RevenueCat), pas fait. Mode `member` (déjà connecté) : pas d'étape paywall, il vient ensuite via `/offre?fromOnboarding=1`.
- **Brouillon** `lib/onboarding/draft.ts` (mémoire + AsyncStorage, TTL 7 j) → écrit dans `preferences` par `OnboardingDraftFlusher` (racine) dès qu'une session apparaît. `resolveAuthRoute` reçoit `draftPending` et s'abstient pendant l'écriture. Plus de cible `consent`.
- **Logique pure testée** (`lib/__tests__/onboardingPerle.test.ts`) : `steps.ts` (visibilité, consentement refusé = aucune question santé), `content.ts` (textes/réactions), `buildPreferences.ts` (aucune donnée peau sans consentement, union des restrictions), `verdict.ts` (étoiles = `applyColorCap` + `verdictToneFromScore`, comme l'aperçu de scan).
- **Sans compte**, lectures publiques uniquement : `catalog` par EAN, `cosme_check_search_catalog`, `cosme_check_match_inci_batch`, `credit_tiers`. Produits « rien sous la main » = une requête `ean=in.(...)` (`POPULAR_EANS`), pas 6 recherches parallèles (échouaient sur base froide, délai du rôle anon).
- **Logique d'achat** partagée avec /offre : `hooks/usePaywallCheckout.ts`. Rappel de fin d'essai local (`lib/notifications/trialReminder.ts`), 2 jours avant la fin, promis à l'écran seulement si notifs autorisées.
- **Un seul paywall depuis le 28 sept 2026** : `/offre` rend `OnboardingPaywall` partout, toujours ouvert par `openOffer` (« Plus tard » = retour arrière hors onboarding). L'ancienne vue « Plans » (jauge, « 100 crédits/mois » faux) est supprimée. Membre Premium (hors compte review Apple) : vue « Mon abonnement » (statut, renouvellement, résiliation via le magasin).
- **Essai sur iOS** : `introPrice` ne dit PAS si la personne y a droit (ancien abonné). `usePurchases` appelle `checkTrialOrIntroductoryPriceEligibility` (iOS seulement, 4 s max) et `applyTrialEligibility` retire l'essai si le statut n'est pas « éligible » (inconnu ou sans réponse compris, consigne du SDK). Android : Google Play ne renvoie déjà que les offres accessibles.
- Émulateur Android : prix « indicatifs » + « Recharger les tarifs » = normal (« In-app billing API version 3 is not supported on this device », pas de compte Play). Tester l'achat sur un vrai téléphone.
- **Réponses multiples peau** : les écrans visage et corps acceptent plusieurs réponses, mais le profil reste MONO-valeur (`skinTypeFace`, `skinTypeBody`, lus par `analyser/personalization.ts`, `personal-insights/relevance.ts`, advisor). Résolution dans `content.ts` (`resolveFaceSkin` ; `resolveBodySkin` : sensible > très sèche > sèche > mixte) ; le reste part en précision `otherSkinType*` (« Aussi : … », 120 car. max).
- **Motion** : AUCUN ressort ni rebond (demande explicite). Entrées via `components/onboarding/flow/motion.ts` (`fadeUp`, `fadeSide`, `fade`, `softScaleIn`), `ReduceMotion.System`. Haptique via `lib/haptics.ts`. Jamais d'avance automatique après une sélection : l'utilisateur appuie sur « Continuer ».
- **Clavier** : pas de `KeyboardAvoidingView`. `hooks/useKeyboardHeight.ts` ; `keyboardPadding` ajoute la barre de navigation Android, absente de la hauteur annoncée en edge-to-edge.

---

## Performance — caches actifs (NE PAS doublonner)

### AsyncStorage local — purge auto au boot via `CacheJanitor` (`app/_layout.tsx`)
| Clé | Contenu | TTL |
|---|---|---|
| `cosmecheck:analysis_cache` | `AnalyseResponse` keyed by id | 24h |
| `cosmecheck:analysis_row_cache` | `AnalysisRow` complet | 24h |
| `cosmecheck:ai-cache:ingredient-explain` | texte LLM explain | **30j** |
| `cosmecheck:ai-cache:ingredient-exposure` | ligne perso | 1h |
| `cosmecheck:ai-cache:compare-insights` | insights couple A→B | **30j** |
| `cosmecheck:ai-cache:routine-suggest` | suggestions IA, clé = hash routine | 24h |
| `cosmecheck:react-query-cache` | persister RQ | 7j |
| `cosmecheck:pending_inci/source/product_name` | INCI en attente (resume après crash) | — |
| `cosmecheck:last_analysis_id` | shortcut dashboard | — |
| `cw:dailyPicks:<YYYY-MM-DD>` | progrès quotidien quiz | rotation journalière |

### React Query persister
- Module `lib/storage/queryPersist.ts` : predicate `shouldDehydrateQuery` filtre `success` only + blacklist `NON_PERSISTED_ROOT_KEYS` (profil, crédits, recherches, alternatives, remplaçants `better` et `replacement-access`, `appConfig`, photos signées…). (Les clés transients — recherche, alternatives, analyses préchargées par EAN — ne sont PAS persistées : elles gonflaient le blob JSON.parse du cold start, ajout 11 juil 2026.)
- `QUERY_PERSIST_MAX_AGE_MS = 7j`, `QUERY_PERSIST_BUSTER = 'cosmecheck-rq-v3'` (bumper si types changent ; v3 = lignes d'historique datées et notées). L'historique n'est gardé sur l'appareil que jusqu'à 500 analyses et 3 pages de scans.
- `gcTime` du QueryClient aligné sur `MAX_AGE_MS` (sinon caches GC'd avant rechargement).

### Cache serveur (Edge Functions)
- ⚠️ **`Deno.openKv()` est INDISPONIBLE sur le runtime Supabase Edge** (prouvé 11 juin 2026 : `typeof Deno.openKv !== 'function'`). Tout le code KV best-effort (`product-by-barcode/lib/barcodeCache.ts`) **dégrade silencieusement → 0 cache, toujours MISS**. Le `X-Cache: HIT` de `product-by-barcode` **ne se déclenche jamais** en réalité. Pour un vrai cache cross-user : table Postgres, PAS Deno KV.
- `catalog` table — upsert depuis OBF/OPF (cache cross-instance permanent).
- `idempotency` table — TTL 24h, purge cron.
- **Recherche catalogue** : pas de cache serveur dédié — la RPC trigram (~40 ms) + le **buffer cache Postgres** (garde les requêtes populaires chaudes en RAM, partagé entre users) suffisent. Edge Function `catalog-search` testée puis ABANDONNÉE (KV indispo, voir ci-dessus).

### Dérivations client-side (au lieu de fetch)
- Dashboard `RoutineSummary` : dérivé de `useRoutine()` via `summarizeRoutine(items)`. Pas de 2e select sur `routine_items`.
- Compare `routineOverlapSlugs` : dérivé de `useRoutine()`. Plus de fetch routine dans `load()`.
- `daily_picks` : `queryKey: ['dailyPicksCatalog']` (stable, sans date) + `select: pickTodaysItems(rows)` — catalogue persisté 24h, rotation pure client.

### Patterns React Query par écran
- Profil : `staleTime 10 min`
- Routine, dashboard last-analysis, history : `60s` (refetch onMount, ok)
- Crédits : `60s` (blacklist persister, toujours frais)
- Ingrédient (fiche INCI) : `staleTime 24h, gcTime 24h`
- Ingredient products : `staleTime 1h, gcTime 1h`

---

## Légal / compliance stores (juin 2026)

### Éditeur (rempli dans le code)
- **Brian-Clarky BIENDOU**, Entrepreneur individuel
- Adresse : 5 Bis rue Vestrepain, 31100 Toulouse
- SIRET : 919 153 189 00015 | SIREN : 919 153 189
- RCS Toulouse : 919 153 189
- TVA intra : FR33919153189
- Code APE/NAF : 8559B
- Email : contact@cosme-check.com

### Écrans légaux (`app/legal/`)
- `cgu.tsx`, `privacy.tsx`, `mentions.tsx`, `about.tsx` (avec avertissement médical + version app via `expo-constants`).
- Composant partagé : `components/legal/LegalScreen.tsx`.
- Routes : `ROUTES.LEGAL.{CGU,PRIVACY,MENTIONS,ABOUT}`.
- Liens depuis `app/profile/index.tsx` (section "Informations légales" + disclaimer médical inline).

### app.json — permissions OK
- iOS : `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, `ITSAppUsesNonExemptEncryption: false`.
- Android : `CAMERA`, `VIBRATE`.
- Plugins `expo-camera` + `expo-image-picker` avec strings FR.

### Bloqueurs avant submission
- 🟠 Privacy Policy hostée publiquement sur `cosme-check.com/privacy` (Apple Connect exige URL en plus de l'in-app).
- 🟠 Domaine `cosme-check.com` à acheter si pas fait + email `contact@` actif.
- 🟠 D-U-N-S Number gratuit pour s'inscrire Apple Developer en "Organization" (recommandé pour afficher "Cosme Check" comme éditeur store) — https://developer.apple.com/enroll/duns-lookup/.

---

## RevenueCat (en cours, SDK pas encore branché)

- Project "Cosme Check" créé.
- **Framework à choisir** : Expo (pas React Native).
- **Install** : `npx expo install react-native-purchases` (PAS `-ui`).
- **Entitlement** : renommer `Cosme Check Pro` → **`premium`** dans le dashboard RC pour matcher `user_profiles.tier`.
- **Paywall** : garder `app/offre/index.tsx` (UI custom, matche design system), NE PAS utiliser `RevenueCatUI.presentPaywall()`.
- Sandbox API key déjà fournie.
- **Encore à faire** :
  1. `Purchases.configure({apiKey})` au boot dans `_layout.tsx`.
  2. Brancher CTA du paywall sur `Purchases.purchasePackage(pkg)`.
  3. Edge Function webhook RC → flip `user_profiles.tier = 'premium'` quand `INITIAL_PURCHASE`/`RENEWAL`/`CANCELLATION`.
  4. Côté `offre/index.tsx` : lire `?fromOnboarding=1`, afficher bouton "Plus tard" → `TABS.HOME`. **Paywall obligatoire skippable** (Apple §3.1.1).

---

## Design system

- Tokens dans `constants/*` uniquement. Pas de couleurs hardcodées.
- Inter (`fontFamilies.{regular,medium,semiBold,bold}`), `typography.h1..h4`, body, small, xs, button.
- Cartes :
  - **`WhiteCard`** = défaut. Fond blanc opaque + ombre douce.
  - `NeuCard` : ancienne carte en relief, plus utilisée par aucun écran.
  - `GlassCard` : le nom est resté, mais c'est une carte blanche **pleine** depuis le 01/01/2027 (plus de verre ni de flou).
- Couleurs clés : `rose` (#F43F5E, la seule couleur d'action), `roseDeep` (#E11D48, texte rose), `accent` = mêmes valeurs que `rose`, `rating.{vert,jaune,orange,rouge}.{DEFAULT,bg,text,ink}` = les notes, `gold` = Premium.
- Offre : haut en encre avec ses produits, corps crème, prix collés en bas (`components/offer/theme.ts`). **PAS** de dégradé rose vers violet.

---

## Patterns récurrents

### Boutons : retour haptique + mini-transition (28 sept 2026, OBLIGATOIRE)
- Tout bouton passe par `components/shared/HapticPressable.tsx`, importé sous le nom `Pressable` : `import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'`. Jamais `Pressable` de 'react-native' pour un bouton.
- Vibration à l'activation (onPress / onLongPress, jamais au simple toucher : pas de vibration en faisant défiler). Dosage par UTILITÉ (`haptic`, cf. `lib/pressFeedback.ts`) : `primary` action phare (Analyser, Ajouter à ma routine, Continuer), défaut `secondary` (carte, ligne, lien, retour, fermer), `selection` (onglet, filtre, puce, case, bascule), `warning` (destructif SANS ConfirmDialog), `none` + `pressScale={false}` (fond de modale, zone qui bloque la propagation).
- Mini-transition automatique (rétrécissement 0,97 en fondu, sans rebond) si le bouton n'a pas déjà son effet (style ou enfants en fonction de `pressed`).
- `PressableScale` (`components/design/motion.tsx`) : `haptic` explicite (défaut `none`, certains écrans vibrent déjà eux-mêmes). Hors Pressable (Switch, gestes) : `fireHaptic(level)`.

### Barre du bas et en-têtes (refonte 28 sept 2026)
- Onglets : Accueil · Routine · [Scan] · Historique · **Profil** (`app/(tabs)/profil.tsx` → `components/profile/ProfileScreen` `inTab`). L'ancien onglet Promesses n'existe plus : `/profile` redirige vers l'onglet, `ROUTES.PROFILE.INDEX` = `/(tabs)/profil`, `ROUTES.TABS.PROMESSES` = `/(tabs)/history?tab=promesses`.
- `components/shared/ScreenHeader.tsx` : titre h3 + `CreditsPill` à droite (remplaçable par `right`) + `below` (bloc sous le titre) + filet `#c5ccd6`. Plus de place réservée à droite (`menuSpace` obsolète, défaut false). **Sticky** hors ScrollView.
- **Historique** : « Comparer » à droite du titre (pas de crédits), puis `SegmentedControl` Analyses / Favoris / Promesses (pilule encre qui glisse). L'onglet Promesses rend `components/promesses/PromessesList`.
- `CreditsPill` : pilule blanche bordée gris, « N réponses » (rose quand il en reste peu). À 0, elle ouvre « Ton bilan », pas l'offre.

### Plus de menu latéral (supprimé le 28 sept 2026)
L'ancien `BurgerMenu` (icône silhouette en haut à droite + tiroir) n'existe plus. Tout ce qu'il contenait est ailleurs : onglets (Accueil, Routine, Historique, Profil), bouton flottant Beauty Advisor (`components/navigation/AdvisorFAB.tsx`, avec Perle), et la page Profil (crédits, offre Premium, annuaire des ingrédients, déconnexion). Ne pas le recréer.

### Ouverture du Beauty Advisor en cercle (29 sept 2026)
- Tap sur Perle : 3 disques (rose, rose pâle, fond `colors.bg`) sortent de sous le bouton et grandissent en vagues vers le centre jusqu'à couvrir l'écran (`components/navigation/AdvisorReveal.tsx`, monté dans `app/(tabs)/_layout.tsx` entre les onglets et le bouton). La page est poussée à 80 % (fondu natif 300 ms, `animationDuration` dans `app/_layout.tsx`), puis ses éléments entrent l'un après l'autre (`listEntering`, pas `ADVISOR_ENTER_STEP` = 80 ms : en-tête, sous-titre, résumé profil, conversation, suggestions, saisie).
- Les disques RESTENT déployés sous la page Advisor : au retour (bouton, geste, retour Android), la fin de transition de la route `(tabs)` (`transitionEnd`, filet de 900 ms au focus) les rétracte dans Perle. Pas de `transparentModal` exprès : il ferait passer `advisor/recommendations` en feuille modale sur iOS et supprimerait le geste retour.
- Géométrie pure testée : `lib/navigation/advisorReveal.ts` (`advisorReveal.test.ts`). Disques = transformations seulement (pas de masque, pas de relayout). « Réduire les animations » : navigation directe. L'entrée par la carte de l'accueil garde le simple fondu.

### Stabilité iOS (29 sept 2026, NE PAS DÉROGER)
Audit après « pages blanches, barre sur Accueil mais contenu de Routine figé » sur le build iOS 10.
- **Jamais `freezeOnBlur` ni `enableFreeze`** : react-native-screens 4.16 gèle un écran dans le même rendu que sa désactivation si deux navigations se suivent (issue #4518). Garde-fou : `lib/__tests__/noFreezeOnBlur.test.ts`. Boucles décoratives : `useScreenActive`.
- **Plafond réseau par défaut** (`lib/supabase/fetchTimeout.ts`, branché dans `client.ts`) : fonctions 60 s, REST 30 s, `/auth/v1/logout` 8 s, seulement si l'appel n'a pas son propre `signal`/`timeout`. IA enchaînées (coherence, promesse) : `timeout: LONG_AI_TIMEOUT_MS`. Advisor : `ADVISOR_TIMEOUT_MS`, et aucune relance bloquante après une réponse 200 (le crédit est déjà débité).
- **Toute nouvelle page** : `export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'` (une erreur remplace la page, pas toute l'app).
- **Feuille crédits globale interdite dans une fenêtre** (pageSheet, `presentation: 'modal'`) et pour les chargements automatiques : iOS refuse de la présenter. Utiliser `isNoCreditsResponse` (`lib/credits/exhaustedStore.ts`) + message et « Voir Premium » locaux. `CreditsExhaustedModal` se referme seule si iOS refuse (surveillance `onShow` 1,5 s).
- **Anti double appui** : `HapticPressable` et `PressableScale` ignorent un 2e appui sur le même bouton sous 400 ms (sauf `selection`, rôles case/radio/interrupteur/onglet). `useAndroidBack` suit le focus : jamais de `BackHandler` global.
- **`updateProfile`** : optimiste, retour arrière si l'écriture échoue (sauf `keepOnError`, réservé à `paywall_shown`), refus si le profil n'est pas chargé (sinon l'upsert remplacerait toutes les préférences).
- **Listes d'analyses** : `invalidateAnalysisLists` après création, renommage, suppression. Historique : retour sur « Analyses » seulement au tap de l'onglet.
- **Parcours invité** : « Se connecter » fait `replace` (le parcours ne reste plus monté sous les onglets). Sorties vers les onglets : `dismissTo`, jamais `<Redirect>`/`replace` depuis la pile.

### Plus de réponse de Perle (ex « Crédits épuisés »)
- `components/shared/CreditsExhaustedModal.tsx` (montée à la racine) rend **« Ton bilan »** (`components/offer/BilanSheet.tsx`) : ses produits vérifiés et leur score, ce qu'il reste, « Finir aujourd'hui » → `openOffer('credits')`, « Continuer lundi ». Premium : « Compris ».
- Ouvrir via `showCreditsExhausted()` ou `handleNoCreditsResponse(error, response)` (`lib/credits/exhaustedStore.ts`). Un 429 n'est un refus de crédits QUE s'il porte `code: 'no_credits'` ou `credits` (`lib/credits/noCreditsCore.ts`) : le rate-limit IP du gate répond aussi 429, sans l'un ni l'autre.
- Actions de l'utilisateur → feuille. Bloc d'une page (carte « Est-ce qu'il te va ? ») → bloc fermé avec son vrai nombre, pas de feuille.
- Serveur : `gate()` débite AVANT l'IA. `advisor-agent` n'accepte `charge:false` / `model` / `reasoning_effort` qu'avec la clé service EXACTE en en-tête `x-admin-key` (`isServiceKey`, scripts d'éval). Pas `isAdminCaller` : la fonction tourne en `verify_jwt = false` et cet en-tête n'est vérifié par personne, un JWT « service_role » forgé passerait. `advisor-chat` refuse (503) si le débit ne répond pas.

### Restrictions
Tout en haut de la carte « Est-ce qu'il te va ? » (`CompatibilityCard`) : en rouge et en entier s'il y en a, « Rien de ce que tu évites » sinon. Visible avec ou sans réponse gratuite, avec ou sans vérification. Un même ingrédient ne compte qu'une fois (`lib/restrictions/group.ts`).

### Promesses (onglet « Promesses » de l'Historique, `PromessesList`)
Anneau circulaire SVG (rayon 23, stroke 5, rotation -90°). Seuils : ≥80 vert, ≥60 jaune, ≥35 orange, <35 rouge (`components/promesses/tone.ts`). Long-press 350 ms → suppression.

### Flow Scan (refactor majeur — pas de tabs, chaque mode = UI dédiée)
1. FAB dans `BottomTabBar` → `ScanMethodSheet` (bottom sheet, 5 options : barcode, photo, manual, link badge NEW, search).
2. → `navigation.navigate('scan', { mode })` → `app/(tabs)/scan.tsx` route DIRECTEMENT vers la bonne UI plein écran (PAS de tabs segmentées en haut).
3. Chrome partagé : **`components/scan/ScanFrame.tsx`** (X close gauche + titre centré, thèmes `light` ou `dark`).
4. Mapping :
   - `barcode` → `BarcodeScanner` caméra plein écran (close X blanc semi-transparent overlay).
   - `photo` → `PhotoOcrFlow` dans `ScanFrame theme="dark"` (#0B0B0F). 2 photos Devant (option) + Dos. `ocr-scan` reçoit `image_back` + optional `image_front`, renvoie texte INCI + metadata front (marque/nom auto pré-remplis).
   - `link` → `PasteLinkFlow` dans `ScanFrame` light. 4 étapes : input URL → fetching → preview (image/marque/nom/INCI) → confirm. Edge Function `ecommerce-scrape`.
   - `manual` → `ManualInciInput` dans `ScanFrame` light. Textarea + nom + compteur live `parseInciList`.
   - `search` → `ProductSearchMode` dans `ScanFrame` light (voir ci-dessous).
5. Tous aboutissent à `launch(source, inci, extra?)` → `runAnalysis()` → `router.replace('/analyse/[id]')`.
6. **`RunAnalysisParams.source`** = `'barcode' | 'ocr' | 'search' | 'manual' | 'link'`. `RunAnalysisParams.sourceUrl` + `imageUrl` propagés pour link et search.

### ProductSearchMode (catégories + recherche + recherche approfondie)
`components/scan/ProductSearchMode.tsx` — 4 vues dans un seul composant :
1. **Grille catégories** (défaut) : 12 catégories du catalogue, icônes Ionicons monochrome (Coiffure→`cut-outline`, Maquillage→`color-palette-outline`, …). RPC `cosme_check_get_category_counts` cachée 1h.
2. **Sous-catégories** (tap sur catégorie) : tri par count décroissant.
3. **Browse produits** (tap sur sous-catégorie) : grille paginée 24/page via `cosme_check_browse_subcategory`.
4. **Search results** (`query.length ≥ 2`, debounce 350 ms) : RPC `cosme_check_search_catalog` (trigram indexé, insensible casse/accents/ordre) **wrappée dans `queryClient.fetchQuery`** (clé normalisée via `lib/catalog/searchCache.ts`, `staleTime 60s`) → recherche équivalente retapée = 0 appel DB côté appareil.

**Recherche approfondie internet (MANUELLE, gratuite depuis le 01/01/2027 : 1 par jour en gratuit, 10 en Premium, comptée par le serveur, réponse 429 `daily_limit`)** : on ne lance PLUS la cascade `product-suggest` (OBF/INCIDecoder/OpenAI/DDG) automatiquement (protège les quotas API à grande échelle). Quand le catalog est vide → bouton « 🌐 Recherche approfondie sur internet ». Un produit qui manque à NOTRE base ne lui coûte rien.

Breadcrumb "Catégories › X › Y", barre recherche sticky en haut.

### PromesseFlowModal — flow auto "Analyser la promesse"
`components/promesses/PromesseFlowModal.tsx` — `Modal presentationStyle="pageSheet"` ouverte au tap "Voir l'analyse de la promesse" depuis `/analyse/[id]`. State machine :
1. `identifying` → `promesse-identify` (LLM trouve candidats produits internet).
2. `pickCandidate` → liste avec marque/nom/hostname/% confiance.
3. `fetchingDescription` → `promesse-fetch-description` (scrape + LLM extrait promesse).
4. `manualPromise` (fallback si notFound) → textarea min 30 / max 4000 chars.
5. `runningCoherence` → `coherence-analyze` `{ analysis_id, description }` → `{ id, result }`.
6. `redirecting` → `router.push('/promesses/[id]')`.
7. `error` → retry + fallback wizard manuel `/promesses/nouvelle`.

### Synthèse IA — remplacée par les 3 blocs personnalisés (juil 2026)
- L'ancienne `SynthesisCard` (spinner + Edge Function `synthesis` au tap "Voir l'analyse complète") est SUPPRIMÉE (code mort retiré le 11 juil 2026).
- Remplacée par les **3 blocs IA personnalisés** (`PersonalBlocksList`, Edge `personal-insights`) : gardés dans `result_json.personalBlocks`, demandés par le bouton « Vérifier pour ma peau » (1 réponse de Perle), jamais à l'ouverture en gratuit.

### Image produit (cache 3 niveaux — pas de colonne DB)
- `lib/storage/productImageCache.ts` :
  - `cacheProductImage(analysisId, url)` — TTL 30j, max 500 entrées.
  - `getProductImage(analysisId)` — instant.
  - `resolveAndCacheProductImage(analysisId, brand, name)` — fallback catalog : si miss → 1 appel RPC `cosme_check_search_catalog` (trigram indexé) → cache → 0 appel ensuite.
- Propagation `imageUrl` depuis `ProductSearchMode` / `PasteLinkFlow` jusqu'au cache après `runAnalysis` succès.
- `AnalyseDetailScreen` lit via `resolveAndCacheProductImage(id, state.brand, state.productLabel)` au montage → pass à `AnalysisResultPanel.productImageUrl` → `BigScoreCard.imageUrl`.
- `expo-image cachePolicy="memory-disk"` sur le rendu → binaire local persistant.
- **Visionneuse plein écran** (28 sept 2026) : `components/shared/ImageViewerModal.tsx`, branchée sur la vignette de `/analyse/[id]`. L'image s'agrandit depuis la vignette (`originRect` mesuré par `measureInWindow`, `imageSize` pris au `onLoad` de la vignette), pincement x5, double-tap x2,5, déplacement borné avec inertie, fermeture par X / retour / tap sur le fond / glisser vertical. Aucun ressort (timings seulement). À réutiliser pour toute autre photo à agrandir.

### Cache row analyse
`AnalyseDetailScreen` lit `getCachedAnalysisRow(id)` d'abord, fallback `getAnalysisById(id)`, puis `cacheAnalysisRow(row)`. Invalidé par `invalidateCachedAnalysisRow(id)` après rename/delete dans `history.tsx`.

---

## Tests

- **2 301 essais, 153 suites** (au 01/01/2027). Lancer : `npx jest --config jest.config.js --no-coverage`.
- Env **node** (pas RN). Tests dans `lib/__tests__/`.
- Logique pure extraite pour testabilité :
  - `lib/storage/cacheCore` (TTL, purge)
  - `lib/storage/queryPersist` (predicate persister)
  - `lib/catalog/searchCache` (normalisation clé casse/accents/ordre + dédoublonnage fetchQuery)
  - `lib/storage/aiCache` (hash routine, namespaces, round-trip via AsyncStorage mocké)
  - `lib/routine/summary` (dashboard)
  - `lib/routine/compareOverlap` (compare)
  - `lib/dailyPicks/select` (déterminisme rotation)
  - `components/ingredient/loadState` (dérivation état IngredientDetail)
  - `supabase/functions/advisor-chat/routineNormalize` (forme RPC ↔ legacy)
- Mocks `AsyncStorage` via `jest.mock('@react-native-async-storage/async-storage', ...)`.

---

## Commands

```bash
npx tsc --noEmit                                   # typecheck (doit être 0 erreur)
npx jest --config jest.config.js --no-coverage     # tests
npx expo install <pkg>                             # ajouter dep (versions Expo-compatibles)
npx expo run:ios                                   # dev natif (requis pour RC, expo-image, etc.)
supabase functions deploy <name>                   # deploy edge function spécifique
```

Migrations DB : via Supabase MCP `apply_migration` (avec `name` snake_case + `query`). Toujours `list_migrations` + `list_tables` avant DDL.

---

## Outils MCP

- **Supabase MCP** : `execute_sql` (lecture), `apply_migration` (DDL), `get_advisors` (security/perf), `list_migrations`, `list_tables`. Project `rogesnduejmqpxolhbif` = prod ; toujours confirmer avant DDL.

---

## Avertissements DB connus (advisors Supabase, juin 2026)

- 🔴 RLS désactivée sur `rate_limits`, `idempotency`, `error_log` — **intentionnel** (accès server-role uniquement). Si on veut nettoyer l'advisor : `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` sans policy (deny-all équivalent à l'état actuel).
- 🟠 `cleanup_*` functions executables par anon/authenticated — à `REVOKE EXECUTE FROM anon, authenticated` (cron tourne en `postgres`, ça ne casse rien).
- Beaucoup d'autres WARN sur `search_path` mutable et SECURITY DEFINER exposés — pré-existants, à traiter en lot à part.

---

## Note unique par produit (28 sept 2026, NE PAS DÉROGER)

- **La note d'un produit = moteur pastille (`analyser/score.ts`) sur les ingrédients AFFICHÉS par la fiche** (≥ 50 % identifiés), sinon la note catalogue. Tous les écrans lisent la même valeur ; aucun recalcul à l'affichage.
- En base : `cosme_check.f_pastille_score(items)` (port SQL exact du moteur), trigger `trg_align_catalog_from_analysis` (product_analyses → catalog + sidecar), trigger `trg_propagate_catalog_score` (catalog → historique `analyses`, `product_analyses.score`, sidecar, Pépites). Migrations `supabase/migrations/20260928_*.sql`.
- Alternatives et Pépites : uniquement des produits avec `product_analyses` (note vérifiée : la carte == la fiche). Pépites : note réelle (plus d'arrondi).
- Fiche sans code-barres : jamais la note d'un produit trouvé par le nom (`resolveCatalogIdentity().source === 'ean'` requis).
- Prod = instance **Small** : aucun calcul plpgsql sur une table entière, `set statement_timeout` sur toute requête longue, écritures par lots (une requête lourde a mis la base hors service 1 h 10 le 28 sept).
- E2E : `node scripts/note-unique-e2e.ts`. Captures : `captures-2026-09-28-notes-alternatives/`.

## Historique récent (juin 2026)

### Optimisation recherche produits — scalabilité 10k users (11 juin)
- **Phase 1 — Index SQL (déployé prod)** : `cosme_check_search_catalog` faisait un **Parallel Seq Scan sur 405k lignes = 2 224 ms** (index trigram inutilisé : construit sans `lower()` + prédicat `NOT EXISTS(... NOT LIKE)` non-indexable). Réécrite en plpgsql avec prédicats positifs `LIKE '%token%'` par token, index GIN `catalog_search_unaccent_trgm` sur `lower(f_unaccent(brand||' '||name))` → **insensible casse/accents/ordre**, **~40 ms à chaud**. `word_similarity` retiré du tri (recalcul par ligne = +1–1,4 s sur requêtes larges) → tri `score DESC, count_total DESC`. Surcharge 2-args supprimée. Index trigram aussi ajouté sur `product_inci_cache`. Migrations : `search_catalog_use_trgm_index_phase1`, `search_catalog_drop_word_similarity_sort`, `search_catalog_accent_insensitive`.
- **Phase 2 — React Query (client)** : recherche wrappée dans `queryClient.fetchQuery` (`staleTime 60s`), clé normalisée `lib/catalog/searchCache.ts` (casse/accents/ordre). `catalog-search` ajouté au blacklist persister. Tests `lib/__tests__/catalogSearchCache.test.ts` (15, dont preuve dédoublonnage réel).
- **Phase 3 — Recherche approfondie manuelle** : suppression du déclenchement AUTO de `product-suggest`. Bouton manuel + débit 1 crédit (`deep_search`) + upsell Premium si épuisé. Protège les API externes du rate-limit fournisseur.
- **Phase 4 — Cache cross-user** : **Deno KV indisponible sur Supabase Edge** (découverte). Edge Function `catalog-search` testée (rate-limit 30/min OK, mais cache KV = no-op) puis ABANDONNÉE. On reste sur la RPC directe + buffer cache Postgres (cross-user gratuit). Cf. note ⚠️ section "Cache serveur".
- Test obsolète `barcodeFlag.test.ts` corrigé (mode catalog-only). Suite : **286 tests, 27 suites**.

### Refonte scan + UX (3 juin)
- **Scan refactor majeur** : `ScanSheet.tsx` supprimé. `scan.tsx` route directement vers chaque méthode plein écran via `?mode=X`. Pas de tabs segmentées en haut.
- **Nouveau `ScanFrame`** : chrome partagé (X close + titre + thèmes light/dark).
- **`PhotoOcrFlow`** : thème dark sur mobile (#0B0B0F). 2 photos Devant (option, marque/nom) + Dos (obligatoire, INCI). Propagation `brand` + `productName` détectés.
- **`PasteLinkFlow`** : nouveau composant 4 étapes (input/fetching/preview/error). Source `'link'` ajoutée à `RunAnalysisParams.source` + `AnalysisSource` (storage).
- **Edge Function `ecommerce-scrape`** : portée depuis le web (SSRF guard, JSON-LD, meta-tags, LLM extract via GPT primary / Mistral fallback). Cache via `ai_cache` (préfixe `ecommerce-scrape:v1:`). **Déployée en prod** (id `30c77561-…`, version 1).
- **`ProductSearchMode`** : récriture complète. Grille catégories (12 catégories, icônes Ionicons monochrome) + drill-down sous-catégories + browse paginé + fallback internet auto via `product-suggest` avec badge "Trouvé sur internet".
- **`PromesseFlowModal`** : implémentation complète (était un stub spec). Flux auto `promesse-identify` → `promesse-fetch-description` → `coherence-analyze` → redirect. Lié depuis `app/analyse/[id].tsx` au tap "Voir l'analyse de la promesse".
- **Synthèse lazy** : `analyser` envoie `withSynthesis: false`. Génération via `synthesis` Edge Function au tap "Voir l'analyse complète" (avec spinner). Persistée dans `result_json.synthesis` → instant ensuite.
- **Image produit dans BigScoreCard** : nouveau `lib/storage/productImageCache.ts` (AsyncStorage + fallback RPC catalog). Slot 110×110 à gauche, demi-donut 160px à droite. Score numérique et libellé tonal RETIRÉS (à la demande user).
- **`AnalysisResultPanel`** : réorganisation — Synthèse remontée, Liste ingrédients devenue preview qui ouvre une Modal dédiée (avec filtres). Nouvelle prop `analysisId` pour lazy synthesis + `productImageUrl`.
- **Écran d'analyse** : pilule blanche "← Retour" en haut. Titre + chip catégorie pleine largeur. 2 CTA "Voir l'analyse de la promesse" (vert) / "Ajouter à ma routine" (rose). Pilule blanche "Partager + jauge 5 pastilles" plus bas.
- **`VerdictGauge`** : pastilles agrandies (40→52 active, 28→32 inactive), réparties via `flex: 1 + space-between`.
- **`DailyPicksCard`** : quizz/idée reçue du jour sur dashboard. Sélection déterministe (`pickTodaysItems`), progrès AsyncStorage `cw:dailyPicks:YYYY-MM-DD`.
- **Bottom tab bar** : fond blanc opaque (plus de blur/gradient rose), item actif = bulle ronde 40px ombre douce.
- **`WhiteCard`** étendu à : dashboard (TipCarousel, LastAnalysis, Routine), routine (toutes stats), history rows, promesses list, ingredient stats, 9 cartes promesse detail (GlassCard supprimé partout dans analyse + promesse + ingredient/StatCard + home).
- **`SearchBar`** restylée : pilule blanche, drop shadow doux, focus rose, hauteur 48.
- **Historique** : layout reorganisé avec demi-donut 88px + titre + date top-right + CTA outlined "Analyser la promesse" + kebab. Badge score `ColorBadge` retiré (sur demande).
- **Cartes Promesses** : conversion ScrollView (pour section "Trouvé internet" + résultats catalog dans une vue).
- **Pipeline INCI parser confirmé conforme** : Mistral primary → GPT fallback → traditional `parseInciList` → rescue split GPT-4o-mini. Aucune modif nécessaire.
- **Code-barres audit** : déjà 100% conforme web, indépendant cosme-check.com via `product-by-barcode` Edge Function. Pas encore `imageUrl` (à propager côté Edge).

### Audit perf + optimisations (2 juin)
- Cache local `analysis_row_cache` lu par `AnalyseDetailScreen` (TTL 24h, +invalidation rename/delete).
- React Query persister (AsyncStorage, 7j, blacklist `credits`+IA).
- Cache AsyncStorage pour Edge Functions IA : `ingredient-explain` (30j), `ingredient-exposure` (1h), `compare-insights` (30j), `routine-suggest` (24h, clé = hash routine).
- `IngredientDetailScreen` migré vers `useQuery` (staleTime 24h ingrédient + 1h produits).
- Dashboard : `RoutineSummary` dérivé du cache `useRoutine` (suppression 2e select).
- `daily_picks` : queryKey stable `['dailyPicksCatalog']` + `select: pickTodaysItems` client-side.
- Compare : `routineOverlapSlugs` + `buildCompareBonASavoir` purs, branchés sur `useRoutine`.
- `<Image>` RN → `expo-image` sur `BigScoreCard` + `IngredientProductRow` (`cachePolicy="memory-disk"`).
- `CacheJanitor` au démarrage (`clearExpiredCache` + `clearExpiredAiCache` non-bloquants).
- Migration `routine_tags_rpc` appliquée (v2 avec garde `jsonb_typeof`). `advisor-chat` utilise la RPC avec fallback gracieux.
- `product-by-barcode` : cache Deno KV TTL 12h (incluant NOT_FOUND).
- **Skip** : `tips.ts` externalize (gain 5KB sur 10MB, ROI nul). `coherence-analyze` overfetch — false positive (utilisé via `parent.items`).

### Compliance & légal (2 juin)
- 4 écrans légaux créés + composant `LegalScreen` partagé.
- Section "Informations légales" + disclaimer médical inline dans `Profil`.
- Routes `ROUTES.LEGAL.*` ajoutées + screens registered dans `_layout.tsx`.
- Données éditeur réelles injectées (BIENDOU Brian-Clarky, SIRET, RCS, TVA).
- `app.json` permissions caméra/photos déjà conformes (Apple/Play).

### Audit auth (2 juin)
- Flow email + Google validé en prod (43 users, 22 Google).
- Trigger DB confirmé (`handle_new_user`).
- Apple Sign-In identifié comme bloqueur App Store (à faire avant submission iOS).

### Antérieur (mai-juin 2026)
- Headers des 4 onglets harmonisés via `ScreenHeader`.
- Burger menu rond → 3 points verticaux.
- RPC `cosme_check_get_credits` fix (latest `daily_limit`).
- Promesses : refonte cartes anneau SVG.
- Analysis : `GlassCard/NeuCard` → `WhiteCard` partout.
- Hero Premium : gradient rose→violet → fond crème uni.
- Scan FAB → `ScanMethodSheet` bottom sheet.
- Ajout `RestrictionsOkBadge`.
