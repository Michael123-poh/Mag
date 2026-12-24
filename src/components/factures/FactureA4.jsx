import '../../pages/factureDocument.css'
import gaiaLogo from '../../assets/Gaia_logo_principal@3x.png'
import { fmtDate, fmtDateLong, fmtMoney } from '../../lib/format.js'
import { nombreEnLettres } from '../../lib/nombreEnLettres.js'

const STATUT = {
  payee: { label: 'Payée', tone: 'fd-pill-ok' },
  partielle: { label: 'Partiellement payée', tone: 'fd-pill-part' },
  impayee: { label: 'Impayée', tone: 'fd-pill-due' },
}

const xaf = (n) => `${fmtMoney(n)} xaf`
const sansPrefixeService = (value) => String(value ?? '').replace(/^(?:Autres?|Conception graphique)\s*-\s*/i, '').trim()
const estForfait = (detail) => Number(detail.quantite) === 1 && /^(?:Autres?|Conception graphique)\s*-\s*/i.test(String(detail.libelle ?? ''))

function titreGroupe(group) {
  const titre = String(group.titre ?? '').trim()
  if (group.type !== 'prestation') return titre
  if (/^Autres?$/i.test(titre)) {
    return sansPrefixeService(group.details?.[0]?.libelle) || titre
  }
  return sansPrefixeService(titre) || titre
}

// Titre numéroté d'une section du document
function Section({ numero, titre, children }) {
  return (
    <section className="fd-section">
      <h2 className="t fd-section-title">
        <span className="fd-section-num">{numero}</span> {titre}
      </h2>
      {children}
    </section>
  )
}

// Une information : petit titre au-dessus, valeur dessous (rien n'est affiché si la valeur est vide)
function Info({ label, children }) {
  if (!children) return null
  return (
    <div className="fd-info">
      <dt className="t fd-label">{label}</dt>
      <dd className="t fd-value">{children}</dd>
    </div>
  )
}

// Facture sur feuille A4 : identité, client, détail, récapitulatif et signatures.
//   data : la réponse de GET /api/factures/:id (facture, client, groupes, paiements, entreprise)
export default function FactureA4({ data, proforma = false }) {
  const { facture: f, client: c, groupes, entreprise: e } = data
  const statut = STATUT[f.statut]
  const encaisse = Number(f.encaisse ?? 0)
  const reste = Math.max(0, Number(f.reste ?? Number(f.total) - encaisse))
  const niu = String(e.niu ?? '').replace(/^(?:NIU|NUI)\.?\s*/i, '')
  const nuiClient = String(c.niu ?? '').replace(/^(?:NIU|NUI)\.?\s*/i, '').trim()
  const rccm = String(e.rccm ?? '').replace(/^RCCM\.?\s*/i, '')
  const identiteEntreprise = [niu && `NIU : ${niu}`, rccm && `RCCM : ${rccm}`].filter(Boolean).join('   ·   ')
  const adresseClient = [c.adresse, c.ville].filter(Boolean).join(', ')

  return (
  <article className="fd-sheet">
    {/* ---- En-tête : l'entreprise à gauche, la facture à droite ---- */}
    <header className="fd-head">
    <div>
        <img className="fd-company-logo" src={gaiaLogo} alt="GAIA" />
        {e.slogan && <p className="t fd-slogan">{e.slogan}</p>}
        <div className="fd-company-lines">
          {[e.adresse, '674410693', 'hello@gaiaimagine.com', e.site].filter(Boolean).map((l) => (
            <p key={l} className="t fd-small">
              {l}
            </p>
          ))}
          {identiteEntreprise && <p className="t fd-small">{identiteEntreprise}</p>}
        </div>
      </div>
      <div className="fd-head-right">
        <p className="t fd-doc-title">{proforma ? 'PROFORMA' : 'FACTURE'}</p>
        <p className="t fd-number">{f.numero}</p>
        {!proforma && <span className={`t fd-pill ${statut.tone}`}>{statut.label}</span>}
      </div>
    </header>

    {/* ---- Références de la facture ---- */}
    <dl className="fd-meta">
      <Info label="Date d'émission">{fmtDateLong(f.emission)}</Info>
      <Info label="Période de paiement">{f.periodeDebut ? `${fmtDate(f.periodeDebut)} → ${fmtDate(f.echeance)}` : null}</Info>
      <Info label="Date limite de paiement">{fmtDateLong(f.echeance)}</Info>
      <Info label="Établie par">{f.emisePar}</Info>
    </dl>

    {/* ---- 1. Client ---- */}
    <Section numero="1" titre="Facturé à">
      <div className="fd-client">
        <p className="t fd-client-name">{c.nom}</p>
        <dl className="fd-client-info">
          <Info label="Téléphone">{c.telephone}</Info>
          <Info label="Adresse">{adresseClient}</Info>
          <Info label="E-mail">{c.email}</Info>
          <Info label="NUI">{nuiClient}</Info>
        </dl>
      </div>
    </Section>

    {/* ---- 2. Détail : chaque prestation ou projet, avec ses lignes ---- */}
    <Section numero="2" titre={proforma ? 'Détail de la proforma' : 'Détail de la facture'}>
      {groupes.map((g, i) => (
        <div key={`${g.ref}-${i}`} className={`fd-group${i === 0 ? ' fd-group-no-border' : ''}`}>
          <div className="fd-group-head">
            <div className="min-w-0">
              <p className="t fd-group-title">
                <span className="fd-group-num">2.{i + 1}</span> {titreGroupe(g)}
              </p>
              <p className="t fd-small">
                {g.type === 'prestation' ? 'Prestation' : 'Projet'} {g.ref}
                {g.sousTitre ? ` · ${g.sousTitre}` : ''}
              </p>
            </div>
            <p className="t fd-group-total">{xaf(g.montant)}</p>
          </div>

          {g.details.length > 0 ? (
            <table className="fd-table">
              <thead>
                <tr>
                  <th className="t fd-th">Désignation</th>
                  {g.type === 'prestation' && <th className="t fd-th fd-num">Qté</th>}
                  {g.type === 'prestation' && <th className="t fd-th fd-num">Prix unitaire</th>}
                  <th className="t fd-th fd-num">Montant</th>
                </tr>
              </thead>
              <tbody>
                {g.details.map((d, j) => (
                  <tr key={j}>
                    <td className="t fd-td">
                      <span className="fd-line-num">2.{i + 1}.{j + 1}</span> {g.type === 'prestation' ? sansPrefixeService(d.libelle) : d.libelle}
                    </td>
                    {g.type === 'prestation' && <td className="t fd-td fd-num">{estForfait(d) ? '—' : fmtMoney(d.quantite)}</td>}
                    {g.type === 'prestation' && <td className="t fd-td fd-num">{estForfait(d) ? '—' : fmtMoney(d.prixUnitaire)}</td>}
                    <td className="t fd-td fd-num">{fmtMoney(d.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="t fd-small fd-nodetail">Détail ligne par ligne non enregistré : montant global de l'élément.</p>
          )}
        </div>
      ))}
    </Section>

    {/* ---- 3. Récapitulatif ---- */}
    <Section numero="3" titre="Récapitulatif">
      <table className="fd-totals">
        <tbody>
          <tr>
            <td className="t fd-total-label">MONTANT TOTAL</td>
            <td className="t fd-total-value">{xaf(f.total)}</td>
          </tr>
          <tr>
            <td className="t fd-total-label">{proforma ? 'À PAYER' : 'PAYÉ'}</td>
            <td className="t fd-total-value">{xaf(proforma ? reste : encaisse)}</td>
          </tr>
          <tr className={reste > 0 ? 'fd-total-due' : 'fd-total-done'}>
            <td className="t fd-total-label">RESTE À PAYER</td>
            <td className="t fd-total-value">{xaf(reste)}</td>
          </tr>
        </tbody>
      </table>
      <p className="t fd-words">
        ARRÊTER VOTRE PRÉSENTE FACTURE À LA SOMME DE: <strong>{nombreEnLettres(f.total)} francs CFA</strong>.
      </p>
    </Section>

    {/* ---- Signatures et pied de page ---- */}
    <div className="fd-sign">
      <div>
        <p className="t fd-label">Le client</p>
        <div className="fd-sign-space" />
      </div>
      <div>
        <p className="t fd-label">Pour {e.nom}</p>
        <div className="fd-sign-space" />
      </div>
    </div>
  </article>
  )
}
