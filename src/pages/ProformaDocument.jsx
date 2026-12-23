import './factureDocument.css'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Download, Printer } from 'lucide-react'
import { useApi } from '../hooks/useApi.js'
import PageStatus from '../components/ui/PageStatus.jsx'
import FactureA4 from '../components/factures/FactureA4.jsx'
import FactureTicket from '../components/factures/FactureTicket.jsx'
import { telechargerFacture } from '../lib/telechargerFacture.jsx'

export default function ProformaDocument() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data, error, reload } = useApi(`/prestations/${encodeURIComponent(id)}/proforma`)
  const [busy, setBusy] = useState(false)
  const [downloadError, setDownloadError] = useState('')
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
          <button type="button" onClick={download} disabled={busy} className="t fd-tool fd-tool-soft rounded-full bg-white text-gaia-700">
            <Download size={18} strokeWidth={2.4} /> {busy ? 'Création du PDF…' : 'Télécharger le PDF'}
          </button>
          <button type="button" onClick={() => window.print()} className="t fd-tool fd-tool-main rounded-full bg-gaia-700 text-white">
            <Printer size={18} strokeWidth={2.4} /> {format === 'ticket' ? 'Imprimer le ticket' : 'Imprimer la proforma'}
          </button>
        </div>
      </div>
      {downloadError && <p role="alert" className="t fd-dl-error">{downloadError}</p>}
      {format === 'ticket' ? <FactureTicket data={data} proforma /> : <FactureA4 data={data} proforma />}
    </div>
  )
}
