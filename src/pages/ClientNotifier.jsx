import './clientNouveau.css'
import './clientNotifier.css'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Mail, MessageCircle } from 'lucide-react'
import PageStatus from '../components/ui/PageStatus.jsx'
import { Field, TextArea } from '../components/wizard/Fields.jsx'
import { useApi } from '../hooks/useApi.js'

export default function ClientNotifier() {
  const navigate = useNavigate()
  const { id } = useParams()
  const location = useLocation()
  const { data, error, reload } = useApi(`/clients/${id}`)
  const client = location.state?.client ?? data?.client
  const [name, setName] = useState(client?.nom ?? '')
  const [email, setEmail] = useState(client?.email ?? '')
  const [phone, setPhone] = useState(client?.telephone ?? '')
  const [message, setMessage] = useState('')
  const [channel, setChannel] = useState('whatsapp')

  useEffect(() => {
    if (!client) return
    setName(client.nom ?? '')
    setEmail(client.email ?? '')
    setPhone(client.telephone ?? '')
  }, [client])

  if (!client && (error || !data)) return <PageStatus loading={!error} error={error} onRetry={reload} />

  const available = channel === 'email' ? Boolean(email.trim()) : Boolean(phone.replace(/\D/g, ''))
  const send = (event) => {
    event.preventDefault()
    if (!available || !message.trim()) return
    if (channel === 'email') {
      window.location.href = `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent('Information de GAIA')}&body=${encodeURIComponent(message.trim())}`
      return
    }
    const digits = phone.replace(/\D/g, '')
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(message.trim())}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <main className="nc-page cn-page">
      <header>
        <h2 className="t nc-title">Notifier un client</h2>
        <p className="t nc-subtitle">Préparer un message pour {name}</p>
      </header>
      <form onSubmit={send} className="nc-form cn-form mx-auto">
        <Field label="Message" className="nc-full">
          <TextArea id="cn-message" value={message} onChange={setMessage} rows={6} placeholder={`Bonjour ${name},`} required aria-label="Message à envoyer" />
        </Field>
        <div className="cn-send-section nc-full">
          <span className="t nc-label">Envoyer vers</span>
          <div className="cn-channels" role="group" aria-label="Choisir le mode d’envoi">
            <button type="button" title="WhatsApp" aria-label="WhatsApp" aria-pressed={channel === 'whatsapp'} onClick={() => setChannel('whatsapp')} className={channel === 'whatsapp' ? 'selected' : ''}><MessageCircle size={24} /></button>
            <button type="button" title="E-mail" aria-label="E-mail" aria-pressed={channel === 'email'} onClick={() => setChannel('email')} className={channel === 'email' ? 'selected' : ''}><Mail size={24} /></button>
          </div>
          <div className="cn-contact-field">
            <input className="t nc-input nc-field w-full" value={channel === 'email' ? email : phone} readOnly aria-label={channel === 'email' ? 'Adresse e-mail du client' : 'Numéro WhatsApp du client'} aria-readonly="true" />
          </div>
        </div>
        <button type="submit" disabled={!available || !message.trim()} className="t nc-button cn-send rounded-full bg-gaia-900 text-white disabled:opacity-50">Continuer vers {channel === 'email' ? 'E-mail' : 'WhatsApp'}</button>
        <button type="button" onClick={() => navigate('/clients')} className="t nc-back cn-back"><ArrowLeft size={18} /> Retour aux clients</button>
      </form>
    </main>
  )
}
