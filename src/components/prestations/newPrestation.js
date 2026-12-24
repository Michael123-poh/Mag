// Données et validations de la fiche « Nouvelle prestation » (mêmes règles que l'API ; les prix viennent de la grille des tarifs).

export const emptyPrestation = {
  client: null, // { id, nom, code }
  titre: '',
  service: '', // photocopie | mise-en-page | impression | conception-graphique | autre
  pages: '', // photocopie, mise en page
  couleur: '', // photocopie : N/B ou Quadri
  format: 'A4', // photocopie (presque toujours A4)
  tirage: '', // photocopie : Recto ou Recto/Verso
  prixPage: '', // photocopie : prix par page modifiable, et prix de mise en page
  stockId: '', // consommable choisi (vide = produit par défaut du format)
  conceptionSousCategorie: '',
  conceptionModeTarif: 'forfait',
  conceptionQuantite: '',
  conceptionPrix: '',
  autreSousCategorie: '',
  autreModeTarif: 'forfait',
  autreQuantite: '',
  autrePrix: '',
  services: [], // services déjà configurés pour le même bon
  lignes: [], // impression : [{ tarifId, reference, libelle, prix, quantite }]
  date: '', // date de livraison
  notes: '',
}

// Partie 1 : le client, le nom, le service
// Partie 2 : le détail du service
// Partie 3 : livraison
export function checkStep(view, v) {
  const e = {}
  if (view === 1) {
    if (!v.services.length && !v.client) e.client = 'Choisissez un client dans la liste'
    if (!v.services.length && v.titre.trim().length < 2) e.titre = 'Indiquez le nom de la prestation'
    if (!v.service) e.service = 'Choisissez un service'
  } else if (view === 2) {
    if (v.service === 'photocopie') {
      if (!(Number(v.pages) >= 1)) e.pages = 'Indiquez le nombre de pages'
      if (!v.couleur) e.couleur = 'Choisissez la couleur'
      if (!v.format) e.format = 'Choisissez le format'
      if (!v.tirage) e.tirage = 'Choisissez le tirage'
    } else if (v.service === 'mise-en-page') {
      if (!(Number(v.pages) >= 1)) e.pages = 'Indiquez le nombre de pages'
      if (!(Number(v.prixPage) >= 1)) e.prixPage = 'Indiquez le prix de la page'
    } else if (v.service === 'conception-graphique') {
      if (!v.conceptionSousCategorie.trim()) e.conceptionSousCategorie = 'Indiquez la sous-catégorie'
      if (v.conceptionModeTarif === 'unitaire') {
        if (!(Number(v.conceptionQuantite) >= 1)) e.conceptionQuantite = 'Indiquez la quantité'
        if (!(Number(v.conceptionPrix) >= 1)) e.conceptionPrix = 'Indiquez le prix unitaire'
      } else if (!(Number(v.conceptionPrix) >= 1)) {
        e.conceptionPrix = 'Indiquez le prix forfaitaire'
      }
    } else if (v.service === 'autre') {
      if (!v.autreSousCategorie.trim()) e.autreSousCategorie = 'Indiquez la sous-catégorie'
      if (v.autreModeTarif === 'unitaire') {
        if (!(Number(v.autreQuantite) >= 1)) e.autreQuantite = 'Indiquez la quantité'
        if (!(Number(v.autrePrix) >= 1)) e.autrePrix = 'Indiquez le prix unitaire'
      } else if (!(Number(v.autrePrix) >= 1)) {
        e.autrePrix = 'Indiquez le prix forfaitaire'
      }
    } else if (v.lignes.length === 0) {
      e.lignes = 'Ajoutez au moins un produit'
    }
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date)) {
    e.date = 'Indiquez la date de livraison'
  }
  return e
}

// Lignes du récapitulatif : [{ label, quantite, prix, total }]
export function linesOf(v, prixPhotocopie) {
  return [...(v.services ?? []), v].flatMap((service) => {
    if (service.service === 'photocopie') {
      const q = Number(service.pages) || 0
      const prix = Number(service.prix_page) || Number(service.prixPage) || prixPhotocopie
      return [{ label: `Photocopie ${service.format} · ${service.couleur || '—'} · ${service.tirage || '—'}`, quantite: q, prix, total: q * prix }]
    }
    if (service.service === 'mise-en-page') {
      const q = Number(service.pages) || 0
      const p = Number(service.prix_page) || Number(service.prixPage) || 0
      return [{ label: 'Mise en page', quantite: q, prix: p, total: q * p }]
    }
    if (service.service === 'conception-graphique') {
      const mode = service.conceptionModeTarif ?? service.mode_tarif ?? 'forfait'
      const quantite = mode === 'unitaire' ? Number(service.conceptionQuantite ?? service.quantite) || 0 : 1
      const prix = Number(service.conceptionPrix ?? (mode === 'unitaire' ? service.prix_unitaire : service.prix_total) ?? service.prixTotal) || 0
      const sousCategorie = service.conceptionSousCategorie ?? service.sous_categorie ?? ''
      return [{
        label: sousCategorie ? `Conception graphique · ${sousCategorie}` : 'Conception graphique',
        quantite,
        prix,
        total: quantite * prix,
        mode,
      }]
    }
    if (service.service === 'autre') {
      const mode = service.autreModeTarif ?? service.mode_tarif
      const quantite = mode === 'unitaire' ? Number(service.autreQuantite ?? service.quantite) || 0 : 1
      const prix = Number(service.autrePrix ?? (mode === 'unitaire' ? service.prix_unitaire : service.prix_total)) || 0
      const sousCategorie = service.autreSousCategorie ?? service.sous_categorie ?? ''
      return [{ label: `Autres · ${sousCategorie}`, quantite, prix, total: quantite * prix, mode }]
    }
    return (service.lignes ?? []).map((line) => ({ label: line.libelle ?? line.reference ?? 'Impression', quantite: line.quantite, prix: line.prix, total: line.quantite * line.prix }))
  })
}

export const totalOf = (lines) => lines.reduce((n, l) => n + l.total, 0)

// Corps de la requête POST /api/prestations
export function toBody(v, prixPhotocopie) {
  const base = { client_id: v.client.id, representant_id: v.client.representant?.id ?? null, titre: v.titre.trim(), date_livraison: v.date, notes: v.notes.trim() }
  const services = [...v.services, serviceBody(v, prixPhotocopie)]
  return { ...base, services }
}

export function serviceBody(v, prixPhotocopie = 0) {
  if (v.service === 'photocopie') return { service: v.service, pages: Number(v.pages), couleur: v.couleur, format: v.format, tirage: v.tirage, prix_page: Number(v.prixPage || v.prix_page || prixPhotocopie), stock_id: Number(v.stockId || v.stock_id) || null }
  if (v.service === 'mise-en-page') return { service: v.service, pages: Number(v.pages), prix_page: Number(v.prixPage) }
  if (v.service === 'conception-graphique') {
    const body = { service: v.service, sous_categorie: v.conceptionSousCategorie.trim(), mode_tarif: v.conceptionModeTarif }
    return v.conceptionModeTarif === 'unitaire'
      ? { ...body, quantite: Number(v.conceptionQuantite), prix_unitaire: Number(v.conceptionPrix) }
      : { ...body, prix_total: Number(v.conceptionPrix) }
  }
  if (v.service === 'autre') {
    const body = { service: v.service, sous_categorie: v.autreSousCategorie.trim(), mode_tarif: v.autreModeTarif }
    return v.autreModeTarif === 'unitaire'
      ? { ...body, quantite: Number(v.autreQuantite), prix_unitaire: Number(v.autrePrix) }
      : { ...body, prix_total: Number(v.autrePrix) }
  }
  return { service: v.service, lignes: v.lignes.map((l) => ({ tarif_id: l.tarifId, quantite: l.quantite, prix: l.prix, stock_id: Number(l.stockId) || null })) }
}
