/**
 * Les dix questions du jour : laquelle vient, ce qui est déjà répondu, et la réponse
 * qu'on vient de donner. Partagé par l'accueil (`Today`) et la page de la notification
 * (`/quiz/[id]`) : une question répondue d'un côté l'est de l'autre.
 *
 * Le catalogue vient du serveur, suivi des 1 000 questions embarquées : hors ligne, on
 * joue quand même. La progression reste sur le téléphone, effacée chaque jour.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQuery } from '@tanstack/react-query'

import { useDay } from '@/hooks/useDay'
import { useScreenActive } from '@/hooks/useScreenActive'
import { getLocalCatalog } from '@/lib/dailyPicks/local'
import { mythFirst, pickTodaysItems, todayKey, type DailyPickItem } from '@/lib/dailyPicks/select'
import { db } from '@/lib/supabase/client'

const STORAGE_PREFIX = 'cw:dailyPicks'

/** Catalogue serveur des questions, partagé avec la page /quiz/[id]. */
export const DAILY_PICKS_QUERY_KEY = ['dailyPicksCatalog'] as const

export async function fetchDailyPicksCatalog(): Promise<DailyPickItem[]> {
  const { data: rows, error } = await db()
    .from('daily_picks')
    .select('id, kind, order_index, question, options, correct_index, reveal, category')
    .order('order_index', { ascending: true })
  if (error) throw error
  return (rows as DailyPickItem[] | null) ?? []
}

interface Progress {
  /** Questions répondues aujourd'hui. */
  index: number
  /** Dont bonnes réponses. */
  score: number
}

const NOTHING: Progress = { index: 0, score: 0 }
const count = (v: unknown): number => (typeof v === 'number' && v >= 0 ? v : 0)

async function readProgress(day: string): Promise<Progress> {
  try {
    const raw = await AsyncStorage.getItem(`${STORAGE_PREFIX}:${day}`)
    const saved = raw === null ? null : (JSON.parse(raw) as Partial<Progress>)
    return saved ? { index: count(saved.index), score: count(saved.score) } : NOTHING
  } catch {
    return NOTHING
  }
}

async function saveProgress(day: string, progress: Progress): Promise<void> {
  try {
    const old = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(`${STORAGE_PREFIX}:`) && !k.endsWith(day))
    if (old.length > 0) await AsyncStorage.multiRemove(old)
    await AsyncStorage.setItem(`${STORAGE_PREFIX}:${day}`, JSON.stringify(progress))
  } catch {
    /* stockage indisponible : la question reviendra, rien de grave */
  }
}

export interface DailyPicks {
  isLoading: boolean
  /** La question à l'écran. `null` : les dix sont faites. */
  item: DailyPickItem | null
  /** La réponse qu'elle vient de donner à cette question. */
  picked: number | null
  /** Déjà répondu aujourd'hui, avant d'arriver ici. */
  done: boolean
  good: number
  total: number
  answer: (option: number) => void
  next: () => void
  restart: () => void
}

interface Session {
  day: string
  progress: Progress
  picked: number | null
  /** Arrivée avec des réponses déjà données, et rien demandé de plus. */
  done: boolean
}

export function useDailyPicks(): DailyPicks {
  const active = useScreenActive()
  const day = useDay(todayKey, active)
  const [session, setSession] = useState<Session | null>(null)
  const { data: catalog, error } = useQuery({
    queryKey: DAILY_PICKS_QUERY_KEY,
    staleTime: 24 * 60 * 60 * 1000,
    queryFn: fetchDailyPicksCatalog,
  })
  const items = useMemo(() => {
    const server = catalog ?? (error ? [] : null)
    return server && mythFirst(pickTodaysItems([...server, ...getLocalCatalog()], new Date(`${day}T12:00:00Z`)))
  }, [catalog, error, day])

  // Relu à chaque retour : elle a pu répondre à d'autres sur la page de la notification.
  useEffect(() => {
    if (!active) return
    let here = true
    void readProgress(day).then((progress) => {
      if (!here) return
      setSession((s) => (s?.day === day && s.progress.index >= progress.index ? s : { day, progress, picked: null, done: progress.index > 0 }))
    })
    return () => {
      here = false
    }
  }, [active, day])

  const ready = items !== null && session?.day === day
  const index = session?.progress.index ?? 0
  const picked = session?.picked ?? null
  // Répondue, elle reste à l'écran avec son explication : on a déjà compté la suivante.
  const item = (ready && items[picked === null ? index : index - 1]) || null

  const answer = useCallback(
    (option: number) => {
      if (!item || picked !== null) return
      const progress = { index: index + 1, score: (session?.progress.score ?? 0) + (option === item.correct_index ? 1 : 0) }
      setSession({ day, progress, picked: option, done: false })
      void saveProgress(day, progress)
    },
    [day, index, item, picked, session?.progress.score],
  )
  const next = useCallback(() => setSession((s) => s && { ...s, picked: null, done: false }), [])
  const restart = useCallback(() => {
    setSession({ day, progress: NOTHING, picked: null, done: false })
    void saveProgress(day, NOTHING)
  }, [day])

  return {
    isLoading: !ready,
    item,
    picked,
    done: session?.done ?? false,
    good: session?.progress.score ?? 0,
    total: items?.length ?? 0,
    answer,
    next,
    restart,
  }
}
