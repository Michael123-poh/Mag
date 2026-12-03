-- Regularisation ciblee de l'export u585459063_gaia (2).sql
-- A executer dans phpMyAdmin apres selection de la base u585459063_gaia.
-- Faire une sauvegarde complete avant execution. Ne pas executer sur un autre export.
-- Par defaut, conserve le premier encaissement (FA-2026-0001, caisse, 1 100 XAF)
-- et retire les deux encaissements complets dupliques (FA-2026-0002 et FA-2026-0003).
-- Si le paiement valide est celui passe sur Mobile, remplacez cette valeur par FA-2026-0003.
SET @facture_a_conserver = 'FA-2026-0001';

-- 1) Supprimer les deux paiements/factures repetes et les deux lignes facture identiques.
DELETE FROM `transactions`
WHERE `libelle` IN ('Paiement FA-2026-0001', 'Paiement FA-2026-0002', 'Paiement FA-2026-0003')
  AND `libelle` <> CONCAT('Paiement ', @facture_a_conserver)
  AND `facture_id` = 0;

DELETE FROM `lignes_facture`
WHERE `id` = 0 AND `facture_id` = 0 AND `prestation_id` = 1
  AND `description` = 'IMPRESSION OM' AND `montant` = 1100
LIMIT 2;

DELETE FROM `factures`
WHERE `id` = 0 AND `numero` IN ('FA-2026-0001', 'FA-2026-0002', 'FA-2026-0003')
  AND `numero` <> @facture_a_conserver;

-- 2) Remettre des identifiants uniques et relier les donnees conservees.
UPDATE `factures`
SET `id` = 1
WHERE `id` = 0 AND `numero` = @facture_a_conserver;

UPDATE `lignes_facture`
SET `id` = 1, `facture_id` = 1, `prestation_id` = 1
WHERE `id` = 0 AND `facture_id` = 0 AND `prestation_id` = 1
  AND `description` = 'IMPRESSION OM' AND `montant` = 1100
LIMIT 1;

UPDATE `transactions`
SET `id` = 2, `facture_id` = 1
WHERE `id` = 0 AND `libelle` = CONCAT('Paiement ', @facture_a_conserver) AND `facture_id` = 0;

UPDATE `approvisionnements`
SET `id` = 1
WHERE `id` = 0 AND `stock_id` = 1 AND `fournisseur_id` = 1
  AND `date_livraison` = '2026-12-03';

UPDATE `mouvements_stock`
SET `id` = 1, `approvisionnement_id` = 1
WHERE `id` = 0 AND `stock_id` = 1 AND `source` = 'approvisionnement'
  AND `delta` = 500 AND `approvisionnement_id` = 0;

UPDATE `transactions`
SET `id` = 1, `approvisionnement_id` = 1
WHERE `id` = 0 AND `type_transaction_id` = 6 AND `compte_id` = 1
  AND `libelle` LIKE 'Paiement achat stock%';

UPDATE `prestation_lignes`
SET `id` = 1, `prestation_id` = 1
WHERE `id` = 0 AND `prestation_id` = 0
  AND `libelle` = 'Impression A4 - Couleur - Papier 80g';

UPDATE `prestation_lignes`
SET `id` = 2, `prestation_id` = 1
WHERE `id` = 0 AND `prestation_id` = 0
  AND `libelle` = 'Impression A4 - Monochrome - Papier 80g';

-- 3) Ajouter les cles primaires et auto-increments absents de l'export.
ALTER TABLE `factures`
  MODIFY `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_factures_numero` (`numero`);

ALTER TABLE `lignes_facture`
  MODIFY `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  ADD PRIMARY KEY (`id`);

ALTER TABLE `transactions`
  MODIFY `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  ADD PRIMARY KEY (`id`);

ALTER TABLE `approvisionnements`
  MODIFY `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  ADD PRIMARY KEY (`id`);

ALTER TABLE `mouvements_stock`
  MODIFY `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  ADD PRIMARY KEY (`id`);

ALTER TABLE `prestation_lignes`
  MODIFY `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  ADD PRIMARY KEY (`id`);

-- 4) Remplacer les tables vides exportees a la place des vues attendues.
DROP VIEW IF EXISTS `v_clients_solde`;
DROP TABLE IF EXISTS `v_factures`;

CREATE VIEW `v_factures` AS
SELECT f.*,
       COALESCE(l.total, 0) AS total,
       COALESCE(p.encaisse, 0) AS encaisse,
       COALESCE(l.total, 0) - COALESCE(p.encaisse, 0) AS reste,
       COALESCE(p.versements, 0) AS versements,
       CASE
         WHEN COALESCE(l.total, 0) > 0 AND COALESCE(p.encaisse, 0) >= l.total THEN 'payee'
         WHEN COALESCE(p.encaisse, 0) > 0 THEN 'partielle'
         ELSE 'impayee'
       END AS statut
FROM `factures` f
LEFT JOIN (
  SELECT `facture_id`, SUM(`montant`) AS total
  FROM `lignes_facture`
  GROUP BY `facture_id`
) l ON l.facture_id = f.id
LEFT JOIN (
  SELECT `facture_id`, SUM(`montant`) AS encaisse, COUNT(*) AS versements
  FROM `transactions`
  WHERE `facture_id` IS NOT NULL
  GROUP BY `facture_id`
) p ON p.facture_id = f.id;

CREATE VIEW `v_clients_solde` AS
SELECT c.id AS client_id, COALESCE(SUM(vf.reste), 0) AS solde_du
FROM `clients` c
LEFT JOIN `v_factures` vf ON vf.client_id = c.id
GROUP BY c.id;

DROP TABLE IF EXISTS `v_projets_avancement`;
CREATE VIEW `v_projets_avancement` AS
SELECT p.id AS projet_id,
       COUNT(t.id) AS nb_taches,
       COALESCE(ROUND(100 * SUM(t.statut = 'fait') / NULLIF(COUNT(t.id), 0)), 0) AS avancement
FROM `projets` p
LEFT JOIN `taches_projet` t ON t.projet_id = p.id
GROUP BY p.id;

-- Verification apres execution :
-- SELECT id, numero, total, encaisse, reste, statut FROM v_factures ORDER BY id;
-- SELECT id, reference, statut_production, date_livraison FROM prestations;
-- SELECT id, prestation_id, libelle FROM prestation_lignes ORDER BY id;
