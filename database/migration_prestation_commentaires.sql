-- À exécuter une seule fois sur une base GAIA existante.
USE gaia;

CREATE TABLE IF NOT EXISTS prestation_commentaires (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  prestation_id INT UNSIGNED NOT NULL,
  employe_id    INT UNSIGNED NOT NULL,
  contenu       TEXT NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_prestation_commentaires_prestation (prestation_id, id),
  FOREIGN KEY (prestation_id) REFERENCES prestations(id) ON DELETE CASCADE,
  FOREIGN KEY (employe_id) REFERENCES employes(id)
);
