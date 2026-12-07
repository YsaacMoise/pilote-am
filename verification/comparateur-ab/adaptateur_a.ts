// Adaptateur du moteur A (moteur en production, TypeScript) pour le comparateur T-008.
// Il ne modifie aucun fichier du moteur A : il importe ses fonctions publiques et les appelle.
// Entrée : chemin d'un fichier JSON (liste de situations). Sortie : JSON sur la sortie standard.
// Montants en centimes entiers. Le taux de la situation est donné au moteur A tel quel (champ rateNet).
import { readFileSync } from 'node:fs';
import type { AmLeave, Contract, DayRec, Planning } from '__A_RACINE__/src/engine/model';
import { TERM_KEYS } from '__A_RACINE__/src/engine/model';

// T-042c : le moteur A a-t-il l'entrée « montant horaire d'entretien » (T-044, M10, commit 7cf046d) ? Lu à l'exécution
// dans la liste des clés du contrat, pour rester compatible avec A = 19f985f, qui ne l'a pas (refus visible).
const A_ENTRETIEN_HORAIRE = (TERM_KEYS as string[]).includes('entretienHeure');
// T-042c : le moteur A a-t-il le paramètre d'inexécution du préavis (T-045, M11) ? Lu dans le texte de la fonction,
// faute d'autre marque à l'exécution (le type `Inexecution` n'existe pas à l'exécution).
const A_INEXECUTION = finDeContrat.toString().includes('dernierJourTravaille');
/** Montant « n » ou « a/b » (centimes), tel que la situation le donne. */
const montant = (v: unknown): number => {
  const t = String(v);
  const [a, b] = t.split('/');
  return b === undefined ? Number(a) : Number(a) / Number(b);
};
import { dayInfo, makeCtx, mensuelMinutes, monthBase, regularisation, salaireMensualise, type Ctx } from '__A_RACINE__/src/engine/payroll';
import { acquisition, cpForMonth, decompteConge, indemnite, maintien } from '__A_RACINE__/src/engine/conges';
import { finDeContrat, type Motif } from '__A_RACINE__/src/engine/fin';
// T-076 : fin de CDD et seconde lecture du salaire d'un CDD (P1, P2). Lues par espace de noms : une version de A qui ne les a
// pas donne `undefined` (refus visible), sans casser la construction.
import * as FinA from '__A_RACINE__/src/engine/fin';
import * as PayrollA from '__A_RACINE__/src/engine/payroll';
const A_CDD = typeof (FinA as Record<string, unknown>).finDeCdd === 'function';
const ctxLectureCdd2 = (PayrollA as Record<string, unknown>).ctxLectureCdd2 as ((ctx: Ctx) => Ctx | undefined) | undefined;
import { entretienPlancher, netToBrut, ratesAt } from '__A_RACINE__/src/engine/rates';
// T-077 : fonctions régionales (absentes des versions de A d'avant T-077 : lues à l'exécution, sans import statique).
import * as RATES_A from '__A_RACINE__/src/engine/rates';
import * as REGIONS_A from '__A_RACINE__/src/engine/regions';
// T-115 (R3) : brut horaire calculé depuis le net (F2).
import * as BRUT_A from '__A_RACINE__/src/engine/brut';
// T-119 : congés de départ.
import * as CONGES_A from '__A_RACINE__/src/engine/conges';
import { lastDay, monthOf } from '__A_RACINE__/src/engine/dates';
// T-027 : fonctions publiques du moteur A pour les kilomètres et les événements familiaux (signatures seulement).
import { controleKm } from '__A_RACINE__/src/engine/km';
import { dureeEvenement } from '__A_RACINE__/src/engine/evenements';
import { normaliserAbsences } from '__A_RACINE__/src/engine/absences';
// T-159 : abattement fiscal spécifique des assistants maternels (CGI art. 80 sexies).
import { fiscalYear } from '__A_RACINE__/src/engine/fiscal';

type Sortie = { statut: 'ok' | 'absent' | 'refus'; valeur?: unknown; note?: string; non_comparable?: boolean; lectures?: unknown[] };
type Sorties = Record<string, Sortie>;

/** Planning de la situation ({"1": [["08:00", "17:00"]]}) au format du moteur A */
function lirePlanning(x: any): Planning {
  const planning: Planning = {};
  for (const [j, plages] of Object.entries(x ?? {})) {
    planning[Number(j)] = (plages as string[][]).map(([start, end]) => ({ start, end }));
  }
  return planning;
}

/**
 * T-076 : planning variable (regles/t076-decisions-direction.md, section 1, « Sorties du comparateur ») : `planning_variable`,
 * `cycle` (liste de plannings) et `cycle_ancre`, ou `plannings_semaines` ({lundi: planning}), et `heures_mensualisees`.
 */
function planningVariable(k: any): Partial<Contract> {
  if (!k.planning_variable) return {};
  return {
    planningVariable: true,
    ...(Array.isArray(k.cycle) ? { pvForme: 'cycle' as const, cycle: k.cycle.map(lirePlanning), cycleAncre: k.cycle_ancre ?? undefined } : {}),
    ...(k.plannings_semaines && !Array.isArray(k.cycle) ? { pvForme: 'remis' as const, planningsSemaines: Object.fromEntries(Object.entries(k.plannings_semaines).map(([l, p]) => [l, lirePlanning(p)])) } : {}),
    ...(k.heures_mensualisees != null ? { heuresMensualisees: Number(k.heures_mensualisees) } : {}),
  };
}

function contrat(k: any): Contract {
  const planning = lirePlanning(k.planning);
  return {
    id: 'c1', child: 'Enfant', family: 'Famille', color: 0, start: k.debut, end: k.fin ?? undefined,
    yearType: k.type_annee, weeks: k.semaines, weeksOff: k.semaines_sans_accueil ?? [], planning,
    // T-033 (M6) : taux des heures complémentaires du contrat (T-030, HC-03 à HC-06) ; réponses aux 3 questions T-031
    // (situations de la grille et des cas officiels : métropole, semaine type fixe, accueil régulier).
    rateNet: k.taux, majoration: k.majoration_hm ?? 10, majorationCompl: k.majoration_hc, entretienJour: k.entretien_jour ?? 0,
    // T-034 (M7) : réponse à la question « CDI ou CDD ? » ajoutée par T-033 (cbbbd66). T-076 : CDD lu dans la situation
    // (`cdd`, `cdd_terme`, `cdd_motif` ; decisions-direction, section 2) ; absent : CDI, comme avant.
    // T-077 : région du contrat (champ « region » des situations ; absent = métropole).
    alsaceMoselle: k.region === 'alsace_moselle', ...(k.region === 'mayotte' ? { mayotte: true } : {}),
    planningVariable: false, accueilOccasionnel: false, cdd: k.cdd === true,
    ...(k.cdd === true ? { cddTerme: k.cdd_terme ?? undefined, cddMotif: k.cdd_motif ?? undefined, cddTermeImprecis: k.cdd_terme_imprecis === true ? true : undefined } : {}),
    // T-161 : repas fournis par les parents (champ « repas_parents » de la situation ; absent : non).
    ...(k.repas_parents === true ? { repasParents: true } : {}),
    repasPrix: k.repas_prix ?? 0, repasParJour: k.repas_par_jour ?? 0, kmTaux: k.km_taux ?? 0, kmCv: k.km_cv ?? undefined,
    // T-159 : régime majoré de l'abattement (facteur 4), champ « abattement_majore » de la situation ; absent : non.
    cpMode: k.cp_mode ?? 'juin', majoreFiscal: k.abattement_majore === true, trackedFrom: k.suivi_depuis ?? k.debut,
    balances: {
      cpRestants: k.soldes?.cp_restants ?? 0, cpEnCours: k.soldes?.cp_en_cours ?? 0,
      maladieDeduits: k.balances?.maladieDeduits ?? k.soldes?.maladie_deduits ?? 0,
      // T-103 (C5) : origine des jours déjà retenus (nom repris par B, rapports/T-103-moteur-b.md).
      ...(k.balances?.maladieDeduitsLongue !== undefined ? { maladieDeduitsLongue: k.balances.maladieDeduitsLongue } : {}),
    },
    // T-103 (C8) : jour de repos hebdomadaire du contrat.
    ...(k.reposHebdo != null ? { reposHebdo: k.reposHebdo } : {}),
    history: k.historique ?? [], createdAt: 0,
    // T-042c : montant horaire transmis tel quel quand A sait le lire ; sinon rien (refus visible dans « mois »).
    ...(k.entretien_horaire != null && A_ENTRETIEN_HORAIRE ? { entretienHeure: montant(k.entretien_horaire) } : {}),
    // T-042f (M11, T-045b) : réponse enregistrée sur le préavis (Contract.rupture), seulement si la situation la donne.
    // T-072 (T-052) : avenants de la situation (changement d'année incomplète vers complète), transmis tels quels.
    ...(k.avenants ? { avenants: k.avenants.map((a: any, i: number) => ({ id: `av${i}`, from: a.du, changes: {
      ...(a.type_annee ? { yearType: a.type_annee } : {}), ...(a.semaines ? { weeks: a.semaines } : {}),
      ...(a.semaines_sans_accueil ? { weeksOff: a.semaines_sans_accueil } : {}) } })) } : {}),
    ...(k.rupture ? { rupture: { motif: k.rupture.motif, notif: k.rupture.notif, presentation: k.rupture.presentation,
      preavis: k.rupture.preavis, dernierJourTravaille: k.rupture.dernier_jour_travaille,
      // verif-1 (T-107) : réponses nouvelles (noms donnés par rapports/T-107-moteur-b.md).
      ...(k.rupture.sinistre != null ? { sinistre: k.rupture.sinistre } : {}),
      ...(k.rupture.cumul_cp_preavis != null ? { cumulCpPreavis: k.rupture.cumul_cp_preavis } : {}), } } : {}),
    ...planningVariable(k),
  } as Contract;
}

function contexte(s: any): Ctx {
  const c = contrat(s.contrat);
  const recs: DayRec[] = (s.evenements?.jours ?? []).map((j: any) => ({
    key: `c1|${j.date}`, cid: 'c1', date: j.date,
    pres: j.pres ? j.pres.map(([a, d]: string[]) => ({ a, d })) : undefined,
    abs: j.abs, extra: j.extra, ferieTravaille: j.ferie_travaille, repas: j.repas, km: j.km,
    kmPartage: j.km_partage === undefined ? undefined : j.km_partage, kmEnfants: j.km_enfants ?? undefined,
    // T-103 (C3) : dates du certificat médical.
    ...(j.certifDu ? { certifDu: j.certifDu } : {}), ...(j.certifAu ? { certifAu: j.certifAu } : {}),
  }));
  // Décision du DG du 21/11/2026 (« sans la raison ») : l'app enregistre la durée de l'événement, pas sa nature ; la
  // situation donne la nature, ramenée ici à la forme enregistrée (absences.ts).
  // Lien « suite de » posé comme au chargement de l'app (même nature, 15 jours au plus), puis nature retirée.
  const leaves: AmLeave[] = normaliserAbsences((s.evenements?.absences_am ?? []).map((l: any, i: number) => ({
    id: `l${i}`, type: l.type, from: l.du, to: l.au, ...(l.nature ? { nature: l.nature } : {}),
    // T-103 (C9, R3) : indemnités journalières saisies.
    ...(l.ijSecu != null ? { ijSecu: l.ijSecu } : {}),
    // T-109 (contrôle n° 4) : « absence payée » : les parents la comptent-ils pour les congés ?
    ...(l.comptePourConges != null ? { comptePourConges: l.comptePourConges } : {}),
  })));
  // T-103 (C11) : semaines sans accueil où l'AM prend ses congés payés (donnée de B) : dans l'app, ce sont des congés
  // payés saisis, du lundi au samedi (« Je serai absente », congés payés).
  for (const lundi of (s.contrat.semaines_cp_am ?? []) as string[]) {
    const sam = new Date(lundi + 'T12:00:00Z'); sam.setUTCDate(sam.getUTCDate() + 5);
    leaves.push({ id: `cp-${lundi}`, type: 'cp', from: lundi, to: sam.toISOString().slice(0, 10) });
  }
  leaves.sort((x, y) => x.from.localeCompare(y.from));
  // T-033 (M6) : âge de l'AM (R-CP-03) passé comme dans l'app : dernière année y où elle a moins de 21 ans au 30 avril y.
  // La situation donne l'âge au début du contrat ; on le rapporte à l'année de début.
  const age = s.contrat.age_am;
  const moins21 = typeof age === 'number' && age < 21 ? Number(c.start.slice(0, 4)) + (20 - age) : undefined;
  return makeCtx(c, recs, leaves, s.aujourdhui ?? '2027-12-31', s.contrat.enfants_a_charge ?? 0, moins21);
}

function preavisNormalise(label: string): unknown {
  if (label.startsWith('8 jours')) return { jours: 8 };
  if (label.startsWith('15 jours')) return { jours: 15 };
  if (label.startsWith('1 mois')) return { mois: 1 };
  if (label.startsWith('Pas de préavis')) return null;
  return label;
}

const ok = (valeur: unknown, note?: string): Sortie => (note ? { statut: 'ok', valeur, note } : { statut: 'ok', valeur });
const absent = (note: string): Sortie => ({ statut: 'absent', note });
// T-033 (M6) : ce que A affiche « à confirmer » ou « non géré » est un refus, pas la borne interne.
const refus = (note: string, lectures?: unknown[]): Sortie => (lectures ? { statut: 'refus', note, lectures } : { statut: 'refus', note });

// Un calcul produit des sorties nommées ; `nom` les renomme (clé du moteur A -> clé commune).
function calculer(s: any, ctx: Ctx, k: any): Sorties {
  const out: Sorties = {};
  const enfants = s.contrat.enfants_a_charge ?? 0;
  switch (k.type) {
    case 'mois': {
      const b = monthBase(ctx, k.mois);
      out.salaire_mensualise = ok(b.salaireMens);
      out.salaire_base_mois = ok(b.base);
      out.deduction = ok(b.salaireMens - b.base);
      out.heures_compl_montant = ok(b.complAmount);
      out.heures_maj_montant = ok(b.majAmount);
      out.ferie_travaille_montant = ok(b.ferieAmount);
      out.salaire_mois_hors_cp = ok(b.net);
      out.entretien = ok(b.entretien);
      // T-042c : contrat à montant horaire et moteur A sans cette entrée (19f985f) : refus visible, aucune conversion.
      if (s.contrat.entretien_horaire != null && !A_ENTRETIEN_HORAIRE) {
        out.entretien = refus('A : montant horaire d’entretien non géré par cette version de A (tarif par jour seulement)');
      }
      out.repas = ok(b.repas);
      out.km = ok(b.km);
      out.alertes = ok(b.alerts);
      if (b.evenementAConfirmer) {
        const n = `A : ${b.evenementAConfirmer} centimes de salaire à confirmer (jours ni payés ni retenus)`;
        for (const cle of ['salaire_base_mois', 'deduction', 'salaire_mois_hors_cp']) out[cle] = refus(n);
      }
      if (b.kmAConfirmer) out.km = refus(`A : ${b.kmAConfirmer} km à confirmer`);
      // T-077 (R3) : majoration de 10 % d'un férié local travaillé, à confirmer (hors du total) : deux lectures.
      const flac = (b as any).ferieLocalAConfirmer;
      if (flac) {
        const n = `A : majoration d’un férié local à confirmer (${flac} centimes, hors du total)`;
        out.ferie_travaille_montant = refus(n, [b.ferieAmount, b.ferieAmount + flac]);
        out.salaire_mois_hors_cp = refus(n, [b.net, b.net + flac]);
      }
      // T-076 (L2) : heures complémentaires des semaines de congé à confirmer : part sûre et les deux lectures.
      if (b.complAConfirmerAmount) {
        out.heures_compl_montant = { statut: 'ok', valeur: b.complAmount, lectures: [b.complAmount, b.complAmount + b.complAConfirmerAmount] };
        out.salaire_mois_hors_cp = { statut: 'ok', valeur: b.net, lectures: [b.net, b.net + b.complAConfirmerAmount] };
      }
      // T-076 (P1, P2) : CDD à deux lectures du salaire. Le mois sorti est celui que A paie (computeMonth : la lecture dont le
      // net, congés compris, est le plus bas ; lecture 1 si égal), toutes ses sorties de la même lecture (vérification, m1).
      // `lectures` = [lecture 1, lecture 2] sur le salaire de base et le salaire hors congés.
      const ctx2 = ctxLectureCdd2?.(ctx);
      if (ctx2 && !b.nonGere.length) {
        const b2 = monthBase(ctx2, k.mois);
        if (!b2.nonGere.length) {
          const cp1 = cpForMonth(ctx, k.mois, enfants), cp2 = cpForMonth(ctx2, k.mois, enfants);
          const paye = b2.net + cp2.indemnite + cp2.complement < b.net + cp1.indemnite + cp1.complement ? b2 : b;
          const note = 'A : CDD, deux lectures (mois payé = lecture la plus basse)';
          const poser = (cle: string, v: Sortie) => { if (out[cle]?.statut === 'ok') out[cle] = v; };
          poser('salaire_mensualise', ok(paye.salaireMens));
          poser('deduction', ok(paye.salaireMens - paye.base));
          poser('heures_compl_montant', ok(paye.complAmount));
          poser('heures_maj_montant', ok(paye.majAmount));
          poser('ferie_travaille_montant', ok(paye.ferieAmount));
          poser('salaire_base_mois', b.base !== b2.base ? { statut: 'ok', valeur: paye.base, lectures: [b.base, b2.base], note } : ok(paye.base));
          poser('salaire_mois_hors_cp', b.net !== b2.net ? { statut: 'ok', valeur: paye.net, lectures: [b.net, b2.net], note } : ok(paye.net));
        }
      }
      if (b.nonGere.length) for (const cle of Object.keys(out)) if (cle !== 'alertes') out[cle] = refus(`A : non géré (${b.nonGere.join(' ')})`);
      break;
    }
    case 'mensualisation': {
      out.salaire_mensualise = ok(salaireMensualise(ctx.c));
      out.minutes_mensualisees = ok(mensuelMinutes(ctx.c));
      out.heures_mensualisees = ok(mensuelMinutes(ctx.c) / 60);
      break;
    }
    case 'cp_acquisition': {
      const a = acquisition(ctx, k.periode, enfants);
      out.jours_acquis = ok(a.jours);
      out.jours_enfants = ok(a.enfantsBonus);
      out.jours_acquis_hors_enfants = ok(a.jours - a.enfantsBonus);
      if (a.aConfirmer) {
        // SUS-11 (année incomplète) et A-23 (année complète) : A affiche « à confirmer » avec ses lectures.
        const lec = a.aConfirmer.lectures.map((l: any) => ({ methode: l.methode, jours: l.jours }));
        const note = `A : à confirmer (${a.aConfirmer.message})`;
        out.jours_acquis = refus(note, lec);
        out.jours_enfants = refus(note);
        out.jours_acquis_hors_enfants = refus(note);
      }
      break;
    }
    case 'cp_acquis_mois': {
      // T-118 : calendrier des congés, jours acquis à la fin du mois (acquisFinDeMois). Absent des versions de A d'avant T-118.
      const f = (CONGES_A as any).acquisFinDeMois;
      if (!f) { out.acquis_fin_mois = absent('A : version sans calendrier des congés (T-118)'); break; }
      const a = acquisition(ctx, k.periode, enfants);
      const m = (f(ctx, k.periode) as { m: string; jours: number; avantSuivi?: boolean }[]).find((x) => x.m === k.mois);
      // Mois d'avant le suivi par l'app : aucun compteur affiché (solde de départ seulement).
      out.acquis_fin_mois = a.aConfirmer ? refus(`A : à confirmer (${a.aConfirmer.message})`) : !m ? absent('A : mois hors période') : m.avantSuivi ? refus('A : mois d’avant le suivi par l’app, pas de compteur (solde de départ)') : ok(m.jours);
      break;
    }
    case 'cp_indemnite': {
      const i = indemnite(ctx, k.periode, enfants);
      out.indemnite_cp = ok(i.montant);
      out.maintien_cp = ok(i.maintien);
      out.dixieme_cp = ok(i.dixieme);
      out.jours_droit = ok(i.jours);
      // T-103 (C13, tableau validé le 24/11/2026) : planning variable, une seule méthode du maintien (C1, heures prévues
      // moyennes de la période) : A donne une valeur, sans lectures (i.pv.c2 n'est plus qu'une information interne).
      if (i.aConfirmer) {
        const note = `A : à confirmer (${i.aConfirmer.message})`;
        const lec = i.aConfirmer.montants.map((m: any) => ({ libelle: m.libelle, jours: m.jours, montant: m.montant }));
        for (const cle of ['indemnite_cp', 'maintien_cp', 'dixieme_cp', 'jours_droit']) out[cle] = refus(note, lec);
      }
      break;
    }
    case 'cp_mois': {
      const m = cpForMonth(ctx, k.mois, enfants);
      out.cp_indemnite_mois = ok(m.indemnite);
      out.cp_complement_mois = ok(m.complement);
      // T-076 (P-PV-5) : part sûre payée, l'écart entre les deux méthodes du maintien est à confirmer.
      if (m.maintienAConfirmer) {
        const cle = ctx.c.yearType === 'complete' ? 'cp_complement_mois' : 'cp_indemnite_mois';
        const v = ctx.c.yearType === 'complete' ? m.complement : m.indemnite;
        out[cle] = { statut: 'ok', valeur: v, lectures: [v, v + m.maintienAConfirmer] };
      }
      if (m.aConfirmer) {
        // Année incomplète : l'indemnité est à confirmer ; il n'y a pas de complément de juin (année complète seulement).
        out.cp_indemnite_mois = refus(`A : à confirmer (${m.aConfirmer})`);
        if (ctx.c.yearType === 'complete') out.cp_complement_mois = refus(`A : à confirmer (${m.aConfirmer})`);
      }
      break;
    }
    case 'fin': {
      // T-076 : fin de CDD. Format de la situation (decisions-direction, section 2) : `fin: {"date", "motif": "fin_cdd",
      // "fin_cdd"}`, dans le calcul ou dans la situation ; à défaut, `notification` (ou `date`) et `fin_cdd` du calcul.
      const finSit = k.fin ?? s.fin;
      const estCdd = s.contrat.cdd === true || k.motif === 'fin_cdd' || finSit?.motif === 'fin_cdd';
      if (estCdd) {
        const cles = ['ifc', 'ifc_brut', 'ifc_net', 'brut_cdd', 'iccp', 'preavis', 'indemnite_rupture', 'regularisation_fin', 'solde_fin_cdd'];
        if (!A_CDD) {
          for (const cle of cles) out[cle] = refus('A : CDD non géré par cette version de A (pas de finDeCdd)');
          break;
        }
        const date = finSit?.date ?? k.notification ?? k.date ?? s.contrat.fin;
        // T-107 (rapports/T-107-moteur-b.md) : A appelle désormais « saisonnier » la fin d'un CDD saisonnier ;
        // « saisonnier_usage » n'est plus calculable (le CDD d'usage n'existe pas pour une AM, D1242-1).
        const fcBrut = finSit?.fin_cdd ?? k.fin_cdd;
        const fc = fcBrut;
        const f = (FinA as unknown as { finDeCdd: (...a: unknown[]) => ReturnType<typeof finDeContrat> }).finDeCdd(ctx, date, fc, enfants);
        const part = (p: { montant: number; lectures: number[] } | undefined, v: number, ordre: 'p3' | 'p4'): Sortie =>
          // P4 : [lecture 1 sans ICCP, lecture 2 avec] ; P3 : [lecture A comparaison, lecture B dixième seul] (rapport t076-cdd.md).
          (p ? { statut: 'ok', valeur: v, lectures: ordre === 'p4' ? [v, v + p.montant] : [v + p.montant, v], note: 'A : part sûre, écart à confirmer' } : ok(v));
        // T-076 (direction) : le comparateur compare les montants en net, comme l'ICCP. L'IFC est calculée en net par A
        // (arrondi de 10 % de l'assiette nette) ; `ifc_brut` est le brut d'affichage, dérivé du net.
        const enBrut = (n: number) => netToBrut(n, lastDay(monthOf(date)));
        out.ifc = part(f.ifcPartAConfirmer, f.ifcNet ?? 0, 'p4');
        out.ifc_brut = f.ifcPartAConfirmer
          ? { statut: 'ok', valeur: f.ifc ?? 0, lectures: [f.ifc ?? 0, enBrut((f.ifcNet ?? 0) + f.ifcPartAConfirmer.montant)], note: 'A : brut dérivé du net' }
          : ok(f.ifc ?? 0);
        out.ifc_net = ok(f.ifcNet ?? 0);
        out.brut_cdd = ok(f.brutCdd ?? 0);
        out.iccp = part(f.cpPartAConfirmer, f.cpIndemnite, 'p3');
        out.preavis = ok(0);
        out.indemnite_rupture = ok(f.indemniteRupture);
        // Régularisation (art. 124) de chaque lecture ; la somme que A verse à la fin (complément qui porte le total versé au
        // plus petit des deux totaux, direction T-076) est sortie à part : `solde_fin_cdd`.
        const regL = (f as { regularisationParLecture?: number[] }).regularisationParLecture;
        out.regularisation_fin = regL && new Set(regL).size > 1
          ? { statut: 'ok', valeur: Math.min(...regL), lectures: [...regL], note: 'A : régularisation de chaque lecture' }
          : ok(regL ? regL[0] : f.regularisation);
        out.solde_fin_cdd = f.regularisationPartAConfirmer
          ? { statut: 'ok', valeur: f.regularisation, lectures: [...f.regularisationPartAConfirmer.lectures], note: 'A : part sûre, écart à confirmer' }
          : ok(f.regularisation);
        if (f.ifcAConfirmer) out.ifc = refus(`A : à confirmer (${f.ifcAConfirmer})`);
        if (f.cpAConfirmer) out.iccp = refus(`A : à confirmer (${f.cpAConfirmer})`);
        if (f.regularisationAConfirmer) { out.regularisation_fin = refus(`A : à confirmer (${f.regularisationAConfirmer})`); out.solde_fin_cdd = out.regularisation_fin; }
        if (f.nonGere?.length) for (const cle of Object.keys(out)) out[cle] = refus(`A : non géré (${f.nonGere.join(' ')})`);
        break;
      }
      // T-042c (M11, T-045) : préavis non exécuté, transmis à A sous la forme `Inexecution` (6e paramètre de
      // finDeContrat). Une version de A sans ce paramètre l'ignorerait en silence : refus visible dans ce cas.
      if (k.inexecution && !A_INEXECUTION) {
        for (const cle of ['date_fin_preavis', 'indemnite_rupture', 'iccp', 'regularisation_fin', 'assiette_rupture'])
          out[cle] = refus('A : préavis non exécuté non géré par cette version de A (pas de paramètre d’inexécution)');
        out.preavis = ok(preavisNormalise(finDeContrat(ctx, k.notification, k.motif as Motif, enfants, k.presentation).preavisLabel));
        break;
      }
      const inex = k.inexecution ? { demandeur: k.inexecution.demandeur, dernierJourTravaille: k.inexecution.dernier_jour_travaille } : undefined;
      // T-072 (T-054) : total des bruts des bulletins saisi (C-008), en 7e paramètre, seulement si la situation le donne.
      const bruts = k.bulletins ? { total: k.bulletins.total, jusqua: k.bulletins.jusqua, parMois: k.bulletins.par_mois } : undefined;
      const f = (finDeContrat as (...a: unknown[]) => ReturnType<typeof finDeContrat>)(ctx, k.notification, k.motif as Motif, enfants, k.presentation, inex, bruts);
      out.preavis = ok(preavisNormalise(f.preavisLabel));
      // T-103 (F8) : décès, B nomme « date_fin_preavis » le dernier jour de la période égale au préavis ; A l'expose à part
      // (periodeDecesFin), sa date de fin du contrat restant le jour du décès.
      out.date_fin_preavis = ok(k.motif === 'deces' && (f as { periodeDecesFin?: string }).periodeDecesFin ? (f as { periodeDecesFin?: string }).periodeDecesFin : f.preavisFin);
      out.indemnite_rupture = ok(f.indemniteRupture);
      out.iccp = ok(f.cpIndemnite);
      const bloque = f.alertes.some((a) => a.startsWith('Régularisation non calculée'));
      out.regularisation_fin = bloque ? { statut: 'refus', note: 'alerte : semaines sans accueil manquantes' } : ok(f.regularisation);
      out.assiette_rupture = ok(f.totalBrut);
      // T-074 : indemnité de préavis des jours dispensés par les parents (FinResult.dispense, information comprise dans les
      // salaires). P-1 : deux lectures de la part du salaire qui est l'indemnité, si elles diffèrent : refus.
      // T-078 (D1) : montant qui change selon la date de fin possible du préavis (dispense.aConfirmer, règle T-038) : refus.
      if (k.inexecution?.demandeur === 'employeur') {
        const dis = (f as { dispense?: { net: number; autre?: number; aConfirmer?: string } }).dispense;
        out.indemnite_preavis = !dis ? ok(0) : dis.aConfirmer ? refus(`A : à confirmer (${dis.aConfirmer})`)
          : dis.autre != null ? refus(`A : à confirmer (P-1 : ${dis.net} ou ${dis.autre})`) : ok(dis.net);
      }
      if (f.preavisFinAConfirmer) out.date_fin_preavis = refus(`A : date calculée ${f.preavisFin}, affichée à confirmer (${f.preavisFinAConfirmer})`);
      if (f.ruptureAConfirmer) out.indemnite_rupture = refus(`A : indemnité affichée à confirmer (${f.indemniteRupture} calculés)`);
      // T-050c : l'assiette (totalBrut) n'est pas définitive quand l'indemnité est « à confirmer » (une somme à confirmer n'y est pas).
      if (f.ruptureAConfirmer) out.assiette_rupture = refus(`A : assiette affichée à confirmer (${f.totalBrut} calculés)`);
      if (f.cpAConfirmer) out.iccp = refus(`A : à confirmer (${f.cpAConfirmer})`);
      // T-050c : régularisation « à confirmer » (T-038, variantes de date de fin) : A la met à 0 hors du total ; c'est un refus, pas 0.
      const regAConf = (f as { regularisationAConfirmer?: string }).regularisationAConfirmer;
      if (regAConf) out.regularisation_fin = refus(`A : à confirmer (${regAConf})`);
      if (f.nonGere?.length) for (const cle of Object.keys(out)) if (cle !== 'preavis') out[cle] = refus(`A : non géré (${f.nonGere.join(' ')})`);
      break;
    }
    case 'cp_decompte': {
      // T-033 (M6) : décompte de l'app (T-019, `decompteConge` : jusqu'à la veille de la reprise), pas la fonction brute
      // `joursOuvrables` entre les deux dates saisies.
      const conge: AmLeave = { id: 'decompte', type: 'cp', from: k.du, to: k.au };
      const ctx2 = makeCtx(ctx.c, [...ctx.days.values()], [...ctx.leaves, conge], ctx.today, ctx.enfants, ctx.amMoins21Jusqu);
      const d = decompteConge(ctx2, conge);
      out.jours_decomptes = d.aConfirmer ? refus(`A : à confirmer (${d.aConfirmer})`) : ok(d.jours);
      break;
    }
    case 'jour_retenu': {
      const di = dayInfo(ctx, k.date);
      out.deductible = di.aConfirmer ? refus(`A : à confirmer (${di.aConfirmer})`) : ok(di.deducted);
      break;
    }
    case 'ferie': {
      const di = dayInfo(ctx, k.date);
      if (di.kind !== 'ferie') out.ferie_paye = absent(`jour de type ${di.kind}`);
      else if (di.aConfirmer) out.ferie_paye = refus(`A : à confirmer (${di.aConfirmer})`);
      else out.ferie_paye = ok(!di.ferieNonPaye);
      break;
    }
    // Appels « atomiques » utilisés pour les cas officiels.
    case 'maintien':
      out.maintien = ok(maintien(ctx, k.jours, k.date ?? ctx.today));
      break;
    case 'plancher_entretien':
      out.minimum_entretien = ok(entretienPlancher(k.date, k.minutes));
      break;
    case 'minimum_conventionnel':
      // T-103 (D3) : minimum de l'app = plus haut de la grille (annexe 5) et du minimum légal 0,281 × SMIC (CASF D423-9),
      // arrondi au centime supérieur : la fonction que l'app utilise (minimumBrut), pas la seule grille.
      out.minimum_brut = ok((RATES_A as any).minimumBrut ? (RATES_A as any).minimumBrut(k.date, (REGIONS_A as any).regionDe?.(ctx.c) ?? 'metropole').certain : ratesAt(k.date).minConvBrut);
      out.minimum_net = ok(ratesAt(k.date).minConvNet);
      // T-077 (R2) : repère net de la région.
      if ((RATES_A as any).ratesAtRegion) out.minimum_net = ok((RATES_A as any).ratesAtRegion(k.date, (REGIONS_A as any).regionDe(ctx.c)).minConvNet);
      if (out.minimum_net.valeur === undefined) out.minimum_net = absent('A : aucun repère net à cette date');
      break;
    case 'conges_depart': {
      // T-119 : congés de départ calculés par l'app depuis le début du contrat (regles/t119-conges-depart.md).
      const d = (CONGES_A as any).congesDeDepart({ ...ctx.c, trackedFrom: k.suivi }, k.suivi, { pris: k.pris ?? 0, absencePrec: k.absence_prec ?? 0, absenceCours: k.absence_cours ?? 0 }, enfants, ctx.amMoins21Jusqu);
      if (d.aConfirmer) { const x = refus(`A : ${d.aConfirmer}`); out.droits_prec = x; out.cp_restants = x; out.cp_en_cours = x; break; }
      out.droits_prec = ok(d.droitsPrec);
      out.cp_restants = ok(d.cpRestants);
      out.cp_en_cours = ok(Math.round(d.cpEnCours * 100));
      break;
    }
    case 'brut_horaire': {
      // T-115 (R3) : brut horaire affiché au contrat (F2) ; région donnée par la situation, sinon celle du contrat.
      // Les situations nomment les régions comme le moteur B (« alsace_moselle ») : traduites vers les noms de A.
      const region = k.region === 'alsace_moselle' ? 'alsaceMoselle' : k.region;
      const b = (BRUT_A as any).brutHoraireDepuisNet(k.net, k.date, region ?? (REGIONS_A as any).regionDe?.(ctx.c) ?? 'metropole');
      out.brut_horaire = b === undefined ? refus('A : brut demandé à l’AM (Mayotte ou avant 2024)') : ok(b);
      break;
    }
    case 'brut_depuis_net':
      out.brut_estime = ok((netToBrut as (...a: unknown[]) => number)(k.net, k.date, (REGIONS_A as any).regionDe?.(ctx.c) ?? 'metropole'));
      break;
    case 'denominateur': {
      const b = monthBase(ctx, k.mois);
      out.prevu_minutes = ok(b.divisorMin);
      out.prevu_jours = ok(b.divisorDays);
      break;
    }
    case 'regularisation':
      out.regularisation = ok(regularisation(ctx, k.du, k.au).montant);
      break;
    // T-027
    case 'km_controle':
      // T-103 (K2) : A nomme « a_completer » (question posée : km de l'année, moteur) ce que B nomme « a_verifier » (le
      // résultat dépend de la tranche). Même sens : traduction du seul nom.
      { const niv = controleKm(k.cv, k.taux, k.date).niveau; out.km_controle = ok(niv === 'a_completer' ? 'a_verifier' : niv); }
      break;
    case 'evt_duree': {
      const n = dureeEvenement(k.nature, k.date);
      out.evt_duree = n === undefined ? { statut: 'refus', note: 'durée non donnée par A' } : ok(n);
      break;
    }
    case 'abattement_annuel': {
      // T-159 (verification/comparateur-ab/T-159-format.md) : abattement avant plafonnement par les sommes reçues (abattementBrut),
      // jours de garde comptés et jours de moins de 8 h. Année entière, ou jusqu'à la fin du mois « jusqu_au ».
      const f = fiscalYear(ctx, Number(k.annee), enfants, k.jusqu_au ?? undefined);
      out.abattement_brut = ok(f.abattementBrut);
      out.jours_garde = ok(f.jours);
      out.jours_courts = ok(f.joursCourts);
      // Jours dont A ne calcule pas l'abattement (SMIC non relevé, garde qui passe minuit, mois non géré) ou mois d'avant le
      // suivi sans bulletin (partiel) : refus visible, pas une valeur partielle. T-161 : les sommes reçues non comptées
      // (repas sans valeur officielle, fin de CDD : f.nonGere) ne touchent pas l'abattement et ne le refusent plus.
      const manque = f.abattementNonGere ?? (f.partiel ? 'mois d’avant le suivi sans bulletin saisi, non comptés' : undefined);
      if (manque) for (const cle of Object.keys(out)) out[cle] = refus(`A : non géré (${manque})`);
      break;
    }
    case 'absent':
      for (const nom of k.sorties) out[nom] = k.non_comparable ? { statut: 'absent', note: k.note, non_comparable: true } as Sortie : absent(k.note);
      break;
    default:
      throw new Error(`type de calcul inconnu : ${k.type}`);
  }
  const res: Sorties = {};
  const prefixe = k.id ? `${k.id}.` : '';
  for (const [cle, v] of Object.entries(out)) {
    if (k.sorties && !k.sorties.includes(cle)) continue;
    const nom = k.renommer?.[cle] ?? `${prefixe}${cle}`;
    res[nom] = v;
  }
  return res;
}

function executer(s: any): Sorties {
  const calculs = s.a_calculs ?? s.calculs;
  const res: Sorties = {};
  for (const k of calculs) {
    // Une variante de contrat propre au calcul est permise (cas officiels).
    const sit = k.contrat ? { ...s, contrat: { ...s.contrat, ...k.contrat }, evenements: k.evenements ?? s.evenements } : s;
    try {
      Object.assign(res, calculer(sit, contexte(sit), k));
    } catch (e) {
      const nom = k.id ?? k.type;
      res[`${nom}.erreur`] = { statut: 'refus', note: String(e) };
    }
  }
  return res;
}

const situations = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const sortie: Record<string, Sorties> = {};
for (const s of situations) sortie[s.id] = executer(s);
process.stdout.write(JSON.stringify(sortie));
