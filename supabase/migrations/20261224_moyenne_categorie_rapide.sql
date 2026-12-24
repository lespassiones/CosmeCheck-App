-- La note moyenne d'une categorie (« produits similaires ») depassait le delai sur les grandes categories : 480 Mo de
-- fiches relues pour une moyenne. Avec cet index, la moyenne se lit sans ouvrir les fiches.
-- Se lance seul, hors transaction.
CREATE INDEX CONCURRENTLY IF NOT EXISTS catalog_categorie_note_idx
  ON cosme_check.catalog USING btree (category) INCLUDE (score) WHERE is_active IS TRUE AND score IS NOT NULL;
