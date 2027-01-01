/**
 * Ses produits gardés en favori (`analyses.favori`) : par le menu d'un produit dans
 * l'historique, ou par « Garder en favori » sur un remplaçant (`useKeepFavorite`).
 *
 * Gardés 60 s ; relus dès qu'un favori bascule (`['favorites']`).
 */
import { useQuery } from '@tanstack/react-query'

import type { MyProduct } from '@/components/routine/MyProductLine'
import { useAuth } from '@/hooks/useAuth'
import { db } from '@/lib/supabase/client'

export function useFavorites(): { favorites: MyProduct[]; isLoading: boolean } {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const { data = [], isLoading } = useQuery<MyProduct[]>({
    // « produits » : la forme gardée sur le téléphone a changé le 01/01/2027.
    queryKey: ['favorites', userId, 'produits'],
    enabled: Boolean(userId),
    staleTime: 60 * 1000,
    queryFn: async () => {
      const { data: rows, error } = await db()
        .from('analyses')
        .select('id,name,product_label,brand,ean,score,result_json')
        .eq('user_id', userId as string)
        .eq('favori', true)
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) throw error
      return (rows as unknown as MyProduct[] | null) ?? []
    },
  })
  return { favorites: data, isLoading }
}
