"""Essais des messages, à blanc : une base vide à part, des comptes inventés, 62 jours simulés. Rien ne part nulle part.

La base d'essai (Docker), une fois :
  docker run -d --name cosme-messages-essai -e POSTGRES_PASSWORD=essai public.ecr.aws/supabase/postgres:17.6.1.132
  puis y charger la structure : C:/Chantier/cosmecheck-conversion/base/schema-prod.sql
Lancer :  python -X utf8 scripts/messages/essais.py [questions.json] [rayons.json]
Effacer : docker rm -f cosme-messages-essai
"""
import json, pathlib, re, subprocess, sys
from collections import Counter, defaultdict
from textes import TEXTES

RACINE = pathlib.Path(__file__).resolve().parents[2]
MIG, ATT = RACINE / 'supabase/migrations', RACINE / 'supabase/en-attente'
JOURS = 62
bons = 0
rates: list[str] = []


def psql(q: str) -> str:
    r = subprocess.run(['docker', 'exec', '-i', 'cosme-messages-essai', 'psql', '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'],
                       input=("set search_path to cosme_check, public, extensions;\n" + q).encode(), capture_output=True)
    if r.returncode:
        raise SystemExit('SQL : ' + r.stderr.decode()[-1500:])
    return r.stdout.decode().replace('\r', '').strip()


def jsql(q: str):
    return json.loads(psql(f"select coalesce(jsonb_agg(x), '[]'::jsonb) from ({q}) x"))


def ok(nom: str, vrai: bool, detail: object = '') -> None:
    global bons
    if vrai:
        bons += 1
    else:
        rates.append(nom)
    print(('bon   ' if vrai else 'RATÉ  ') + nom, '' if vrai else str(detail)[:900])


def lit(v: object) -> str:
    return 'null' if v is None else str(v) if isinstance(v, (int, float)) else "'" + str(v).replace("'", "''") + "'"


FONCTIONS = "('notif_user_facts','notif_render','notif_segment_match','notif_short','notif_score','cosme_check_run_notif_planner_v2')"
EMPREINTE = f"select md5(string_agg(pg_get_functiondef(oid), '' order by proname)) from pg_proc where proname in {FONCTIONS}"


def horloge() -> None:
    """Les fonctions lisent une date réglable au lieu de l'heure du PC."""
    defs = json.loads(psql(f"select jsonb_agg(pg_get_functiondef(oid)) from pg_proc where proname in {FONCTIONS}"))
    psql(';\n'.join(re.sub(r'\bnow\(\)', 'public.essai_maintenant()', d) for d in defs) + ';')


# ── Mise en place ───────────────────────────────────────────────────────────
v2 = (MIG / '20260929_notifications_planner_v2.sql').read_text(encoding='utf-8')
liens = (MIG / '20261026_notifications_deeplinks.sql').read_text(encoding='utf-8')
psql("""drop table if exists cosme_check.notif_textes_avant; delete from cosme_check.notification_outbox; delete from auth.users;
delete from cosme_check.notification_scenarios; delete from cosme_check.daily_picks; delete from cosme_check.ingredients;
drop function if exists cosme_check.notif_type(text, text), cosme_check.notif_majuscule(text), cosme_check.notif_quiz_simple(text, text, text);
create table if not exists public.essai_horloge (t timestamptz); delete from public.essai_horloge; insert into public.essai_horloge values ('2027-01-04 07:28+00');
create or replace function public.essai_maintenant() returns timestamptz language sql stable as 'select t from public.essai_horloge';
alter table cosme_check.notification_outbox alter created_at set default public.essai_maintenant();""")
# Les fonctions de la production, telles que la migration du 26/10/2026 les a posées, puis ses destinations.
psql(liens)
psql(re.search(r'insert into cosme_check\.notification_scenarios.*?updated_at = now\(\);', v2, re.S)[0])
psql(liens[liens.index('-- 4. Destinations'):])
psql("insert into cosme_check.app_config (id, notif_planner_enabled) values (1, true) on conflict (id) do update set notif_planner_enabled = true;"
     "insert into cosme_check.credit_tiers (tier, credit_amount, renewal_period, renewal_interval_days) values ('free', 5, 'weekly', 7), ('premium', 50, 'daily', 1) on conflict (tier) do nothing;")
questions = json.loads(pathlib.Path(sys.argv[1]).read_text(encoding='utf-8')) if len(sys.argv) > 1 else [
    {'kind': 'myth', 'c': 'idées reçues', 'q': f'Affirmation simple numéro {i}.'} for i in range(40)] + [{'kind': 'quiz', 'c': 'actifs', 'q': "L'acide glycolique est :"}]
psql('insert into cosme_check.daily_picks (kind, order_index, question, options, correct_index, reveal, category) values '
     + ','.join(f"({lit(q['kind'])},{i},{lit(q['q'])},'[\"a\",\"b\"]',0,'r',{lit(q['c'])})" for i, q in enumerate(questions)) + ';')
psql("insert into cosme_check.ingredients (color_rating, source_url, inci_id, slug, name, description, prevalence_pct) select 'Vert', 'x', g, 'ing-'||g, 'INGREDIENT '||g, repeat('x',130), g from generate_series(1,5) g;")

CREME, SHAMP, ACNE = 'soin-du-corps-et-visage/creme-hydratante/creme-visage', 'coiffure/shampooing/shampooing-antichute', 'soin-du-corps-et-visage/soin-acne-et-imperfection/soin-anti-imperfections'
# nom : (prénom, palier, préférences, [(jours avant le début, nom du produit, rayon, note)], [(produit, moment)], jeton ?)
COMPTES = {
    'vide': ('Lina', 'free', {}, [], [], True),
    'sansprenom': ('', 'free', {}, [], [], True),
    'un_scan': ('maya', 'free', {}, [(1, 'Crème Acné Stop - 50 ml', ACNE, 12)], [], True),
    'sans_note': ('Inès', 'free', {}, [(2, 'Shampooing Chute Sévère', SHAMP, None)], [], True),
    'routine1': ('Zoé', 'free', {}, [(3, 'Crème douce', CREME, 15), (4, 'Shampooing', SHAMP, 6)], [(1, 'both')], True),
    'faible': ('Awa', 'free', {}, [(5, 'Gel lavant intime', 'hygiene-du-corps/hygiene-intime/gel-intime', 4), (6, 'Crème', CREME, 14)], [(0, 'evening'), (1, 'morning')], True),
    'soir': ('Léa', 'premium', {}, [(1, 'Crème', CREME, 16), (1, 'Sérum', CREME, 17), (2, 'Lait', CREME, 18)], [(0, 'evening'), (1, 'evening'), (2, 'both')], True),
    'grosse': ('Fatou', 'free', {}, [(i, f'Produit {i}', CREME, 10 + i % 8) for i in range(1, 14)], [], True),
    'mauvais24h': ('Emma', 'free', {}, [(0, 'Crème grossesse vergetures', 'soin-et-hygiene-bebe/soin-de-grossesse', 5)], [], True),
    'j7': ('Nora', 'free', {}, [(8, 'Shampooing', SHAMP, 11), (9, 'Crème', CREME, 12)], [], True),
    'j30': ('Jade', 'free', {}, [(31, 'Crème', CREME, 9), (40, 'Crème riche', CREME, 13)], [], True),
    'j60': ('Sofia', 'premium', {}, [(61, 'Crème', CREME, 9)], [], True),
    'j90': ('Alya', 'free', {}, [(100, 'Crème', CREME, 9)], [], True),
    'refus': ('Refus', 'free', {'notifications': {'enabled': False}}, [(1, 'Crème', CREME, 5)], [], True),
    'suspendu': ('Suspendu', 'free', {}, [], [], True),
    'sansjeton': ('Sansjeton', 'free', {}, [], [], False),
}
ids = {n: f'00000000-0000-4000-8000-{i:012d}' for i, n in enumerate(COMPTES, 1)}
nom_de = {v: k for k, v in ids.items()}
for n, (prenom, palier, prefs, produits, routine, jeton) in COMPTES.items():
    u = ids[n]
    q = f"insert into auth.users (id, email) values ('{u}', '{n}@essai.local');" \
        f"insert into cosme_check.user_profiles (id, first_name, tier, preferences, suspended_at) values ('{u}', {lit(prenom)}, '{palier}', {lit(json.dumps(prefs))}, {'now()' if n == 'suspendu' else 'null'})" \
        " on conflict (id) do update set first_name = excluded.first_name, tier = excluded.tier, preferences = excluded.preferences, suspended_at = excluded.suspended_at;"
    if jeton:
        q += f"insert into cosme_check.push_tokens (user_id, token) values ('{u}', 'FAUX-JETON-{n}');"
    for i, (avant, label, rayon, note) in enumerate(produits):
        a = f'00000000-0000-4000-9{i:03d}-{u[-12:]}'
        q += f"insert into cosme_check.analyses (id, user_id, name, product_label, category, input_text, result_json, score, created_at) values ('{a}', '{u}', {lit(label)}, {lit(label)}, {lit(rayon)}, 'x', '{{}}', {lit(note)}, '2027-01-04 06:00+00'::timestamptz - interval '{avant} days');"
    for i, (p, moment) in enumerate(routine):
        q += f"insert into cosme_check.routine_items (user_id, analysis_id, time_of_day, position, kind) values ('{u}', '00000000-0000-4000-9{p:03d}-{u[-12:]}', '{moment}', {i}, 'routine');"
    psql(q)


def simuler(debut: str = '2027-01-04', jours: int = JOURS) -> list[dict]:
    """Chaque jour, les trois créneaux, comme en vrai. Rend tous les messages."""
    psql(f"""delete from cosme_check.notification_outbox;
do $d$ declare d int; s text; h text; begin
  for d in 0..{jours - 1} loop
    foreach s in array array['matin','midi','soir'] loop
      h := case s when 'matin' then '07:28' when 'midi' then '10:58' else '17:28' end;
      update public.essai_horloge set t = ('{debut} '||h||'+00')::timestamptz + make_interval(days => d);
      perform public.cosme_check_run_notif_planner_v2(s, false);
      drop table if exists _notif_plan;
    end loop;
  end loop; end $d$;""")
    return jsql("select user_id u, scenario s, title t, body b, deeplink l, data d, created_at c from cosme_check.notification_outbox order by created_at, user_id")


def calendrier(envois: list[dict]) -> list[tuple]:
    return sorted((e['u'], e['c'], e['s'], e['d']['slot']) for e in envois)


# ── 1. Avant, puis après : les mêmes personnes, les mêmes jours, les mêmes heures ─
depart = psql(EMPREINTE)
textes_depart = psql("select md5(string_agg(to_jsonb(s)::text, '' order by key)) from (select key,label,description,deeplink,variants,slot,priority,cooldown_days,enabled,segment,fallback from cosme_check.notification_scenarios) s")
horloge()
avant, avant_ete = simuler(), simuler('2027-06-01', 40)
psql(liens[:liens.index('-- 4. Destinations')])
ok('les fonctions de départ sont bien celles de la migration', psql(EMPREINTE) == depart)
# De nouveaux textes pas encore passés (construire.py), sinon ceux qui sont en ligne.
NOUVEAUX = ATT / 'messages_1_textes.sql'
APPLI = (NOUVEAUX if NOUVEAUX.exists() else MIG / '20270101_4_messages_textes.sql').read_text(encoding='utf-8')
REGLES = "select jsonb_agg(jsonb_build_array(key, slot, priority, cooldown_days, enabled, segment, fallback) order by key) from cosme_check.notification_scenarios"
regles = psql(REGLES)
psql(APPLI)
ok('aucune règle de calendrier ne change (heure, repos, priorité, à qui)', psql(REGLES) == regles)
pose = psql(EMPREINTE)
horloge()
apres, apres_ete = simuler(), simuler('2027-06-01', 40)
ok(f'même calendrier, message pour message ({len(avant)} en {JOURS} jours d’hiver)', calendrier(avant) == calendrier(apres),
   set(calendrier(avant)) ^ set(calendrier(apres)))
ok(f'même calendrier en été, avec le solaire ({len(avant_ete)} en 40 jours)', calendrier(avant_ete) == calendrier(apres_ete) and any(e['s'] == 'seasonal_spf' for e in apres_ete))
touches = {nom_de[e['u']] for e in apres}
ok('refus, compte suspendu et téléphone inconnu : rien', not touches & {'refus', 'suspendu', 'sansjeton'} and len(touches) == 13, touches)
tous = apres + apres_ete
ok('tous les messages sont essayés', {e['s'] for e in tous} == set(TEXTES), set(TEXTES) - {e['s'] for e in tous})

# ── 2. Pas de répétition sur un mois ────────────────────────────────────────
def repetitions(envois: list[dict], fenetre: int = 30) -> Counter:
    vus: dict[tuple, str] = {}
    c: Counter = Counter()
    for e in envois:
        k = (e['u'], e['t'], e['b'])
        j = e['c'][:10]
        if k in vus and (__import__('datetime').date.fromisoformat(j) - __import__('datetime').date.fromisoformat(vus[k])).days < fenetre:
            c[e['s']] += 1
        vus[k] = j
    return c
# Sans note, les textes qui la citent sont sautés : la liste est plus courte. Aucun compte joignable dans ce cas au 01/01/2027.
apres_note, ete_note = ([e for e in x if nom_de[e['u']] != 'sans_note'] for x in (apres, apres_ete))
ok('aucun texte ne revient en moins de 30 jours chez la même personne', not repetitions(apres_note) and not repetitions(ete_note), (repetitions(apres_note), repetitions(ete_note)))
print('       pour comparer, avant :', sum(repetitions(avant).values()), 'répétitions sur', len(avant))
ok('aucun texte écrit deux fois', max(Counter((t[1], t[2]) for v in TEXTES.values() for t in v).values()) == 1)

# ── 3. Les mots ─────────────────────────────────────────────────────────────
TECHNIQUE = r"ingr[ée]dient|composition|formule|contien|inci\b|%|pourcent|actif|paraben|silicone|argan|k?arit[ée]|acide|conservateur|rang\b"
SANTE = r"grossesse|enceinte|allerg|acn[ée]|bouton|ecz[ée]ma|psoriasis|chute|vergeture|intime|imperfection|maladie|peau (sèche|grasse|sensible)"
PRIX = r"€|euro|gratuit|promo -|moins cher|F CFA"
URGENCE = r"dernière chance|plus que|vite\b|dépêche|expire|aujourd'hui seulement|danger|toxique|nocif|attention"
ecrits = [(c, t) for c, v in TEXTES.items() for t in v]
for nom, motif in (('technique', TECHNIQUE), ('de santé', SANTE), ('de prix', PRIX), ('de peur ou d’urgence', URGENCE), ('genré', r'\b(prête|sûre|contente|belle !|satisfaite)\b')):
    fautes = [f'{c} : {t[1]} | {t[2]}' for c, t in ecrits if re.search(motif, t[1] + ' ' + t[2], re.I)]
    ok(f'aucun mot {nom} dans les {len(ecrits)} textes', not fautes, fautes)
    fautes = [f"{e['t']} | {e['b']}" for e in tous if e['s'] != 'quiz_du_jour' and re.search(motif, e['t'] + ' ' + e['b'], re.I)]
    ok(f'aucun mot {nom} une fois rempli', not fautes, fautes[:5])
ok('aucun nom de produit', not [e for e in tous if re.search(r'Stop|Sévère|douce|Produit \d|«', e['t'] + e['b']) and e['s'] != 'quiz_du_jour'])
ok('aucun tiret cadratin ni demi-cadratin', not [t for _, t in ecrits if re.search('[\u2013\u2014]', t[1] + t[2])])
reste = [f"{e['t']} | {e['b']}" for e in tous if re.search(r'[{}]|\?/20|null|  |\.\.', e['t'] + e['b'] + (e['l'] or ''))]
ok('aucun repère oublié, aucune note manquante', not reste, reste[:5])
ok('majuscule au début de chaque texte', not [e for e in tous if e['t'][0].islower() or e['b'][0].islower()])
ok('titres courts (50 signes au plus), textes de 120 au plus', max(len(e['t']) for e in tous) <= 50 and max(len(e['b']) for e in tous) <= 120,
   [e['t'] for e in tous if len(e['t']) > 50] + [e['b'] for e in tous if len(e['b']) > 120])
ok('un seul quiz par jour, et toujours simple', all(not re.search(r'ingrédient|glycolique', e['b'], re.I) for e in tous if e['s'] == 'quiz_du_jour'))

# ── 4. L'écran ouvert existe dans l'appli ───────────────────────────────────
lien = (RACINE / 'lib/notifications/deepLink.ts').read_text(encoding='utf-8')
exacts = set(re.findall(r"^  '(/[^']*)',", lien, re.M))
motifs = [m.replace('\\/', '/') for m in re.findall(r'^  /(\^.*\$)/,', lien, re.M)]
ok('liste des écrans lue dans l’appli', len(exacts) == 6 and len(motifs) == 3, (exacts, motifs))
perdus = {(e['s'], e['l']) for e in tous if e['l'] not in exacts and not any(re.match(m, e['l'] or '') for m in motifs)}
ok('chaque message ouvre un écran que l’appli accepte', not perdus, perdus)
analyses = {r['i']: r['u'] for r in jsql('select id i, user_id u from cosme_check.analyses')}
ok('une fiche ouverte est toujours à elle', all(analyses.get(e['l'].split('/')[-1]) == e['u'] for e in tous if e['l'].startswith('/analyse/')))
ok('plus aucun message n’ouvre une fiche d’ingrédient', not [e for e in tous if e['l'].startswith('/ingredient')])

# ── 5. Le type de produit ───────────────────────────────────────────────────
T = lambda r, n: psql(f'select cosme_check.notif_type({lit(r)}, {lit(n)})')
for r, n, attendu in ((SHAMP, 'Shampooing Chute Sévère', 'ton shampooing'), (ACNE, 'Crème Acné Stop', 'ton soin du visage'), (CREME, 'Crème douce', 'ta crème'),
                      ('hygiene-du-corps/hygiene-intime/gel', 'Gel intime', ''), ('soin-et-hygiene-bebe/soin-de-grossesse', 'Crème', ''), (None, None, ''), ('open-beauty-facts', 'X', ''),
                      ('coiffure/soin-capillaire/apres-shampooing', 'x', 'ton après-shampooing'), ('produit-solaire/creme-solaire', 'x', 'ta crème solaire')):
    ok(f'{r} → {attendu or "ton dernier produit"}', T(r, n) == attendu, T(r, n))
if len(sys.argv) > 2:
    rayons = json.loads(pathlib.Path(sys.argv[2]).read_text(encoding='utf-8'))
    vals = ','.join(f"({lit(x['c'])},{lit(e)},{x['n']})" for x in rayons for e in (x['ex'] or [])[:2])
    vus = jsql(f'select cosme_check.notif_type(c, n) t, c, n from (values {vals}) v(c, n, k) order by 1, k desc')
    par = defaultdict(list)
    for x in vus: par[x['t']].append(f"{(x['c'] or '').split('/')[-1]} : {(x['n'] or '')[:45]}")
    pathlib.Path(sys.argv[2]).with_name('types.txt').write_text('\n'.join(f'== {k} ({len(v)})\n' + '\n'.join('   ' + y for y in v[:12]) for k, v in par.items()), encoding='utf-8')

# ── 6. Rejouer, croiser avec la bascule, revenir en arrière ─────────────────
psql(liens[:liens.index('-- 4. Destinations')])
psql(APPLI); psql(APPLI)
ok('rejoué deux fois : même résultat', psql(EMPREINTE) == pose)
psql((ATT / 'messages_1_retour_arriere.sql').read_text(encoding='utf-8'))
ok('retour en arrière : fonctions identiques à celles de départ', psql(EMPREINTE) == depart)
ok('retour en arrière : textes et écrans identiques à ceux de départ', textes_depart == psql("select md5(string_agg(to_jsonb(s)::text, '' order by key)) from (select key,label,description,deeplink,variants,slot,priority,cooldown_days,enabled,segment,fallback from cosme_check.notification_scenarios) s"))
bascule = (MIG / '20270101_3_offre_bascule.sql').read_text(encoding='utf-8')
bascule = bascule[bascule.index('update cosme_check.notification_scenarios s'):bascule.rindex('commit;')]
psql(APPLI); psql(bascule)
ok('la bascule de l’offre remet bien 7 anciens textes', psql("select count(*) from cosme_check.notification_scenarios where enabled and not variants->0 ? 'm'") == '7')
psql(APPLI)
ok('rejoué après la bascule : tout est à nous', psql("select count(*) from cosme_check.notification_scenarios where enabled and not variants->0 ? 'm'") == '0')
psql((ATT / 'messages_1_retour_arriere.sql').read_text(encoding='utf-8'))
ok('retour en arrière après la bascule : les textes de la bascule', 'Perle connaît ta peau et ta routine' in psql("select variants::text from cosme_check.notification_scenarios where key='advisor_discovery'"))

print(f'\n{bons} essais bons, {len(rates)} ratés')
sys.exit(bool(rates))
