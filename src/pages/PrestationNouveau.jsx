import './clientNouveau.css'
import './prestationNouveau.css'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client.js'
import { useApi } from '../hooks/useApi.js'
import { useWizard } from '../hooks/useWizard.js'
import { fmtMoney } from '../lib/format.js'
import PageStatus from '../components/ui/PageStatus.jsx'
import DoneScreen from '../components/wizard/DoneScreen.jsx'
import { ChipGroup, Field, NumberInput, SelectInput, TextArea, TextInput } from '../components/wizard/Fields.jsx'
import WizardStepper from '../components/wizard/WizardStepper.jsx'
import ClientPicker from '../components/prestations/ClientPicker.jsx'
import LineBuilder from '../components/prestations/LineBuilder.jsx'
import { checkStep, emptyPrestation, linesOf, serviceBody, toBody, totalOf } from '../components/prestations/newPrestation.js'

const PARTS = 3 // 1. client + service · 2. détail du service · 3. livraison

const asOptions = (list) => list.map((x) => ({ value: x, label: x }))

function Total({ total }) {
  return (
    <div className="pn-total nc-full flex items-center justify-between">
      <span className="t pn-total-label">Total</span>
      <span className="t pn-total-value">{fmtMoney(total)} xaf</span>
    </div>
  )
}

export default function PrestationNouveau() {
  const navigate = useNavigate()
  const { data: options, error: optionsError, reload } = useApi('/prestations/options')
  const { step, view, setView, locked, tried, setTried, attachForm, swap, shakeInvalid, fieldsProps } = useWizard()
  const [v, setV] = useState(emptyPrestation)
  const [sending, setSending] = useState(false)
  const [serverError, setServerError] = useState('')
  const [done, setDone] = useState('')
  const [prixPageFocus, setPrixPageFocus] = useState(false)

  if (!options || optionsError) return <PageStatus loading={!optionsError} error={optionsError} onRetry={reload} />

  const set = (key) => (value) => setV((prev) => ({ ...prev, [key]: value }))
  const errors = tried ? checkStep(view, v) : {}
  const { photocopie } = options
  const lines = linesOf(v, photocopie.prix)
  const total = totalOf(lines)

  const go = (to) => {
    setServerError('')
    swap(to)
  }

  const addService = () => {
    if (Object.keys(checkStep(2, v)).length) {
      setTried(true)
      shakeInvalid()
      return
    }
    setV((prev) => ({
      ...prev,
      services: [...prev.services, serviceBody(prev, options.photocopie.prix)],
      service: '',
      pages: '',
      couleur: '',
      format: 'A4',
      tirage: '',
      prixPage: '',
      stockId: '',
      conceptionSousCategorie: '',
      conceptionModeTarif: 'forfait',
      conceptionQuantite: '',
      conceptionPrix: '',
      autreSousCategorie: '',
      autreModeTarif: 'forfait',
      autreQuantite: '',
      autrePrix: '',
      lignes: [],
    }))
    setPrixPageFocus(false)
    setTried(false)
    go(1)
  }

  const submit = async (e) => {
    e.preventDefault()
    if (locked || sending) return
    setTried(true)

    if (Object.keys(checkStep(view, v)).length > 0) {
      shakeInvalid()
      return
    }
    if (view < PARTS) {
      go(view + 1)
      return
    }

    setSending(true)
    setServerError('')
    try {
      const res = await api('/prestations', { method: 'POST', body: toBody(v, options.photocopie.prix) })
      setDone(res.reference)
      setView('done')
    } catch (err) {
      setServerError(err.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="nc-page pn-page">
      <header>
        <h2 className="t nc-title">Nouvelle Prestation</h2>
        <p className="t nc-subtitle">Un nouveau bon, Une nouvelle commande</p>
      </header>

      {view === 'done' ? (
        <DoneScreen message={`Prestation enregistrée${done ? ` · ${done}` : ''}`} buttonLabel="Retour aux prestations" onButton={() => navigate('/prestations')} />
      ) : (
        <form ref={attachForm} onSubmit={submit} noValidate className="nc-form mx-auto flex flex-col items-center">
          <div {...fieldsProps}>
            {view === 1 && (
              <div className="nc-grid grid">
                {!v.services.length && <>
                  <Field label="Client" error={errors.client} className="nc-full">
                    <ClientPicker allowRepresentant value={v.client} onChange={set('client')} invalid={!!errors.client} />
                  </Field>
                  <Field label="Nom de la prestation" error={errors.titre} className="nc-full">
                    <TextInput value={v.titre} onChange={set('titre')} invalid={!!errors.titre} aria-label="Nom de la prestation" />
                  </Field>
                </>}
                {v.services.length > 0 && <div className="nc-full">
                  <p className="t pn-line-name">Services ajoutés</p>
                  <ul className="pn-lines">{v.services.map((service, index) => <li key={`${service.service}-${index}`} className="pn-line"><p className="t pn-line-name">{options.services.find((x) => x.value === service.service)?.label ?? service.service}</p></li>)}</ul>
                </div>}
                <Field label="Service" error={errors.service} className="nc-full">
                  <ChipGroup label="Service" value={v.service} onChange={set('service')} options={options.services} invalid={!!errors.service} />
                </Field>
              </div>
            )}

            {view === 2 && v.service === 'photocopie' && (
              <div className="nc-grid grid">
                <Field label="Nombre de pages" error={errors.pages}>
                  <NumberInput value={v.pages} onChange={set('pages')} invalid={!!errors.pages} maxLength={7} aria-label="Nombre de pages" />
                </Field>
                <Field label="Prix de la page">
                  <NumberInput
                    value={prixPageFocus && !v.prixPage ? '' : v.prixPage || String(photocopie.prix)}
                    onChange={set('prixPage')}
                    onFocus={() => setPrixPageFocus(true)}
                    onBlur={() => setPrixPageFocus(false)}
                    suffix="xaf"
                    maxLength={9}
                    aria-label="Prix de la page photocopiée"
                  />
                </Field>
                <Field label="Couleur" error={errors.couleur} className="nc-full">
                  <ChipGroup
                    label="Couleur"
                    value={v.couleur}
                    onChange={set('couleur')}
                    options={photocopie.couleurs.map((c) => ({ value: c, label: c === 'N/B' ? 'Noir et blanc (N/B)' : 'Quadri (couleur)' }))}
                    invalid={!!errors.couleur}
                  />
                </Field>
                <Field label="Format" error={errors.format}>
                  <ChipGroup label="Format" value={v.format} onChange={set('format')} options={asOptions(photocopie.formats)} invalid={!!errors.format} />
                </Field>
                <Field label="Consommable à débiter" className="nc-full">
                  <SelectInput
                    value={v.stockId}
                    onChange={set('stockId')}
                    options={options.stocks.map((stock) => ({ value: String(stock.id), label: `${stock.nom} · ${stock.unite}` }))}
                    placeholder={`Par défaut : ${options.stocks.find((stock) => stock.id === Number(v.format === 'A4' ? options.stockDefauts.stock_defaut_a4 : options.stockDefauts.stock_defaut_sra3))?.nom ?? 'non configuré'}`}
                    label="Consommable à débiter"
                  />
                </Field>
                <Field label="Tirage" error={errors.tirage}>
                  <ChipGroup label="Tirage" value={v.tirage} onChange={set('tirage')} options={asOptions(photocopie.tirages)} invalid={!!errors.tirage} />
                </Field>
                <Total total={total} />
              </div>
            )}

            {view === 2 && v.service === 'mise-en-page' && (
              <div className="nc-grid grid">
                <Field label="Nombre de pages" error={errors.pages}>
                  <NumberInput value={v.pages} onChange={set('pages')} invalid={!!errors.pages} maxLength={6} aria-label="Nombre de pages" />
                </Field>
                <Field label="Prix de la page" error={errors.prixPage}>
                  <NumberInput value={v.prixPage} onChange={set('prixPage')} invalid={!!errors.prixPage} suffix="xaf" maxLength={8} aria-label="Prix de la page" />
                </Field>
                <Total total={total} />
              </div>
            )}

            {view === 2 && v.service === 'conception-graphique' && (
              <div className="nc-grid grid">
                <Field label="Sous-catégorie" error={errors.conceptionSousCategorie} className="nc-full">
                  <TextInput value={v.conceptionSousCategorie} onChange={set('conceptionSousCategorie')} invalid={!!errors.conceptionSousCategorie} maxLength={120} aria-label="Sous-catégorie de la conception graphique" placeholder="Ex. Logo, affiche, carte de visite…" />
                </Field>
                <Field label="Mode de tarification" className="nc-full">
                  <SelectInput
                    value={v.conceptionModeTarif}
                    onChange={set('conceptionModeTarif')}
                    options={[
                      { value: 'forfait', label: 'Prix total (forfait)' },
                      { value: 'unitaire', label: 'Quantité × prix unitaire' },
                    ]}
                    label="Mode de tarification de la conception graphique"
                  />
                </Field>
                {v.conceptionModeTarif === 'unitaire' ? (
                  <>
                    <Field label="Quantité" error={errors.conceptionQuantite}>
                      <NumberInput value={v.conceptionQuantite} onChange={set('conceptionQuantite')} invalid={!!errors.conceptionQuantite} maxLength={7} aria-label="Quantité de conception graphique" />
                    </Field>
                    <Field label="Prix unitaire" error={errors.conceptionPrix}>
                      <NumberInput value={v.conceptionPrix} onChange={set('conceptionPrix')} invalid={!!errors.conceptionPrix} suffix="xaf" maxLength={10} aria-label="Prix unitaire de conception graphique" />
                    </Field>
                  </>
                ) : (
                  <Field label="Prix total" error={errors.conceptionPrix} className="nc-full">
                    <NumberInput value={v.conceptionPrix} onChange={set('conceptionPrix')} invalid={!!errors.conceptionPrix} suffix="xaf" maxLength={10} aria-label="Prix forfaitaire de la conception graphique" />
                  </Field>
                )}
                <Total total={total} />
              </div>
            )}

            {view === 2 && v.service === 'autre' && (
              <div className="nc-grid grid">
                <Field label="Sous-catégorie" error={errors.autreSousCategorie} className="nc-full">
                  <TextInput value={v.autreSousCategorie} onChange={set('autreSousCategorie')} invalid={!!errors.autreSousCategorie} maxLength={120} aria-label="Sous-catégorie du service Autres" placeholder="Ex. Reliure, plastification…" />
                </Field>
                <Field label="Mode de tarification" className="nc-full">
                  <SelectInput
                    value={v.autreModeTarif}
                    onChange={set('autreModeTarif')}
                    options={[
                      { value: 'forfait', label: 'Prix total (forfait)' },
                      { value: 'unitaire', label: 'Quantité × prix unitaire' },
                    ]}
                    label="Mode de tarification du service Autres"
                  />
                </Field>
                {v.autreModeTarif === 'unitaire' ? (
                  <>
                    <Field label="Quantité" error={errors.autreQuantite}>
                      <NumberInput value={v.autreQuantite} onChange={set('autreQuantite')} invalid={!!errors.autreQuantite} maxLength={7} aria-label="Quantité du service Autres" />
                    </Field>
                    <Field label="Prix unitaire" error={errors.autrePrix}>
                      <NumberInput value={v.autrePrix} onChange={set('autrePrix')} invalid={!!errors.autrePrix} suffix="xaf" maxLength={10} aria-label="Prix unitaire du service Autres" />
                    </Field>
                  </>
                ) : (
                  <Field label="Prix total" error={errors.autrePrix} className="nc-full">
                    <NumberInput value={v.autrePrix} onChange={set('autrePrix')} invalid={!!errors.autrePrix} suffix="xaf" maxLength={10} aria-label="Prix total du service Autres" />
                  </Field>
                )}
                <Total total={total} />
              </div>
            )}

            {view === 2 && v.service === 'impression' && (
              <LineBuilder tarifs={options.tarifs} lignes={v.lignes} onChange={set('lignes')} error={errors.lignes} stocks={options.stocks} stockDefauts={options.stockDefauts} />
            )}

            {view === 2 && v.services.length > 0 && <div className="nc-full">
              <p className="t pn-line-name">Dans ce bon : {v.services.map((service) => options.services.find((x) => x.value === service.service)?.label ?? service.service).join(' · ')}</p>
            </div>}

            {view === 3 && (
              <div className="nc-grid grid">
                <Field label="Date de livraison" error={errors.date}>
                  <TextInput type="date" value={v.date} onChange={set('date')} invalid={!!errors.date} aria-label="Date de livraison" />
                </Field>
                <Field label="Informations diverses" className="nc-full">
                  <TextArea value={v.notes} onChange={set('notes')} maxLength={1000} aria-label="Informations diverses" />
                </Field>
                <ul className="pn-recap nc-full">
                  {lines.map((l, i) => (
                    <li key={i} className="pn-line flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="t pn-line-name">{l.label}</p>
                        <p className="t pn-line-sub">
                          {l.mode === 'forfait' ? 'Forfait' : `${fmtMoney(l.quantite)} × ${fmtMoney(l.prix)} xaf`}
                        </p>
                      </div>
                      <span className="t pn-line-total">{fmtMoney(l.total)} xaf</span>
                    </li>
                  ))}
                </ul>
                <Total total={total} />
              </div>
            )}
          </div>

          <WizardStepper count={PARTS} step={step} />

          {serverError && (
            <p role="alert" className="t nc-error nc-server-error">
              {serverError}
            </p>
          )}

          {view === 2 ? (
            <div className="pn-service-actions flex w-full items-center justify-center gap-4">
              {v.service !== 'conception-graphique' && <button type="button" onClick={addService} disabled={locked || sending || v.services.length >= 9} className="t pn-add rounded-full bg-gaia-700 px-5 py-2 text-white disabled:opacity-60">
                + Ajouter un service
              </button>}
              <button type="submit" disabled={locked || sending} className="t nc-button pn-service-validate rounded-full bg-gaia-900 text-white disabled:opacity-60">
                Valider
              </button>
            </div>
          ) : (
            <button type="submit" disabled={locked || sending} className="t nc-button rounded-full bg-gaia-900 text-white disabled:opacity-60">
              {view === 1 ? 'Suivant' : sending ? 'Enregistrement…' : 'Valider'}
            </button>
          )}

          {!locked && (
            <button type="button" onClick={() => (view === 1 ? navigate('/prestations') : go(view - 1))} className="t nc-back">
              ← Retour
            </button>
          )}
        </form>
      )}
    </div>
  )
}
