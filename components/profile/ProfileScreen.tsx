/**
 * L'onglet Profil : « où je règle ça ? » (épuré le 01/01/2027).
 *
 *   - qui elle est : prénom, e-mail, et « Premium » en or si elle l'a ;
 *   - Abonnement : ses réponses de Perle et l'offre, dans la même carte ;
 *   - Mon profil : sa peau, ce qu'elle évite, l'accord santé, l'annuaire des ingrédients ;
 *   - Réglages et aide ;
 *   - en bas, sans carte : les textes légaux (un toucher, exigé par Apple §3.1.2 et Play
 *     §4.8), la phrase médicale toujours visible, sortir, supprimer.
 *
 * « Profil beauté » s'ouvre sur place (BeautyProfileForm) et s'enregistre tout seul dans
 * user_profiles.preferences.skin (`saveSkin`, fusion non destructrice).
 */

import { type FC, useCallback, useState } from 'react'
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons'

import { colors } from '@/constants/colors'
import { spacing, radius } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { ROUTES } from '@/constants/routes'
import { openOffer } from '@/lib/offer/openOffer'
import { knowsHer } from '@/lib/offer/person'
import { CONSENT_SWITCH } from '@/lib/legal/consent'
import { isProfileStarted, type SkinProfile } from '@/lib/skin/profile'
import { beautyProfileSummary, restrictionsCount } from '@/lib/skin/profileSummary'
import { BALANCE, answersLeftLine, premiumGain } from '@/lib/offer/words'
import { resetPreOnboarding } from '@/lib/storage/preOnboarding'
import { useAuth } from '@/hooks/useAuth'
import { useProfile } from '@/hooks/useProfile'
import { useCredits } from '@/hooks/useCredits'
import { PaperGrain } from '@/components/design/PaperGrain'
import { QuietButton } from '@/components/design/QuietButton'
import { Reveal } from '@/components/design/Reveal'
import { KeyboardScroll } from '@/components/shared/KeyboardScroll'
import { ConsentSheet } from '@/components/consent/ConsentSheet'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { PageTop } from '@/components/shared/PageTop'
import { supabase } from '@/lib/supabase/client'
import { runAfterModalClose, waitForModalClose } from '@/lib/navigation/afterModalClose'
import { BeautyProfileForm, type SaveStatus } from '@/components/profile/BeautyProfileForm'
import { useNotificationToggle } from '@/components/profile/NotificationSettings'
import { ReportSheet } from '@/components/profile/ReportSheet'
import { SettingsGroup, SettingsRow, SettingsSwitch } from '@/components/profile/SettingsList'
import { TAB_BAR_HEIGHT } from '@/components/navigation/BottomTabBar'
import { useAdsConsent } from '@/hooks/useAdsConsent'

const icon = (name: keyof typeof Ionicons.glyphMap) => <Ionicons name={name} size={22} color={colors.ink} />

const LEGAL = [
  { label: "Conditions d'utilisation", route: ROUTES.LEGAL.CGU },
  { label: 'Confidentialité', route: ROUTES.LEGAL.PRIVACY },
  { label: 'Mentions légales', route: ROUTES.LEGAL.MENTIONS },
  { label: 'À propos', route: ROUTES.LEGAL.ABOUT },
] as const

export const ProfileScreen: FC = () => {
  const insets = useSafeAreaInsets()
  const { user, signOut } = useAuth()
  const {
    profile,
    skin,
    firstName,
    restrictions,
    dataConsentGiven,
    saveSkin,
    updateProfile,
    withdrawDataConsent,
  } = useProfile()
  const { remaining, renewalPeriod, isLoading: answersLoading } = useCredits()
  const notif = useNotificationToggle()
  const ads = useAdsConsent()

  const [editing, setEditing] = useState(false)
  const [formStatus, setFormStatus] = useState<SaveStatus>('idle')
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  /** La feuille d'accord, et ce qu'elle ouvre une fois la case cochée. */
  const [consentFor, setConsentFor] = useState<'beauty' | 'switch' | null>(null)
  const [confirmWithdraw, setConfirmWithdraw] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)

  const email = user?.email ?? null
  const initial = (firstName?.[0] ?? email?.[0] ?? '?').toUpperCase()
  const isPremium = profile?.tier === 'premium'
  const avoided = restrictionsCount(restrictions)
  const period = renewalPeriod ?? 'daily'

  const handleSignOut = useCallback(async () => {
    setConfirmSignOut(false)
    // Le guard racine redirige dès la déconnexion : on attend que la fenêtre de
    // confirmation (Modal) soit sortie, sinon les onglets sont démontés sous une
    // Modal en pleine fermeture (calque qui peut rester sur iPhone).
    await waitForModalClose()
    await signOut()
  }, [signOut])

  // DEV uniquement : rearme le carrousel puis déconnecte. `signOut` le rearme
  // déjà (toute déconnexion ramène à la présentation) ; on le fait ici aussi
  // pour que le bouton reste explicite sur son intention.
  const handleReplayPreOnboarding = useCallback(async () => {
    resetPreOnboarding()
    await signOut()
  }, [signOut])

  // DEV uniquement : rouvre le questionnaire profil post-connexion (onboarding).
  // On remet `onboardingShown=false` (sans toucher au profil beauté existant) :
  // l'AuthGuard éjecte sinon de /(onboarding) dès que ce flag est vrai (règle 6).
  // Le questionnaire est pré-rempli avec les réponses actuelles, pour révision.
  const handleReplayOnboarding = useCallback(async () => {
    await updateProfile({ onboardingShown: false })
    router.replace(ROUTES.ONBOARDING.INDEX)
  }, [updateProfile])

  // Suppression de compte DÉFINITIVE et IMMÉDIATE via l'Edge Function
  // `delete-account` (cascade DB → toutes les données purgées), puis sign-out.
  const handleDeleteAccount = useCallback(async () => {
    if (deleting) return
    setDeleting(true)
    try {
      const { error } = await supabase.functions.invoke('delete-account', { body: {} })
      if (error) {
        setDeleting(false)
        setConfirmDelete(false)
        // iOS refuse une alerte présentée pendant la sortie d'une Modal.
        runAfterModalClose(() =>
          Alert.alert('Suppression impossible', 'Une erreur est survenue. Réessaie dans un instant.'),
        )
        return
      }
      // Succès → fenêtre fermée PUIS déconnexion (le guard racine redirige).
      setConfirmDelete(false)
      await waitForModalClose()
      await signOut()
    } catch {
      setDeleting(false)
      setConfirmDelete(false)
      runAfterModalClose(() =>
        Alert.alert('Suppression impossible', 'Vérifie ta connexion et réessaie.'),
      )
    }
  }, [deleting, signOut])

  const handleSave = useCallback(
    async (next: SkinProfile) => {
      await saveSkin(next)
    },
    [saveSkin],
  )

  // Première fois qu'elle parle de sa peau : l'accord passe avant. Des réponses déjà là
  // restent toujours ouvertes, pour les corriger ou les effacer.
  const openBeauty = useCallback(() => {
    if (profile && !dataConsentGiven && !isProfileStarted(skin)) setConsentFor('beauty')
    else setEditing(true)
  }, [profile, dataConsentGiven, skin])

  const handleWithdraw = useCallback(async () => {
    if (withdrawing) return
    setWithdrawing(true)
    let done = false
    try {
      await withdrawDataConsent()
      done = true
    } catch {
      // L'écran est déjà revenu comme avant (`updateProfile`).
    }
    setWithdrawing(false)
    setConfirmWithdraw(false)
    if (!done) runAfterModalClose(() => Alert.alert('Retrait impossible', CONSENT_SWITCH.failed))
  }, [withdrawing, withdrawDataConsent])

  const closeEditing = useCallback(() => {
    setEditing(false)
    setFormStatus('idle')
  }, [])

  return (
    <View style={styles.root}>
      <PaperGrain />
      <SafeAreaView style={styles.safe} edges={['top']}>
        {editing ? (
          <PageTop onBack={closeEditing} title="Profil beauté" right={<SaveMark status={formStatus} />} />
        ) : null}

        <KeyboardScroll
          // Le formulaire s'ouvre en haut, et le profil se retrouve en haut.
          key={editing ? 'edition' : 'profil'}
          contentContainerStyle={[
            styles.content,
            // La bulle de Perle n'est pas sur cet onglet : seule la barre est à éviter.
            { paddingBottom: insets.bottom + TAB_BAR_HEIGHT + spacing.xl },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {editing ? (
            <BeautyProfileForm
              initialSkin={skin}
              onSave={handleSave}
              onDone={closeEditing}
              onStatusChange={setFormStatus}
            />
          ) : (
            <Reveal stagger={60} style={styles.stack}>
              <View style={styles.identity}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText} allowFontScaling={false}>
                    {initial}
                  </Text>
                </View>
                <View style={styles.identityText}>
                  <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
                    {firstName ?? 'Toi'}
                  </Text>
                  {email ? (
                    <Text style={styles.email} numberOfLines={1}>
                      {email}
                    </Text>
                  ) : null}
                </View>
                {isPremium ? (
                  <View style={styles.premium}>
                    <Text style={styles.premiumText}>Premium</Text>
                  </View>
                ) : null}
              </View>

              <SettingsGroup title="Abonnement">
                <SettingsRow
                  icon={icon('chatbubble-ellipses-outline')}
                  label={BALANCE.title}
                  detail={answersLoading ? '…' : `${remaining} ${BALANCE.now(period)}`.trim()}
                  onPress={() => router.push(ROUTES.PROFILE.CREDITS)}
                  accessibilityLabel={`${remaining > 0 ? answersLeftLine(remaining, period) : BALANCE.none(period)}. Voir le détail`}
                />
                <SettingsRow
                  icon={<MaterialCommunityIcons name="crown" size={22} color={colors.goldBright} />}
                  label={isPremium ? 'Mon abonnement' : 'Passer à Premium'}
                  detail={isPremium ? undefined : premiumGain(knowsHer(profile?.preferences))}
                  onPress={() => openOffer('profile')}
                  haptic={isPremium ? 'secondary' : 'primary'}
                />
              </SettingsGroup>

              <SettingsGroup title="Mon profil">
                <SettingsRow
                  icon={icon('person-outline')}
                  label="Profil beauté"
                  detail={beautyProfileSummary(skin)}
                  onPress={openBeauty}
                />
                <SettingsRow
                  icon={icon('ban-outline')}
                  label="Mes restrictions"
                  value={avoided > 0 ? `${avoided} à éviter` : 'Aucune'}
                  onPress={() => router.push(ROUTES.PROFILE.RESTRICTIONS)}
                />
                {/* L'accord santé se retire aussi simplement qu'il se donne (RGPD, article 7.3). */}
                <SettingsSwitch
                  icon={icon('lock-closed-outline')}
                  label={CONSENT_SWITCH.label}
                  value={dataConsentGiven}
                  onChange={(v) => (v ? setConsentFor('switch') : setConfirmWithdraw(true))}
                  disabled={!profile || withdrawing}
                />
                <SettingsRow
                  icon={icon('book-outline')}
                  label="Ingrédients"
                  value="Annuaire"
                  onPress={() => router.push(ROUTES.INGREDIENT.INDEX)}
                />
              </SettingsGroup>

              <SettingsGroup
                title="Réglages et aide"
                note={
                  !notif.available ? (
                    <Text style={styles.note}>Notifications : disponibles après la prochaine mise à jour de l'application.</Text>
                  ) : notif.deniedBySystem ? (
                    <Pressable onPress={notif.openSystemSettings} style={styles.noteLink} accessibilityRole="button">
                      <Text style={styles.noteLinkText}>Autoriser les notifications dans les réglages</Text>
                    </Pressable>
                  ) : null
                }
              >
                <SettingsSwitch
                  icon={icon('notifications-outline')}
                  label="Notifications"
                  value={notif.enabled}
                  onChange={(v) => void notif.toggle(v)}
                  disabled={notif.busy || !notif.available}
                />
                {/* Retrait du consentement Meta (RGPD). Masqué tant que le SDK
                    n'est pas dans le binaire ou que l'App ID n'est pas rempli. */}
                {ads.available ? (
                  <SettingsSwitch
                    icon={icon('megaphone-outline')}
                    label="Mesure des publicités"
                    value={ads.enabled}
                    onChange={(v) => void ads.toggle(v)}
                    disabled={ads.busy}
                  />
                ) : null}
                <SettingsRow
                  icon={icon('help-buoy-outline')}
                  label="Signaler un problème"
                  onPress={() => setReportOpen(true)}
                />
              </SettingsGroup>

              <View style={styles.end}>
                <QuietButton label="Se déconnecter" onPress={() => setConfirmSignOut(true)} />

                {/* Visible sans rien toucher, pour qui vérifie l'appli vite. */}
                <Text style={styles.medicalNote}>
                  Cosme Check est un outil pédagogique. Les analyses ne constituent pas un
                  avis médical. En cas de doute, consulte un professionnel de santé.
                </Text>

                <View style={styles.legal}>
                  {LEGAL.map(({ label, route }) => (
                    <Pressable key={route} onPress={() => router.push(route)} style={styles.legalLink} accessibilityRole="link">
                      <Text style={styles.legalText}>{label}</Text>
                    </Pressable>
                  ))}
                </View>

                <Pressable style={styles.legalLink} onPress={() => setConfirmDelete(true)} accessibilityRole="button">
                  <Text style={styles.legalText}>Supprimer mon compte</Text>
                </Pressable>

                {__DEV__ ? (
                  <View style={styles.legal}>
                    <Pressable style={styles.legalLink} onPress={() => void handleReplayPreOnboarding()} accessibilityRole="button">
                      <Text style={styles.devText}>Revoir l'onboarding (dev)</Text>
                    </Pressable>
                    <Pressable style={styles.legalLink} onPress={() => void handleReplayOnboarding()} accessibilityRole="button">
                      <Text style={styles.devText}>Revoir le questionnaire profil (dev)</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            </Reveal>
          )}
        </KeyboardScroll>
      </SafeAreaView>

      {/* Déconnexion : action neutre (bouton encre), pas destructive. */}
      <ConfirmDialog
        visible={confirmSignOut}
        title="Se déconnecter ?"
        message="Tu devras te reconnecter pour retrouver ton suivi."
        confirmLabel="Se déconnecter"
        cancelLabel="Annuler"
        centered
        onConfirm={() => void handleSignOut()}
        onCancel={() => setConfirmSignOut(false)}
      />

      <ConsentSheet
        visible={consentFor !== null}
        onClose={(granted) => {
          if (granted && consentFor === 'beauty') setEditing(true)
          setConsentFor(null)
        }}
      />

      <ConfirmDialog
        visible={confirmWithdraw}
        title={CONSENT_SWITCH.title}
        message={CONSENT_SWITCH.message}
        confirmLabel={CONSENT_SWITCH.confirm}
        loading={withdrawing}
        cancelLabel="Annuler"
        destructive
        centered
        onConfirm={() => void handleWithdraw()}
        onCancel={() => setConfirmWithdraw(false)}
      />

      {/* Suppression : bouton rouge, puis « Suppression » + roue tant que
          l'Edge Function `delete-account` tourne (fenêtre verrouillée). */}
      <ConfirmDialog
        visible={confirmDelete}
        title="Supprimer ton compte ?"
        message="Ton compte, ton profil, tes analyses et ta routine seront supprimés. C'est définitif."
        confirmLabel="Supprimer"
        loadingLabel="Suppression"
        loading={deleting}
        cancelLabel="Annuler"
        destructive
        centered
        onConfirm={() => void handleDeleteAccount()}
        onCancel={() => setConfirmDelete(false)}
      />

      <ReportSheet visible={reportOpen} onClose={() => setReportOpen(false)} firstName={firstName} />
    </View>
  )
}

/** Le formulaire s'enregistre tout seul : il le dit, en haut à droite. */
const SaveMark: FC<{ status: SaveStatus }> = ({ status }) => {
  if (status === 'idle') return null
  if (status === 'saving') return <ActivityIndicator size="small" color={colors.inkMuted} />
  return (
    <View style={styles.saved} accessibilityLiveRegion="polite">
      {status === 'saved' ? <Ionicons name="checkmark-circle" size={18} color={colors.success} /> : null}
      <Text style={[styles.savedText, status === 'error' && styles.savedError]}>
        {status === 'saved' ? 'Enregistré' : 'Pas enregistré'}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  content: { paddingHorizontal: spacing.base, paddingTop: spacing.base },
  stack: { gap: spacing.lg },

  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, paddingLeft: spacing.xs },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatarText: { fontFamily: fontFamilies.bold, fontSize: 24, color: colors.ink },
  identityText: { flex: 1, minWidth: 0 },
  name: { ...typography.h3, color: colors.ink },
  email: { ...typography.small, color: colors.inkMuted },
  // L'or veut dire Premium, partout dans l'appli.
  premium: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldBorder,
  },
  premiumText: { ...typography.xsSemiBold, color: colors.gold },

  note: { ...typography.xs, color: colors.inkMuted, marginTop: spacing.sm, paddingHorizontal: spacing.xs },
  noteLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: spacing.xs },
  noteLinkText: { ...typography.smallSemiBold, color: colors.roseDeep },

  end: { gap: spacing.md, paddingTop: spacing.sm },
  medicalNote: { ...typography.caption, color: colors.inkMuted, textAlign: 'center', paddingHorizontal: spacing.base },
  legal: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: spacing.sm },
  legalLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'center', paddingHorizontal: spacing.sm },
  legalText: { ...typography.xs, color: colors.inkMuted, textDecorationLine: 'underline' },
  devText: { ...typography.caption, color: colors.inkLight },

  saved: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  savedText: { ...typography.smallSemiBold, color: colors.successDeep },
  savedError: { color: colors.error },
})
