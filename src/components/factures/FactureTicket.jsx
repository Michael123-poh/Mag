import '../../pages/factureTicket.css'
import { useState } from 'react'
import { fmtMoney } from '../../lib/format.js'
import { nombreEnLettres } from '../../lib/nombreEnLettres.js'

const fcfa = (value) => `${new Intl.NumberFormat('en-US').format(Math.round(Number(value) || 0))}FCFA`
const upper = (value) => String(value ?? '').toLocaleUpperCase('fr')

function Row({ left, right, strong = false }) {
  return (
    <div className={`tk-row${strong ? ' tk-row-strong' : ''}`}>
      <p className={`t ${strong ? 'tk-net-label' : 'tk-total-label'}`}>{left}</p>
      <p className={`t tk-amount ${strong ? 'tk-net-value' : 'tk-total-value'}`}>{right}</p>
    </div>
  )
}

const Rule = () => <hr className="tk-rule" />

export default function FactureTicket({ data }) {
  const { facture: f, client: c, groupes, entreprise: e } = data
  const [heightMm, setHeightMm] = useState(180)
  const measure = (element) => {
    if (!element) return undefined
    const update = () => setHeightMm(Math.ceil((element.offsetHeight * 25.4) / 96) + 2)
    const observer = new ResizeObserver(update)
    observer.observe(element)
    update()
    return () => observer.disconnect()
  }
  const montantTotal = groupes.reduce((sum, group) => sum + Number(group.montant || 0), 0)
  const remise = Math.max(0, montantTotal - Number(f.total || 0))
  const infosEntreprise = [e.niu && `NIU. ${e.niu}`, e.adresse, e.telephone, e.email].filter(Boolean)
  const infosClient = [c.niu && `NIU.${c.niu}`, c.telephone, c.adresse, c.ville]
    .filter(Boolean)

  return (
    <article ref={measure} className="tk-ticket">
      <style>{`@page { size: 80mm ${heightMm}mm; margin: 0 }`}</style>

      <header className="tk-header">
        <div className="tk-issuer">
          <div className="tk-logo t">LOGO</div>
          <div className="tk-issuer-lines">
            {infosEntreprise.map((line) => <p className="t tk-small" key={line}>{line}</p>)}
          </div>
        </div>

        <div className="tk-recipient">
          <h1 className="t tk-title">FACTURE</h1>
          <p className="t tk-invoice-number">{f.numero}</p>
          <p className="t tk-meta-line">AGENT : {upper(f.emisePar || '—')}</p>
          <div className="tk-client-block">
            <p className="t tk-meta-line">ADRESSÉ À</p>
            <p className="t tk-client-name">{upper(c.nom)}</p>
            {infosClient.map((line, index) => <p className="t tk-small" key={`${line}-${index}`}>{upper(line)}</p>)}
          </div>
        </div>
      </header>

      <Rule />

      <section className="tk-details">
        <div className="tk-row tk-columns">
          <p className="t tk-column-title">DÉSIGNATION</p>
          <p className="t tk-column-title tk-amount">MONTANT</p>
        </div>
        <div className="tk-groups">
          {groupes.map((group, index) => (
            <div className="tk-group" key={`${group.ref}-${index}`}>
              <div className="tk-row tk-item-row">
                <p className="t tk-item">{upper(group.titre)}</p>
                <p className="t tk-item-amount tk-amount">{fcfa(group.montant)}</p>
              </div>
              {group.details.map((detail, detailIndex) => (
                <div className="tk-detail-lines" key={detailIndex}>
                  {detail.libelle && <p className="t tk-small">{upper(detail.libelle.replace(/\s+-\s+/g, ' - '))}</p>}
                  {group.type === 'prestation' && (
                    <p className="t tk-small">{fmtMoney(detail.quantite)}U X {fmtMoney(detail.prixUnitaire)}XAF</p>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>

      <Rule />

      <section className="tk-totals">
        <Row left="MONTANT TOTAL" right={fcfa(montantTotal || f.total)} />
        {remise > 0 && <Row left="REMISE EXCEPT." right={fcfa(remise)} />}
        <Row left="NET À PAYER" right={fcfa(f.total)} strong />
      </section>

      <Rule />

      <section className="tk-words">
        <p className="t tk-words-title">ARRÊTER VOTRE PRÉSENTE FACTURE À LA SOMME DE:</p>
        <p className="t tk-words-text">{upper(nombreEnLettres(f.total))} FRANCS CFA.</p>
      </section>

      <Rule />

      <footer className="tk-footer">
        <p className="t tk-thanks">MERCI DE VOTRE CONFIANCE,</p>
        <p className="t tk-footer-line">AU PLAISIR DE VOUS REVOIR BIENTÔT.</p>
        {e.site && <p className="t tk-website">{String(e.site).replace(/^https?:\/\//, '').replace(/\/$/, '')}</p>}
      </footer>
    </article>
  )
}
