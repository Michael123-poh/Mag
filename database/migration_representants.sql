-- A executer une seule fois dans phpMyAdmin apres avoir selectionne la base GAIA.
-- Les representants sont des contacts secondaires d'un client de type Entreprise.

CREATE TABLE IF NOT EXISTS `representants` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `nom` VARCHAR(160) NOT NULL,
  `fonction` VARCHAR(100) DEFAULT NULL,
  `telephone` VARCHAR(30) DEFAULT NULL,
  `email` VARCHAR(160) DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_representants_client` (`client_id`),
  CONSTRAINT `fk_representants_client`
    FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Le représentant choisi au moment d'un bon de production est conservé sur la prestation.
ALTER TABLE `prestations`
  ADD COLUMN IF NOT EXISTS `representant_id` INT UNSIGNED NULL;
