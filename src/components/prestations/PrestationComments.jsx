import { useState } from 'react'
import { api } from '../../api/client.js'
import { useApi } from '../../hooks/useApi.js'
import { fmtDate } from '../../lib/format.js'

export default function PrestationComments({ prestationId }) {
  const { data, error, reload } = useApi(`/prestations/${prestationId}/commentaires`)
  const [contenu, setContenu] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const addComment = async (event) => {
    event.preventDefault()
    const text = contenu.trim()
    if (!text) {
      setSaveError('Saisissez un commentaire.')
      return
    }

    setSaving(true)
    setSaveError('')
    try {
      await api(`/prestations/${prestationId}/commentaires`, {
        method: 'POST',
        body: { contenu: text },
      })
      setContenu('')
      reload()
    } catch (err) {
      setSaveError(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (!data) {
    return error ? (
      <div className="pr-sheet-section">
        <p role="alert" className="t pr-sheet-error">{error.message}</p>
        <button type="button" onClick={reload} className="t pr-pay-btn self-start rounded-full bg-surface text-gaia-700">
          Réessayer
        </button>
      </div>
    ) : (
      <p role="status" className="t pr-sheet-muted">Chargement des commentaires…</p>
    )
  }

  return (
    <section className="pr-sheet-section">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="t pr-sheet-title">Commentaires du projet</h3>
        <span className="t pr-comment-count">{data.commentaires.length}</span>
      </div>

      {data.commentaires.length ? (
        <ol className="pr-comment-list">
          {data.commentaires.map((commentaire, index) => (
            <li key={commentaire.id} className="pr-comment-item">
              <span className="t pr-comment-number">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="t pr-comment-text">{commentaire.contenu}</p>
                <p className="t pr-comment-meta">
                  {commentaire.auteur || 'Équipe'} · {fmtDate(commentaire.cree)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="t pr-sheet-muted">Aucun commentaire pour le moment.</p>
      )}

      <form className="pr-comment-form" onSubmit={addComment}>
        <label htmlFor="pr-comment-input" className="t pr-comment-label">Ajouter un commentaire</label>
        <textarea
          id="pr-comment-input"
          value={contenu}
          onChange={(event) => setContenu(event.target.value)}
          maxLength={2000}
          rows={4}
          placeholder="Écrivez un commentaire sur ce projet…"
          className="t pr-comment-input"
        />
        {saveError && <p role="alert" className="t pr-sheet-error">{saveError}</p>}
        <button
          type="submit"
          disabled={saving || !contenu.trim()}
          className="t pr-pay-btn self-start rounded-full bg-gaia-700 text-white disabled:opacity-60"
        >
          {saving ? 'Ajout…' : 'Ajouter le commentaire'}
        </button>
      </form>
    </section>
  )
}
