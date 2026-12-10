-- À exécuter une fois sur une base GAIA existante.
-- Permet de choisir le consommable d'une ligne de prestation et d'enregistrer
-- les mouvements au premier encaissement, sans débiter les anciennes lignes.
USE gaia;

ALTER TABLE prestation_lignes
  ADD COLUMN stock_id INT UNSIGNED NULL AFTER tarif_id,
  ADD COLUMN stock_debite TINYINT(1) NOT NULL DEFAULT 1 AFTER stock_id,
  ADD CONSTRAINT fk_prestation_lignes_stock
    FOREIGN KEY (stock_id) REFERENCES stocks(id) ON DELETE SET NULL;

CREATE TABLE clotures_compteurs_mensuelles (
  id                 BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  machine_id         INT UNSIGNED NOT NULL,
  mois               DATE NOT NULL,
  releve_debut_id    INT UNSIGNED NULL,
  releve_fin_id      INT UNSIGNED NOT NULL,
  valeurs_debut      JSON NULL,
  valeurs_fin        JSON NOT NULL,
  created_by         INT UNSIGNED NULL,
  created_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cloture_machine_mois (machine_id, mois),
  FOREIGN KEY (machine_id)      REFERENCES machines(id) ON DELETE CASCADE,
  FOREIGN KEY (releve_debut_id) REFERENCES releves_machine(id),
  FOREIGN KEY (releve_fin_id)   REFERENCES releves_machine(id),
  FOREIGN KEY (created_by)      REFERENCES employes(id)
);

INSERT IGNORE INTO parametres (cle, valeur) VALUES
  ('stock_defaut_a4', ''),
  ('stock_defaut_sra3', '');
