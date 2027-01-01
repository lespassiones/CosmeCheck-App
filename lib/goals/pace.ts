/**
 * Ne jamais figer l'écran : après chaque produit, `if (pace.due()) await pace.rest()`. Un
 * téléphone lent rend la main plus souvent qu'un rapide, sans rien régler.
 */
const SLICE_MS = 12

export const breathe = (): Promise<void> => new Promise((done) => setTimeout(done, 0))

export function newPace(now: () => number = Date.now) {
  let since = now()
  return {
    due: (): boolean => now() - since >= SLICE_MS,
    rest: async (): Promise<void> => {
      await breathe()
      since = now()
    },
  }
}
