-- À exécuter une fois sur une base GAIA déjà créée.
-- Ajoute les types utilisés par le formulaire et le filtre, sans modifier les types existants.
USE gaia;

INSERT IGNORE INTO types_prestation (libelle)
VALUES ('Mise en page'), ('Conception Graphique');
