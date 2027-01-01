/**
 * Nos 347 vrais rayons : la seule liste où l'IA a le droit de ranger un produit.
 *
 * La même que `lib/catalog/shelves.json` dans l'appli ; `lib/__tests__/rayon.test.ts` échoue si
 * l'une change sans l'autre. Le texte part tel quel dans la consigne : l'IA et le contrôle lisent
 * la même liste.
 */
export const LISTE_RAYONS = `bien-etre : huile-essentielle, massage, sommeil-et-produit-de-relaxation
coiffure/coloration-capillaire : coloration-capillaire-d-oxydation, coloration-capillaire-vegetale, creme-poudre-decolorante, eclaircissant-capillaire, oxydant-et-revelateur-de-couleur, retouche-racines
coiffure/produits-coiffants : cire-coiffante, creme-coiffante, gel-coiffant, laque, mousse-coiffante, poudre-coiffante, spray-coiffant
coiffure/shampooing : shampooing-anti-poux, shampooing-antichute, shampooing-antipelliculaire, shampooing-botox, shampooing-cheveux-blonds, shampooing-cheveux-boucles, shampooing-cheveux-colores-meches, shampooing-cheveux-fins, shampooing-cheveux-gras, shampooing-cheveux-secs-et-abimes, shampooing-cheveux-ternes, shampooing-classique, shampooing-croissance-capillaire, shampooing-dejaunisseur, shampooing-enfant, shampooing-homme, shampooing-sec, shampooing-solide
coiffure/soin-capillaire : apres-shampooing, apres-shampooing-solide, botox-capillaire, demelant-sans-rincage, gommage-cuir-chevelu, huile-capillaire, lissage-capillaire, masque-capillaire, serum-capillaire, soin-anti-chute, soin-anti-frisottis, soin-anti-poux, soin-capillaire-nuit, soin-cheveux-boucles, soin-cheveux-colores, soin-cheveux-gras, soin-cheveux-secs-et-abimes, soin-croissance-capillaire, soin-cuir-chevelu, soin-tous-types-cheveux
hygiene-dentaire : anti-taches-et-blanchiment, bain-de-bouche, creme-pour-appareil-dentaire, dentifrice-adulte, dentifrice-enfant, fil-dentaire, haleine
hygiene-du-corps/deodorant : anti-transpirant, deodorant-bille, deodorant-corporel, deodorant-creme, deodorant-solide, deodorant-spray, deodorant-stick, lingettes-deodorantes, pierre-d-alun, recharge-pour-deodorant
hygiene-du-corps/hygiene-intime : deodorant-intime, lingettes-intime, toilette-intime, toilette-intime-solide
hygiene-du-corps : papier-toilette-humide
hygiene-du-corps/produit-de-bain : bain-moussant, bombe-de-bain, gel-douche, gel-douche-a-reconstituer, gel-douche-enfant, gel-douche-homme, huile-de-douche, hydratant-sous-la-douche, lingettes-nettoyantes-mains, mousse-de-douche, savon-liquide, savon-noir, savon-solide, sels-de-bain, shampooing-douche-2-en-1
manucure-et-pedicure : dissolvant, nail-art-faux-ongles-et-accessoires, seche-vernis, soin-et-traitement-des-ongles, soins-pour-cuticules
manucure-et-pedicure/vernis-et-base-ongles : base-de-vernis, durcisseur-d-ongles, top-coat, vernis-a-ongles, vernis-semi-permanent
maquillage : accessoires-de-maquillage, coffret-de-maquillage, encre-et-peinture-corporelle, fixateur-de-maquillage, maquillage-de-fete, paillettes, palette-de-maquillage
maquillage/demaquillant : baume-demaquillant, coton-et-disque-a-demaquiller, creme-demaquillante, demaquillant-solide, eau-micellaire, gel-demaquillant, huile-demaquillante, lait-demaquillant, lingettes-demaquillantes, lotion-demaquillante, mousse-demaquillante
maquillage/fond-de-teint-et-poudre : anti-cernes, base-de-teint-et-primer, bb-creme, blush, cc-creme, contouring, correcteur-concealer, creme-gel-teinte, dd-creme, enlumineurs-et-illuminateur, fond-de-teint, maquillage-camouflant-corps, papiers-matifiants, poudre-bronzante-soleil, poudre-compacte, poudre-libre
maquillage/maquillage-a-levres : base-levres, baume-a-levres-teinte, coffret-maquillage-levres, crayon-a-levres, gloss-et-brillant-a-levres, huile-a-levres, laque-et-encre-a-levres, rouge-a-levres
maquillage/maquillage-des-yeux : base-et-primer-paupieres, base-mascara, coffret-pour-sourcils, crayon-a-sourcils, crayon-yeux-et-khol, encre-a-sourcils, eyeliner-et-kajal, fard-a-paupieres, faux-cils-et-accessoires, fixateur-de-sourcils, mascara, mascara-a-sourcils-et-gel, palette-sourcils, poudre-a-sourcils, teinture-pour-sourcils
parfum/parfum-mixte : brume-parfumee-mixte, coffret-parfum-mixte, eau-de-cologne-mixte, eau-de-parfum-mixte, eau-de-toilette-mixte, eau-fraiche-mixte, parfum-solide-mixte
parfum : parfum-pour-bebe, parfum-pour-cheveux
parfum/parfum-pour-enfant : brume-parfumee-pour-enfant, coffret-parfum-pour-enfant, eau-de-cologne-pour-enfant, eau-de-parfum-pour-enfant, eau-de-toilette-pour-enfant, eau-fraiche-pour-enfant
parfum/parfum-pour-femme : brume-parfumee-pour-femme, coffret-parfum-pour-femme, eau-de-cologne-pour-femme, eau-de-parfum-pour-femme, eau-de-toilette-pour-femme, eau-fraiche-pour-femme, parfum-solide-pour-femme
parfum/parfum-pour-homme : brume-parfumee-pour-homme, coffret-parfum-pour-homme, eau-de-cologne-pour-homme, eau-de-parfum-pour-homme, eau-de-toilette-pour-homme, eau-fraiche-pour-homme
produit-solaire : apres-soleil, autobronzant, baume-a-levres-solaire, creme-solaire, graisse-a-traire, huile-de-bronzage, preparateur-bronzage
rasage-et-epilation/apres-rasage : baume-apres-rasage, gel-apres-rasage, lotion-apres-rasage
rasage-et-epilation/epilation-et-cire : bandes-cire-froide-corps, bandes-cire-froide-maillot-aisselles, bandes-cire-froide-visage, cire-en-perles, cire-en-pot, cire-roll-on, creme-decolorante, creme-depilatoire-corps, creme-depilatoire-maillot-aisselles, creme-depilatoire-visage, soin-anti-repousse-poils, soin-post-epilation
rasage-et-epilation : huile-de-rasage, lames-de-rasoir, rasoir-barbe, rasoir-corps
rasage-et-epilation/mousse-et-gel-de-rasage : creme-a-raser, gel-a-raser, gel-et-mousse-a-raser-corps, mousse-a-raser, savon-a-raser
rasage-et-epilation/soin-de-la-barbe : accelerateur-de-pousse, apres-shampoing-barbe, baume-hydratant-barbe, huile-a-barbe, shampooing-savon-barbe, soin-specifique-barbe
sante : gel-hydroalcoolique
soin-du-corps-et-visage : argile-et-ghassoul, calendrier-de-l-avent, diy-a-faire-soi-meme, eaux-thermales-brumes, regime-et-minceur, soin-anti-vergetures, soin-intime, talc-et-poudre-adulte
soin-du-corps-et-visage/creme-hydratante : baume-hydratant-solide, beurre-de-karite, coffret-de-soins, creme-visage, gel-aloe-vera, huile-hydratante-corps, huile-hydratante-visage, hydratant-corps, hydratant-visage-et-corps, hydratant-visage-nuit, serum-hydratant-visage
soin-du-corps-et-visage/masque-et-gommage : disques-exfoliant, gommage-corps, gommage-visage, gommage-visage-et-corps, masque-creme-gel, masque-tissu
soin-du-corps-et-visage/nettoyant-visage : baume-nettoyant-visage, creme-nettoyante-visage, gel-nettoyant-visage, huile-nettoyante-visage, lait-nettoyant-visage, lingettes-nettoyantes-visage, lotion-nettoyante-visage, mousse-nettoyante-visage, nettoyant-solide, stick-nettoyant-visage, tonique-visage
soin-du-corps-et-visage/soin-acne-et-imperfection : nettoyant-anti-imperfections, patchs-anti-imperfections, serum-anti-imperfections, soin-anti-imperfections, soin-anti-imperfections-corps, soin-anti-rougeurs, soin-anti-taches
soin-du-corps-et-visage/soin-anti-age : ampoules-anti-age, brume-anti-age, coffret-anti-age, creme-anti-age-visage-jour, creme-anti-age-visage-nuit, creme-corps-anti-age, creme-cou-decollete-anti-age, creme-levres-anti-age, creme-mains-anti-age-anti-taches, gommage-exfoliant-anti-age, huile-anti-age-visage, lotion-eau-de-soin-anti-age, masque-anti-age-jour, masque-anti-age-nuit, patch-anti-age, serum-visage-jour-anti-age, serum-visage-nuit-anti-age, soin-contour-yeux-anti-age
soin-du-corps-et-visage/soin-anti-cellulite : creme-gel-huile-anti-cellulite, soin-raffermissant-corps
soin-du-corps-et-visage/soin-des-levres : baume-a-levres, creme-pour-les-levres, gommage-des-levres, masque-pour-les-levres, patch-a-levres, soins-specifiques-levres
soin-du-corps-et-visage/soin-des-mains : coffret-pour-les-mains, creme-pour-les-mains, gommage-pour-les-mains, masque-pour-les-mains
soin-du-corps-et-visage/soin-des-pieds-et-jambes : bain-de-pieds, deodorant-pour-les-pieds, gommage-exfoliant-pieds, hydratants-pour-les-pieds, masque-pour-les-pieds, soin-anti-callosites, soin-fissures-et-crevasses, soin-jambes-lourdes, soin-specifique-jambes-pieds
soin-du-corps-et-visage/soin-des-yeux : anti-poches-anti-cernes, masque-contour-des-yeux, patch-contour-des-yeux, soin-contour-des-yeux, soin-des-cils-et-sourcils
soin-du-corps-et-visage/soin-du-buste : creme-pour-le-buste, serum-pour-le-buste
soin-du-corps-et-visage/soin-pour-homme : anti-age-homme, anti-cernes-homme, anti-imperfections-homme, coffret-soins-pour-homme, epilation-homme, gel-et-laque-homme, gommage-exfoliant-homme, hydratant-corps-homme, hydratant-visage-homme, masque-homme, nettoyant-visage-homme
soin-du-corps-et-visage/soins-apaisants : eau-thermale
soin-et-hygiene-bebe : lingettes-bebe
soin-et-hygiene-bebe/shampooing-et-savon-bebe : bain-moussant-bebe, coffret-bebe, gel-et-creme-de-douche-bebe, huile-de-bain-bebe, mousse-lavante-bebe, shampooing-bebe, shampooing-douche-2-en-1-bebe
soin-et-hygiene-bebe/soin-bebe : creme-pour-le-change, eau-nettoyante-bebe, huile-de-massage-bebe, huile-de-soin-bebe, lait-de-toilette-bebe, lait-et-creme-hydratante-bebe, liniment, soin-premieres-dents, soin-specifique-pour-bebe, talc-et-poudre-bebe
soin-et-hygiene-bebe/soin-de-grossesse : autres-soins-de-grossesse, soin-des-mamelons, soin-du-perinee, soin-raffermissant`;

export const RAYONS: ReadonlySet<string> = new Set(
  LISTE_RAYONS.split("\n").flatMap((ligne) => {
    const [dossier, rayons] = ligne.split(" : ");
    return rayons.split(", ").map((r) => `${dossier}/${r}`);
  }),
);

/** 3 678 solaires et quelques dentifrices sont rangés un cran plus bas que leur rayon : il existe aussi. */
const PLUS_BAS = /^(produit-solaire\/(creme-solaire|apres-soleil|autobronzant)|hygiene-dentaire\/(dentifrice-adulte|bain-de-bouche))\/[a-z-]+$/;

/** Ce rayon a vraiment des produits au catalogue. Même règle que `isShelf` dans l'appli. */
export const estRayon = (v: string | null | undefined): boolean =>
  Boolean(v) && (RAYONS.has((v as string).trim()) || PLUS_BAS.test((v as string).trim()));
