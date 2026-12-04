// T-049 (demande du DG du 05/12/2026) : rappel de départ. Fonctions pures, testées (tests/t049-rappel-depart.test.ts).
// Conception : calculateur-arvela, rapports/T-049-conception-rappel.md.
//
// Le téléphone calcule les rappels des prochains jours avec le moteur de paie (dayInfo : plages, absences, congés, fériés) ;
// le serveur ne fait qu'envoyer à l'heure dite. La règle ne vit donc qu'à un endroit, et le serveur ne lit aucun planning.
// Un rappel en ligne ne porte ni prénom, ni nom, ni contrat : seulement le jour, l'heure prévue et le nombre d'enfants.
import { dayInfo, type Ctx } from './engine/payroll';
import { addDays, minutes } from './engine/dates';

/** Minutes après l'heure prévue : laisse passer le départ normal (le parent raconte la journée, l'enfant part). */
export const DELAI_RAPPEL_MIN = 5;
/** Jours calculés à l'avance (aujourd'hui compris) : le téléphone refait la liste à chaque ouverture. */
export const JOURS_RAPPEL = 3;
/** Au-delà, le serveur jette le rappel sans l'afficher (un rappel très en retard ne sert plus). */
export const RETARD_MAX_MIN = 15;

export type TypeRappel = 'depart';

/** Rappel tel qu'il part en ligne : identifiant lisible, sans prénom ni contrat. */
export interface RappelPrevu {
  /** jour_HHMM_type, par exemple 2026-12-07_1730_depart (préfixé de l'identifiant du compte en ligne) */
  id: string;
  type: TypeRappel;
  /** Jour (AAAA-MM-JJ) et heure prévue (HH:MM) de la plage */
  jour: string;
  prevue: string;
  /** Heure d'envoi (ms depuis 1970), heure du téléphone */
  envoi: number;
  /** Nombre d'enfants dont le départ est prévu à cette heure et pas encore noté */
  n: number;
}

/** Heure lisible : « 17 h 30 », « 17 h ». */
export function heureTexte(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

/** Texte de la notification : sans prénom, l'heure suffit à savoir de qui il s'agit. */
export function texteRappel(r: Pick<RappelPrevu, 'n' | 'prevue'>): { titre: string; corps: string } {
  const h = heureTexte(r.prevue);
  if (r.n > 1) return { titre: `${r.n} départs prévus à ${h}`, corps: 'Pas encore notés. Touche pour choisir l’heure.' };
  return { titre: `Départ prévu à ${h}`, corps: 'Pas encore noté. Touche pour choisir l’heure.' };
}

/** Heure du téléphone (jour + HH:MM) en millisecondes. */
export function instantLocal(jour: string, hhmm: string): number {
  const [y, mo, d] = jour.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  return new Date(y, mo - 1, d, h, mi, 0, 0).getTime();
}

/**
 * Rappels à planifier : pour chaque contrat et chaque jour de `aujourdhui` à `aujourdhui + JOURS_RAPPEL - 1`, une plage prévue
 * dont le départ n'est pas noté donne un rappel 5 minutes après sa fin. Jamais : hors contrat, enfant absent, AM absente
 * ou en congé, férié chômé, jour sans plage, départ déjà noté, heure d'envoi passée. Deux enfants à la même heure : un rappel.
 */
export function rappelsAPlanifier(ctxs: Ctx[], aujourdhui: string, maintenant: number): RappelPrevu[] {
  const groupes = new Map<string, RappelPrevu>();
  for (const ctx of ctxs) {
    for (let i = 0; i < JOURS_RAPPEL; i++) {
      const jour = addDays(aujourdhui, i);
      const di = dayInfo(ctx, jour);
      if (di.kind === 'hors' || di.kind === 'absent' || di.kind === 'am' || di.kind === 'ferie') continue;
      di.planned.forEach((plage, idx) => {
        if (di.rec?.pres?.[idx]?.d) return; // départ déjà noté
        if (minutes(plage.end) <= minutes(plage.start)) return;
        const envoi = instantLocal(jour, plage.end) + DELAI_RAPPEL_MIN * 60000;
        if (envoi <= maintenant) return;
        const id = `${jour}_${plage.end.replace(':', '')}_depart`;
        const g = groupes.get(id);
        if (g) g.n++;
        else groupes.set(id, { id, type: 'depart', jour, prevue: plage.end, envoi, n: 1 });
      });
    }
  }
  return [...groupes.values()].sort((a, b) => a.envoi - b.envoi);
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
 * Rappel ouvert depuis la notification : pendant une heure, le départ de la plage visée ouvre les trois choix
 * (« À 17 h 30 », « Maintenant », « Autre heure ») même avant le seuil de 15 minutes, pour ne pas payer des minutes en trop.
 */
export interface RappelOuvert { jour: string; prevue: string; a: number }
export const DUREE_RAPPEL_OUVERT_MS = 60 * 60000;

export function rappelOuvertValide(r: RappelOuvert | null | undefined, jour: string, maintenant: number): RappelOuvert | null {
  if (!r || r.jour !== jour || maintenant - r.a > DUREE_RAPPEL_OUVERT_MS || maintenant < r.a) return null;
  return r;
}

/** Lit l'adresse ouverte par la notification (?rappel=depart&j=AAAA-MM-JJ&h=HHMM). */
export function lireAdresseRappel(search: string, maintenant: number): RappelOuvert | null {
  const p = new URLSearchParams(search);
  if (p.get('rappel') !== 'depart') return null;
  const jour = p.get('j') ?? '';
  const h = p.get('h') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour) || !/^\d{4}$/.test(h)) return null;
  const prevue = `${h.slice(0, 2)}:${h.slice(2)}`;
  if (minutes(prevue) >= 24 * 60) return null;
  return { jour, prevue, a: maintenant };
}

/**
 * « Déjà noté » : toutes les plages du jour qui finissent à l'heure du rappel ont leur départ noté (pointé hors ligne, ou sur
 * un autre téléphone, avant l'envoi). Rend les heures notées, ou null s'il reste un départ à noter (ou aucune plage).
 */
export function departsDejaNotes(ctxs: Ctx[], r: Pick<RappelOuvert, 'jour' | 'prevue'>): string[] | null {
  const heures: string[] = [];
  for (const ctx of ctxs) {
    const di = dayInfo(ctx, r.jour);
    for (const [idx, plage] of di.planned.entries()) {
      if (plage.end !== r.prevue) continue;
      const d = di.rec?.pres?.[idx]?.d;
      if (!d) return null;
      heures.push(d);
    }
  }
  return heures.length ? heures : null;
}
