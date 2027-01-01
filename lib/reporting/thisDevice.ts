/**
 * Cet appareil est-il un de nos essais (développement, émulateur, copie branchée à un
 * serveur local) ? Une seule réponse, pour les alertes (`report.ts`) et pour la mesure
 * (`lib/analytics/posthog.ts`). La règle et ses raisons : `trial.ts`.
 */
import * as Device from 'expo-device'
import { Platform } from 'react-native'

import { isTrial } from './trial'

export const TRIAL = isTrial({
  dev: typeof __DEV__ !== 'undefined' && __DEV__ === true,
  os: Platform.OS,
  isDevice: Device.isDevice,
  names: [Device.modelName, Device.productName],
  server: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
})
