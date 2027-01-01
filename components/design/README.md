# Composants de base

Les briques communes à tous les écrans. Règles de style : `.claude/CLAUDE.md`, parties « Les couleurs » et « Design system ».

| Composant | À quoi il sert |
| --- | --- |
| `WhiteCard` | La carte par défaut : blanche, pleine, ombre douce. Avec `onPress`, elle se touche |
| `GlassCard` | La même, sans largeur forcée. Le nom vient de l'ancien style en verre, retiré le 01/01/2027 |
| `QuietButton` | Le bouton de second rang : blanc, bordé, à côté du seul bouton rose de l'écran |
| `BackgroundGlow` | Le fond de chaque écran : uni, `colors.bg`. Plus de ronds pastel |
| `ColorBadge` | La couleur d'une note (`dot`, `chip`, `full`) |
| `IngredientBlob` | Le demi-cercle qui montre la part d'ingrédients verts, jaunes, orange et rouges |
| `ToggleSwitch` | L'interrupteur |
| `Reveal`, `motion.tsx` | Les entrées en fondu. Aucun ressort, aucun rebond, `ReduceMotion.System` |

`NeuCard`, `HalfDonut` et `Text` sont encore là, mais aucun écran ne s'en sert.

## À tenir

- Le rose est la seule couleur d'action. Vert, jaune, orange et rouge notent, ils ne sont jamais un bouton.
- Un seul bouton rose par écran, en haut. Le reste en `QuietButton`.
- Ni verre, ni flou, ni transparence, ni icône dans une pastille.
- Un bouton passe par `components/shared/HapticPressable`, importé sous le nom `Pressable`. Un `style` en fonction coupe son petit effet au toucher.

```tsx
<WhiteCard>
  <Text style={typography.cardTitle}>Est-ce qu'il te va ?</Text>
  <QuietButton label="Ce qu'il faut retenir" onPress={open} />
</WhiteCard>
```
