/**
 * `true` quand la caméra lit des codes sans jamais les confirmer : l'écran
 * écrit alors « Approche un peu », jamais « pas dans notre base ».
 *
 * Le lecteur (`lib/scan/stableBarcode`) ne sait pas l'heure qu'il est : on lui
 * demande deux fois par seconde. L'écran ne se redessine que si la réponse change.
 */
import { useEffect, useState } from 'react'

import type { StableBarcodeReader } from '@/lib/scan/stableBarcode'

const EVERY_MS = 500

export function useScanHelp(reader: StableBarcodeReader, scanning: boolean): boolean {
  const [help, setHelp] = useState(false)

  useEffect(() => {
    if (!scanning) return
    const timer = setInterval(() => setHelp(reader.struggling(Date.now())), EVERY_MS)
    return () => {
      clearInterval(timer)
      setHelp(false)
    }
  }, [reader, scanning])

  return help
}
