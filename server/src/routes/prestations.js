import { Router } from 'express'
import { z } from 'zod'
import { loadCards } from '../cards.js'
import { pool, query, queryOne } from '../db.js'
import { addMonths, asyncJson, monthStart, toId, today } from '../util.js'

const router = Router()

// Valeurs acceptées pour chaque filtre (tout le reste est ignoré)
const TYPES = {
  impression: 'Impression',
  photocopie: 'Photocopie',
  saisie: 'Saisie',
  'mise-en-page': 'Mise en page',
  'conception-graphique': 'Conception Graphique',
}
const PRODUCTION = { livre: 'livre', encours: 'en_cours', afaire: 'a_faire' }
const REGLEMENT = ['paye', 'acompte', 'non-paye']
const PERIODE = ['ce-mois', '3m', '6m', '1a']
const maj = (value) => String(value ?? '').toLocaleUpperCase('fr')

const one = (v) => (typeof v === 'string' ? v : '')

let prestationServiceKeyColumn
async function hasPrestationServiceKeyColumn() {
  if (prestationServiceKeyColumn !== undefined) return prestationServiceKeyColumn
  try {
    await queryOne('SELECT service_key FROM prestation_lignes LIMIT 0')
    prestationServiceKeyColumn = true
  } catch (err) {
    if (err?.code !== 'ER_BAD_FIELD_ERROR' && err?.code !== 'ER_NO_SUCH_TABLE') throw err
    prestationServiceKeyColumn = false
  }
  return prestationServiceKeyColumn
}

let representantsTable
async function hasRepresentantsTable() {
  if (representantsTable === true) return true
  try {
    await queryOne('SELECT id FROM representants LIMIT 0')
    representantsTable = true
    return true
  } catch (err) {
    if (err?.code !== 'ER_NO_SUCH_TABLE') throw err
    representantsTable = false
    return false
  }
}

// Paiement de la facture liée à la prestation, en code numérique : 2 = payée, 1 = acompte, 0 = impayée, NULL = pas encore facturée
// (comparaison sur des nombres : indépendante des collations MySQL)
const PAIEMENT_SQL = `(SELECT CASE WHEN vf.total > 0 AND vf.encaisse >= vf.total THEN 2 WHEN vf.encaisse > 0 THEN 1 ELSE 0 END
                         FROM lignes_facture l JOIN v_factures vf ON vf.id = l.facture_id
                        WHERE l.prestation_id = p.id ORDER BY vf.id DESC LIMIT 1)`
const PAIEMENT_NOM = { 2: 'payee', 1: 'partielle', 0: 'impayee' }

// Filtre enregistré d'une carte -> paramètres du même format que l'URL
const toParams = (f) => ({
  type: f.type ?? '',
  production: f.production ?? '',
  periode: f.periode ?? '',
  reglement: f.reglement ?? '',
})

// Construit le WHERE (et ses paramètres) à partir des filtres
function buildFilter(p, t, supportsServiceKey = true) {
  const q = one(p.q).trim().slice(0, 80)
  const type = TYPES[one(p.type)]
  const production = PRODUCTION[one(p.production)]
  const reglement = REGLEMENT.includes(one(p.reglement)) ? one(p.reglement) : ''
  const periode = PERIODE.includes(one(p.periode)) ? one(p.periode) : ''

  const where = []
  const params = []
  if (q) {
    where.push('(p.titre LIKE ? OR p.reference LIKE ? OR c.nom LIKE ?)')
    params.push(`%${q}%`, `%${q}%`, `%${q}%`)
  }
  if (type) {
    if (supportsServiceKey) {
      const serviceKey = one(p.type)
      where.push('(tp.libelle = ? OR EXISTS (SELECT 1 FROM prestation_lignes pl WHERE pl.prestation_id = p.id AND pl.service_key = ?))')
      params.push(type, serviceKey)
    } else {
      where.push('tp.libelle = ?')
      params.push(type)
    }
  }
  if (production) {
    where.push('p.statut_production = ?')
    params.push(production)
  }
  if (reglement === 'paye') where.push(`${PAIEMENT_SQL} = 2`)
  if (reglement === 'acompte') where.push(`${PAIEMENT_SQL} = 1`)
  if (reglement === 'non-paye') where.push(`(${PAIEMENT_SQL} = 0 OR ${PAIEMENT_SQL} IS NULL)`)
  if (periode) {
    const from = periode === 'ce-mois' ? monthStart(t) : addMonths(monthStart(t), periode === '3m' ? -3 : periode === '6m' ? -6 : -12)
    where.push('DATE(p.created_at) >= ?')
    params.push(from)
  }
  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', params }
}

const FROM = `FROM prestations p
         JOIN clients c ON c.id = p.client_id
         JOIN types_prestation tp ON tp.id = p.type_prestation_id`

// ----- Création d'une prestation (formulaire en plusieurs parties) -----------------------------------
// Services : photocopie (prix/page), mise en page (pages x prix), conception (forfait) et impression (grille des tarifs).
const SERVICES = { photocopie: 'Photocopie', 'mise-en-page': 'Mise en page', impression: 'Impression', 'conception-graphique': 'Conception Graphique' }
let prestationRepresentantColumn

async function hasRepresentantColumn() {
  if (prestationRepresentantColumn === true) return true
  try {
    await queryOne('SELECT representant_id FROM prestations LIMIT 0')
    prestationRepresentantColumn = true
    return true
  } catch (err) {
    if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err
    prestationRepresentantColumn = false
    return false
  }
}

const COULEURS = ['N/B', 'Quadri']
const FORMATS = ['A4', 'A3']
const TIRAGES = ['Recto', 'Recto/Verso']
const PRIX_PHOTOCOPIE_DEFAUT = 50 // xaf la page, si la grille n'a pas de ligne PHO-PAGE

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const commun = {
  client_id: z.number().int().positive(),
  representant_id: z.number().int().positive().nullable().optional(),
  titre: z.string().trim().min(2).max(200),
  date_livraison: date,
  notes: z.string().trim().max(1000).optional().default(''),
}
const ServiceInput = z.discriminatedUnion('service', [
  z.object({
    service: z.literal('photocopie'),
    pages: z.number().int().min(1).max(1_000_000),
    couleur: z.enum(COULEURS),
    format: z.enum(FORMATS),
    tirage: z.enum(TIRAGES),
  }),
  z.object({
    service: z.literal('mise-en-page'),
    pages: z.number().int().min(1).max(100_000),
    prix_page: z.number().int().min(1).max(100_000_000),
  }),
  z.object({
    service: z.literal('conception-graphique'),
    prix_total: z.number().int().min(1).max(100_000_000),
  }),
  z.object({
    service: z.literal('impression'),
    lignes: z
      .array(
        z.object({
          tarif_id: z.number().int().positive(),
          quantite: z.number().int().min(1).max(1_000_000),
          prix: z.number().int().min(0).max(100_000_000).optional(), // prix unitaire modifié par l'employé (sinon : prix de la grille)
        }),
      )
      .min(1)
      .max(30),
  }),
])
const LegacyPrestation = z.discriminatedUnion('service', [
  z.object({ ...commun, service: z.literal('photocopie'), pages: z.number().int().min(1).max(1_000_000), couleur: z.enum(COULEURS), format: z.enum(FORMATS), tirage: z.enum(TIRAGES) }),
  z.object({ ...commun, service: z.literal('mise-en-page'), pages: z.number().int().min(1).max(100_000), prix_page: z.number().int().min(1).max(100_000_000) }),
  z.object({ ...commun, service: z.literal('conception-graphique'), prix_total: z.number().int().min(1).max(100_000_000) }),
  z.object({ ...commun, service: z.literal('impression'), lignes: z.array(z.object({ tarif_id: z.number().int().positive(), quantite: z.number().int().min(1).max(1_000_000), prix: z.number().int().min(0).max(100_000_000).optional() })).min(1).max(30) }),
])
const NewPrestation = z.union([
  z.object({ ...commun, services: z.array(ServiceInput).min(1).max(10) }),
  LegacyPrestation,
])

async function prixPhotocopie() {
  const row = await queryOne("SELECT prix_unitaire AS prix FROM tarifs WHERE reference = 'PHO-PAGE' AND actif = 1")
  return row?.prix ?? PRIX_PHOTOCOPIE_DEFAUT
}

// Listes et prix proposés par le formulaire (les prix viennent de la grille, jamais du navigateur)
router.get(
  '/options',
  asyncJson(async () => {
    const tarifs = await query(
      `SELECT id, reference, libelle, famille, format_page AS format, couleur_face AS couleur,
              support_finition AS support, prix_unitaire AS prix
         FROM tarifs WHERE actif = 1 AND famille <> 'Photocopie' ORDER BY id`,
    )
    return {
      services: Object.entries(SERVICES).map(([value, label]) => ({ value, label })),
      photocopie: { prix: await prixPhotocopie(), couleurs: COULEURS, formats: FORMATS, tirages: TIRAGES },
      tarifs,
    }
  }),
)

// Recherche d'un client par son nom : les noms les plus proches de ce qui est tapé d'abord
router.get(
  '/clients',
  asyncJson(async (req) => {
    let representantsDisponibles = await hasRepresentantsTable()
    const words = String(typeof req.query.q === 'string' ? req.query.q : '')
      .trim()
      .slice(0, 80)
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 4)
    const params = words.flatMap((w) => representantsDisponibles ? [`%${w}%`, `%${w}%`, `%${w}%`, `%${w}%`, `%${w}%`] : [`%${w}%`, `%${w}%`])
    const sql = (withRepresentants) => `SELECT c.id AS id, c.code AS code, c.nom AS nom, c.ville AS ville,
              tc.libelle AS type
         FROM clients c
         JOIN types_client tc ON tc.id = c.type_client_id
        ${words.length ? `WHERE ${words.map(() => `(c.nom LIKE ? OR c.code LIKE ?${withRepresentants ? ' OR EXISTS (SELECT 1 FROM representants r WHERE r.client_id = c.id AND (r.nom LIKE ? OR r.email LIKE ? OR r.telephone LIKE ?))' : ''})`).join(' AND ')}` : ''}
        ORDER BY ${words.length ? 'COALESCE(NULLIF(LOCATE(?, c.nom), 0), 999), ' : ''}c.updated_at DESC, c.nom
        LIMIT 100`
    let clients
    try {
      clients = await query(
        sql(representantsDisponibles),
        words.length ? [...params, words[0]] : [],
      )
    } catch (err) {
      if (!representantsDisponibles || err?.code !== 'ER_NO_SUCH_TABLE') throw err
      representantsDisponibles = false
      representantsTable = false
      const fallbackParams = words.flatMap((w) => [`%${w}%`, `%${w}%`])
      clients = await query(sql(false), words.length ? [...fallbackParams, words[0]] : [])
    }
    return clients.map((c) => ({ ...c, nom: maj(c.nom), representants: [] }))
  }),
)

const isDuplicate = (err) => err?.code === 'ER_DUP_ENTRY'

router.post('/', async (req, res, next) => {
  try {
    const parsed = NewPrestation.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Informations invalides : vérifiez les champs' })
    const data = parsed.data
    const services = data.services ?? [data]
    const p = data.services ? { ...data, ...data.services[0] } : data

    if (!(await queryOne('SELECT id FROM clients WHERE id = ?', [p.client_id]))) {
      return res.status(400).json({ error: 'Client introuvable' })
    }
    const keepRepresentant = Boolean(p.representant_id && await hasRepresentantColumn())
    if (p.representant_id && !keepRepresentant) {
      return res.status(503).json({ error: 'La base doit être mise à jour avec database/migration_representants.sql avant d’enregistrer le représentant sur la prestation' })
    }
    if (keepRepresentant) {
      const representant = await queryOne('SELECT id FROM representants WHERE id = ? AND client_id = ?', [p.representant_id, p.client_id])
      if (!representant) return res.status(400).json({ error: 'Le représentant choisi ne correspond pas à cette entreprise' })
    }
    const type = await queryOne('SELECT id FROM types_prestation WHERE libelle = ?', [SERVICES[p.service]])
    if (!type) {
      return res.status(503).json({
        error: `Le type « ${SERVICES[p.service]} » manque dans types_prestation. Exécutez database/migration_types_prestation.sql.`,
      })
    }

    // Lignes de la prestation, avec les prix de la grille
    let lignes
    let resume
    let quantite
    if (p.service === 'photocopie') {
      const prix = await prixPhotocopie()
      lignes = [
        {
          tarif_id: null,
          libelle: `Photocopie ${p.format} - ${p.couleur} - ${p.tirage}`,
          couleur: p.couleur,
          format: p.format,
          tirage: p.tirage,
          quantite: p.pages,
          prix,
        },
      ]
      resume = `${p.pages} pages · ${p.couleur} · ${p.format} · ${p.tirage}`
      quantite = p.pages
    } else if (p.service === 'mise-en-page') {
      lignes = [{ tarif_id: null, libelle: 'Mise en page', couleur: null, format: null, tirage: null, quantite: p.pages, prix: p.prix_page }]
      resume = `${p.pages} pages`
      quantite = p.pages
    } else if (p.service === 'conception-graphique') {
      lignes = [{ tarif_id: null, libelle: 'Conception graphique', couleur: null, format: null, tirage: null, quantite: 1, prix: p.prix_total }]
      resume = 'Conception graphique'
      quantite = 1
    } else {
      const ids = [...new Set(p.lignes.map((l) => l.tarif_id))]
      const rows = await query(
        `SELECT id, libelle, prix_unitaire AS prix FROM tarifs
          WHERE actif = 1 AND famille <> 'Photocopie' AND id IN (${ids.map(() => '?').join(',')})`,
        ids,
      )
      if (rows.length !== ids.length) return res.status(400).json({ error: 'Un des produits choisis n\'existe plus dans la grille des tarifs' })
      // prix de la grille, sauf si l'employé l'a modifié ; même produit au même prix = une seule ligne
      const byKey = new Map()
      for (const l of p.lignes) {
        const row = rows.find((r) => r.id === l.tarif_id)
        const prix = l.prix ?? row.prix
        const key = `${row.id}@${prix}`
        const line = byKey.get(key) ?? { tarif_id: row.id, libelle: row.libelle, couleur: null, format: null, tirage: null, quantite: 0, prix }
        line.quantite += l.quantite
        byKey.set(key, line)
      }
      lignes = [...byKey.values()]
      resume = lignes.map((l) => `${l.quantite} × ${l.libelle}`).join(' ; ')
      quantite = lignes.reduce((n, l) => n + l.quantite, 0)
    }
    lignes = lignes.map((line) => ({ ...line, service_key: p.service }))
    for (const service of services.slice(1)) {
      if (service.service === 'photocopie') {
        const prix = await prixPhotocopie()
        lignes.push({ service_key: service.service, tarif_id: null, libelle: `Photocopie ${service.format} - ${service.couleur} - ${service.tirage}`, couleur: service.couleur, format: service.format, tirage: service.tirage, quantite: service.pages, prix })
        resume += ` · ${service.pages} pages · ${service.couleur} · ${service.format} · ${service.tirage}`
      } else if (service.service === 'mise-en-page') {
        lignes.push({ service_key: service.service, tarif_id: null, libelle: 'Mise en page', couleur: null, format: null, tirage: null, quantite: service.pages, prix: service.prix_page })
        resume += ` · ${service.pages} pages`
      } else if (service.service === 'conception-graphique') {
        lignes.push({ service_key: service.service, tarif_id: null, libelle: 'Conception graphique', couleur: null, format: null, tirage: null, quantite: 1, prix: service.prix_total })
        resume += ' · Conception graphique'
      } else {
        const ids = [...new Set(service.lignes.map((line) => line.tarif_id))]
        const rows = await query(`SELECT id, libelle, prix_unitaire AS prix FROM tarifs WHERE actif = 1 AND famille <> 'Photocopie' AND id IN (${ids.map(() => '?').join(',')})`, ids)
        if (rows.length !== ids.length) return res.status(400).json({ error: 'Un des produits choisis n\'existe plus dans la grille des tarifs' })
        const grouped = new Map()
        for (const line of service.lignes) {
          const row = rows.find((item) => item.id === line.tarif_id)
          const prix = line.prix ?? row.prix
          const key = `${row.id}@${prix}`
          const item = grouped.get(key) ?? { service_key: service.service, tarif_id: row.id, libelle: row.libelle, couleur: null, format: null, tirage: null, quantite: 0, prix }
          item.quantite += line.quantite
          grouped.set(key, item)
        }
        const added = [...grouped.values()]
        lignes.push(...added)
        resume += ` · ${added.map((line) => `${line.quantite} × ${line.libelle}`).join(' ; ')}`
      }
    }
    quantite = lignes.reduce((sum, line) => sum + line.quantite, 0)
    const total = lignes.reduce((n, l) => n + l.quantite * l.prix, 0)
    const details = (p.notes ? `${resume} — ${p.notes}` : resume).slice(0, 5000)
    const yy = today().slice(2, 4)

    // Numéro du bon (ex. BP101RT26) : le suivant de la série ; on réessaie si deux bons sont créés en même temps
    const conn = await pool.getConnection()
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          await conn.beginTransaction()
          const [[last]] = await conn.execute(
            "SELECT COALESCE(MAX(CAST(SUBSTRING(reference, 3, 3) AS UNSIGNED)), 0) AS n FROM prestations WHERE reference LIKE 'BP___RT__'",
          )
          const reference = `BP${String(last.n + 1).padStart(3, '0')}RT${yy}`
          const [ins] = await conn.execute(
            `INSERT INTO prestations (reference, client_id, type_prestation_id, responsable_id, ${keepRepresentant ? 'representant_id, ' : ''}titre, details, quantite, tarif, statut_production, date_echeance)
             VALUES (?, ?, ?, ?, ${keepRepresentant ? '?, ' : ''}?, ?, ?, ?, 'a_faire', ?)`,
            keepRepresentant
              ? [reference, p.client_id, type.id, req.user.id, p.representant_id, p.titre, details, quantite, total, p.date_livraison]
              : [reference, p.client_id, type.id, req.user.id, p.titre, details, quantite, total, p.date_livraison],
          )
          for (const l of lignes) {
            await conn.execute(
            `INSERT INTO prestation_lignes (prestation_id, service_key, tarif_id, libelle, couleur, format_page, tirage, quantite, prix_unitaire, total)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [ins.insertId, l.service_key, l.tarif_id, l.libelle, l.couleur, l.format, l.tirage, l.quantite, l.prix, l.quantite * l.prix],
            )
          }
          await conn.commit()
          return res.status(201).json({ id: ins.insertId, reference, total })
        } catch (err) {
          await conn.rollback()
          if (!isDuplicate(err) || attempt >= 4) throw err
        }
      }
    } finally {
      conn.release()
    }
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Tables manquantes : exécutez database/migration_prestation.sql puis database/tarifs.sql' })
    }
    next(err)
  }
})

// ----- Fiche d'une prestation (fenêtre ouverte au clic sur une ligne de la liste) ----------------------
const STATUTS = ['a_faire', 'en_cours', 'livre']
let livraisonColumn

async function hasLivraisonColumn() {
  if (livraisonColumn === undefined) {
    try {
      await queryOne('SELECT date_livraison FROM prestations LIMIT 0')
      livraisonColumn = true
    } catch (err) {
      if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err
      livraisonColumn = false
    }
  }
  return livraisonColumn
}

router.get(
  '/:id',
  asyncJson(async (req, res) => {
    const id = toId(req.params.id)
    const representantDisponible = await hasRepresentantColumn()
    const p = id
      ? await queryOne(
          `SELECT p.id AS id, p.reference AS reference, p.titre AS titre, p.details AS details, p.quantite AS quantite,
                  p.tarif AS tarif, p.statut_production AS statut, p.date_echeance AS echeance,
                  p.date_livraison AS livraison, p.created_at AS cree, tp.libelle AS service,
                  c.id AS client_id, c.nom AS client, c.code AS client_code, c.telephone AS telephone,
                  ${representantDisponible ? 'r.nom AS representant, r.fonction AS fonction_representant,' : 'NULL AS representant, NULL AS fonction_representant,'}
                  e.nom AS responsable, ${PAIEMENT_SQL} AS paiement
             FROM prestations p
             JOIN clients c ON c.id = p.client_id
             JOIN types_prestation tp ON tp.id = p.type_prestation_id
             ${representantDisponible ? 'LEFT JOIN representants r ON r.id = p.representant_id AND r.client_id = c.id' : ''}
             LEFT JOIN employes e ON e.id = p.responsable_id
            WHERE p.id = ?`,
          [id],
        )
      : null
    if (!p) {
      res.status(404)
      return { error: 'Prestation introuvable' }
    }

    // Lignes de la commande (absentes des prestations saisies avant la création par formulaire)
    let lignes = []
    try {
      lignes = await query(
        `SELECT libelle, couleur, format_page AS format, tirage, quantite, prix_unitaire AS prix, total
           FROM prestation_lignes WHERE prestation_id = ? ORDER BY id`,
        [id],
      )
    } catch (err) {
      if (err?.code !== 'ER_NO_SUCH_TABLE') throw err
    }

    const facture = await queryOne(
      `SELECT vf.id AS id, vf.numero AS numero, vf.total AS total, vf.encaisse AS encaisse, vf.reste AS reste
         FROM lignes_facture l JOIN v_factures vf ON vf.id = l.facture_id
        WHERE l.prestation_id = ? ORDER BY vf.id DESC LIMIT 1`,
      [id],
    )
    // Versements déjà encaissés sur cette facture (date, somme, compte, qui)
    const versements = facture
      ? await query(
          `SELECT t.id AS id, t.date_transaction AS date, t.montant AS montant, t.libelle AS libelle, c.libelle AS compte, e.nom AS par
             FROM transactions t JOIN comptes c ON c.id = t.compte_id LEFT JOIN employes e ON e.id = t.created_by
            WHERE t.facture_id = ? ORDER BY t.date_transaction DESC, t.id DESC`,
          [facture.id],
        )
      : []

    // Pour une prestation créée par formulaire, « details » = résumé des lignes + « — » + informations diverses
    const notesBrutes = lignes.length ? (p.details?.includes(' — ') ? p.details.slice(p.details.indexOf(' — ') + 3) : '') : (p.details ?? '')
    const notes = notesBrutes

    return {
      id: p.id,
      reference: p.reference,
      titre: p.titre,
      service: p.service,
      statut: p.statut,
      tarif: p.tarif,
      echeance: p.echeance,
      livraison: p.livraison,
      cree: p.cree,
      responsable: p.responsable,
      paiement: PAIEMENT_NOM[p.paiement] ?? 'non_facture',
      facture,
      versements,
      client: { id: p.client_id, nom: p.client, code: p.client_code, telephone: p.telephone },
      representant: p.representant ? { nom: p.representant, fonction: p.fonction_representant } : null,
      lignes,
      notes,
    }
  }),
)

// Encaisser un paiement depuis la fiche (le client paie au comptoir) : acompte, versement ou solde.
// Le paiement se rattache à la facture de la prestation ; s'il n'y en a pas encore, elle est créée (avec le prix de la prestation).
// L'encaissement crédite le compte choisi (Caisse, Banque ou Mobile) et apparaît dans l'historique de la caisse.
const Paiement = z.object({ montant: z.number().int().min(1).max(10_000_000_000), compte: z.enum(['caisse', 'banque', 'mobile']) })

router.post('/:id/paiement', async (req, res, next) => {
  const id = toId(req.params.id)
  const parsed = Paiement.safeParse(req.body)
  if (!id || !parsed.success) return res.status(400).json({ error: 'Paiement invalide' })
  const { montant, compte } = parsed.data
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    // La prestation est verrouillée le temps du calcul : deux encaissements en même temps ne dépassent jamais le reste
    const [[p]] = await conn.execute(
      'SELECT id, client_id AS clientId, titre, tarif, date_echeance AS echeance FROM prestations WHERE id = ? FOR UPDATE',
      [id],
    )
    if (!p) {
      await conn.rollback()
      return res.status(404).json({ error: 'Prestation introuvable' })
    }

    let [[facture]] = await conn.execute(
      `SELECT vf.id AS id, vf.numero AS numero, vf.total AS total, vf.encaisse AS encaisse
         FROM lignes_facture l JOIN v_factures vf ON vf.id = l.facture_id
        WHERE l.prestation_id = ? ORDER BY vf.id DESC LIMIT 1`,
      [id],
    )
    if (!facture) {
      if (!(p.tarif > 0)) {
        await conn.rollback()
        return res.status(400).json({ error: 'Cette prestation n’a pas de prix : rien à encaisser' })
      }
      // Pas encore facturée : on crée la facture (numéro suivant de l'année) avec une ligne pour cette prestation
      const year = today().slice(0, 4)
      const [[last]] = await conn.execute("SELECT COALESCE(MAX(CAST(SUBSTRING(numero, 9) AS UNSIGNED)), 0) AS n FROM factures WHERE numero LIKE ?", [`FA-${year}-%`])
      const numero = `FA-${year}-${String(last.n + 1).padStart(4, '0')}`
      const [ins] = await conn.execute(
        'INSERT INTO factures (numero, client_id, date_emission, date_limite, created_by) VALUES (?, ?, ?, ?, ?)',
        [numero, p.clientId, today(), p.echeance ?? today(), req.user.id],
      )
      await conn.execute('INSERT INTO lignes_facture (facture_id, prestation_id, description, montant) VALUES (?, ?, ?, ?)', [ins.insertId, id, p.titre.slice(0, 255), p.tarif])
      facture = { id: ins.insertId, numero, total: p.tarif, encaisse: 0 }
    }

    const reste = facture.total - facture.encaisse
    if (reste <= 0) {
      await conn.rollback()
      return res.status(400).json({ error: 'Cette prestation est déjà entièrement payée' })
    }
    if (montant > reste) {
      await conn.rollback()
      return res.status(400).json({ error: `Il ne reste que ${reste} xaf à payer` })
    }

    const c = await queryOne('SELECT id FROM comptes WHERE code = ?', [compte])
    const type = await queryOne("SELECT id FROM types_transaction WHERE code = 'paiement_facture'")
    if (!c || !type) throw new Error('Compte ou type de transaction manquant')
    const genre = montant === reste ? (facture.encaisse > 0 ? 'Solde' : 'Paiement') : facture.encaisse > 0 ? 'Versement' : 'Acompte'
    await conn.execute(
      'INSERT INTO transactions (type_transaction_id, compte_id, montant, libelle, facture_id, created_by) VALUES (?, ?, ?, ?, ?, ?)',
      [type.id, c.id, montant, `${genre} ${facture.numero}`, facture.id, req.user.id],
    )
    await conn.commit()
    res.json({ ok: true, facture: facture.numero })
  } catch (err) {
    await conn.rollback()
    next(err)
  } finally {
    conn.release()
  }
})

// Changement du statut de production : À faire, Encours ou Livré (la date de livraison suit). Une fois livrée, une prestation ne change plus.
router.patch('/:id/statut', async (req, res, next) => {
  try {
    const id = toId(req.params.id)
    const parsed = z.object({ statut: z.enum(STATUTS) }).safeParse(req.body)
    if (!id || !parsed.success) return res.status(400).json({ error: 'Statut invalide' })
    const { statut } = parsed.data

    const current = await queryOne('SELECT statut_production AS statut FROM prestations WHERE id = ?', [id])
    if (!current) return res.status(404).json({ error: 'Prestation introuvable' })
    // Livré est définitif
    if (current.statut === 'livre' && statut !== 'livre') {
      return res.status(409).json({ error: 'Cette prestation est livrée : son statut ne peut plus être modifié' })
    }
    const dateDisponible = await hasLivraisonColumn()
    if (!dateDisponible) {
      await query('UPDATE prestations SET statut_production = ? WHERE id = ?', [statut, id])
    } else if (statut === 'livre') {
      await query(
        'UPDATE prestations SET statut_production = ?, date_livraison = COALESCE(date_livraison, ?) WHERE id = ?',
        [statut, today(), id],
      )
    } else {
      await query('UPDATE prestations SET statut_production = ?, date_livraison = NULL WHERE id = ?', [statut, id])
    }
    const row = await queryOne(`SELECT statut_production AS statut${dateDisponible ? ', date_livraison AS livraison' : ', NULL AS livraison'} FROM prestations WHERE id = ?`, [id])
    res.json(row)
  } catch (err) {
    next(err)
  }
})

router.get(
  '/',
  asyncJson(async (req) => {
    const t = today()
    const supportsServiceKey = await hasPrestationServiceKeyColumn()

    const { where, params } = buildFilter(req.query, t, supportsServiceKey)
    const rows = await query(
      `SELECT p.id AS id, p.reference AS reference, p.titre AS titre, p.details AS details,
              p.tarif AS tarif, p.statut_production AS statut, p.date_echeance AS echeance, c.nom AS client,
              ${PAIEMENT_SQL} AS paiement
         ${FROM}
        ${where}
        ORDER BY p.date_echeance DESC, p.id DESC
        LIMIT 100`,
      params,
    )

    // Cartes « dossier » : filtre personnalisé de l'employé + nombre de prestations que ce filtre donne
    const cards = await loadCards(req.user.id, 'prestations')
    const folders = []
    for (const card of cards) {
      const f = buildFilter(toParams(card.filters), t, supportsServiceKey)
      const n = await queryOne(`SELECT COUNT(*) AS n ${FROM} ${f.where}`, f.params)
      folders.push({ slot: card.slot, filters: card.filters, custom: card.custom, count: n.n })
    }

    return {
      folders,
      prestations: rows.map((r) => ({ ...r, paiement: PAIEMENT_NOM[r.paiement] ?? 'non_facture' })),
    }
  }),
)

export default router
