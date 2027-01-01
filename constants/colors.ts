/**
 * Tokens de couleurs du design system CosmeCheck.
 * Reprend exactement les valeurs du web app (CosmetWiki).
 */

export const colors = {
  // ── Couleurs de base ──────────────────────────────────────────────
  bg: '#FAFAFA',           // Fond d'écran principal
  surface: '#FFFFFF',      // Fond des cartes, modals
  ink: '#1F2937',          // Texte principal
  inkMuted: '#6B7280',     // Texte secondaire / labels
  inkLight: '#9CA3AF',     // Texte désactivé, placeholders
  border: '#E5E7EB',       // Bordures légères
  borderMuted: 'rgba(0,0,0,0.06)', // Bordures très subtiles

  // ── Le rose de la marque : la SEULE couleur d'action (01/01/2027) ──
  // Boutons, liens, onglet actif, choix sélectionné. Le vert, le jaune, l'orange et le
  // rouge ne servent qu'à NOTER (étoiles, anneau, score, alerte) ; l'or, à Premium.
  // Un score n'est jamais en rose : son chiffre est en encre, sa couleur est sa note.
  // Une exception, demandée par Brian : « Vérifier pour ma peau » est vert (`successDeep`).
  rose: '#F43F5E',         // Fond des boutons, icônes
  roseDeep: '#E11D48',     // Texte rose (lisible sur blanc), bouton appuyé
  roseSoft: '#FFE4E6',     // Fond très clair d'un choix sélectionné
  // L'ancien violet : mêmes valeurs que le rose, pour les écrans qui lisent `accent`.
  accent: '#F43F5E',
  accentDeep: '#E11D48',
  accentDark: '#E11D48',
  accentSoft: '#FFE4E6',

  // ── Système de notation (Rating) ─────────────────────────────────
  // text (couleur texte), bg/soft (fond chip), ink (texte foncé sur fond clair), DEFAULT (couleur pleine)
  rating: {
    vert: {
      text: '#16A34A',
      bg: '#DCFCE7',
      soft: '#DCFCE7',
      ink: '#14532D',
      DEFAULT: '#16A34A',
    },
    jaune: {
      text: '#CA8A04',
      bg: '#FEF9C3',
      soft: '#FEF9C3',
      ink: '#713F12',
      DEFAULT: '#CA8A04',
    },
    orange: {
      text: '#EA580C',
      bg: '#FFEDD5',
      soft: '#FFEDD5',
      ink: '#7C2D12',
      DEFAULT: '#EA580C',
    },
    rouge: {
      text: '#DC2626',
      bg: '#FEE2E2',
      soft: '#FEE2E2',
      ink: '#7F1D1D',
      DEFAULT: '#DC2626',
    },
  },

  // ── Neumorphisme ─────────────────────────────────────────────────
  neu: {
    bg: '#E8ECF1',          // Fond neumorphique
    shadowDark: '#C5CCD6',  // Ombre côté sombre
    shadowLight: '#FFFFFF', // Ombre côté clair
  },

  // ── Glassmorphisme ───────────────────────────────────────────────
  glass: {
    bg: 'rgba(255,255,255,0.70)',  // Fond semi-transparent
    bgStrong: 'rgba(255,255,255,0.90)', // Fond plus opaque (tab bar)
    border: 'rgba(0,0,0,0.06)',   // Bordure ring subtile
  },

  // ── États & Feedback ─────────────────────────────────────────────
  success: '#16A34A',
  successDeep: '#15803D', // Vert foncé — état pressed/hover des CTA primaires
  successSoft: '#DCFCE7',
  warning: '#CA8A04',
  warningSoft: '#FEF9C3',
  error: '#DC2626',
  errorSoft: '#FEE2E2',
  info: '#2563EB',
  infoSoft: '#DBEAFE',

  // ── Premium (or) ─────────────────────────────────────────────────
  // Réservé au statut Premium : pastille de crédits, badge de profil. Ne pas
  // réutiliser ailleurs, la couleur ne doit signifier qu'une seule chose.
  // `gold` est assombri par rapport à l'or pur pour rester lisible sur blanc
  // (un #FFD700 sur fond clair passe sous le seuil de contraste).
  gold: '#B8860B',
  goldBright: '#D4A017', // Icône et accents, sur fond doré clair
  goldSoft: '#FDF3D7', // Fond de pastille
  goldBorder: '#EBCF8A',

  // ── Niveaux de gris utilitaires ──────────────────────────────────
  gray50: '#F9FAFB',
  gray100: '#F3F4F6',
  gray200: '#E5E7EB',
  gray300: '#D1D5DB',
  gray400: '#9CA3AF',
  gray500: '#6B7280',
  gray600: '#4B5563',
  gray700: '#374151',
  gray800: '#1F2937',
  gray900: '#111827',

  // ⚠️ VERT UNIQUE (28/09/2026) : tout vert « bon » = #16A34A (= success). Textes foncés #15803D/#166534, fonds #F0FDF4/#DCFCE7,
  // liserés #BBF7D0. Plus d'émeraude (#10B981/#34D399…) ni de vert lime.

  // ── Blob / Donut (IngredientBlob) — DISTINCT des chips rating ─────
  blob: { vert: '#16A34A', jaune: '#F6CE5A', orange: '#F49B43', rouge: '#E0432A' },
  // Ombres colorées neumorphiques par tranche
  blobShadow: {
    vert: 'rgba(22,163,74,0.60)',
    jaune: 'rgba(214,165,44,0.68)',
    orange: 'rgba(214,118,40,0.68)',
    rouge: 'rgba(190,52,28,0.68)',
  },
  blobText: { vert: '#16A34A', jaune: '#D4A017', orange: '#E07F2C', rouge: '#C73523' },

  // ── HalfDonut (composant séparé) — palette HARD, distincte du blob ─
  // Le rouge d'une note est un vrai rouge : le rose est réservé aux boutons.
  halfDonut: { vert: '#16A34A', jaune: '#FBBF24', orange: '#F97316', rouge: '#DC2626', empty: '#E5E7EB' },

  // ── Spectrum (carrés analyse) ─────────────────────────────────────
  spectrum: { vert: '#16A34A', jaune: '#FBBF24', orange: '#FB923C', rouge: '#DC2626', empty: '#E5E7EB' },

  // ── Verdict (PROMESSES) — source unique de vérité ─────────────────
  verdict: {
    tenue:         { DEFAULT: '#16A34A', soft: '#F0FDF4', ring: '#BBF7D0', text: '#15803D' },
    partielle:     { DEFAULT: '#FBBF24', soft: '#FFFBEB', ring: '#FDE68A', text: '#B45309' },
    marketing:     { DEFAULT: '#FB923C', soft: '#FFF7ED', ring: '#FED7AA', text: '#C2410C' },
    non_demontree: { DEFAULT: '#EF4444', soft: '#FEF2F2', ring: '#FECACA', text: '#B91C1C' },
    contredite:    { DEFAULT: '#DC2626', soft: '#FEF2F2', ring: '#FCA5A5', text: '#991B1B' },
  },

  // ── Sélection de texte (TextInput selectionColor) ─────────────────
  textSelection: 'rgba(244,63,94,0.20)',
} as const

// Alias pratiques
export const ratingColors = colors.rating
export const neuColors = colors.neu
export const glassColors = colors.glass

// Type utilitaire pour les ratings
export type RatingKey = keyof typeof colors.rating
