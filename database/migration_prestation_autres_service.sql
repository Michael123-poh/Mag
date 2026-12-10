-- Run once on an existing GAIA database to add the "Autres" prestation type.
USE gaia;

INSERT IGNORE INTO types_prestation (libelle) VALUES ('Autres');
