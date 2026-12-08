import { useState } from 'preact/hooks';
import { ctxFor, putContract, useStore } from '../store';
import { estScelle } from '../sync/coffre';
import { monthOf, today } from '../engine/dates';
import { fiscalYears, messagesFiscal, revenuCertain } from '../engine/fiscal';
import { MESSAGE_TAUX_BRUT } from '../engine/payroll';
import { euros, eurosArrondis, eurosTexte } from '../engine/money';
import { plafondHS, repasAvantageParAnnee } from '../engine/rates';
import { Banner, Gommette, Topbar } from '../ui/kit';
import { Icon } from '../ui/icons';
import { BoutonPaie, Montant } from '../ui/paie';

export function Fiscal() {
  const s = useStore();
  const cur = Number(today().slice(0, 4));
  const [year, setYear] = useState(cur);
  const upTo = year === cur ? monthOf(today()) : undefined;
  const cs = s.contracts.filter((c) => c.start <= `${year}-12-31` && (!c.end || c.end >= `${year}-01-01`));
  const fs = fiscalYears(cs.map((c) => ctxFor(c)), year, s.settings.enfantsACharge, upTo);
  const rows = cs.map((c, i) => ({ c, f: fs[i] }));
  const tot = rows.reduce((a, r) => ({ recu: a.recu + r.f.recu, abat: a.abat + r.f.abattement, imp: a.imp + r.f.imposable, hsExo: a.hsExo + r.f.hsExonere, hsImp: a.hsImp + r.f.hsImposable }), { recu: 0, abat: 0, imp: 0, hsExo: 0, hsImp: 0 });
  const partiel = rows.some((r) => r.f.partiel);
  // T-161 : messages un à un, chacun une seule fois. Comme pour T-031, l'abattement des jours calculés s'affiche ; les
  // messages disent ce qui n'est pas compté (jours sans abattement, sommes reçues), pour que l'AM complète.
  const nonGere = messagesFiscal(rows.map((r) => r.f));
  // T-161 (direction) : sommes comptées sans leur abattement (garde qui passe minuit) : le revenu imposable serait trop
  // haut. Abattement partiel affiché, revenu imposable « non calculé », sauf si l'abattement atteint déjà son plafond et
  // qu'aucune somme ne manque (T-163, revenuCertain).
  // T-162 : mois sans barèmes dans l'app, ni sommes ni jours comptés : revenu imposable « non calculé ».
  const etat = revenuCertain(fs);
  // T-162 (direction) : année avec des mois sans barèmes : aucun montant partiel, tous « non calculé ».
  const nc = etat.anneeNonCalculee;
  const val = (v: () => preact.ComponentChild) => (nc ? 'non calculé' : v());
  const moisHisto = rows.reduce((a, r) => a + r.f.moisHistorique, 0);
  // Arrondis à l'euro d'abord, soustraction ensuite : la ligne affichée tombe juste.
  const e = (c: number) => Math.round(c / 100) * 100;
  const imposableAffiche = Math.max(0, e(tot.recu) - e(tot.abat));
  const reste = (r: { recu: number; abattement: number }) => e(r.recu) - e(r.abattement);
  const negatif = rows.some((r) => reste(r.f) < 0);
  // T-103 (D1) : sans brut connu (taux horaire brut du contrat) ou avec des mois sans bulletin, le revenu n'est pas donné.
  const brutInconnu = rows.some((r) => r.f.brutInconnu);
  // T-121 : la case « handicap ou maladie » reste sur le téléphone où elle a été cochée. Sur un autre appareil (ou après une
  // ancienne version qui l'a perdue), elle est inconnue : l'app la demande au lieu de supposer « non ».
  const caseInconnue = cs.filter((c) => typeof c.majoreFiscal !== 'boolean');
  const aDemander = brutInconnu || partiel || caseInconnue.length > 0 || etat.totalNonCalcule;
  return (
    <>
      <Topbar title="Impôts" back="#/plus" screen="fiscal" />
      <main>
        <div class="month-nav">
          <button class="icon-btn" aria-label="Année précédente" onClick={() => setYear(year - 1)}><Icon name="left" /></button>
          <h2 aria-live="polite">Revenus {year}</h2>
          <button class="icon-btn" aria-label="Année suivante" disabled={year >= cur} onClick={() => setYear(year + 1)}><Icon name="right" /></button>
        </div>
        {caseInconnue.map((c) => (
          <section class="card stack-sm" aria-label={`Abattement majoré, ${c.child}`}>
            <p><b>{c.child}</b> est-il en situation de handicap ou de maladie (abattement majoré de 4 SMIC horaires par jour au lieu de 3) ?</p>
            {estScelle(c) ? (
              // T-121 (relecture de l'option b, M4) : la réponse est chiffrée dans le compte ; sans la clé, ne pas la redemander.
              <>
                <p class="hint">La réponse est gardée chiffrée dans ton compte. Entre ta clé de secours pour la retrouver sur ce téléphone.</p>
                <a class="btn btn-outline" href="#/compte">Entrer ma clé</a>
              </>
            ) : (
              <>
                <p class="hint">La réponse n’est pas connue sur cet appareil (par exemple après une ancienne version de l’app). Elle part chiffrée dans ton compte.</p>
                <div class="row">
                  <button class="btn btn-secondary" onClick={() => void putContract({ ...c, majoreFiscal: true })}>Oui</button>
                  <button class="btn btn-secondary" onClick={() => void putContract({ ...c, majoreFiscal: false })}>Non</button>
                </div>
              </>
            )}
          </section>
        ))}
        <section class="card stack" aria-labelledby="imp">
          <span class="muted" id="imp">Revenu imposable{year === cur ? ' à ce jour' : ''}</span>
          <BoutonPaie ecran="fiscal" />
          <span class="total">{aDemander ? 'non calculé' : <Montant v={eurosArrondis(imposableAffiche)} />}</span>
          {etat.sommesSansAbattement && <p class="hint">Revenu imposable non calculé : des jours ont leurs sommes comptées sans leur abattement (voir plus bas).</p>}
          <dl class="kv">
            <dt>Sommes reçues (salaires, entretien, repas, kilomètres)</dt><dd>{val(() => <Montant v={eurosArrondis(tot.recu)} />)}</dd>
            <dt>Abattement spécifique</dt><dd>{caseInconnue.length || nc ? 'non calculé' : <>−<Montant v={eurosArrondis(tot.abat)} /></>}</dd>
          </dl>
          {tot.hsExo > 0 && <p class="hint">Heures complémentaires et majorées exonérées d’impôt : {val(() => <Montant v={eurosArrondis(tot.hsExo)} />)}, à part, sur la ligne des heures supplémentaires exonérées (case 1GH). Elles ne sont pas imposées mais comptent dans le revenu fiscal de référence.{tot.hsImp > 0 && !nc ? <> Le plafond de {eurosArrondis(plafondHS(year))} est dépassé : <Montant v={eurosArrondis(tot.hsImp)} /> restent imposables.</> : ''}</p>}
          {!nc && <p class="hint">Montants arrondis à l’euro, comme sur la déclaration.</p>}
          {!nc && <p class="hint">Avec le régime spécial des assistantes maternelles, tu déclares ce montant au lieu du salaire pré-rempli. Compare avec le pré-rempli : le plus favorable est à retenir.</p>}
        </section>
        {partiel && <Banner tone="info">Des mois manquent dans l’historique : ajoute leurs bulletins. Le revenu imposable n’est pas calculé sans eux.</Banner>}
        {brutInconnu && <Banner tone="warn">{MESSAGE_TAUX_BRUT} Le salaire net imposable compte la CSG non déductible et la CRDS, calculées sur le brut.</Banner>}
        {nonGere.map((t) => <Banner tone="warn">{t}</Banner>)}
        {moisHisto > 0 && <Banner tone="info">{moisHisto} mois viennent de bulletins saisis : l’app n’y connaît ni les heures complémentaires et majorées, ni les kilomètres. Le revenu imposable est donc un peu trop haut, et le montant exonéré trop bas : pour la case 1GH, garde celui que Pajemploi a pré-rempli.</Banner>}
        {rows.map(({ c, f }, i) => (
          <section class="card stack" aria-label={`Impôts, ${c.child}`}>
            <div class="row"><Gommette name={c.child} color={c.color} size="sm" /><h2>{c.child}</h2></div>
            <dl class="kv">
              <dt>Salaire net imposable</dt><dd>{f.brutInconnu || nc ? 'non calculé' : <Montant v={eurosArrondis(f.netImposable)} />}</dd>
              {f.hsValeur > 0 && (<><dt>Heures complémentaires et majorées exonérées (déjà retirées)</dt><dd>{val(() => <Montant v={eurosArrondis(f.hsExonere)} />)}</dd></>)}
              <dt>Entretien et repas</dt><dd>{val(() => <Montant v={eurosArrondis(f.entretienRepas)} />)}</dd>
              {f.km > 0 && (<><dt>Indemnités kilométriques</dt><dd>{val(() => <Montant v={eurosArrondis(f.km)} />)}</dd></>)}
              {f.repasParents > 0 && (<><dt>Repas fournis par les parents (avantage en nature)</dt><dd>{val(() => <Montant v={eurosArrondis(f.repasParents)} />)}</dd></>)}
              <dt>Jours d’accueil</dt><dd>{nc ? 'non calculé' : `${f.jours}${f.joursCourts ? ` (dont ${f.joursCourts} de moins de 8\u00a0h)` : ''}`}</dd>
              {typeof c.majoreFiscal !== 'boolean' ? (<><dt>Abattement</dt><dd>non calculé</dd></>) : (<>
              <dt>Abattement ({f.facteur} × SMIC{!nc && f.smics.length ? ` ${f.smics.map(euros).join(' puis ')}` : ' horaire'} par jour{f.abattementPartielSurSommes ? ', jours calculés seulement' : ''})</dt><dd>{etat.abattementNonCalcule[i] ? 'non calculé' : val(() => <Montant v={`−${eurosArrondis(f.abattement)}`} />)}</dd>
              <dt>Reste après abattement</dt><dd>{etat.resteNonCalcule[i] ? 'non calculé' : <Montant v={reste(f) < 0 ? `−${eurosArrondis(-reste(f))}` : eurosArrondis(reste(f))} />}</dd>
              </>)}
            </dl>
            {!etat.resteNonCalcule[i] && (f.abattement < f.abattementBrut || (negatif && reste(f) < 0)) && <p class="hint">L’abattement est plafonné au total des sommes reçues pour tous les enfants, pas enfant par enfant : le reste d’un enfant peut être négatif, seul le total compte.</p>}
          </section>
        ))}
        <details class="more">
          <summary>Comment c’est calculé</summary>
          <div class="more-body">
            <p>Article 80 sexies du code général des impôts : pour chaque enfant et chaque jour d’accueil, l’abattement vaut 3 fois le SMIC horaire (4 fois pour un enfant en situation de handicap ou de maladie), au prorata si la journée dure moins de 8 heures. Le SMIC retenu est celui en vigueur le jour de la garde. Pour une garde de 24 heures de suite, un SMIC horaire de plus ; pour une garde qui passe minuit, l’app ne calcule pas l’abattement de ces jours (leurs sommes reçues sont comptées).</p>
            <p>Quand les parents fournissent les repas, chaque jour d’accueil ajoute la valeur d’un repas aux sommes reçues ({repasAvantageParAnnee().map((x) => `${eurosTexte(x.montant)} en ${x.annee}`).join(', ')} selon l’Urssaf ; pour les autres années, l’app ne connaît pas la valeur et te le dit) : c’est un avantage en nature imposable, selon impots.gouv.</p>
            <p>Le salaire net imposable : net versé + CSG non déductible et CRDS (2,9 % de 98,25 % du brut).</p>
            <p>Les heures complémentaires (au-delà du contrat, jusqu’à 45 h dans la semaine) et les heures majorées (au-delà de 45 h, prévues au contrat ou en plus) sont exonérées d’impôt jusqu’à {eurosArrondis(plafondHS(year))} par an, tous employeurs réunis (article 81 quater du code général des impôts). Elles sont retirées du salaire imposable avec la réduction de cotisations qui les accompagne (11,31 % de leur brut, article L241-17 du code de la sécurité sociale ; à comparer avec ton bulletin). Les mois repris d’un bulletin n’ont pas ce détail : leurs heures restent comptées comme imposables.</p>
            <p>Les indemnités kilométriques versées par les parents font partie des sommes reçues, comme l’entretien et les repas (bulletin officiel des impôts, BOI-RSA-CHAMP-10-20-10 § 440 et 460).</p>
          </div>
        </details>
      </main>
    </>
  );
}
