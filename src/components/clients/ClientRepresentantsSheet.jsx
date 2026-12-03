import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { api } from '../../api/client.js'
import { useApi } from '../../hooks/useApi.js'

export default function ClientRepresentantsSheet({ client, onClose }) {
  const { data, error, reload } = useApi(`/clients/${client.id}/representants`)
  const closeRef = useRef(null)
  const [form, setForm] = useState({ nom: '', fonction: '', telephone: '', email: '' })
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (event) => event.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }))

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setSaveError('')
    try {
      await api(`/clients/${client.id}/representants`, { method: 'POST', body: form })
      setForm({ nom: '', fonction: '', telephone: '', email: '' })
      reload()
    } catch (err) {
      setSaveError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div className="cl-rep-overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="cl-rep-title" className="cl-rep-panel">
        <header className="cl-rep-header">
          <div>
            <p className="t cl-rep-kicker">Entreprise</p>
            <h2 id="cl-rep-title" className="t cl-rep-title">{String(client.nom).toLocaleUpperCase('fr')}</h2>
            <p className="t cl-rep-subtitle">Clients de l'entreprise · Représentants</p>
          </div>
          <button ref={closeRef} type="button" aria-label="Fermer" onClick={onClose} className="cl-rep-close">
            <X size={20} />
          </button>
        </header>

        <section aria-label="Représentants enregistrés" className="cl-rep-list">
          <h3 className="t cl-rep-section-title">Entreprise et représentants</h3>
          {error ? (
            <p role="alert" className="t cl-rep-empty">{error.message}</p>
          ) : !data ? (
            <p className="t cl-rep-empty">Chargement des représentants…</p>
          ) : data.representants.length === 0 ? (
            <p className="t cl-rep-empty">Aucun client/représentant enregistré pour le moment.</p>
          ) : (
            <ul className="cl-rep-items">
              {data.representants.map((representant) => (
                <li key={representant.id} className="cl-rep-item">
                  <div className="min-w-0">
                    <p className="t cl-rep-name">{String(representant.nom).toLocaleUpperCase('fr')}</p>
                    {representant.fonction && <p className="t cl-rep-meta">{representant.fonction}</p>}
                    {representant.telephone && <p className="t cl-rep-meta">{representant.telephone}</p>}
                    {representant.email && <p className="t cl-rep-meta break-all">{representant.email}</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <form onSubmit={submit} className="cl-rep-form">
          <h3 className="t cl-rep-section-title">Ajouter un représentant</h3>
          <label className="cl-rep-field">
            <span className="t cl-rep-label">Nom complet *</span>
            <input required minLength={2} maxLength={160} value={form.nom} onChange={set('nom')} className="t cl-rep-input" />
          </label>
          <div className="cl-rep-grid">
            <label className="cl-rep-field">
              <span className="t cl-rep-label">Fonction</span>
              <input maxLength={100} value={form.fonction} onChange={set('fonction')} className="t cl-rep-input" />
            </label>
            <label className="cl-rep-field">
              <span className="t cl-rep-label">Téléphone</span>
              <input type="tel" maxLength={30} value={form.telephone} onChange={set('telephone')} className="t cl-rep-input" />
            </label>
          </div>
          <label className="cl-rep-field">
            <span className="t cl-rep-label">E-mail</span>
            <input type="email" maxLength={160} value={form.email} onChange={set('email')} className="t cl-rep-input" />
          </label>
          {saveError && <p role="alert" className="t cl-rep-error">{saveError}</p>}
          <button type="submit" disabled={busy} className="t cl-rep-submit">
            {busy ? 'Enregistrement…' : '+ Ajouter le représentant'}
          </button>
        </form>
      </section>
    </div>,
    document.body,
  )
}
