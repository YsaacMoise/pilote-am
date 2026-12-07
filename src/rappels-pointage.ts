// T-049 (demandes du DG du 05/12/2026) : rappels d'arrivée et de départ. Fonctions pures, testées (tests/t049-rappel-depart.test.ts).
// Conception : calculateur-arvela, rapports/T-049-conception-rappel.md.
//
// Le téléphone calcule les rappels des prochains jours avec le moteur de paie (dayInfo : plages, absences, congés, fériés) ;
// le serveur ne fait qu'envoyer à l'heure dite. La règle ne vit donc qu'à un endroit, et le serveur ne lit aucun planning.
// Un rappel en ligne ne porte ni prénom, ni nom, ni contrat : seulement le jour, l'heure prévue et le nombre d'enfants.
import { dayInfo, type Ctx } from './engine/payroll';
import { addDays, minutes } from './engine/dates';

/** Minutes après l'heure prévue : laisse passer l'arrivée ou le départ normal (le parent raconte la journée, l'enfant part). */
export const DELAI_RAPPEL_MIN = 5;
/**
 * Jours calculés à l'avance (aujourd'hui compris) : le téléphone refait la liste à chaque ouverture. Une semaine, pour que
 * l'app ouverte le vendredi soir prévoie le lundi matin, même après un long week-end ou un pont (relecture du 05/12/2026).
 */
export const JOURS_RAPPEL = 7;
/** Au-delà, le serveur jette le rappel sans l'afficher (un rappel très en retard ne sert plus). */
export const RETARD_MAX_MIN = 15;

export type TypeRappel = 'arrivee' | 'depart';

/** Rappel tel qu'il part en ligne : identifiant lisible, sans prénom ni contrat. */
export interface RappelPrevu {
  /** jour_HHMM_type, par exemple 2026-12-07_1730_depart ou 2026-12-07_0815_arrivee (préfixé du compte en ligne) */
  id: string;
  type: TypeRappel;
  /** Jour (AAAA-MM-JJ) et heure prévue (HH:MM) de la plage */
  jour: string;
  prevue: string;
  /** Heure d'envoi (ms depuis 1970), heure du téléphone */
  envoi: number;
  /** Nombre d'enfants dont l'arrivée (ou le départ) est prévue à cette heure et pas encore notée */
  n: number;
}

/** Heure lisible : « 17 h 30 », « 17 h ». */
export function heureTexte(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

/** Texte de la notification : sans prénom, l'heure suffit à savoir de qui il s'agit (même texte côté serveur). */
export function texteRappel(r: Pick<RappelPrevu, 'n' | 'prevue' | 'type'>): { titre: string; corps: string } {
  const h = heureTexte(r.prevue);
  const corps = r.n > 1 ? 'Pas encore notés. Touche pour choisir l’heure.' : `Pas encore noté${r.type === 'arrivee' ? 'e' : ''}. Touche pour choisir l’heure.`;
  if (r.type === 'arrivee') return { titre: r.n > 1 ? `${r.n} arrivées prévues à ${h}` : `Arrivée prévue à ${h}`, corps };
  return { titre: r.n > 1 ? `${r.n} départs prévus à ${h}` : `Départ prévu à ${h}`, corps };
}

/** Heure du téléphone (jour + HH:MM) en millisecondes. */
export function instantLocal(jour: string, hhmm: string): number {
  const [y, mo, d] = jour.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  return new Date(y, mo - 1, d, h, mi, 0, 0).getTime();
}

/**
 * Rappels à planifier : pour chaque contrat et chaque jour de `aujourdhui` à `aujourdhui + JOURS_RAPPEL - 1` (7 jours), chaque plage prévue
 * donne un rappel 5 minutes après son début si l'arrivée n'est pas notée, et 5 minutes après sa fin si le départ n'est pas noté.
 * Jamais : hors contrat, enfant absent, AM absente ou en congé, férié chômé, jour sans plage, heure d'envoi passée.
 * Plusieurs enfants à la même heure : un seul rappel.
 */
export function rappelsAPlanifier(ctxs: Ctx[], aujourdhui: string, maintenant: number): RappelPrevu[] {
  const groupes = new Map<string, RappelPrevu>();
  const ajouter = (type: TypeRappel, jour: string, prevue: string) => {
    const envoi = instantLocal(jour, prevue) + DELAI_RAPPEL_MIN * 60000;
    if (envoi <= maintenant) return;
    const id = `${jour}_${prevue.replace(':', '')}_${type}`;
    const g = groupes.get(id);
    if (g) g.n++;
    else groupes.set(id, { id, type, jour, prevue, envoi, n: 1 });
  };
  for (const ctx of ctxs) {
    for (let i = 0; i < JOURS_RAPPEL; i++) {
      const jour = addDays(aujourdhui, i);
      const di = dayInfo(ctx, jour);
      if (di.kind === 'hors' || di.kind === 'absent' || di.kind === 'am' || di.kind === 'ferie') continue;
      di.planned.forEach((plage, idx) => {
        if (minutes(plage.end) <= minutes(plage.start)) return;
        const p = di.rec?.pres?.[idx];
        if (!p?.a) ajouter('arrivee', jour, plage.start);
        if (!p?.d) ajouter('depart', jour, plage.end);
      });
    }
  }
  return [...groupes.values()].sort((a, b) => a.envoi - b.envoi || a.id.localeCompare(b.id));
}

/** Écart entre la liste voulue et celle déjà envoyée (id → empreinte) : à écrire, à effacer. */
export function ecartRappels(voulus: RappelPrevu[], envoyes: Record<string, string>): { ecrire: RappelPrevu[]; effacer: string[] } {
  const ids = new Set(voulus.map((r) => r.id));
  return {
    ecrire: voulus.filter((r) => envoyes[r.id] !== empreinte(r)),
    effacer: Object.keys(envoyes).filter((id) => !ids.has(id)),
  };
}

export function empreinte(r: RappelPrevu): string {
  return `${r.envoi}|${r.n}`;
}

/**
 * Rappel ouvert depuis la notification : pendant une heure, l'arrivée ou le départ de la plage visée ouvre les trois choix
 * (« À 17 h 30 », « Maintenant », « Autre heure ») même avant le seuil, pour ne pas payer des minutes en trop.
 */
export interface RappelOuvert { type: TypeRappel; jour: string; prevue: string; a: number }
export const DUREE_RAPPEL_OUVERT_MS = 60 * 60000;

export function rappelOuvertValide(r: RappelOuvert | null | undefined, jour: string, maintenant: number): RappelOuvert | null {
  if (!r || r.jour !== jour || maintenant - r.a > DUREE_RAPPEL_OUVERT_MS || maintenant < r.a) return null;
  return r;
}

/** Lit l'adresse ouverte par la notification (?rappel=depart|arrivee&j=AAAA-MM-JJ&h=HHMM). */
export function lireAdresseRappel(search: string, maintenant: number): RappelOuvert | null {
  const p = new URLSearchParams(search);
  const type = p.get('rappel');
  if (type !== 'depart' && type !== 'arrivee') return null;
  const jour = p.get('j') ?? '';
  const h = p.get('h') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour) || !/^([01]\d|2[0-3])[0-5]\d$/.test(h)) return null;
  return { type, jour, prevue: `${h.slice(0, 2)}:${h.slice(2)}`, a: maintenant };
}

/**
 * « Déjà noté » : toutes les plages du jour visées par le rappel (début pour une arrivée, fin pour un départ) ont leur
 * pointage (fait hors ligne, ou sur un autre téléphone, avant l'envoi). Rend les heures notées, ou null s'il en reste un
 * à noter (ou aucune plage).
 */
export function dejaNotes(ctxs: Ctx[], r: Pick<RappelOuvert, 'type' | 'jour' | 'prevue'>): string[] | null {
  const heures: string[] = [];
  for (const ctx of ctxs) {
    const di = dayInfo(ctx, r.jour);
    for (const [idx, plage] of di.planned.entries()) {
      if ((r.type === 'arrivee' ? plage.start : plage.end) !== r.prevue) continue;
      const p = di.rec?.pres?.[idx];
      const h = r.type === 'arrivee' ? p?.a : p?.d;
      if (!h) return null;
      heures.push(h);
    }
  }
  return heures.length ? heures : null;
}
