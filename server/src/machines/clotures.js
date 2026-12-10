import { pool } from '../db.js'
import { addMonths, monthEnd, today } from '../util.js'

export async function enregistrerClotureMois(mois, createdBy = null, machineId = null) {
  if (!/^\d{4}-\d{2}-01$/.test(mois) || monthEnd(mois) > today()) {
    return { error: 'Choisissez un mois terminé pour enregistrer sa clôture', status: 400 }
  }

  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [machines] = await conn.execute(
      `SELECT id, nom FROM machines WHERE actif = 1 AND protocole = 'snmp' ${machineId ? 'AND id = ?' : ''} ORDER BY id`,
      machineId ? [machineId] : [],
    )
    if (machines.length === 0) {
      await conn.rollback()
      return { error: 'Aucune machine réseau active à clôturer', status: 409 }
    }

    const finMois = addMonths(mois, 1)
    const snapshots = []
    const sansReleve = []
    for (const machine of machines) {
      const [[fin]] = await conn.execute(
        `SELECT id, releve_le AS le FROM releves_machine
          WHERE machine_id = ? AND releve_le < ?
          ORDER BY releve_le DESC, id DESC LIMIT 1`,
        [machine.id, finMois],
      )
      if (!fin) {
        sansReleve.push(machine.nom)
        continue
      }
      const [[debut]] = await conn.execute(
        `SELECT id, releve_le AS le FROM releves_machine
          WHERE machine_id = ? AND releve_le < ?
          ORDER BY releve_le DESC, id DESC LIMIT 1`,
        [machine.id, mois],
      )
      const [finRows] = await conn.execute('SELECT code, valeur FROM releve_valeurs WHERE releve_id = ?', [fin.id])
      const [debutRows] = debut
        ? await conn.execute('SELECT code, valeur FROM releve_valeurs WHERE releve_id = ?', [debut.id])
        : [[]]
      snapshots.push({
        machine,
        fin,
        debut,
        finValues: Object.fromEntries(finRows.map((row) => [row.code, Number(row.valeur)])),
        debutValues: Object.fromEntries(debutRows.map((row) => [row.code, Number(row.valeur)])),
      })
    }

    if (sansReleve.length) {
      await conn.rollback()
      return { error: `Aucun relevé enregistré pour : ${sansReleve.join(', ')}`, status: 409 }
    }

    for (const item of snapshots) {
      await conn.execute(
        `INSERT INTO clotures_compteurs_mensuelles
           (machine_id, mois, releve_debut_id, releve_fin_id, valeurs_debut, valeurs_fin, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [item.machine.id, mois, item.debut?.id ?? null, item.fin.id, item.debut ? JSON.stringify(item.debutValues) : null, JSON.stringify(item.finValues), createdBy],
      )
    }
    await conn.commit()
    return { ok: true, mois, machines: snapshots.length }
  } catch (err) {
    await conn.rollback()
    if (err?.code === 'ER_DUP_ENTRY') return { error: 'Cette clôture mensuelle a déjà été enregistrée', status: 409 }
    if (err?.code === 'ER_NO_SUCH_TABLE') return { error: 'Table manquante : exécutez database/migration_prestation_stock_cloture.sql', status: 503 }
    throw err
  } finally {
    conn.release()
  }
}
