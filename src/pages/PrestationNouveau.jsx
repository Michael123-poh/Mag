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
import { ChipGroup, Field, NumberInput, TextArea, TextInput } from '../components/wizard/Fields.jsx'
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
    setV((prev) => ({ ...prev, services: [...prev.services, serviceBody(prev)], service: '', pages: '', couleur: '', format: 'A4', tirage: '', prixPage: '', prixTotal: '', lignes: [] }))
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
      const res = await api('/prestations', { method: 'POST', body: toBody(v) })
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
                  <div className="t nc-input nc-field nc-static flex items-center">{fmtMoney(photocopie.prix)} xaf</div>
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
                <Field label="Prix forfaitaire" error={errors.prixTotal} className="nc-full">
                  <NumberInput value={v.prixTotal} onChange={set('prixTotal')} invalid={!!errors.prixTotal} suffix="xaf" maxLength={10} aria-label="Prix forfaitaire de la conception graphique" />
                </Field>
                <Total total={total} />
              </div>
            )}

            {view === 2 && v.service === 'impression' && (
              <LineBuilder tarifs={options.tarifs} lignes={v.lignes} onChange={set('lignes')} error={errors.lignes} />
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
                          {fmtMoney(l.quantite)} × {fmtMoney(l.prix)} xaf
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
            <div className={`pn-service-actions flex w-full items-center gap-4 ${v.service === 'conception-graphique' ? 'justify-end' : 'justify-between'}`}>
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
