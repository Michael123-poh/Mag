-- À exécuter une fois dans phpMyAdmin après avoir sélectionné la base GAIA.
ALTER TABLE `clients`
  ADD COLUMN IF NOT EXISTS `niu` VARCHAR(40) NULL AFTER `activite`;
