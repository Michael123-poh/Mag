import { useState } from 'react'
import './serviceAddition.css'
import { api } from '../../api/client.js'
import { useApi } from '../../hooks/useApi.js'
import LineBuilder from './LineBuilder.jsx'
import { ChipGroup, Field, NumberInput, SelectInput, TextInput } from '../wizard/Fields.jsx'

const TYPES = [
  { value: 'photocopie', label: 'Photocopie' },
  { value: 'impression', label: 'Impression' },
  { value: 'mise-en-page', label: 'Mise en page' },
  { value: 'conception-graphique', label: 'Conception graphique' },
  { value: 'autre', label: 'Autres' },
]
const FORMATS = ['A4', 'A3']
const COULEURS = [{ value: 'N/B', label: 'Noir et blanc (N/B)' }, { value: 'Quadri', label: 'Quadri (couleur)' }]
const TIRAGES = ['Recto', 'Recto/Verso'].map((value) => ({ value, label: value }))

export default function ServiceAdditionForm({ prestationId, onCancel, onAdded }) {
  const { data: options, error: optionsError, reload } = useApi('/prestations/options')
  const [service, setService] = useState('')
  const [pages, setPages] = useState('')
  const [prixPage, setPrixPage] = useState('')
  const [prixPageFocus, setPrixPageFocus] = useState(false)
  const [sousCategorie, setSousCategorie] = useState('')
  const [modeTarif, setModeTarif] = useState('forfait')
  const [quantiteService, setQuantiteService] = useState('')
  const [prixService, setPrixService] = useState('')
  const [format, setFormat] = useState('A4')
  const [couleur, setCouleur] = useState('')
  const [tirage, setTirage] = useState('')
  const [stockId, setStockId] = useState('')
  const [lignes, setLignes] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const stockDefault = options?.stockDefauts?.[format === 'A4' ? 'stock_defaut_a4' : 'stock_defaut_sra3']
  const stockDefaultName = options?.stocks.find((stock) => stock.id === Number(stockDefault))?.nom

  const chooseService = (value) => {
    setService(value)
    setPages('')
    setPrixPage('')
    setPrixPageFocus(false)
    setSousCategorie('')
    setModeTarif('forfait')
    setQuantiteService('')
    setPrixService('')
    setCouleur('')
    setFormat('A4')
    setTirage('')
    setStockId('')
    setLignes([])
    setError('')
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    let body
    if (service === 'photocopie') {
      if (!(Number(pages) >= 1) || !couleur || !format || !tirage) return setError('Complétez le nombre de pages, la couleur, le format et le tirage.')
      body = { service, pages: Number(pages), couleur, format, tirage, prix_page: Number(prixPage) || options.photocopie.prix, stock_id: Number(stockId) || null }
    } else if (service === 'mise-en-page') {
      if (!(Number(pages) >= 1) || !(Number(prixPage) >= 1)) return setError('Indiquez le nombre de pages et le prix par page.')
      body = { service, pages: Number(pages), prix_page: Number(prixPage) }
    } else if (service === 'conception-graphique') {
      if (!sousCategorie.trim()) return setError('Indiquez la sous-catégorie de la conception graphique.')
      if (modeTarif === 'unitaire') {
        if (!(Number(quantiteService) >= 1) || !(Number(prixService) >= 1)) return setError('Indiquez la quantité et le prix unitaire.')
        body = { service, sous_categorie: sousCategorie.trim(), mode_tarif: modeTarif, quantite: Number(quantiteService), prix_unitaire: Number(prixService) }
      } else {
        if (!(Number(prixService) >= 1)) return setError('Indiquez le prix total.')
        body = { service, sous_categorie: sousCategorie.trim(), mode_tarif: modeTarif, prix_total: Number(prixService) }
      }
    } else if (service === 'autre') {
      if (!sousCategorie.trim()) return setError('Indiquez la sous-catégorie du service.')
      if (modeTarif === 'unitaire') {
        if (!(Number(quantiteService) >= 1) || !(Number(prixService) >= 1)) return setError('Indiquez la quantité et le prix unitaire.')
        body = { service, sous_categorie: sousCategorie.trim(), mode_tarif: modeTarif, quantite: Number(quantiteService), prix_unitaire: Number(prixService) }
      } else {
        if (!(Number(prixService) >= 1)) return setError('Indiquez le prix total.')
        body = { service, sous_categorie: sousCategorie.trim(), mode_tarif: modeTarif, prix_total: Number(prixService) }
      }
    } else if (service === 'impression') {
      if (!lignes.length) return setError('Ajoutez au moins un produit.')
      body = { service, lignes: lignes.map((line) => ({ tarif_id: line.tarifId, quantite: line.quantite, prix: line.prix, stock_id: Number(line.stockId) || null })) }
    } else {
      return setError('Choisissez un service.')
    }

    setBusy(true)
    try {
      await api(`/prestations/${prestationId}/services`, { method: 'POST', body })
      onAdded()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  if (!options) return <p role={optionsError ? 'alert' : 'status'} className="t pr-sheet-muted">{optionsError ? optionsError.message : 'Chargement des services…'}{optionsError && <button type="button" onClick={reload} className="ml-2 underline">Réessayer</button>}</p>

  return (
    <form onSubmit={submit} className="pr-add-service mt-4">
      <header className="pr-add-service-heading">
        <h3 className="t pr-add-service-title">Ajouter un service</h3>
        <p className="t pr-add-service-description">Complète les détails ci-dessous pour l’ajouter à cette prestation.</p>
      </header>
      <div className="pr-add-service-grid">
        <Field label="Type de service" className="nc-full">
          <SelectInput value={service} onChange={chooseService} options={TYPES} placeholder="Choisir un service" label="Nouveau service" />
        </Field>

        {service === 'photocopie' && (
          <>
            <Field label="Nombre de pages"><NumberInput value={pages} onChange={setPages} maxLength={7} aria-label="Nombre de pages photocopiées" /></Field>
            <Field label="Prix par page">
              <NumberInput
                value={prixPageFocus && !prixPage ? '' : prixPage || String(options.photocopie.prix)}
                onChange={setPrixPage}
                onFocus={() => setPrixPageFocus(true)}
                onBlur={() => setPrixPageFocus(false)}
                suffix="xaf"
                maxLength={9}
                aria-label="Prix par page photocopiée"
              />
            </Field>
            <Field label="Couleur" className="nc-full">
              <ChipGroup value={couleur} onChange={setCouleur} options={COULEURS} label="Couleur" />
            </Field>
            <Field label="Format">
              <SelectInput value={format} onChange={setFormat} options={FORMATS} label="Format" />
            </Field>
            <Field label="Tirage">
              <SelectInput value={tirage} onChange={setTirage} options={TIRAGES} placeholder="Choisir" label="Tirage" />
            </Field>
            <Field label="Consommable à débiter" className="nc-full">
              <SelectInput
                value={stockId}
                onChange={setStockId}
                options={options.stocks.map((stock) => ({ value: String(stock.id), label: `${stock.nom} · ${stock.unite}` }))}
                placeholder={`Auto : ${stockDefaultName ?? 'non défini'}`}
                label="Consommable à débiter"
              />
            </Field>
          </>
        )}

        {service === 'mise-en-page' && (
          <>
            <Field label="Nombre de pages"><NumberInput value={pages} onChange={setPages} maxLength={6} aria-label="Nombre de pages de mise en page" /></Field>
            <Field label="Prix par page"><NumberInput value={prixPage} onChange={setPrixPage} suffix="xaf" maxLength={8} aria-label="Prix par page de mise en page" /></Field>
          </>
        )}

        {service === 'conception-graphique' && (
          <>
            <Field label="Sous-catégorie" className="nc-full">
              <TextInput value={sousCategorie} onChange={setSousCategorie} maxLength={120} aria-label="Sous-catégorie de la conception graphique" placeholder="Ex. Logo, affiche, carte de visite…" />
            </Field>
            <Field label="Mode de tarification" className="nc-full">
              <SelectInput
                value={modeTarif}
                onChange={setModeTarif}
                options={[
                  { value: 'forfait', label: 'Prix total (forfait)' },
                  { value: 'unitaire', label: 'Quantité × prix unitaire' },
                ]}
                label="Mode de tarification de la conception graphique"
              />
            </Field>
            {modeTarif === 'unitaire' ? (
              <>
                <Field label="Quantité">
                  <NumberInput value={quantiteService} onChange={setQuantiteService} maxLength={7} aria-label="Quantité de conception graphique" />
                </Field>
                <Field label="Prix unitaire">
                  <NumberInput value={prixService} onChange={setPrixService} suffix="xaf" maxLength={10} aria-label="Prix unitaire de conception graphique" />
                </Field>
              </>
            ) : (
              <Field label="Prix total" className="nc-full">
                <NumberInput value={prixService} onChange={setPrixService} suffix="xaf" maxLength={10} aria-label="Prix forfaitaire de la conception graphique" />
              </Field>
            )}
          </>
        )}

        {service === 'autre' && (
          <>
            <Field label="Sous-catégorie" className="nc-full">
              <TextInput value={sousCategorie} onChange={setSousCategorie} maxLength={120} aria-label="Sous-catégorie du service Autres" placeholder="Ex. Reliure, plastification…" />
            </Field>
            <Field label="Mode de tarification" className="nc-full">
              <SelectInput
                value={modeTarif}
                onChange={setModeTarif}
                options={[
                  { value: 'forfait', label: 'Prix total (forfait)' },
                  { value: 'unitaire', label: 'Quantité × prix unitaire' },
                ]}
                label="Mode de tarification du service Autres"
              />
            </Field>
            {modeTarif === 'unitaire' ? (
              <>
                <Field label="Quantité">
                  <NumberInput value={quantiteService} onChange={setQuantiteService} maxLength={7} aria-label="Quantité du service Autres" />
                </Field>
                <Field label="Prix unitaire">
                  <NumberInput value={prixService} onChange={setPrixService} suffix="xaf" maxLength={10} aria-label="Prix unitaire du service Autres" />
                </Field>
              </>
            ) : (
              <Field label="Prix total" className="nc-full">
                <NumberInput value={prixService} onChange={setPrixService} suffix="xaf" maxLength={10} aria-label="Prix total du service Autres" />
              </Field>
            )}
          </>
        )}

        {service === 'impression' && (
          <div className="pr-add-service-builder nc-full">
            <div className="pr-add-service-builder-heading">
              <h4 className="t pr-add-service-subtitle">Détails de l’impression</h4>
              <p className="t pr-add-service-description">Choisis le produit, ses options, puis sa quantité et son prix.</p>
            </div>
            <LineBuilder
              tarifs={options.tarifs}
              lignes={lignes}
              onChange={setLignes}
              stocks={options.stocks}
              stockDefauts={options.stockDefauts}
              familySelect
            />
          </div>
        )}
      </div>
      {error && <p role="alert" className="t pr-add-service-error">{error}</p>}
      <div className="pr-add-service-actions">
        <button type="button" onClick={onCancel} className="t pr-add-service-button pr-add-service-cancel">Annuler</button>
        <button type="submit" disabled={!service || busy} className="t pr-add-service-button pr-add-service-submit">
          {busy ? 'Ajout…' : 'Ajouter le service'}
        </button>
      </div>
    </form>
  )
}
