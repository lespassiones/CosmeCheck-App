/** Rejoue `work` après chaque attente de `delaysMs` ; relance la dernière erreur. */
export async function withRetries<T>(work: () => Promise<T>, delaysMs: readonly number[]): Promise<T> {
  for (const delay of delaysMs) {
    try {
      return await work()
    } catch {
      await new Promise((r) => setTimeout(r, delay))
    }
  }
  return work()
}
