"""Un paquet (AAB, APK ou IPA) peut-il partir au magasin ?

    python -X utf8 scripts/verifier-paquet.py <fichier> [autre fichier]

Il doit porter les deux clés publiques RevenueCat du `.env` et le serveur de
production, jamais un serveur local ni la clé de test. Né de l'alerte
COSME-CHECK-7 (01/01/2027) : une copie construite sans clé ne peut rien vendre,
et rien ne le disait avant de l'ouvrir. N'affiche que des empreintes.
`publier-store.mjs` l'appelle avant chaque envoi à Google. Code de sortie 1 = refus.
"""
import hashlib
import re
import sys
import zipfile
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
LOCAL = re.compile(rb'https?://(?:localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d+\.\d+):5\d{4}')


def reglages() -> dict[str, str]:
    lignes = (RACINE / '.env').read_text('utf8').splitlines()
    trouve = (re.match(r'\s*(EXPO_PUBLIC_[A-Z_]+)\s*=\s*(.*?)\s*$', l) for l in lignes)
    return {m[1]: m[2].strip('"\'') for m in trouve if m}


def empreinte(valeur: str) -> str:
    return f'{valeur[:5]}…({len(valeur)}) {hashlib.sha256(valeur.encode()).hexdigest()[:10]}'


def verifier(fichier: str, env: dict[str, str]) -> list[str]:
    paquet = zipfile.ZipFile(fichier)
    noms = [n for n in paquet.namelist() if n.endswith(('/index.android.bundle', '/main.jsbundle'))]
    if len(noms) != 1:
        return [f'{len(noms)} programme(s) JavaScript trouvé(s), 1 attendu']
    code = paquet.read(noms[0])
    refus = []
    for nom, magasin in (('ANDROID', 'Android'), ('IOS', 'iPhone')):
        cle = env.get(f'EXPO_PUBLIC_REVENUECAT_{nom}_KEY') or env.get(f'EXPO_PUBLIC_REVENUCAT_{nom}_KEY') or ''
        if not cle:
            refus.append(f'clé {magasin} absente du .env')
        elif cle.encode() not in code:
            refus.append(f'clé {magasin} absente du paquet (attendue {empreinte(cle)})')
        else:
            print(f'  clé {magasin} : présente, {empreinte(cle)}')
    essai = env.get('EXPO_PUBLIC_REVENUCAT_PUBLIC_KEY', '')
    if essai and essai.encode() in code:
        refus.append('clé de test dans le paquet')
    serveur = env.get('EXPO_PUBLIC_SUPABASE_URL', '')
    if not serveur or serveur.encode() not in code:
        refus.append('serveur de production absent du paquet')
    else:
        print('  serveur : production')
    if LOCAL.search(code):
        refus.append('serveur local dans le paquet')
    return refus


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    env, mauvais = reglages(), False
    for fichier in sys.argv[1:]:
        print(Path(fichier).name)
        for refus in verifier(fichier, env):
            mauvais = True
            print('  REFUS :', refus)
    print('À NE PAS ENVOYER' if mauvais else 'Bon pour le magasin')
    sys.exit(1 if mauvais else 0)
