import './clientNouveau.css'
import './stockNouveau.css'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client.js'
import { useApi } from '../hooks/useApi.js'
import PageStatus from '../components/ui/PageStatus.jsx'
import DoneScreen from '../components/wizard/DoneScreen.jsx'
import { Field, NumberInput, SelectInput, TextInput } from '../components/wizard/Fields.jsx'

const vide = { code: '', nom: '', fournisseur: '', unite: '', uniteBase: '', conditionnement: '1', seuil: '0', mode: 'commande' }

export default function StockProduitNouveau() {
  const navigate = useNavigate()
  const { data, error: optionsError, reload } = useApi('/stock/options')
  const [v, setV] = useState(vide)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState('')

  if (!data || optionsError) return <PageStatus loading={!optionsError} error={optionsError} onRetry={reload} />

  const set = (key) => (value) => setV((prev) => ({ ...prev, [key]: value }))
  const errors = {
    ...(v.code.trim().length < 2 || !/^[A-Za-z0-9_-]+$/.test(v.code.trim()) ? { code: '2 à 20 lettres, chiffres, tirets ou _' } : {}),
    ...(v.nom.trim().length < 2 ? { nom: 'Indiquez le nom du produit' } : {}),
    ...(v.unite.trim().length < 1 ? { unite: 'Indiquez l’unité affichée' } : {}),
    ...(v.uniteBase.trim().length < 1 ? { uniteBase: 'Indiquez l’unité de base' } : {}),
    ...(!(Number(v.conditionnement) >= 1) ? { conditionnement: 'Doit être au moins égal à 1' } : {}),
    ...(!(Number(v.seuil) >= 0) ? { seuil: 'Indiquez un seuil valide' } : {}),
  }

  const submit = async (e) => {
    e.preventDefault()
    setTried(true)
    if (Object.keys(errors).length || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await api('/stock/produits', {
        method: 'POST',
        body: {
          code: v.code.trim().toUpperCase(),
          nom: v.nom.trim(),
          fournisseur_id: v.fournisseur ? Number(v.fournisseur) : null,
          unite: v.unite.trim(),
          unite_base: v.uniteBase.trim(),
          conditionnement: Number(v.conditionnement),
          seuil_alerte: Number(v.seuil),
          mode_decompte: v.mode,
        },
      })
      setCreated(result.code)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="nc-page sn-page">
      <header>
        <h2 className="t nc-title">Nouveau produit</h2>
        <p className="t nc-subtitle">Créer une fiche consommable avant d’enregistrer ses entrées</p>
      </header>

      {created ? (
        <DoneScreen
          message={`Produit créé · ${created}`}
          buttonLabel="Enregistrer une entrée de stock"
          onButton={() => navigate('/stock/nouveau')}
        />
      ) : (
        <form onSubmit={submit} noValidate className="nc-form mx-auto flex flex-col items-center">
          <div className="nc-grid grid">
            <Field label="Code produit" error={tried && errors.code}>
              <TextInput value={v.code} onChange={set('code')} invalid={tried && !!errors.code} maxLength={20} aria-label="Code produit" placeholder="CS-PA001" />
            </Field>
            <Field label="Nom du produit" error={tried && errors.nom}>
              <TextInput value={v.nom} onChange={set('nom')} invalid={tried && !!errors.nom} maxLength={160} aria-label="Nom du produit" placeholder="Rame papier A4 80g" />
            </Field>
            <Field label="Fournisseur habituel">
              <SelectInput value={v.fournisseur} onChange={set('fournisseur')} options={data.fournisseurs.map((f) => ({ value: String(f.id), label: f.nom }))} label="Fournisseur habituel" />
            </Field>
            <Field label="Unité affichée" error={tried && errors.unite}>
              <TextInput value={v.unite} onChange={set('unite')} invalid={tried && !!errors.unite} maxLength={30} aria-label="Unité affichée" placeholder="rames, paquets, pièces" />
            </Field>
            <Field label="Unité de base" error={tried && errors.uniteBase}>
              <TextInput value={v.uniteBase} onChange={set('uniteBase')} invalid={tried && !!errors.uniteBase} maxLength={30} aria-label="Unité de base" placeholder="feuille, unité" />
            </Field>
            <Field label="Unités de base par unité affichée" error={tried && errors.conditionnement}>
              <NumberInput value={v.conditionnement} onChange={set('conditionnement')} invalid={tried && !!errors.conditionnement} maxLength={7} aria-label="Conditionnement" />
            </Field>
            <Field label="Seuil d’alerte (unité de base)" error={tried && errors.seuil}>
              <NumberInput value={v.seuil} onChange={set('seuil')} invalid={tried && !!errors.seuil} maxLength={10} aria-label="Seuil d’alerte" />
            </Field>
            <Field label="Décompte de la consommation">
              <SelectInput value={v.mode} onChange={set('mode')} options={[{ value: 'commande', label: 'Par commandes' }, { value: 'machine', label: 'Par compteurs machine' }]} label="Mode de décompte" />
            </Field>
          </div>
          {error && <p role="alert" className="t nc-error nc-server-error">{error}</p>}
          <button type="submit" disabled={busy} className="t nc-button rounded-full bg-gaia-700 text-white disabled:opacity-60">
            {busy ? 'Création…' : 'Créer le produit'}
          </button>
          <button type="button" onClick={() => navigate('/stock')} className="t nc-back">← Retour au stock</button>
        </form>
      )}
    </div>
  )
}
