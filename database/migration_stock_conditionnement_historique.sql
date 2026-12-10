-- Run once on an existing GAIA database before deploying stock editing.
-- Preserve each existing order's current product conversion for future history views.
USE gaia;

ALTER TABLE approvisionnements
  ADD COLUMN conditionnement INT UNSIGNED NOT NULL DEFAULT 1 AFTER quantite;

UPDATE approvisionnements a
JOIN stocks s ON s.id = a.stock_id
   SET a.conditionnement = s.conditionnement;
