/**
 * Les couleurs de CosmeCheck (direction du 01/01/2027, `docs/DESIGN_SYSTEM.md`).
 *
 *   - le papier d'une étiquette pour fond, des cartes blanches posées dessus ;
 *   - une encre prune, celle de la nuit de l'offre, et jamais un gris bleuté ;
 *   - le rose pour agir ; un seul bouton est vert, celui qui lance la vérification ;
 *   - vert, jaune, orange, rouge pour noter, et rien d'autre : les mêmes sur la bande,
 *     les étoiles et la pastille.
 *
 * Aucune couleur ne s'écrit ailleurs qu'ici.
 */

export const colors = {
  // ── Couleurs de base ──────────────────────────────────────────────
  bg: '#F9F2EB',           // Le papier : fond de tous les écrans, crème de l'offre comprise
  surface: '#FFFFFF',      // Les cartes et les feuilles
  ink: '#2B1B24',          // Le texte (14,7 de contraste sur le papier)
  inkMuted: '#6B5962',     // Le texte de second rang (5,9 sur le papier)
  inkLight: '#8A7881',     // Flèches, texte d'un champ vide (3,7) : jamais une information
  border: '#EFE3D9',       // Le filet d'une carte
  borderMuted: '#F5ECE4',  // Le trait entre deux lignes d'une même carte
  track: '#F1E7DE',        // Le rail d'un choix (onglets, barres) posé sur le papier
  scrim: 'rgba(43,27,36,0.5)', // Le voile derrière une feuille

  // ── Le rose de la marque : la couleur d'action (01/01/2027) ────────
  // Boutons, liens, onglet actif, choix sélectionné. Le vert, le jaune, l'orange et le
  // rouge ne servent qu'à NOTER (étoiles, anneau, score, alerte) ; l'or, à Premium.
  // Un score n'est jamais en rose : son chiffre est en encre, sa couleur est sa note.
  // Une seule exception : la vérification, juste en dessous.
  rose: '#F43F5E',         // Fond des boutons, icônes
  roseDeep: '#D11A43',     // Texte rose (lisible sur le blanc et sur le papier), bouton appuyé
  roseSoft: '#FFE4E6',     // Fond très clair d'un choix sélectionné
  // ── Le vert d'action : la vérification, et rien d'autre (Brian, 01/01/2027) ──
  // « Vérifier pour ma peau / mes cheveux », et le lien « Voir mon score » qui y mène. Plus
  // profond que le vert d'une note (#16A34A) : le blanc s'y lit à 5,0 (3,3 sur l'autre), et
  // le bouton ne dit pas que le produit est bon.
  verify: '#15803D',
  // L'ancien violet : mêmes valeurs que le rose, pour les écrans qui lisent `accent`.
  accent: '#F43F5E',
  accentDeep: '#D11A43',
  accentDark: '#D11A43',
  accentSoft: '#FFE4E6',

  // ── Système de notation (Rating) ─────────────────────────────────
  // DEFAULT : la couleur pleine, la même sur la bande, les étoiles et la pastille ;
  // `on` : un chiffre posé dessus ; `text` : un mot de cette couleur sur du blanc ;
  // bg/soft : un fond clair ; ink : le texte sur ce fond clair.
  rating: {
    vert: {
      text: '#15803D',
      bg: '#DCFCE7',
      soft: '#DCFCE7',
      ink: '#14532D',
      DEFAULT: '#16A34A',
      on: '#FFFFFF',
    },
    jaune: {
      text: '#A16207',
      bg: '#FEF3C7',
      soft: '#FEF3C7',
      ink: '#713F12',
      DEFAULT: '#FBBF24',
      on: '#2B1B24',
    },
    orange: {
      text: '#C2410C',
      bg: '#FFEDD5',
      soft: '#FFEDD5',
      ink: '#7C2D12',
      DEFAULT: '#F97316',
      on: '#2B1B24',
    },
    rouge: {
      text: '#B91C1C',
      bg: '#FEE2E2',
      soft: '#FEE2E2',
      ink: '#7F1D1D',
      DEFAULT: '#DC2626',
      on: '#FFFFFF',
    },
  },

  // ── Neumorphisme ─────────────────────────────────────────────────
  neu: {
    bg: '#E8ECF1',          // Fond neumorphique
    shadowDark: '#C5CCD6',  // Ombre côté sombre
    shadowLight: '#FFFFFF', // Ombre côté clair
  },

  // ── Glassmorphisme ───────────────────────────────────────────────
  // Le verre a disparu (01/01/2027) : des fonds pleins, pour les derniers fichiers qui lisent ces noms.
  glass: {
    bg: '#FFFFFF',
    bgStrong: '#FFFFFF',
    border: '#EFE3D9',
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
  // `gold` est assombri par rapport à l'or pur pour se lire sur le blanc (5,3)
  // comme sur son fond doré clair.
  gold: '#8A6508',
  goldBright: '#D4A017', // Icône et accents, sur fond doré clair
  goldSoft: '#FDF3D7', // Fond de pastille
  goldBorder: '#EBCF8A',

  // ── Niveaux de gris utilitaires ──────────────────────────────────
  // Réchauffés : du papier à l'encre, sans jamais passer par un gris bleuté.
  gray50: '#FBF7F3',
  gray100: '#F5EEE8',
  gray200: '#EADFD8',
  gray300: '#D9CCC5',
  gray400: '#A3949A',
  gray500: '#6E5C65',
  gray600: '#57464F',
  gray700: '#44343D',
  gray800: '#2B1B24',
  gray900: '#1F131A',

  // ⚠️ VERT UNIQUE (28/09/2026) : tout vert « bon » = #16A34A (= success). Textes foncés #15803D/#166534, fonds #F0FDF4/#DCFCE7,
  // liserés #BBF7D0. Plus d'émeraude (#10B981/#34D399…) ni de vert lime.

  // ── Blob / Donut (IngredientBlob) — DISTINCT des chips rating ─────
  blob: { vert: '#16A34A', jaune: '#FBBF24', orange: '#F97316', rouge: '#DC2626' },
  // Ombres colorées neumorphiques par tranche
  blobShadow: {
    vert: 'rgba(22,163,74,0.60)',
    jaune: 'rgba(214,165,44,0.68)',
    orange: 'rgba(214,118,40,0.68)',
    rouge: 'rgba(190,52,28,0.68)',
  },
  blobText: { vert: '#15803D', jaune: '#A16207', orange: '#C2410C', rouge: '#B91C1C' },

  // ── HalfDonut (composant séparé) — palette HARD, distincte du blob ─
  // Le rouge d'une note est un vrai rouge : le rose est réservé aux boutons.
  halfDonut: { vert: '#16A34A', jaune: '#FBBF24', orange: '#F97316', rouge: '#DC2626', empty: '#E3D6CD' },

  // ── Spectrum (carrés analyse) ─────────────────────────────────────
  spectrum: { vert: '#16A34A', jaune: '#FBBF24', orange: '#F97316', rouge: '#DC2626', empty: '#E3D6CD' },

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
