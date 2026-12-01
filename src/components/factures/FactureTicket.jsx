import '../../pages/factureTicket.css'
import { useState } from 'react'
import { fmtDate, fmtMoney } from '../../lib/format.js'

const xaf = (n) => `${fmtMoney(n)} xaf`

// Deux colonnes : un texte à gauche, un texte à droite (le montant ne passe jamais à la ligne)
function Row({ left, right, leftClass, rightClass }) {
  return (
    <div className="tk-row">
      <p className={`t ${leftClass}`}>{left}</p>
      <p className={`t ${rightClass} tk-amount`}>{right}</p>
    </div>
  )
}

// Trait de séparation : pointillé simple, ou double (===)
const Rule = ({ double }) => <hr className={`tk-rule ${double ? 'tk-rule-double' : ''}`} />

// Les options d'une ligne : « Impression A4 - Couleur - Papier de luxe » devient trois puces
const options = (libelle) =>
  String(libelle || '')
    .split(/\s+-\s+/)
    .map((o) => o.trim())
    .filter(Boolean)

// Facture pour imprimante thermique 80 mm : une seule colonne étroite, noir sur blanc, sans cadres ni couleurs.
//   Ordre : GAIA · infos entreprise (gauche) + date, client et numéro (droite) · Détail · Total et encaissé · modalités de paiement · slogan et remerciement.
//   data : la réponse de GET /api/factures/:id (facture, client, groupes, paiements, entreprise)
export default function FactureTicket({ data }) {
  const { facture: f, client: c, groupes, entreprise: e } = data
  // Le rouleau n'a pas de longueur fixe : la page d'impression fait 80 mm de large et exactement la hauteur du ticket
  // (Chrome ne comprend pas « 80mm auto »). On mesure le ticket (en pixels de mise en page, sans l'agrandissement d'écran) et on le convertit en mm.
  const [heightMm, setHeightMm] = useState(200)
  const measure = (el) => {
    if (!el) return undefined
    const update = () => setHeightMm(Math.ceil((el.offsetHeight * 25.4) / 96) + 2)
    const observer = new ResizeObserver(update)
    observer.observe(el)
    update()
    return () => observer.disconnect()
  }
  // Infos de l'entreprise, les unes au-dessus des autres
  const infosEntreprise = [e.rccm && `RCCM : ${e.rccm}`, e.niu && `NIU : ${e.niu}`, e.adresse, e.telephone, e.email, e.site].filter(Boolean)
  const aDesModalites = e.paiement_banque || e.paiement_mobile || e.conditions

  return (
    <article ref={measure} className="tk-ticket">
      <style>{`@page { size: 80mm ${heightMm}mm; margin: 0 }`}</style>

      {/* Nom de l'entreprise, au centre */}
      <header className="tk-center tk-head">
        <p className="t tk-company">{e.nom}</p>
      </header>

      {/* Infos entreprise à gauche · date, nom du client et numéro de facture à droite */}
      <div className="tk-meta">
        <div className="tk-company-lines">
          {infosEntreprise.map((l) => (
            <p key={l} className="t tk-info">
              {l}
            </p>
          ))}
        </div>
        <div className="tk-client">
          <p className="t tk-date">{fmtDate(f.emission)}</p>
          <p className="t tk-name">{c.nom}</p>
          <p className="t tk-number">{f.numero}</p>
        </div>
      </div>

      <Rule />

      {/* Détail : le nom de la prestation (ou du projet) et sa référence, ses options en puces, puis « quantité x prix » et le montant */}
      <section>
        <p className="t tk-label">Détail</p>
        <div className="tk-groups">
          {groupes.map((g, i) => (
            <div key={`${g.ref}-${i}`} className="tk-group">
              <div className="tk-row">
                <p className="t tk-item">{g.titre}</p>
                <p className="t tk-ref tk-amount">{g.ref}</p>
              </div>
              {g.details.length > 0 ? (
                g.details.map((d, j) => (
                  <div key={j} className="tk-line">
                    <p className="t tk-options">
                      {options(d.libelle).map((o) => (
                        <span key={o}>· {o}</span>
                      ))}
                    </p>
                    <Row
                      left={g.type === 'prestation' ? `${fmtMoney(d.quantite)} x ${fmtMoney(d.prixUnitaire)}` : ''}
                      right={xaf(d.total)}
                      leftClass="tk-calc"
                      rightClass="tk-calc"
                    />
                  </div>
                ))
              ) : (
                <div className="tk-line">
                  <Row left="" right={xaf(g.montant)} leftClass="tk-calc" rightClass="tk-calc" />
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <Rule double />

      {/* Total et montant encaissé */}
      <section className="tk-totals">
        <Row left="Total" right={xaf(f.total)} leftClass="tk-total" rightClass="tk-total" />
        <Row left="Encaissé" right={xaf(f.encaisse)} leftClass="tk-paid" rightClass="tk-paid" />
      </section>

      <Rule double />

      {/* Modalités de paiement (si elles sont renseignées dans les paramètres) */}
      {aDesModalites && (
        <>
          <section className="tk-modalites">
            <p className="t tk-label">Modalités de paiement</p>
            <div className="tk-lines">
              {e.paiement_banque && <p className="t tk-text">Banque : {e.paiement_banque}</p>}
              {e.paiement_mobile && <p className="t tk-text">Mobile money : {e.paiement_mobile}</p>}
              {e.conditions && <p className="t tk-text">{e.conditions}</p>}
            </div>
          </section>
          <Rule />
        </>
      )}

      {/* Pour finir : le slogan et le remerciement */}
      <footer className="tk-center">
        {e.slogan && <p className="t tk-slogan">{e.slogan}</p>}
        <p className="t tk-slogan">Merci de votre confiance</p>
      </footer>
    </article>
  )
}