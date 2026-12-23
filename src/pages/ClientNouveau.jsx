import './clientNouveau.css'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client.js'
import { useApi } from '../hooks/useApi.js'
import { useWizard } from '../hooks/useWizard.js'
import PageStatus from '../components/ui/PageStatus.jsx'
import DoneScreen from '../components/wizard/DoneScreen.jsx'
import { Field, NumberInput, SelectInput, TextInput } from '../components/wizard/Fields.jsx'
import WizardStepper from '../components/wizard/WizardStepper.jsx'
import PhoneField from '../components/clients/PhoneField.jsx'
import { checkActivite, checkContact, COUNTRIES, emptyClient, toBody } from '../components/clients/newClient.js'

const PARTS = 2 // nombre de parties du formulaire

export default function ClientNouveau() {
  const navigate = useNavigate()
  const { id: clientId } = useParams()
  const { data: resource, error: optionsError, reload } = useApi(clientId ? `/clients/${clientId}` : '/clients/options')
  const { step, view, setView, locked, tried, setTried, attachForm, swap, shakeInvalid, fieldsProps } = useWizard()
  const [v, setV] = useState(emptyClient)
  const [sending, setSending] = useState(false)
  const [serverError, setServerError] = useState('')
  const [code, setCode] = useState('')

  useEffect(() => {
    if (!clientId || !resource?.client) return
    const client = resource.client
    const telephone = String(client.telephone ?? '')
    const country = COUNTRIES.find((entry) => telephone.startsWith(`${entry.dial} `)) ?? COUNTRIES[0]
    const number = telephone.startsWith(`${country.dial} `) ? telephone.slice(country.dial.length + 1).replace(/\D/g, '') : telephone.replace(/\D/g, '')
    setV({
      ...emptyClient,
      nom: client.nom ?? '',
      ville: client.ville ?? '',
      email: client.email ?? '',
      forme: client.forme_juridique ?? '',
      activite: resource.activites.includes(client.activite) ? client.activite : 'Autre',
      activiteAutre: resource.activites.includes(client.activite) ? '' : client.activite ?? '',
      pays: country.code,
      numero: number,
      niu: client.niu ?? '',
      chiffre: client.chiffre_affaire ?? '',
    })
  }, [clientId, resource])

  const options = clientId ? resource && { formes: resource.formes, activites: resource.activites } : resource
  if (!options || optionsError) return <PageStatus loading={!optionsError} error={optionsError} onRetry={reload} />

  const set = (key) => (value) => setV((prev) => ({ ...prev, [key]: value }))
  const setActivite = (value) => setV((prev) => ({
    ...prev,
    activite: value,
    activiteAutre: value === 'Autre' ? prev.activiteAutre : '',
  }))
  const errors = tried ? (view === 1 ? checkContact(v) : checkActivite(v)) : {}

  const go = (to) => {
    setServerError('')
    swap(to)
  }

  const submit = async (e) => {
    e.preventDefault()
    if (locked || sending) return
    setTried(true)

    const problems = view === 1 ? checkContact(v) : checkActivite(v)
    if (Object.keys(problems).length > 0) {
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
      const res = await api(clientId ? `/clients/${clientId}` : '/clients', { method: clientId ? 'PATCH' : 'POST', body: toBody(v) })
      setCode(res.code ?? resource?.client?.code ?? '')
      setView('done')
    } catch (err) {
      setServerError(err.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="nc-page">
      <header>
        <h2 className="t nc-title">{clientId ? 'Modifier le partenaire' : 'Nouveau Partenaire'}</h2>
        <p className="t nc-subtitle">{clientId ? 'Mettre à jour les informations du client' : 'Un nouveau partenaire, Une nouvelle histoire'}</p>
      </header>

      {view === 'done' ? (
        <DoneScreen message={`${clientId ? 'Partenaire modifié' : 'Partenaire enregistré'}${code ? ` · ${code}` : ''}`} buttonLabel="Retour aux clients" onButton={() => navigate('/clients')} />
      ) : (
        <form ref={attachForm} onSubmit={submit} noValidate className="nc-form mx-auto flex flex-col items-center">
          <div {...fieldsProps}>
            {view === 1 ? (
              <div className="nc-grid grid">
                <Field label="Noms" error={errors.nom}>
                  <TextInput value={v.nom} onChange={set('nom')} invalid={!!errors.nom} autoComplete="organization" aria-label="Noms" />
                </Field>
                <Field label="Ville" error={errors.ville}>
                  <TextInput value={v.ville} onChange={set('ville')} invalid={!!errors.ville} autoComplete="address-level2" aria-label="Ville" />
                </Field>
                <Field label="Numéro" error={errors.numero} className="nc-full">
                  <PhoneField country={v.pays} number={v.numero} onCountry={set('pays')} onNumber={set('numero')} invalid={!!errors.numero} />
                </Field>
                <Field label="NIU (facultatif)" className="nc-full">
                  <TextInput value={v.niu} onChange={set('niu')} maxLength={40} aria-label="Numéro d'identifiant unique du client" />
                </Field>
                <Field label="Email" error={errors.email} className="nc-full">
                  <TextInput
                    type="email"
                    value={v.email}
                    onChange={set('email')}
                    invalid={!!errors.email}
                    placeholder="@gmail.com"
                    autoComplete="email"
                    aria-label="Email"
                  />
                </Field>
              </div>
            ) : (
              <div className="nc-grid grid">
                <Field label="Forme Juridique" error={errors.forme}>
                  <SelectInput value={v.forme} onChange={set('forme')} options={options.formes} invalid={!!errors.forme} label="Forme juridique" />
                </Field>
                <Field label="Activité" error={errors.activite}>
                  <SelectInput value={v.activite} onChange={setActivite} options={options.activites} invalid={!!errors.activite} label="Activité" />
                </Field>
                {v.activite === 'Autre' && (
                  <Field label="Précisez le secteur d’activité" error={errors.activiteAutre} className="nc-full">
                    <TextInput value={v.activiteAutre} onChange={set('activiteAutre')} invalid={!!errors.activiteAutre} maxLength={60} aria-label="Secteur d’activité personnalisé" />
                  </Field>
                )}
                {!clientId && v.forme && v.forme !== 'Particulier' && (
                  <>
                    <p className="t nc-label nc-full">Représentant (facultatif)</p>
                    <Field label="Nom complet" error={errors.representantNom}>
                      <TextInput value={v.representantNom} onChange={set('representantNom')} invalid={!!errors.representantNom} maxLength={160} autoComplete="name" aria-label="Nom complet du représentant" />
                    </Field>
                    <Field label="Fonction">
                      <TextInput value={v.representantFonction} onChange={set('representantFonction')} maxLength={100} aria-label="Fonction du représentant" />
                    </Field>
                    <Field label="Téléphone">
                      <TextInput type="tel" value={v.representantTelephone} onChange={set('representantTelephone')} maxLength={30} aria-label="Téléphone du représentant" />
                    </Field>
                    <Field label="E-mail" error={errors.representantEmail}>
                      <TextInput type="email" value={v.representantEmail} onChange={set('representantEmail')} invalid={!!errors.representantEmail} maxLength={160} autoComplete="email" aria-label="E-mail du représentant" />
                    </Field>
                  </>
                )}
                <Field label="Chiffre D'affaire" className="nc-full">
                  <NumberInput value={v.chiffre} onChange={set('chiffre')} suffix="xaf" maxLength={12} aria-label="Chiffre d'affaire" />
                </Field>
              </div>
            )}
          </div>

          <WizardStepper count={PARTS} step={step} />

          {serverError && (
            <p role="alert" className="t nc-error nc-server-error">
              {serverError}
            </p>
          )}

          <button type="submit" disabled={locked || sending} className="t nc-button rounded-full bg-gaia-900 text-white disabled:opacity-60">
            {view < PARTS ? 'Suivant' : sending ? 'Enregistrement…' : clientId ? 'Enregistrer les modifications' : 'Valider'}
          </button>

          {!locked && (
            <button type="button" onClick={() => (view === 1 ? navigate('/clients') : go(view - 1))} className="t nc-back">
              ← Retour
            </button>
          )}
        </form>
      )}
    </div>
  )
}
