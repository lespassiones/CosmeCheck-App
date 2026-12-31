/**
 * Un code-barres n'est accepté que lu DEUX FOIS DE SUITE à l'identique.
 *
 * POURQUOI : la caméra lit parfois un code faux dont la clé de contrôle est
 * juste (chiffres de gauche inventés, morceau d'un code plus long). Relevé du
 * 31/12/2026, scans d'une utilisatrice en magasin : sur 39 codes « pas dans
 * notre base », 34 étaient des lectures fausses, souvent suivies du vrai code
 * une ou deux secondes plus tard. Vérifier la clé ne les arrête pas ; relire le
 * même code, si.
 *
 * POURQUOI 1 200 ms : `expo-camera` retient pendant 500 ms un évènement
 * STRICTEMENT identique au précédent (`EventThrottleMs`, position du code
 * comprise). Téléphone tenu à la main, la position bouge et la deuxième lecture
 * arrive à l'image suivante (quelques centièmes de seconde). Téléphone posé,
 * elle n'arrive qu'après 500 à 700 ms : la fenêtre doit la laisser passer.
 *
 * iOS annonce une même image deux fois (`ean13` et `upc_a` sont le même type
 * pour lui). Ces deux évènements sont strictement identiques : la retenue de
 * 500 ms avale le second. Deux lectures reçues ici viennent bien de deux images.
 *
 * Un code lu mais jamais confirmé n'est PAS un produit inconnu : on aide la
 * personne à viser (`struggling`), on n'écrit jamais « pas dans notre base ».
 */
export const STABLE_READ_WINDOW_MS = 1200

/** Après ce temps sans confirmation, on écrit « Approche un peu ». */
export const STRUGGLE_AFTER_MS = 2500

/** Sans aucune lecture pendant ce temps, la personne vise autre chose : on repart de zéro. */
export const STRUGGLE_FORGET_MS = 6000

/** Ce que l'écran affiche quand le code n'est jamais confirmé. */
export const STRUGGLE_TITLE = 'Approche un peu'
export const STRUGGLE_TEXT = "Je n'arrive pas à lire le code."
/** Les deux en une ligne, quand l'écran n'a pas de titre. */
export const STRUGGLE_LINE = "Approche un peu, je n'arrive pas à lire le code."

/** Mesure d'un scan : jamais le code, seulement ce qu'il a fallu pour le lire. */
export interface ReadTally {
  /** Lectures reçues jusqu'à la confirmation, elle comprise. */
  reads: number
  /** Lectures différentes de celle d'avant : autant de codes faux arrêtés. */
  contradictions: number
  /** « Approche un peu » a été affiché avant la confirmation. */
  helped: boolean
}

export interface StableBarcodeReader {
  /**
   * À appeler à chaque lecture de la caméra. Rend le code quand cette lecture
   * répète la précédente, sinon `null`. Tant que le même code reste dans le
   * cadre, chaque lecture le rend de nouveau : à l'appelant d'ignorer un
   * produit déjà affiché.
   */
  read: (code: string, now: number) => string | null
  /** Décompte depuis la première lecture du code qui vient d'être accepté. */
  tally: () => ReadTally
  /** Des lectures arrivent depuis un moment, aucune n'est confirmée. */
  struggling: (now: number) => boolean
  /** Oublie la dernière lecture (caméra rouverte, écran quitté). */
  reset: () => void
}

export function createStableBarcodeReader(windowMs: number = STABLE_READ_WINDOW_MS): StableBarcodeReader {
  let last: { code: string; at: number } | null = null
  /** Code accepté, encore dans le cadre : ses relectures ne comptent plus. */
  let accepted: string | null = null
  let since = 0
  let count: ReadTally = { reads: 0, contradictions: 0, helped: false }

  const restart = () => {
    accepted = null
    count = { reads: 0, contradictions: 0, helped: false }
  }

  return {
    read(code, now) {
      const previous = last
      last = code ? { code, at: now } : null
      if (!code) return null
      // Écart négatif : l'heure du téléphone a reculé, on repart de cette lecture.
      const gap = previous ? now - previous.at : -1
      const repeated = previous?.code === code && gap >= 0 && gap <= windowMs
      if (repeated && accepted === code) return code

      if (accepted !== null || gap < 0 || gap > STRUGGLE_FORGET_MS) restart()
      if (count.reads === 0) since = now
      else if (previous && previous.code !== code) count.contradictions += 1
      count.reads += 1
      if (!repeated) return null
      accepted = code
      return code
    },
    tally: () => ({ ...count }),
    struggling(now) {
      if (accepted !== null || last === null || count.reads === 0) return false
      if (now - last.at > STRUGGLE_FORGET_MS || now - since < STRUGGLE_AFTER_MS) return false
      count.helped = true
      return true
    },
    reset() {
      last = null
      restart()
    },
  }
}
