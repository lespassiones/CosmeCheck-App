/**
 * Codes-barres de l'historique : un même produit peut avoir deux écritures.
 *
 * Le catalogue range sur 13 chiffres, avec des zéros devant, les codes courts
 * (8 et 12 chiffres) ; la caméra, elle, rend le code court. Comparer les codes
 * tels quels montrerait deux fois le même produit.
 */

/** Même garde que le serveur (`product-by-barcode`). */
const BARCODE_RE = /^\d{8,14}$/

/** Code sur 13 chiffres, pour reconnaître un produit. `null` : pas un code-barres. */
export function canonicalCode(raw: string | null | undefined): string | null {
  const read = raw?.trim() ?? ''
  return BARCODE_RE.test(read) ? read.padStart(13, '0') : null
}

/**
 * Écritures à chercher dans le catalogue, dans l'ordre du serveur : le code tel
 * que lu, puis sur 13 chiffres, puis la forme courte. L'ORDRE COMPTE : quelques
 * produits ont une fiche sous chaque écriture, avec deux notes différentes (le
 * code 30159839 de CeraVe, par exemple). L'historique doit montrer celle que la
 * personne a vue en scannant.
 *
 * Une valeur qui n'est pas un code-barres est rendue telle quelle.
 */
export function catalogForms(raw: string): string[] {
  const read = raw.trim()
  const code = canonicalCode(read)
  if (!code) return read ? [read] : []
  const forms = [read, code]
  if (code.length === 13) {
    if (code.startsWith('00000')) forms.push(code.slice(5))
    else if (code.startsWith('0')) forms.push(code.slice(1))
  }
  return [...new Set(forms)]
}
