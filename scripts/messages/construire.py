"""Écrit supabase/en-attente/messages_1_textes.sql et messages_1_retour_arriere.sql à partir de textes.py.

Les textes en ligne depuis le 01/01/2027 : supabase/migrations/20270101_4_messages_textes.sql.

Ne se connecte à rien. Les fonctions de départ sont lues dans la migration du 26/10/2026 (la dernière en ligne).
"""
import json, pathlib, re
from textes import TEXTES

RACINE = pathlib.Path(__file__).resolve().parents[2]
ORIGINE = (RACINE / 'supabase/migrations/20261026_notifications_deeplinks.sql').read_text(encoding='utf-8')
SORTIE = RACINE / 'supabase/en-attente'


def fonction(nom: str) -> str:
    return re.search(r'create or replace function ' + re.escape(nom) + r'\(.*?\$fn\$.*?\$fn\$;', ORIGINE, re.S)[0]


def changer(texte: str, *paires: tuple[str, str]) -> str:
    for avant, apres in paires:
        assert texte.count(avant) == 1, f'{texte.count(avant)} fois : {avant[:80]}'
        texte = texte.replace(avant, apres)
    return texte


FAITS = changer(
    fonction('cosme_check.notif_user_facts'),
    ("'last_analysis_id', la.id, 'last_label', la.label,", "'last_analysis_id', la.id, 'last_label', la.label, 'last_type', cosme_check.notif_type(la.rayon, la.label),"),
    ("'faible_label', rf.label,", "'faible_label', rf.label, 'faible_type', cosme_check.notif_type(rf.rayon, rf.label),"),
    ("select x.id, x.ean, x.score, x.created_at,", "select x.id, x.ean, x.score, x.created_at, coalesce(x.category_precise, x.category) as rayon,"),
    ("select an.id, coalesce(nullif(btrim(an.product_label), ''), an.name) as label, an.score\n",
     "select an.id, coalesce(nullif(btrim(an.product_label), ''), an.name) as label, an.score, coalesce(an.category_precise, an.category) as rayon\n"),
)

_r = fonction('cosme_check.notif_render')
RENDU = changer(
    _r,
    ('replace(replace(replace(\n        p_tpl,', 'replace(replace(replace(replace(replace(replace(replace(\n        p_tpl,'),
    ("        '{faible_analysis_id}', coalesce(f ->> 'faible_analysis_id', '')),\n",
     "        '{faible_analysis_id}', coalesce(f ->> 'faible_analysis_id', '')),\n"
     "        '{ton_produit}', coalesce(f ->> 'last_type', 'ton dernier produit')),\n"
     "        '{Ton_produit}', cosme_check.notif_majuscule(coalesce(f ->> 'last_type', 'ton dernier produit'))),\n"
     "        '{ton_faible}', coalesce(f ->> 'faible_type', 'un de tes produits')),\n"
     "        '{Ton_faible}', cosme_check.notif_majuscule(coalesce(f ->> 'faible_type', 'un de tes produits'))),\n"),
)

QUIZ_AVANT = """  -- Quiz du jour : rotation sur les questions serveur. Le tap ouvre /quiz/<id>,
  -- qui affiche CETTE question (l'app mélange aussi des questions embarquées).
  select d.question, d.id into v_quiz, v_quiz_id from (
    select question, id, (row_number() over (order by order_index, id) - 1) as pos, count(*) over () as n
    from cosme_check.daily_picks) d
  where d.pos = ((v_day % greatest(1, ceil(d.n / 10.0))::bigint) * 10) % d.n;
"""
QUIZ_APRES = """  -- Quiz du jour : seulement des « vrai ou faux » du quotidien (notif_quiz_simple), l'un après
  -- l'autre, un jour sur deux. Le tap ouvre /quiz/<id>, qui affiche CETTE question.
  select d.question, d.id into v_quiz, v_quiz_id from (
    select question, id, (row_number() over (order by order_index, id) - 1) as pos, count(*) over () as n
    from cosme_check.daily_picks where cosme_check.notif_quiz_simple(kind, category, question)) d
  where d.pos = (v_day / 2) % d.n;
"""
PLANNER = changer(
    fonction('public.cosme_check_run_notif_planner_v2'),
    (QUIZ_AVANT, QUIZ_APRES),
    ('(uid uuid, scenario text, title text, body text, deeplink text) on commit drop;',
     '(uid uuid, scenario text, title text, body text, deeplink text) on commit drop;\n  alter table _notif_plan add column if not exists texte integer;'),
    ('insert into _notif_plan (uid, scenario, title, body, deeplink)\n', 'insert into _notif_plan (uid, scenario, title, body, deeplink, texte)\n'),
    ("         cosme_check.notif_render(p.deeplink, p.f)\n", "         cosme_check.notif_render(coalesce(v ->> 'deeplink', p.deeplink), p.f),\n         (v ->> 'm')::int\n"),
    ("""    select p.variants -> ((hashtext(p.uid::text || v_today::text || p.key)::bigint & 2147483647) % jsonb_array_length(p.variants))::int as v) vv;
""", """    -- Le texte suivant de la liste, pas un tirage au sort : aucun ne revient avant que tous soient passés.
    -- Un texte qui cite la note est sauté quand la note manque.
    select t.v from (
      select e.v, row_number() over (order by e.i) - 1 as pos, count(*) over () as n
      from jsonb_array_elements(p.variants) with ordinality e(v, i)
      where p.f ->> 'last_score' is not null or e.v::text not like '%{note}%') t
    where t.pos = (select count(*) from cosme_check.notification_outbox o
                   where o.user_id = p.uid and o.scenario = p.key and o.status <> 'canceled') % t.n) vv;
"""),
    ("jsonb_build_object('slot', p_slot, 'scenario', scenario), now()", "jsonb_strip_nulls(jsonb_build_object('slot', p_slot, 'scenario', scenario, 'texte', texte)), now()"),
)

NOUVELLES = r"""-- Première lettre en majuscule.
create or replace function cosme_check.notif_majuscule(p text)
returns text language sql immutable as $fn$ select upper(left(p, 1)) || substr(p, 2) $fn$;

-- Son produit en deux ou trois mots : « ta crème », « ton shampooing ». Le message se lit sur l'écran
-- verrouillé : tout ce qui dirait un souci de santé, l'intimité, un enfant ou une grossesse rend null
-- (« ton dernier produit »), et un soin anti-imperfections ou antichute reste « ton soin du visage », « ton shampooing ».
create or replace function cosme_check.notif_type(p_rayon text, p_nom text)
returns text language sql immutable as $fn$
  select case
    when r ~ 'intime|grossesse|vergeture|cellulite|minceur|buste|^sante|papier-toilette|appareil-dentaire|haleine|bebe|enfant|baby|pieds|coffret|calendrier|accessoires|diy|massage|huile-essentielle|sommeil|rasoir|epilation|tatouage|ongles-et-acc|imperfections-corps'
      or n ~ 'intime|grossesse|maternite|vergeture|cellulite|hemorr|mycose|bebe|enfant|\mbaby\M|\mkids?\M|coffret|calendrier' then null
    when r ~ 'coloration' then 'ta coloration'
    when r ~ 'apres-shampo' then 'ton après-shampooing'
    when r ~ 'shampo' then 'ton shampooing'
    when r ~ 'masque-capillaire' then 'ton masque pour cheveux'
    when r ~ 'huile-capillaire' then 'ton huile pour cheveux'
    when r ~ 'creme-coiffante' then 'ta crème coiffante'
    when r ~ 'produits-coiffants' then 'ton produit coiffant'
    when r ~ '^coiffure' then 'ton soin pour cheveux'
    when r ~ 'spray-solaire' then 'ton spray solaire'
    when r ~ 'produit-solaire/(creme|protection)-solaire' then 'ta crème solaire'
    when r ~ 'apres-soleil' then 'ton après-soleil'
    when r ~ 'autobronzant' then 'ton autobronzant'
    when r ~ 'dentifrice' then 'ton dentifrice'
    when r ~ 'bain-de-bouche' then 'ton bain de bouche'
    when r ~ 'deodorant' then 'ton déodorant'
    when r ~ '^hygiene-du-corps/savon|produit-de-bain/savon' then 'ton savon'
    when r ~ 'gel-douche' then 'ton gel douche'
    when r ~ '^parfum/' then 'ton parfum'
    when r ~ 'mascara' and r !~ 'sourcils' then 'ton mascara'
    when r ~ 'rouge-a-levres' then 'ton rouge à lèvres'
    when r ~ '/fond-de-teint$' then 'ton fond de teint'
    when r ~ 'demaquillant' then 'ton démaquillant'
    when r ~ '^maquillage' then 'ton maquillage'
    when r ~ 'vernis-et-base|vernis-a-ongles' then 'ton vernis'
    when r ~ 'mousse-et-gel-de-rasage' then 'ton produit de rasage'
    when r ~ 'soin-de-la-barbe' then 'ton soin pour la barbe'
    when r !~ '^soin-du-corps-et-visage' then null
    when r ~ 'nettoyant' then 'ton nettoyant visage'
    when r ~ 'gommage-' then 'ton gommage'
    when r ~ 'masque-(?!et-)' then 'ton masque'
    when r ~ 'levres' then 'ton soin des lèvres'
    when r ~ 'soin-des-mains' then 'ton soin des mains'
    when r ~ 'soin-des-yeux|contour-yeux|cernes' then 'ton soin des yeux'
    when r ~ 'acne|imperfection' then 'ton soin du visage'
    when r ~ 'serum' or n ~ '\mserum' then 'ton sérum'
    when n ~ '\mhuile' then 'ton huile'
    when n ~ '\mbaume' then 'ton baume'
    when n ~ '\mlait\M' and r ~ 'corps$' then 'ton lait pour le corps'
    when n ~ '\mcreme' or r ~ '/creme-(visage|anti-age)' then 'ta crème'
    when r ~ 'creme-hydratante|anti-age' then 'ton soin hydratant'
    else 'ton soin' end
  from (select lower(coalesce(p_rayon, '')) as r,
               translate(lower(coalesce(p_nom, '')), 'àâäéèêëîïôöùûüç', 'aaaeeeeiioouuuc') as n) q
$fn$;

-- Questions qui se lisent bien sur un écran verrouillé : un « vrai ou faux » du quotidien. Pas de mot
-- technique, pas de souci de santé, pas d'affirmation risquée qu'on pourrait lire sans ouvrir la réponse.
create or replace function cosme_check.notif_quiz_simple(p_kind text, p_rayon text, p_question text)
returns boolean language sql immutable as $fn$
  select p_kind = 'myth'
     and p_rayon in ('idées reçues', 'routine', 'marketing', 'nettoyage', 'hygiène', 'beaute', 'peau', 'conservation')
     and length(p_question) <= 110
     and p_question !~* 'ingr[ée]dient|cancer|allerg|acn[ée]|bouton|soleil|solaire|stress|rides|anti-[âa]ge|antibact|bicarbonate|citron|huiles essentielles|collag|micellaire|surgras|dermato|sans parfum|parfum (pur|directement)|taches|pique|tiraille|irrit|b[ée]b[ée]|sale\M|lavage|anti-pollution|bio\M|pore'
$fn$;

revoke all on function cosme_check.notif_majuscule(text) from public, anon, authenticated;
revoke all on function cosme_check.notif_type(text, text) from public, anon, authenticated;
revoke all on function cosme_check.notif_quiz_simple(text, text, text) from public, anon, authenticated;"""


def variantes(cle: str) -> str:
    lignes = []
    for i, t in enumerate(TEXTES[cle], 1):
        v = {'title': t[1], 'body': t[2], 'm': i}
        if len(t) > 3:
            v['deeplink'] = t[3]
        lignes.append('      ' + json.dumps(v, ensure_ascii=False))
    return f"    ('{cle}', $j$[\n" + ',\n'.join(lignes) + '\n    ]$j$::jsonb)'


APPLIQUER = f"""-- Notifications : textes plus commerciaux (décision de Brian, 01/01/2027). PRÉPARÉ, PAS APPLIQUÉ.
-- Fichier écrit par scripts/messages/construire.py, à partir de scripts/messages/textes.py.
--
-- Ne change PAS : le nombre, les jours, les heures, les personnes, le refus des notifications.
-- Change : les mots, l'écran ouvert par quelques textes, et l'ordre (chacun son tour au lieu d'un tirage au sort).
-- Se rejoue sans risque. À REJOUER après offre_2_bascule.sql, qui réécrit sept de ces messages.
-- Annuler : messages_1_retour_arriere.sql.

begin;
set local statement_timeout = '60s';

-- 1. Les textes en place, gardés pour le retour en arrière. « m » marque les nôtres : un texte déjà à nous
--    n'est jamais pris pour un ancien, et un texte réécrit entre-temps par la bascule est gardé à son tour.
create table if not exists cosme_check.notif_textes_avant (
  key text primary key, label text not null, description text, deeplink text, variants jsonb not null, garde_le timestamptz not null default now());
alter table cosme_check.notif_textes_avant enable row level security;
revoke all on cosme_check.notif_textes_avant from public, anon, authenticated;
insert into cosme_check.notif_textes_avant (key, label, description, deeplink, variants)
select key, label, description, deeplink, variants from cosme_check.notification_scenarios
 where enabled and not coalesce(variants -> 0 ? 'm', false)
on conflict (key) do update set variants = excluded.variants, garde_le = now();

-- 2. Nouvelles fonctions ------------------------------------------------------
{NOUVELLES}

-- 3. Faits : le type de produit en plus (le reste est identique au 26/10/2026) --
{FAITS}

-- 4. Gabarits : {{ton_produit}}, {{ton_faible}} et leur version en majuscule -------
{RENDU}

-- 5. Planificateur : textes chacun son tour, écran propre à un texte, quiz simple --
{PLANNER}

-- 6. Les textes ---------------------------------------------------------------
update cosme_check.notification_scenarios s
   set variants = n.variants, updated_at = now()
  from (values
{(','+chr(10)).join(variantes(c) for c in TEXTES)}
  ) as n(key, variants)
 where s.key = n.key;

-- L'ingrédient du jour devient un conseil du jour : même clé, mêmes jours, aucun ingrédient.
update cosme_check.notification_scenarios
   set label = 'Conseil du jour', description = 'Contenu quotidien de secours (jours impairs).', deeplink = '/(tabs)/scan?mode=barcode'
 where key = 'ingredient_du_jour';

commit;
"""

RETOUR = f"""-- Annule messages_1_textes.sql : les fonctions du 26/10/2026 et les textes d'avant, tels qu'ils étaient.
-- Aucun message n'est perdu, ajouté ni renvoyé.

begin;
set local statement_timeout = '60s';

{fonction('cosme_check.notif_user_facts')}

{fonction('cosme_check.notif_render')}

{fonction('public.cosme_check_run_notif_planner_v2')}

update cosme_check.notification_scenarios s
   set label = a.label, description = a.description, deeplink = a.deeplink, variants = a.variants, updated_at = now()
  from cosme_check.notif_textes_avant a
 where a.key = s.key and coalesce(s.variants -> 0 ? 'm', false);

drop table cosme_check.notif_textes_avant;
drop function cosme_check.notif_type(text, text);
drop function cosme_check.notif_majuscule(text);
drop function cosme_check.notif_quiz_simple(text, text, text);

commit;
"""

if __name__ == '__main__':
    (SORTIE / 'messages_1_textes.sql').write_text(APPLIQUER, encoding='utf-8', newline='\n')
    (SORTIE / 'messages_1_retour_arriere.sql').write_text(RETOUR, encoding='utf-8', newline='\n')
    print('écrit :', sum(len(v) for v in TEXTES.values()), 'textes,', len(TEXTES), 'messages')
