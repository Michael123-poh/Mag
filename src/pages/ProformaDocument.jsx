import './factureDocument.css'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Download, Printer } from 'lucide-react'
import { useApi } from '../hooks/useApi.js'
import PageStatus from '../components/ui/PageStatus.jsx'
import FactureTicket from '../components/factures/FactureTicket.jsx'
import { telechargerFacture } from '../lib/telechargerFacture.jsx'

export default function ProformaDocument() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data, error, reload } = useApi(`/prestations/${encodeURIComponent(id)}/proforma`)
  const [busy, setBusy] = useState(false)
  const [downloadError, setDownloadError] = useState('')

  const download = async () => {
    if (busy) return
    setBusy(true)
    setDownloadError('')
    try {
      await telechargerFacture(data, 'ticket', { proforma: true })
    } catch (err) {
      setDownloadError(err.message || 'Le PDF proforma n’a pas pu être créé')
    } finally {
      setBusy(false)
    }
  }

  if (!data || error) return <PageStatus loading={!error} error={error} onRetry={reload} />

  return (
    <div className="fd-page">
      <div className="fd-toolbar">
        <button type="button" onClick={() => navigate('/prestations')} className="t fd-tool">
          <ArrowLeft size={18} strokeWidth={2.4} /> Retour aux prestations
        </button>
        <p className="t fd-tool">Document proforma · aucune facture officielle créée</p>
        <div className="fd-actions">
          <button type="button" onClick={download} disabled={busy} className="t fd-tool fd-tool-soft rounded-full bg-white text-gaia-700">
            <Download size={18} strokeWidth={2.4} /> {busy ? 'Création du PDF…' : 'Télécharger le PDF'}
          </button>
          <button type="button" onClick={() => window.print()} className="t fd-tool fd-tool-main rounded-full bg-gaia-700 text-white">
            <Printer size={18} strokeWidth={2.4} /> Imprimer le ticket
          </button>
        </div>
      </div>
      {downloadError && <p role="alert" className="t fd-dl-error">{downloadError}</p>}
      <FactureTicket data={data} proforma />
    </div>
  )
}
