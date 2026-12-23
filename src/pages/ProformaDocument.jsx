import './factureDocument.css'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Download, MessageCircle, Printer } from 'lucide-react'
import { useApi } from '../hooks/useApi.js'
import PageStatus from '../components/ui/PageStatus.jsx'
import FactureA4 from '../components/factures/FactureA4.jsx'
import FactureTicket from '../components/factures/FactureTicket.jsx'
import { envoyerFactureWhatsApp, telechargerFacture } from '../lib/telechargerFacture.jsx'

export default function ProformaDocument() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data, error, reload } = useApi(`/prestations/${encodeURIComponent(id)}/proforma`)
  const [busy, setBusy] = useState(false)
  const [downloadError, setDownloadError] = useState('')
  const [shareFeedback, setShareFeedback] = useState(null)
  const [format, setFormat] = useState(() => {
    try {
      return localStorage.getItem('gaia.proforma.format') === 'a4' ? 'a4' : 'ticket'
    } catch {
      return 'ticket'
    }
  })

  const chooseFormat = (value) => {
    setFormat(value)
    try {
      localStorage.setItem('gaia.proforma.format', value)
    } catch {
      /* stockage indisponible : le choix vaut pour cette page seulement */
    }
  }

  const download = async () => {
    if (busy) return
    setBusy(true)
    setDownloadError('')
    try {
      await telechargerFacture(data, format, { proforma: true })
    } catch (err) {
      setDownloadError(err.message || 'Le PDF proforma n’a pas pu être créé')
    } finally {
      setBusy(false)
    }
  }
  const sendWhatsApp = async () => {
    if (busy) return
    setBusy(true)
    setDownloadError('')
    setShareFeedback(null)
    try {
      const result = await envoyerFactureWhatsApp(data, format, { proforma: true })
      if (result.status === 'shared') {
        setShareFeedback({ text: 'Le PDF a été partagé via le menu de partage.' })
      } else if (result.status === 'cancelled') {
        setShareFeedback({ text: 'Partage annulé.' })
      } else {
        setShareFeedback({
          text: result.opened
            ? 'PDF téléchargé. Ajoute-le à la conversation WhatsApp avant d’appuyer sur Envoyer.'
            : 'PDF téléchargé. Ouvre WhatsApp et ajoute-le à la conversation avant d’appuyer sur Envoyer.',
          url: result.url,
        })
      }
    } catch (err) {
      setDownloadError(err.message || 'Le PDF proforma n’a pas pu être préparé pour WhatsApp')
    } finally {
      setBusy(false)
    }
  }

  if (!data || error) return <PageStatus loading={!error} error={error} onRetry={reload} />

  return (
    <div className="fd-page">
      {format === 'a4' && <style>{'@page { size: A4; margin: 0 }'}</style>}
      <div className="fd-toolbar">
        <button type="button" onClick={() => navigate('/prestations')} className="t fd-tool">
          <ArrowLeft size={18} strokeWidth={2.4} /> Retour aux prestations
        </button>
        <div role="radiogroup" aria-label="Format de la proforma" className="fd-formats">
          {[
            ['a4', 'Feuille A4'],
            ['ticket', 'Ticket 80 mm'],
          ].map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={format === value} onClick={() => chooseFormat(value)} className="fd-format">
              <span className="t fd-tool">{label}</span>
            </button>
          ))}
        </div>
        <div className="fd-actions">
          <button type="button" aria-label="Télécharger le PDF" title={busy ? 'Création du PDF…' : 'Télécharger le PDF'} onClick={download} disabled={busy} className="fd-icon-tool fd-icon-download">
            <Download size={18} strokeWidth={2.4} />
          </button>
          <button type="button" aria-label="Envoyer par WhatsApp" title={busy ? 'Préparation du PDF…' : 'Envoyer par WhatsApp'} onClick={sendWhatsApp} disabled={busy} className="fd-icon-tool fd-icon-whatsapp">
            <MessageCircle size={18} strokeWidth={2.4} />
          </button>
          <button type="button" aria-label={format === 'ticket' ? 'Imprimer le ticket' : 'Imprimer la proforma'} title={format === 'ticket' ? 'Imprimer le ticket' : 'Imprimer la proforma'} onClick={() => window.print()} className="fd-icon-tool fd-icon-print">
            <Printer size={18} strokeWidth={2.4} />
          </button>
        </div>
      </div>
      {downloadError && <p role="alert" className="t fd-dl-error">{downloadError}</p>}
      {shareFeedback && (
        <p role="status" className="t fd-share-status">
          {shareFeedback.text}{' '}
          {shareFeedback.url && <a href={shareFeedback.url} target="_blank" rel="noreferrer">Ouvrir WhatsApp</a>}
        </p>
      )}
      {format === 'ticket' ? <FactureTicket data={data} proforma /> : <FactureA4 data={data} proforma />}
    </div>
  )
}
