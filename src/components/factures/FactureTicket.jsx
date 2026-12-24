import '../../pages/factureTicket.css'
import { useState } from 'react'
import gaiaLogo from '../../assets/Gaia_logo_principal@3x.png'
import { fmtMoney } from '../../lib/format.js'
import { nombreEnLettres } from '../../lib/nombreEnLettres.js'

const upper = (value) => String(value ?? '').toLocaleUpperCase('fr')
const estForfait = (detail) => Number(detail.quantite) === 1 && /^(?:Autres?|Conception graphique)\s*-\s*/i.test(String(detail.libelle ?? ''))

function Money({ value }) {
  return <>{new Intl.NumberFormat('en-US').format(Math.round(Number(value) || 0))}<span className="tk-currency">FCFA</span></>
}

function Row({ left, right, strong = false }) {
  return (
    <div className={`tk-row${strong ? ' tk-row-strong' : ''}`}>
      <p className={`t ${strong ? 'tk-net-label' : 'tk-total-label'}`}>{left}</p>
      <p className={`t tk-amount ${strong ? 'tk-net-value' : 'tk-total-value'}`}><Money value={right} /></p>
    </div>
  )
}

const Rule = () => <hr className="tk-rule" />

function operationsOf(group) {
  const lignes = (group.details || []).map((detail) => {
    const libelle = String(detail.libelle || '')
    const estAutre = /^Autres?\s*-\s*/i.test(libelle)
    const designation = libelle.replace(/^Autres?\s*-\s*/i, '').trim()
    const parts = (estAutre ? designation : libelle).split(/\s+-\s+/).map((part) => part.trim()).filter(Boolean)
    const premier = parts.shift() || group.titre
    const estDimension = /^\d+(?:[.,]\d+)?\s*(?:mm|cm)?\s*[*x×]\s*\d+/i.test(premier)
    return {
      detail,
      base: estAutre ? premier : estDimension ? group.titre : premier,
      caracteristiques: estDimension ? [premier, ...parts] : parts,
    }
  })
  const variantesParBase = new Map()
  const varianteRegex = /couleur|monochrome|mono(?:chrome)?|noir\s*(?:et|&)\s*blanc|\bN\/B\b|quadri/i
  for (const ligne of lignes) {
    const baseKey = upper(ligne.base).trim()
    const variante = ligne.caracteristiques.find((part) => varianteRegex.test(part))
    const variantes = variantesParBase.get(baseKey) || new Set()
    if (variante) variantes.add(variante.toLocaleUpperCase('fr'))
    variantesParBase.set(baseKey, variantes)
  }

  const operations = new Map()
  for (const ligne of lignes) {
    const baseKey = upper(ligne.base).trim()
    const variante = ligne.caracteristiques.find((part) => varianteRegex.test(part))
    const variantesDistinctes = variantesParBase.get(baseKey)?.size > 1
    const titre = variantesDistinctes && variante ? `${ligne.base} · ${variante}` : ligne.base
    const key = variantesDistinctes ? `${baseKey}:${upper(variante || '').trim()}` : baseKey
    const operation = operations.get(key) || { titre, details: [] }
    const caracteristiques = variantesDistinctes
      ? ligne.caracteristiques.filter((part) => part !== variante)
      : ligne.caracteristiques
    operation.details.push({ ...ligne.detail, caracteristiques: caracteristiques.join(' · ') })
    operations.set(key, operation)
  }
  return [...operations.values()]
}

function groupOperations(groups) {
  const byOperation = new Map()
  for (const group of groups) {
    const key = `${group.type}:${upper(group.titre).trim()}`
    const current = byOperation.get(key)
    if (current) {
      current.montant += Number(group.montant || 0)
      current.details.push(...(group.details || []))
    } else {
      byOperation.set(key, { ...group, montant: Number(group.montant || 0), details: [...(group.details || [])] })
    }
  }
  return [...byOperation.values()]
}

export default function FactureTicket({ data, proforma = false }) {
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
  const operations = groupOperations(groupes)
  const remise = Math.max(0, montantTotal - Number(f.total || 0))
  const encaisse = Number(f.encaisse ?? 0)
  const reste = Math.max(0, Number(f.total || 0) - encaisse)
  const niuEntreprise = String(e.niu || '').replace(/^(?:NIU|NUI)\.?\s*/i, '')
  const infosEntreprise = [
    { value: niuEntreprise && `NIU. ${niuEntreprise}` },
    { value: e.adresse || 'Rue Castelnau, Akwa' },
    { value: e.ville || (!/douala/i.test(e.adresse || '') ? 'Douala-Cameroun' : '') },
    { value: '674410693' },
    { value: 'hello@gaiaimagine.com', email: true },
  ].filter((line) => line.value)
  const niuClient = String(c.niu || '').replace(/^(?:NIU|NUI)\.?\s*/i, '')
  const infosClient = [niuClient && `NIU.${niuClient}`, c.telephone, c.adresse, 'DOUALA-CAMEROUN'].filter(Boolean)

  return (
    <article ref={measure} className="tk-ticket">
      <style>{`@page { size: 80mm ${heightMm}mm; margin: 0 }`}</style>

      <header className="tk-header">
        <div className="tk-issuer">
          <div className="tk-logo"><img src={gaiaLogo} alt="GAIA" /></div>
          <div className="tk-issuer-lines">
            {infosEntreprise.map((line, index) => <p className={`t tk-small tk-issuer-info${line.email ? ' tk-email' : ''}`} key={`${line.value}-${index}`}>{line.email ? line.value : upper(line.value)}</p>)}
          </div>
        </div>

        <div className="tk-recipient">
          <h1 className="t tk-title">{proforma ? 'PROFORMA' : 'FACTURE'}</h1>
          <div className="tk-invoice-meta">
            <p className="t tk-invoice-number">{f.numero}</p>
            <p className="t tk-small tk-agent">AGENT : {upper(f.emisePar || '—')}</p>
          </div>
          <div className="tk-client-block">
            <p className="t tk-small">ADRESSÉ À</p>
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
          {operations.map((group, index) => (
            <div className="tk-group" key={`${group.ref}-${index}`}>
              {group.type === 'prestation' ? (
                operationsOf(group).map((operation, operationIndex) => {
                  const sousOperations = operation.details.length > 1
                  const montantOperation = operation.details.reduce((sum, detail) => sum + Number(detail.total ?? Number(detail.quantite || 0) * Number(detail.prixUnitaire || 0)), 0)
                  return (
                    <div className="tk-operation" key={`${operation.titre}-${operationIndex}`}>
                      <div className="tk-row tk-item-row">
                        <p className="t tk-item">{upper(operation.titre)}</p>
                        {!sousOperations && <p className="t tk-item-amount tk-amount"><Money value={montantOperation} /></p>}
                      </div>
                      {operation.details.map((detail, detailIndex) => (
                        <div className="tk-operation-line" key={detailIndex}>
                          {sousOperations && (
                            <div className="tk-row tk-operation-heading">
                              <p className="t tk-small">{upper(detail.caracteristiques || detail.libelle || operation.titre)}</p>
                              <p className="t tk-small tk-amount"><Money value={detail.total ?? Number(detail.quantite || 0) * Number(detail.prixUnitaire || 0)} /></p>
                            </div>
                          )}
                          {!sousOperations && detail.caracteristiques && <p className="t tk-small tk-operation-specs">{upper(detail.caracteristiques)}</p>}
                          {!estForfait(detail) && (
                            <p className="t tk-small tk-operation-calculation">{fmtMoney(detail.quantite)}U X {fmtMoney(detail.prixUnitaire)}XAF</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )
                })
              ) : (
                <>
                  <div className="tk-row tk-item-row">
                    <p className="t tk-item">{upper(group.titre)}</p>
                    <p className="t tk-item-amount tk-amount"><Money value={group.montant} /></p>
                  </div>
                  {group.details.map((detail, detailIndex) => (
                  <div className="tk-detail-lines" key={detailIndex}>
                    {detail.libelle && <p className="t tk-small">{upper(detail.libelle.replace(/\s+-\s+/g, ' - '))}</p>}
                  </div>
                  ))}
                </>
              )}
            </div>
          ))}
        </div>
      </section>

      <Rule />

      <section className="tk-totals">
        <Row left="MONTANT TOTAL" right={montantTotal || f.total} />
        {remise > 0 && <Row left="REMISE EXCEPT." right={remise} />}
        <Row left={proforma ? 'À PAYER' : 'PAYÉ'} right={proforma ? reste : encaisse} strong />
        <Row left="RESTE À PAYER" right={reste} strong />
      </section>

      <hr className="tk-rule tk-rule-words" />

      <section className="tk-words">
        <p className="t tk-words-title">ARRÊTER VOTRE PRÉSENTE FACTURE À LA SOMME DE:</p>
        <p className="t tk-words-text">{upper(nombreEnLettres(f.total))} FRANCS CFA.</p>
      </section>

      <hr className="tk-rule tk-rule-words" />

      <footer className="tk-footer">
        <p className="t tk-thanks">MERCI DE VOTRE CONFIANCE,</p>
        <p className="t tk-footer-line">AU PLAISIR DE VOUS REVOIR BIENTÔT.</p>
        {e.site && <p className="t tk-website">{String(e.site).replace(/^https?:\/\//, '').replace(/\/$/, '')}</p>}
      </footer>
    </article>
  )
}
