/**
 * Le mot du bouton « Analyser la promesse » d'une carte de l'historique. Il partage sa
 * ligne avec les cinq étoiles : trop étroit (petit écran, grandes polices), il se
 * raccourcit, et le texte ne rétrécit qu'ensuite.
 */

/** Largeurs des mots en Inter demi-gras 12, mesurées dans la police. */
const ANALYSE = { text: 'Analyser la promesse', width: 126 }
const AGAIN = { text: 'Revoir sa promesse', width: 115 }
const SHORT = 'Sa promesse'

/** Ce qui n'est ni le bouton ni la note : marges de l'écran, photo, écart, bord droit. */
const AROUND = 138
/** Cinq étoiles ne grandissent pas avec les polices ; « Pas encore noté », si. */
const STARS = 78
const NOT_RATED = 94
/** Les côtés du bouton, filet compris. */
export const PROMISE_SIDES = 16

export function promiseLabel(screenWidth: number, fontScale: number, done: boolean, rated = true): string {
  const full = done ? AGAIN : ANALYSE
  const note = rated ? STARS : NOT_RATED * fontScale
  return full.width * fontScale + PROMISE_SIDES <= screenWidth - AROUND - note ? full.text : SHORT
}
