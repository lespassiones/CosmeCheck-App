# Trouver un produit

L'onglet Scan (`app/(tabs)/scan.tsx`) ouvre la caméra tout de suite. Dessous, les deux autres façons.

| Façon | `mode` | Composant |
| --- | --- | --- |
| Scanner le code-barres | `barcode`, et sans `mode` | `BarcodeScanner` (+ `OtherWays`, `ScanPreviewCard`, `ContributeProductSheet`) |
| Rechercher par nom ou par catégorie | `search` | `ProductSearchMode` |
| Coller la composition | `manual` | `ManualInciInput` dans `ScanFrame` |
| Coller un lien (aucun bouton n'y mène) | `link` | `PasteLinkFlow` dans `ScanFrame` |

`returnTo` : la page où « Retour » ramène. Le bouton Scan y met l'onglet d'où l'on vient.

Un code n'est accepté que lu deux fois de suite (`lib/scan/stableBarcode`), et la caméra continue de lire
pendant la recherche (`lib/scan/latestLookup`). Sans accès à la caméra, les deux autres façons restent là.

Une fois le produit choisi : `useAnalysis` → `ProcessingOverlay` → la fiche `/analyse/[id]`.
