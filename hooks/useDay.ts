/**
 * Le jour qu'il est, relu à chaque retour sur l'écran (`active`). Un onglet reste monté
 * des jours entiers : sans ça, « Aujourd'hui » montrerait encore la question d'hier.
 */
import { useEffect, useState } from 'react'

/** `read` : une fonction stable qui dit le jour (`todayKey`, `localDayKey`). */
export function useDay(read: () => string, active: boolean): string {
  const [day, setDay] = useState(read)
  useEffect(() => {
    if (active) setDay(read())
  }, [active, read])
  return day
}
