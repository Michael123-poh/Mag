import './clientNouveau.css'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client.js'
import PageStatus from '../components/ui/PageStatus.jsx'
import DoneScreen from '../components/wizard/DoneScreen.jsx'
import { Field, TextInput } from '../components/wizard/Fields.jsx'

export default function StockFournisseurNouveau() {
  const navigate = useNavigate()
  const [nom, setNom] = useState('')
  const [telephone, setTelephone] = useState('')
  const [email, setEmail] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState('')
  const nameError = nom.trim().length < 2 ? 'Indiquez le nom du fournisseur' : ''
  const emailError = email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? 'Adresse email invalide' : ''

  const submit = async (e) => {
    e.preventDefault()
    setTried(true)
    if (nameError || emailError || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await api('/stock/fournisseurs', {
        method: 'POST',
        body: { nom: nom.trim(), telephone: telephone.trim() || undefined, email: email.trim() || undefined },
      })
      setCreated(result.nom)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="nc-page">
      <header>
        <h2 className="t nc-title">Nouveau fournisseur</h2>
        <p className="t nc-subtitle">Ajouter un fournisseur pour vos consommables</p>
      </header>
      {created ? (
        <DoneScreen
          message={`Fournisseur ajouté · ${created}`}
          buttonLabel="Enregistrer une entrée de stock"
          onButton={() => navigate('/stock/nouveau')}
        />
      ) : (
        <form onSubmit={submit} noValidate className="nc-form mx-auto flex flex-col items-center">
          <div className="nc-grid grid">
            <Field label="Nom du fournisseur" error={tried && nameError} className="nc-full">
              <TextInput value={nom} onChange={setNom} invalid={tried && !!nameError} maxLength={160} aria-label="Nom du fournisseur" autoComplete="organization" />
            </Field>
            <Field label="Téléphone">
              <TextInput value={telephone} onChange={setTelephone} maxLength={30} aria-label="Téléphone du fournisseur" autoComplete="tel" />
            </Field>
            <Field label="Email" error={tried && emailError}>
              <TextInput type="email" value={email} onChange={setEmail} invalid={tried && !!emailError} maxLength={160} aria-label="Email du fournisseur" autoComplete="email" />
            </Field>
          </div>
          {error && <p role="alert" className="t nc-error nc-server-error">{error}</p>}
          <button type="submit" disabled={busy} className="t nc-button rounded-full bg-gaia-700 text-white disabled:opacity-60">
            {busy ? 'Enregistrement…' : 'Ajouter le fournisseur'}
          </button>
          <button type="button" onClick={() => navigate('/stock')} className="t nc-back">← Retour au stock</button>
        </form>
      )}
    </div>
  )
}
