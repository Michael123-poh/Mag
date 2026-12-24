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
  autre: 'Autres',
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

async function paiementPrestation(id, conn = null) {
  const run = conn ? (sql, params) => conn.execute(sql, params).then(([rows]) => rows[0]) : queryOne
  return run(
    `SELECT CASE WHEN vf.total > 0 AND vf.encaisse >= vf.total THEN 2 WHEN vf.encaisse > 0 THEN 1 ELSE 0 END AS paiement
       FROM lignes_facture l JOIN v_factures vf ON vf.id = l.facture_id
      WHERE l.prestation_id = ? ORDER BY vf.id DESC LIMIT 1`,
    [id],
  )
}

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
// Services : photocopie, mise en page, conception graphique et impression.
const SERVICES = { photocopie: 'Photocopie', 'mise-en-page': 'Mise en page', impression: 'Impression', 'conception-graphique': 'Conception Graphique', autre: 'Autres' }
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
const AutreService = z.object({
  service: z.literal('autre'),
  sous_categorie: z.string().trim().min(1).max(120),
  mode_tarif: z.enum(['forfait', 'unitaire']),
  quantite: z.number().int().min(1).max(1_000_000).optional(),
  prix_unitaire: z.number().int().min(1).max(100_000_000).optional(),
  prix_total: z.number().int().min(1).max(100_000_000).optional(),
})
const ConceptionService = z.object({
  service: z.literal('conception-graphique'),
  sous_categorie: z.string().trim().min(1).max(120),
  mode_tarif: z.enum(['forfait', 'unitaire']),
  quantite: z.number().int().min(1).max(1_000_000).optional(),
  prix_unitaire: z.number().int().min(1).max(100_000_000).optional(),
  prix_total: z.number().int().min(1).max(100_000_000).optional(),
})
const ConceptionLegacyService = z.object({
  service: z.literal('conception-graphique'),
  sous_categorie: z.string().trim().min(1).max(120).optional(),
  mode_tarif: z.enum(['forfait', 'unitaire']).optional(),
  quantite: z.number().int().min(1).max(1_000_000).optional(),
  prix_unitaire: z.number().int().min(1).max(100_000_000).optional(),
  prix_total: z.number().int().min(1).max(100_000_000).optional(),
})
const validerAutreService = (service, ctx) => {
  if (service.service !== 'autre') return
  if (service.mode_tarif === 'unitaire') {
    if (service.quantite === undefined) ctx.addIssue({ code: 'custom', path: ['quantite'], message: 'Quantité requise' })
    if (service.prix_unitaire === undefined) ctx.addIssue({ code: 'custom', path: ['prix_unitaire'], message: 'Prix unitaire requis' })
  } else if (service.prix_total === undefined) {
    ctx.addIssue({ code: 'custom', path: ['prix_total'], message: 'Prix forfaitaire requis' })
  }
}
const validerConceptionService = (service, ctx) => {
  if (service.service !== 'conception-graphique') return
  if (!service.mode_tarif) {
    if (service.prix_total === undefined) ctx.addIssue({ code: 'custom', path: ['prix_total'], message: 'Prix forfaitaire requis' })
    return
  }
  if (!service.sous_categorie) ctx.addIssue({ code: 'custom', path: ['sous_categorie'], message: 'Sous-catégorie requise' })
  if (service.mode_tarif === 'unitaire') {
    if (service.quantite === undefined) ctx.addIssue({ code: 'custom', path: ['quantite'], message: 'Quantité requise' })
    if (service.prix_unitaire === undefined) ctx.addIssue({ code: 'custom', path: ['prix_unitaire'], message: 'Prix unitaire requis' })
  } else if (service.prix_total === undefined) {
    ctx.addIssue({ code: 'custom', path: ['prix_total'], message: 'Prix forfaitaire requis' })
  }
}
const validerService = (service, ctx) => {
  validerAutreService(service, ctx)
  validerConceptionService(service, ctx)
}
const ServiceInput = z.discriminatedUnion('service', [
  z.object({
    service: z.literal('photocopie'),
    pages: z.number().int().min(1).max(1_000_000),
    couleur: z.enum(COULEURS),
    format: z.enum(FORMATS),
    tirage: z.enum(TIRAGES),
    prix_page: z.number().int().min(1).max(100_000_000).optional(),
    stock_id: z.number().int().positive().nullable().optional(),
  }),
  z.object({
    service: z.literal('mise-en-page'),
    pages: z.number().int().min(1).max(100_000),
    prix_page: z.number().int().min(1).max(100_000_000),
  }),
  ConceptionService,
  z.object({
    service: z.literal('impression'),
    lignes: z
      .array(
        z.object({
          tarif_id: z.number().int().positive(),
          quantite: z.number().int().min(1).max(1_000_000),
          prix: z.number().int().min(0).max(100_000_000).optional(), // prix unitaire modifié par l'employé (sinon : prix de la grille)
          stock_id: z.number().int().positive().nullable().optional(),
        }),
      )
      .min(1)
      .max(30),
  }),
  AutreService,
]).superRefine(validerService)
const LegacyPrestation = z.discriminatedUnion('service', [
  z.object({ ...commun, service: z.literal('photocopie'), pages: z.number().int().min(1).max(1_000_000), couleur: z.enum(COULEURS), format: z.enum(FORMATS), tirage: z.enum(TIRAGES), prix_page: z.number().int().min(1).max(100_000_000).optional(), stock_id: z.number().int().positive().nullable().optional() }),
  z.object({ ...commun, service: z.literal('mise-en-page'), pages: z.number().int().min(1).max(100_000), prix_page: z.number().int().min(1).max(100_000_000) }),
  z.object({ ...commun, ...ConceptionLegacyService.shape }),
  z.object({ ...commun, service: z.literal('impression'), lignes: z.array(z.object({ tarif_id: z.number().int().positive(), quantite: z.number().int().min(1).max(1_000_000), prix: z.number().int().min(0).max(100_000_000).optional(), stock_id: z.number().int().positive().nullable().optional() })).min(1).max(30) }),
  z.object({ ...commun, ...AutreService.shape }),
]).superRefine(validerService)
const NewPrestation = z.union([
  z.object({ ...commun, services: z.array(ServiceInput).min(1).max(10) }),
  LegacyPrestation,
])

async function prixPhotocopie() {
  const row = await queryOne("SELECT prix_unitaire AS prix FROM tarifs WHERE reference = 'PHO-PAGE' AND actif = 1")
  return row?.prix ?? PRIX_PHOTOCOPIE_DEFAUT
}

async function stockPourService(format, stockId) {
  if (stockId) {
    const stock = await queryOne('SELECT id FROM stocks WHERE id = ?', [stockId])
    if (!stock) throw Object.assign(new Error('Le produit de stock choisi est introuvable'), { status: 400 })
    return stock.id
  }
  const normalise = String(format ?? '').toLocaleUpperCase('fr')
  const cle = /\bA4\b|\bA5\b/.test(normalise) ? 'stock_defaut_a4' : /\bA3\b|\bSRA3\b/.test(normalise) ? 'stock_defaut_sra3' : null
  if (!cle) return null
  const valeur = await queryOne('SELECT valeur FROM parametres WHERE cle = ?', [cle])
  const id = Number(valeur?.valeur)
  if (!Number.isInteger(id) || id < 1) return null
  const stock = await queryOne('SELECT id FROM stocks WHERE id = ?', [id])
  return stock?.id ?? null
}

async function lignesDuService(service) {
  const service_key = service.service
  if (service.service === 'photocopie') {
    return [{
      service_key,
      tarif_id: null,
      libelle: `Photocopie ${service.format} - ${service.couleur} - ${service.tirage}`,
      couleur: service.couleur,
      format: service.format,
      tirage: service.tirage,
      quantite: service.pages,
      prix: service.prix_page ?? await prixPhotocopie(),
      stock_id: await stockPourService(service.format, service.stock_id),
    }]
  }
  if (service.service === 'mise-en-page') {
    return [{ service_key, tarif_id: null, libelle: 'Mise en page', couleur: null, format: null, tirage: null, quantite: service.pages, prix: service.prix_page, stock_id: null }]
  }
  if (service.service === 'conception-graphique') {
    const forfait = (service.mode_tarif ?? 'forfait') === 'forfait'
    const quantite = forfait ? 1 : service.quantite
    const prix = forfait ? service.prix_total : service.prix_unitaire
    const sousCategorie = String(service.sous_categorie ?? '').trim()
    return [{
      service_key,
      tarif_id: null,
      libelle: sousCategorie ? `Conception graphique - ${sousCategorie}` : 'Conception graphique',
      couleur: null,
      format: null,
      tirage: null,
      quantite,
      prix,
      stock_id: null,
    }]
  }
  if (service.service === 'autre') {
    const forfait = service.mode_tarif === 'forfait'
    return [{
      service_key,
      tarif_id: null,
      libelle: `Autres - ${service.sous_categorie}`,
      couleur: null,
      format: null,
      tirage: null,
      quantite: forfait ? 1 : service.quantite,
      prix: forfait ? service.prix_total : service.prix_unitaire,
      stock_id: null,
    }]
  }

  const ids = [...new Set(service.lignes.map((line) => line.tarif_id))]
  const tarifs = await query(
    `SELECT id, libelle, format_page AS format, prix_unitaire AS prix
       FROM tarifs WHERE actif = 1 AND famille <> 'Photocopie' AND id IN (${ids.map(() => '?').join(',')})`,
    ids,
  )
  if (tarifs.length !== ids.length) throw Object.assign(new Error('Un des produits choisis n’existe plus dans la grille des tarifs'), { status: 400 })
  const grouped = new Map()
  for (const line of service.lignes) {
    const tarif = tarifs.find((item) => item.id === line.tarif_id)
    const prix = line.prix ?? tarif.prix
    const stock_id = await stockPourService(tarif.format, line.stock_id)
    const key = `${tarif.id}@${prix}@${stock_id ?? ''}`
    const current = grouped.get(key) ?? {
      service_key,
      tarif_id: tarif.id,
      libelle: tarif.libelle,
      couleur: null,
      format: tarif.format,
      tirage: null,
      quantite: 0,
      prix,
      stock_id,
    }
    current.quantite += line.quantite
    grouped.set(key, current)
  }
  return [...grouped.values()]
}

function resumeConception(service) {
  const designation = ['Conception graphique', service.sous_categorie].filter(Boolean).join(' · ')
  return service.mode_tarif === 'unitaire' ? `${service.quantite} × ${designation}` : designation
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
    const stocks = await query('SELECT id, code, nom, unite_base AS unite FROM stocks ORDER BY nom')
    const defauts = await query("SELECT cle, valeur FROM parametres WHERE cle IN ('stock_defaut_a4', 'stock_defaut_sra3')")
    return {
      services: Object.entries(SERVICES).map(([value, label]) => ({ value, label })),
      photocopie: { prix: await prixPhotocopie(), couleurs: COULEURS, formats: FORMATS, tirages: TIRAGES },
      tarifs,
      stocks,
      stockDefauts: Object.fromEntries(defauts.map((r) => [r.cle, Number(r.valeur) || null])),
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
      const prix = p.prix_page ?? await prixPhotocopie()
      lignes = [
        {
          tarif_id: null,
          libelle: `Photocopie ${p.format} - ${p.couleur} - ${p.tirage}`,
          couleur: p.couleur,
          format: p.format,
          tirage: p.tirage,
          quantite: p.pages,
          prix,
          stock_id: await stockPourService(p.format, p.stock_id),
        },
      ]
      resume = `${p.pages} pages · ${p.couleur} · ${p.format} · ${p.tirage}`
      quantite = p.pages
    } else if (p.service === 'mise-en-page') {
      lignes = [{ tarif_id: null, stock_id: null, libelle: 'Mise en page', couleur: null, format: null, tirage: null, quantite: p.pages, prix: p.prix_page }]
      resume = `${p.pages} pages`
      quantite = p.pages
    } else if (p.service === 'conception-graphique') {
      lignes = await lignesDuService(p)
      resume = resumeConception(p)
      quantite = lignes[0].quantite
    } else if (p.service === 'autre') {
      lignes = await lignesDuService(p)
      const line = lignes[0]
      resume = p.mode_tarif === 'forfait' ? p.sous_categorie : `${p.quantite} × ${p.sous_categorie}`
      quantite = line.quantite
    } else {
      const ids = [...new Set(p.lignes.map((l) => l.tarif_id))]
      const rows = await query(
        `SELECT id, libelle, format_page AS format, prix_unitaire AS prix FROM tarifs
          WHERE actif = 1 AND famille <> 'Photocopie' AND id IN (${ids.map(() => '?').join(',')})`,
        ids,
      )
      if (rows.length !== ids.length) return res.status(400).json({ error: 'Un des produits choisis n\'existe plus dans la grille des tarifs' })
      // prix de la grille, sauf si l'employé l'a modifié ; même produit au même prix = une seule ligne
      const byKey = new Map()
      for (const l of p.lignes) {
        const row = rows.find((r) => r.id === l.tarif_id)
        const prix = l.prix ?? row.prix
        const stock_id = await stockPourService(row.format, l.stock_id)
        const key = `${row.id}@${prix}@${stock_id ?? ''}`
        const line = byKey.get(key) ?? { tarif_id: row.id, libelle: row.libelle, couleur: null, format: row.format, tirage: null, quantite: 0, prix, stock_id }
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
        const prix = service.prix_page ?? await prixPhotocopie()
        lignes.push({ service_key: service.service, tarif_id: null, libelle: `Photocopie ${service.format} - ${service.couleur} - ${service.tirage}`, couleur: service.couleur, format: service.format, tirage: service.tirage, quantite: service.pages, prix, stock_id: await stockPourService(service.format, service.stock_id) })
        resume += ` · ${service.pages} pages · ${service.couleur} · ${service.format} · ${service.tirage}`
      } else if (service.service === 'mise-en-page') {
        lignes.push({ service_key: service.service, tarif_id: null, libelle: 'Mise en page', couleur: null, format: null, tirage: null, quantite: service.pages, prix: service.prix_page, stock_id: null })
        resume += ` · ${service.pages} pages`
      } else if (service.service === 'conception-graphique') {
        lignes.push(...(await lignesDuService(service)))
        resume += ` · ${resumeConception(service)}`
      } else if (service.service === 'autre') {
        lignes.push(...(await lignesDuService(service)))
        resume += service.mode_tarif === 'forfait'
          ? ` · ${service.sous_categorie}`
          : ` · ${service.quantite} × ${service.sous_categorie}`
      } else {
        const ids = [...new Set(service.lignes.map((line) => line.tarif_id))]
        const rows = await query(`SELECT id, libelle, format_page AS format, prix_unitaire AS prix FROM tarifs WHERE actif = 1 AND famille <> 'Photocopie' AND id IN (${ids.map(() => '?').join(',')})`, ids)
        if (rows.length !== ids.length) return res.status(400).json({ error: 'Un des produits choisis n\'existe plus dans la grille des tarifs' })
        const grouped = new Map()
        for (const line of service.lignes) {
          const row = rows.find((item) => item.id === line.tarif_id)
          const prix = line.prix ?? row.prix
          const stock_id = await stockPourService(row.format, line.stock_id)
          const key = `${row.id}@${prix}@${stock_id ?? ''}`
          const item = grouped.get(key) ?? { service_key: service.service, tarif_id: row.id, libelle: row.libelle, couleur: null, format: row.format, tirage: null, quantite: 0, prix, stock_id }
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
            `INSERT INTO prestation_lignes (prestation_id, service_key, tarif_id, stock_id, stock_debite, libelle, couleur, format_page, tirage, quantite, prix_unitaire, total)
             VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`,
            [ins.insertId, l.service_key, l.tarif_id, l.stock_id, l.libelle, l.couleur, l.format, l.tirage, l.quantite, l.prix, l.quantite * l.prix],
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
    if (err?.status) return res.status(err.status).json({ error: err.message })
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
        `SELECT libelle, couleur, format_page AS format, tirage, quantite, prix_unitaire AS prix, total, stock_id AS stockId
           FROM prestation_lignes WHERE prestation_id = ? ORDER BY id`,
        [id],
      )
    } catch (err) {
      if (err?.code === 'ER_BAD_FIELD_ERROR') {
        // Keep the detail view usable until the stock migration adds this optional column.
        lignes = await query(
          `SELECT libelle, couleur, format_page AS format, tirage, quantite, prix_unitaire AS prix, total, NULL AS stockId
             FROM prestation_lignes WHERE prestation_id = ? ORDER BY id`,
          [id],
        )
      } else if (err?.code !== 'ER_NO_SUCH_TABLE') {
        throw err
      }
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

const PrestationComment = z.object({
  contenu: z.string().trim().min(1).max(2000),
})
const COMMENTAIRES_MIGRATION_ERROR = 'Base à mettre à jour : exécutez database/migration_prestation_commentaires.sql'

router.get('/:id/commentaires', async (req, res, next) => {
  const id = toId(req.params.id)
  if (!id) return res.status(400).json({ error: 'Identifiant invalide' })
  try {
    const prestation = await queryOne('SELECT id FROM prestations WHERE id = ?', [id])
    if (!prestation) return res.status(404).json({ error: 'Prestation introuvable' })
    const commentaires = await query(
      `SELECT c.id, c.contenu, c.created_at AS cree, e.nom AS auteur
         FROM prestation_commentaires c
         LEFT JOIN employes e ON e.id = c.employe_id
        WHERE c.prestation_id = ?
        ORDER BY c.id`,
      [id],
    )
    res.json({ commentaires })
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') return res.status(503).json({ error: COMMENTAIRES_MIGRATION_ERROR })
    next(err)
  }
})

router.post('/:id/commentaires', async (req, res, next) => {
  const id = toId(req.params.id)
  const parsed = PrestationComment.safeParse(req.body)
  if (!id || !parsed.success) return res.status(400).json({ error: 'Saisissez un commentaire de 1 à 2000 caractères' })
  try {
    const prestation = await queryOne('SELECT id FROM prestations WHERE id = ?', [id])
    if (!prestation) return res.status(404).json({ error: 'Prestation introuvable' })
    const result = await query(
      'INSERT INTO prestation_commentaires (prestation_id, employe_id, contenu) VALUES (?, ?, ?)',
      [id, req.user.id, parsed.data.contenu],
    )
    res.status(201).json({ id: result.insertId })
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') return res.status(503).json({ error: COMMENTAIRES_MIGRATION_ERROR })
    next(err)
  }
})

// Document proforma imprimable avant encaissement : aucune facture officielle n'est créée.
router.get(
  '/:id/proforma',
  asyncJson(async (req, res) => {
    const id = toId(req.params.id)
    const p = id
      ? await queryOne(
          `SELECT p.id, p.reference, p.titre, p.details, p.tarif, p.quantite, p.created_at AS cree,
                  c.nom AS client, c.telephone AS telephone, c.email AS email, c.adresse AS adresse, c.ville AS ville,
                  e.nom AS emisePar
             FROM prestations p JOIN clients c ON c.id = p.client_id
             LEFT JOIN employes e ON e.id = p.responsable_id
            WHERE p.id = ?`,
          [id],
        )
      : null
    if (!p) {
      res.status(404)
      return { error: 'Prestation introuvable' }
    }

    const rows = await query(
      `SELECT libelle, quantite, prix_unitaire AS prixUnitaire, total
         FROM prestation_lignes WHERE prestation_id = ? ORDER BY id`,
      [id],
    )
    const details = rows.length ? rows : [{ libelle: p.details || p.titre, quantite: p.quantite || 1, prixUnitaire: p.tarif, total: p.tarif }]
    const entrepriseRows = await query(
      `SELECT cle, valeur FROM parametres
        WHERE cle IN ('entreprise_nom', 'entreprise_slogan', 'entreprise_adresse', 'entreprise_telephone',
                      'entreprise_email', 'entreprise_site', 'entreprise_niu', 'entreprise_rccm')`,
    )
    const entreprise = Object.fromEntries(entrepriseRows.map((r) => [r.cle.replace(/^entreprise_/, ''), r.valeur]))
    entreprise.nom = entreprise.nom || 'GAIA'
    const total = Number(p.tarif || 0)
    return {
      facture: { numero: p.reference, total, emisePar: p.emisePar, emission: p.cree },
      client: { nom: p.client, telephone: p.telephone, email: p.email, adresse: p.adresse, ville: p.ville },
      groupes: [{
        type: 'prestation',
        ref: p.reference,
        titre: p.titre,
        montant: total,
        details: details.map((line) => ({ ...line, total: Number(line.total ?? Number(line.quantite) * Number(line.prixUnitaire)) })),
      }],
      paiements: [],
      entreprise,
      proforma: true,
    }
  }),
)

// Ajouter un service tant que la prestation n'est pas livrée, même si sa facture est déjà payée.
router.post('/:id/services', async (req, res, next) => {
  const id = toId(req.params.id)
  const parsed = ServiceInput.safeParse(req.body)
  if (!id || !parsed.success) return res.status(400).json({ error: 'Service invalide : vérifiez les champs et les prix' })
  let nouvellesLignes
  try {
    nouvellesLignes = await lignesDuService(parsed.data)
  } catch (err) {
    if (err?.status) return res.status(err.status).json({ error: err.message })
    return next(err)
  }

  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[prestation]] = await conn.execute(
      'SELECT id, tarif, quantite, statut_production AS statut FROM prestations WHERE id = ? FOR UPDATE',
      [id],
    )
    if (!prestation) {
      await conn.rollback()
      return res.status(404).json({ error: 'Prestation introuvable' })
    }
    if (prestation.statut === 'livre') {
      await conn.rollback()
      return res.status(409).json({ error: 'Une prestation livrée ne peut plus recevoir de nouveau service' })
    }

    for (const line of nouvellesLignes) {
      await conn.execute(
        `INSERT INTO prestation_lignes
           (prestation_id, service_key, tarif_id, stock_id, stock_debite, libelle, couleur, format_page, tirage, quantite, prix_unitaire, total)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`,
        [id, line.service_key, line.tarif_id, line.stock_id, line.libelle, line.couleur, line.format, line.tirage, line.quantite, line.prix, line.quantite * line.prix],
      )
    }
    const montantAjoute = nouvellesLignes.reduce((sum, line) => sum + line.quantite * line.prix, 0)
    const quantiteAjoutee = nouvellesLignes.reduce((sum, line) => sum + line.quantite, 0)
    const total = prestation.tarif + montantAjoute
    await conn.execute(
      'UPDATE prestations SET tarif = ?, quantite = COALESCE(quantite, 0) + ? WHERE id = ?',
      [total, quantiteAjoutee, id],
    )
    await conn.execute('UPDATE lignes_facture SET montant = ? WHERE prestation_id = ?', [total, id])
    await conn.commit()
    res.status(201).json({ ok: true, total, montantAjoute })
  } catch (err) {
    await conn.rollback()
    if (err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Base à mettre à jour : exécutez database/migration_prestation_stock_cloture.sql' })
    }
    next(err)
  } finally {
    conn.release()
  }
})

// Modification des informations et des lignes, réservée aux prestations non livrées et sans encaissement.
const Edition = z.object({
  titre: z.string().trim().min(2).max(200),
  echeance: date,
  notes: z.string().trim().max(1000).optional().default(''),
  lignes: z.array(z.object({
    libelle: z.string().trim().min(1).max(255),
    quantite: z.number().int().min(1).max(1_000_000),
    prix: z.number().int().min(0).max(100_000_000),
    service_key: z.string().max(40).nullable().optional(),
    tarif_id: z.number().int().positive().nullable().optional(),
    couleur: z.string().max(20).nullable().optional(),
    format: z.string().max(40).nullable().optional(),
    tirage: z.string().max(20).nullable().optional(),
  })).max(30),
})

router.patch('/:id', async (req, res, next) => {
  const id = toId(req.params.id)
  const parsed = Edition.safeParse(req.body)
  if (!id || !parsed.success) return res.status(400).json({ error: 'Informations invalides : vérifiez les champs et les prix' })
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[current]] = await conn.execute('SELECT id, statut_production AS statut FROM prestations WHERE id = ? FOR UPDATE', [id])
    if (!current) { await conn.rollback(); return res.status(404).json({ error: 'Prestation introuvable' }) }
    const pay = await paiementPrestation(id, conn)
    if (current.statut === 'livre' || pay?.paiement === 1 || pay?.paiement === 2) {
      await conn.rollback()
      return res.status(409).json({ error: 'Seule une prestation non livrée et non payée peut être modifiée' })
    }
    const { titre, echeance, notes, lignes } = parsed.data
    const total = lignes.reduce((sum, line) => sum + line.quantite * line.prix, 0)
    const quantite = lignes.reduce((sum, line) => sum + line.quantite, 0)
    const [[old]] = await conn.execute('SELECT details FROM prestations WHERE id = ?', [id])
    const oldLines = await conn.execute('SELECT COUNT(*) AS n FROM prestation_lignes WHERE prestation_id = ?', [id]).then(([rows]) => rows[0].n)
    const details = oldLines
      ? (notes ? `${lignes.map((l) => `${l.quantite} × ${l.libelle}`).join(' ; ')} — ${notes}` : lignes.map((l) => `${l.quantite} × ${l.libelle}`).join(' ; ')).slice(0, 5000)
      : notes
    await conn.execute('UPDATE prestations SET titre = ?, date_echeance = ?, details = ?, quantite = ?, tarif = ? WHERE id = ?', [titre, echeance, details, quantite || null, total, id])
    if (oldLines) {
      await conn.execute('DELETE FROM prestation_lignes WHERE prestation_id = ?', [id])
      for (const line of lignes) await conn.execute(
        `INSERT INTO prestation_lignes (prestation_id, service_key, tarif_id, libelle, couleur, format_page, tirage, quantite, prix_unitaire, total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, line.service_key ?? null, line.tarif_id ?? null, line.libelle, line.couleur ?? null, line.format ?? null, line.tirage ?? null, line.quantite, line.prix, line.quantite * line.prix],
      )
    }
    await conn.commit()
    res.json({ ok: true, total })
  } catch (err) {
    await conn.rollback(); next(err)
  } finally { conn.release() }
})

router.delete('/:id', async (req, res, next) => {
  const id = toId(req.params.id)
  if (!id) return res.status(400).json({ error: 'Identifiant invalide' })
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[current]] = await conn.execute('SELECT id, statut_production AS statut FROM prestations WHERE id = ? FOR UPDATE', [id])
    if (!current) { await conn.rollback(); return res.status(404).json({ error: 'Prestation introuvable' }) }
    const pay = await paiementPrestation(id, conn)
    if (current.statut === 'livre' || pay?.paiement === 1 || pay?.paiement === 2) {
      await conn.rollback()
      return res.status(409).json({ error: 'Seule une prestation non livrée et non payée peut être supprimée' })
    }
    const [[invoice]] = await conn.execute('SELECT facture_id FROM lignes_facture WHERE prestation_id = ? LIMIT 1', [id])
    if (invoice) {
      const [[payments]] = await conn.execute('SELECT COUNT(*) AS n FROM transactions WHERE facture_id = ?', [invoice.facture_id])
      if (payments.n) { await conn.rollback(); return res.status(409).json({ error: 'La facture a déjà un encaissement : suppression impossible' }) }
      await conn.execute('DELETE FROM lignes_facture WHERE prestation_id = ?', [id])
    }
    await conn.execute('DELETE FROM prestations WHERE id = ?', [id])
    await conn.commit()
    res.json({ ok: true })
  } catch (err) { await conn.rollback(); next(err) }
  finally { conn.release() }
})

// Émettre la facture d'une prestation livrée, même si aucun paiement n'a encore été reçu.
router.post('/:id/facture', async (req, res, next) => {
  const id = toId(req.params.id)
  if (!id) return res.status(400).json({ error: 'Identifiant invalide' })
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[p]] = await conn.execute('SELECT id, client_id AS clientId, titre, tarif, statut_production AS statut, date_echeance AS echeance FROM prestations WHERE id = ? FOR UPDATE', [id])
    if (!p) { await conn.rollback(); return res.status(404).json({ error: 'Prestation introuvable' }) }
    if (p.statut !== 'livre') { await conn.rollback(); return res.status(409).json({ error: 'La prestation doit être livrée avant l’émission de la facture' }) }
    const [[existing]] = await conn.execute('SELECT facture_id AS id FROM lignes_facture WHERE prestation_id = ? LIMIT 1', [id])
    if (existing) { await conn.rollback(); return res.json({ id: existing.id }) }
    if (!(p.tarif > 0)) { await conn.rollback(); return res.status(400).json({ error: 'Cette prestation n’a pas de prix facturable' }) }
    const year = today().slice(0, 4)
    const [[last]] = await conn.execute('SELECT COALESCE(MAX(CAST(SUBSTRING(numero, 9) AS UNSIGNED)), 0) AS n FROM factures WHERE numero LIKE ?', [`FA-${year}-%`])
    const numero = `FA-${year}-${String(last.n + 1).padStart(4, '0')}`
    const [ins] = await conn.execute('INSERT INTO factures (numero, client_id, date_emission, date_limite, created_by) VALUES (?, ?, ?, ?, ?)', [numero, p.clientId, today(), p.echeance ?? today(), req.user.id])
    await conn.execute('INSERT INTO lignes_facture (facture_id, prestation_id, description, montant) VALUES (?, ?, ?, ?)', [ins.insertId, id, p.titre.slice(0, 255), p.tarif])
    await conn.commit()
    res.status(201).json({ id: ins.insertId, numero })
  } catch (err) { await conn.rollback(); next(err) }
  finally { conn.release() }
})

// Encaisser un paiement depuis la fiche (le client paie au comptoir) : acompte, versement ou solde.
// Le paiement se rattache à la facture de la prestation ; s'il n'y en a pas encore, elle est créée (avec le prix de la prestation).
// L'encaissement crédite le compte choisi (Caisse, Banque ou Mobile) et apparaît dans l'historique de la caisse.
const Paiement = z.object({ montant: z.number().int().min(1).max(10_000_000_000), compte: z.enum(['caisse', 'banque', 'mobile']) })

async function debiterStockDesLignesPayees(conn, prestationId, employeId) {
  const [lignes] = await conn.execute(
    `SELECT id, stock_id AS stockId, quantite
       FROM prestation_lignes
      WHERE prestation_id = ? AND stock_id IS NOT NULL AND stock_debite = 0
      FOR UPDATE`,
    [prestationId],
  )
  for (const ligne of lignes) {
    await conn.execute(
      `INSERT INTO mouvements_stock (stock_id, delta, source, prestation_id, employe_id)
       VALUES (?, ?, 'commande', ?, ?)`,
      [ligne.stockId, -ligne.quantite, prestationId, employeId],
    )
    await conn.execute('UPDATE prestation_lignes SET stock_debite = 1 WHERE id = ?', [ligne.id])
  }
}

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
    await debiterStockDesLignesPayees(conn, id, req.user.id)
    await conn.commit()
    res.json({ ok: true, facture: facture.numero })
  } catch (err) {
    await conn.rollback()
    if (err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Base à mettre à jour : exécutez database/migration_prestation_stock_cloture.sql' })
    }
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
