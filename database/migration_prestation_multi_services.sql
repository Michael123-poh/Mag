-- À exécuter une fois sur une base GAIA déjà créée.
-- Permet de garder le type de service sur chaque ligne d'un bon multi-services.
USE gaia;

ALTER TABLE prestation_lignes
  ADD COLUMN service_key VARCHAR(40) NULL AFTER prestation_id;

-- Les lignes déjà présentes héritent du type de leur prestation afin de conserver les filtres.
UPDATE prestation_lignes pl
JOIN prestations p ON p.id = pl.prestation_id
JOIN types_prestation tp ON tp.id = p.type_prestation_id
SET pl.service_key = CASE
  WHEN tp.libelle = 'Mise en page' THEN 'mise-en-page'
  WHEN tp.libelle = 'Conception Graphique' THEN 'conception-graphique'
  WHEN tp.libelle = 'Photocopie' THEN 'photocopie'
  WHEN tp.libelle = 'Impression' THEN 'impression'
  ELSE NULL
END
WHERE pl.service_key IS NULL;
