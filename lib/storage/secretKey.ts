/**
 * Ses réponses dans une clé de cache, sans qu'on puisse les relire. Les clés sont gardées
 * sur l'appareil avec le cache (`queryPersist.ts`) : ni sa peau, ni ses allergies, ni ce
 * qu'elle a écrit ne doivent y être en clair, ni y rester si elle retire son accord.
 */
import { hashSeed } from '@/lib/analysis/tierShuffle'

/** Change dès qu'une réponse change. `null` : pas encore de réponses. */
export const secretKey = (answers: unknown): number | null =>
  answers === undefined || answers === null ? null : hashSeed(JSON.stringify(answers))
