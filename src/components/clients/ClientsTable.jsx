import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Ellipsis } from 'lucide-react'
import { fmtDate, fmtMoney } from '../../lib/format.js'
import Avatar from '../ui/Avatar.jsx'

const th = 'pb-2 font-normal uppercase text-gaia-700/60'

function ClientActionsMenu({ client, onEdit, onNotify }) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef(null)
  const menuRef = useRef(null)
  const [position, setPosition] = useState({ top: 0, right: 8 })
  const updatePosition = () => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    const menuHeight = 142
    const top = rect.bottom + menuHeight + 8 <= window.innerHeight ? rect.bottom + 6 : Math.max(8, rect.top - menuHeight - 6)
    setPosition({ top, right: Math.max(8, window.innerWidth - rect.right) })
  }
  useEffect(() => {
    if (!open) return undefined
    const close = (event) => {
      if (event.type === 'keydown' && event.key === 'Escape') setOpen(false)
      else if (event.type === 'mousedown' && !buttonRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) setOpen(false)
      else if (event.type === 'scroll' || event.type === 'resize') setOpen(false)
    }
    updatePosition()
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open])

  const phone = String(client.telephone ?? '').replace(/\D/g, '')
  const notifyHref = client.email
    ? `mailto:${client.email}?subject=${encodeURIComponent('Information de GAIA')}`
    : phone ? `https://wa.me/${phone}?text=${encodeURIComponent(`Bonjour ${client.nom}, nous vous contactons au sujet de votre dossier chez GAIA.`)}` : ''

  return (
    <div className="relative flex justify-end normal-case">
      <button ref={buttonRef} type="button" title="Actions du client" aria-label={`Actions ${client.nom}`} aria-haspopup="menu" aria-expanded={open} onClick={() => { updatePosition(); setOpen((value) => !value) }} className="cl-action-trigger rounded-lg p-1.5 text-gaia-900 focus-visible:outline-2 focus-visible:outline-gaia-700">
        <Ellipsis size={18} />
      </button>
      {open && createPortal(<div ref={menuRef} role="menu" style={{ position: 'fixed', top: position.top, right: position.right, zIndex: 1000 }} className="min-w-48 rounded-xl bg-white p-1.5 text-left shadow-xl ring-1 ring-gaia-900/10">
        <button type="button" role="menuitem" onClick={() => { setOpen(false); onEdit(client) }} className="t cl-action-item block w-full rounded-lg px-3 py-2 text-left hover:bg-surface">Modifier</button>
        <button type="button" role="menuitem" disabled title="Cette action sera disponible plus tard" className="t cl-action-item block w-full cursor-not-allowed rounded-lg px-3 py-2 text-left opacity-40">Ajouter au projet</button>
        {notifyHref
          ? <button type="button" role="menuitem" onClick={() => { setOpen(false); onNotify(client) }} className="t cl-action-item block w-full rounded-lg px-3 py-2 text-left hover:bg-surface">Notifier</button>
          : <button type="button" role="menuitem" disabled className="t cl-action-item block w-full cursor-not-allowed rounded-lg px-3 py-2 text-left opacity-40" title="Aucun e-mail ou téléphone enregistré">Notifier</button>}
      </div>, document.body)}
    </div>
  )
}

// clients : [{ id, code, nom, type, telephone, maj, solde, tone }]
export default function ClientsTable({ clients, onManageRepresentants, onOpenClient, onEditClient, onNotifyClient }) {
  const nomMaj = (nom) => String(nom ?? '').toLocaleUpperCase('fr')
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-separate border-spacing-y-1 uppercase">
        <thead>
          <tr>
            <th className={`${th} text-left`}><span className="t cl-th">Clients</span></th>
            <th className={th}><span className="t cl-th">Type</span></th>
            <th className={th}><span className="t cl-th">Contact</span></th>
            <th className={th}><span className="t cl-th">Mise à jour</span></th>
            <th className={`${th} text-right`}><span className="t cl-th">Solde</span></th>
            <th className={th} aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {clients.length === 0 && (
            <tr>
              <td colSpan={6} className="py-8 text-center normal-case text-gaia-700/60">
                <span className="t cl-contact">Aucun client ne correspond à ce filtre.</span>
              </td>
            </tr>
          )}
          {clients.map((c) => (
            <tr key={c.id} className="text-center">
              <td className="py-3 text-left">
                <div className="flex items-center gap-2">
                  <Avatar tone={c.tone} size={32} className="ring-0" />
                  <button type="button" onClick={() => c.type === 'Entreprise' && onManageRepresentants?.(c)} aria-label={c.type === 'Entreprise' ? `Ouvrir ${nomMaj(c.nom)} et ses représentants` : nomMaj(c.nom)} className={`${c.type === 'Entreprise' ? 'cursor-pointer' : 'cursor-default'} text-left`}>
                    <span className="t cl-name block">{nomMaj(c.nom)}</span>
                    <span className="t cl-code mt-0.5 block">{c.code}</span>
                  </button>
                </div>
              </td>
              <td><span className="t cl-type">{c.type}</span></td>
              <td><span className="t cl-contact">{c.telephone}</span></td>
              <td><span className="t cl-date">{fmtDate(c.maj)}</span></td>
              <td className="text-right">
                <span className="t cl-balance">{fmtMoney(c.solde)}</span>{' '}
                <span className="t cl-balance-unit">xaf</span>
              </td>
              <td className="w-10">
                <ClientActionsMenu client={c} onEdit={onEditClient} onNotify={onNotifyClient} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
