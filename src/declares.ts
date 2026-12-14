// T-126 (décision du DG du 26/11/2026) : « C'est déclaré ». L'AM note qu'un mois d'un enfant est déclaré sur Pajemploi.
// Un état par enfant et par mois (date du geste), gardé dans le contrat, synchronisé avec lui, annulable.
// Aucun effet sur la paie : le calcul ne lit jamais ce champ.
import type { ISODate, Month } from './engine/dates';
import type { Contract } from './engine/model';
import { heuresPajemploi } from './engine/month';

/** Date (AAAA-MM-JJ) où le mois a été noté déclaré, ou undefined. */
export function declareLe(c: Pick<Contract, 'declares'>, month: Month): ISODate | undefined {
  return c.declares?.[month];
}

/**
 * Contrat avec le mois noté déclaré le `jour`. Les autres mois ne bougent pas. T-146 : `valeurs` (case → valeur affichée)
 * garde ce qui a été déclaré, pour prévenir si le mois change ensuite.
 */
export function marquerDeclare(c: Contract, month: Month, jour: ISODate, valeurs?: Record<string, string>): Contract {
  const out: Contract = { ...c, declares: { ...(c.declares ?? {}), [month]: jour } };
  if (valeurs) out.declaresValeurs = { ...(c.declaresValeurs ?? {}), [month]: valeurs };
  return out;
}

/** T-146 : cases Pajemploi (libellé → valeur) d'une liste de lignes. */
export function valeursDeclarees(lignes: { label: string; value: string }[]): Record<string, string> {
  return Object.fromEntries(lignes.map((l) => [l.label, l.value]));
}

export interface ChangementDeclare { label: string; avant: string; apres: string }

/** T-146 : cases qui ont changé depuis « C'est déclaré » (vide si rien n'a été gardé ou si rien n'a changé). */
export function changementsDepuisDeclaration(c: Pick<Contract, 'declares' | 'declaresValeurs'>, month: Month, lignes: { label: string; value: string }[]): ChangementDeclare[] {
  const avant = c.declares?.[month] ? c.declaresValeurs?.[month] : undefined;
  if (!avant) return [];
  return lignes.filter((l) => l.label in avant && valeurCase(avant[l.label]) !== valeurCase(l.value)).map((l) => ({ label: l.label, avant: avant[l.label], apres: l.value }));
}

/**
 * T-149 : valeur d'une case, sans sa mise en forme, pour que l'avis compare des valeurs et pas des textes. Montant → centimes,
 * durée → heures arrondies comme sur Pajemploi (T-153), nombre → nombre. Un changement d'espaces, d'unité écrite ou de format (« 12 h » et « 12 h 00 »,
 * « 1 234,50 € » et « 1234,5 € ») n'est pas un changement du mois.
 */
export function valeurCase(v: string): string {
  const t = v.replace(/[\s\u00a0\u202f]/g, '');
  const e = /^(-|−)?(\d+(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?€$/.exec(t);
  if (e) return `€${(e[1] ? -1 : 1) * (Number(e[2].replace(/\./g, '')) * 100 + Number((e[3] ?? '0').padEnd(2, '0')))}`;
  const h = /^(?:(\d+)h(\d{1,2})?|(\d+)min)$/.exec(t);
  // T-153 : une durée se compare en heures arrondies comme la case Pajemploi : un mois noté « 3 h 30 » avant la T-153 et
  // affiché « 4 h » ensuite n'a pas changé.
  if (h) return `n${heuresPajemploi(h[3] !== undefined ? Number(h[3]) : Number(h[1]) * 60 + Number(h[2] ?? 0))}`;
  if (/^\d+$/.test(t)) return `n${Number(t)}`;
  return t;
}

/**
 * T-146 : message quand le mois a changé après sa déclaration. `pourParents` : vouvoiement, adressé au parent qui déclare.
 * Aucun délai chiffré (délai de modification Pajemploi non vérifié en 2026, rapports/PORTE_T-146.md, A1).
 */
export function texteChangement(moisLabel: string, jour: ISODate, ch: ChangementDeclare[], pourParents = false, montantsCaches = false): string {
  const cases = ch.map((x) => `${x.label} : ${montantsCaches ? sensChangement(x) ?? `${x.avant} → ${x.apres}` : `${x.avant} → ${x.apres}`}`).join(' ; ');
  const fin = pourParents ? 'Corrigez votre déclaration sur votre compte Pajemploi.' : 'Le parent corrige sa déclaration sur son compte Pajemploi.';
  return `${moisLabel.charAt(0).toUpperCase()}${moisLabel.slice(1)} a changé depuis la déclaration notée le ${jour.slice(8, 10)}/${jour.slice(5, 7)}. ${cases}. ${fin}`;
}

/**
 * T-166a (T-165 S2-produit B2) : paie cachée : un montant changé se dit « en hausse » ou « en baisse », sans le montant.
 * Undefined pour une case qui n'est pas un montant (heures, jours) : elle garde ses valeurs, qui ne sont pas de la paie.
 */
function sensChangement(x: ChangementDeclare): string | undefined {
  const a = valeurCase(x.avant), b = valeurCase(x.apres);
  if (!a.startsWith('€') || !b.startsWith('€')) return undefined;
  return Number(b.slice(1)) > Number(a.slice(1)) ? 'en hausse' : 'en baisse';
}

/** T-166a (T-165 S2-produit B1) : état de la carte d'un enfant : déclaré, déclaré puis changé (à corriger), ou à déclarer. */
export function etatCarteDeclaration(c: Pick<Contract, 'declares' | 'declaresValeurs'>, month: Month, lignes: { label: string; value: string }[]): 'declare' | 'a-corriger' | 'a-declarer' {
  if (!c.declares?.[month]) return 'a-declarer';
  return changementsDepuisDeclaration(c, month, lignes).length ? 'a-corriger' : 'declare';
}

/**
 * T-166a (T-165 S2-produit B5) : « C'est déclaré » touché avant le 25 : le mois n'est pas fini, la déclaration n'est pas
 * ouverte. Texte de la confirmation, ou undefined à partir du 25 (le geste se fait sans question).
 */
export function avertissementDeclareTot(month: Month, today: ISODate): string | undefined {
  if (today >= `${month}-25`) return undefined;
  return `Le mois n’est pas fini : les chiffres sont une estimation et peuvent encore changer. La déclaration Pajemploi s’ouvre le 25/${month.slice(5, 7)}.`;
}

/** Contrat sans la note « déclaré » de ce mois ; le champ disparaît quand plus aucun mois n'est noté. */
export function annulerDeclare(c: Contract, month: Month): Contract {
  const d = { ...(c.declares ?? {}) };
  delete d[month];
  const out: Contract = { ...c, declares: d };
  if (!Object.keys(d).length) delete out.declares;
  // T-146 : les valeurs gardées partent avec la note.
  if (c.declaresValeurs) {
    const v = { ...c.declaresValeurs };
    delete v[month];
    if (Object.keys(v).length) out.declaresValeurs = v; else delete out.declaresValeurs;
  }
  return out;
}

/** « Déclaré le 26/11 » */
export function texteDeclare(jour: ISODate): string {
  return `Déclaré le ${jour.slice(8, 10)}/${jour.slice(5, 7)}`;
}
