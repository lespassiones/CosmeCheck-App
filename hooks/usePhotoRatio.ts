/**
 * Largeur sur hauteur d'une photo, connue une fois qu'elle est chargée. Gardée pour toute la
 * session : au retour sur l'écran, la photo se pose tout de suite comme il faut.
 */
import { useCallback, useState } from 'react'

const ratios = new Map<string, number>()

export function usePhotoRatio(url: string | null): {
  ratio: number | null
  read: (source: { width: number; height: number }) => void
} {
  const [, setRead] = useState<string | null>(null)
  const read = useCallback(
    ({ width, height }: { width: number; height: number }) => {
      if (!url || ratios.has(url) || !width || !height) return
      ratios.set(url, width / height)
      setRead(url)
    },
    [url],
  )
  return { ratio: url ? (ratios.get(url) ?? null) : null, read }
}
