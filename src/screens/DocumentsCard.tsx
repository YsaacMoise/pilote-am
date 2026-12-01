// T-155 (décision du DG du 01/12/2026) : coffre de documents du contrat, sur la fiche de l'enfant. Photo ou PDF chiffré sur
// le téléphone avant l'envoi (cloud.ts, sync/coffre.ts) ; la clé de secours et sa copie scellée chez Arvela le protègent
// contre la perte du téléphone.
import { useEffect, useState } from 'preact/hooks';
import { useCloud } from '../cloud-state';
import { isDemo } from '../db';
import { state, toast, useStore } from '../store';
import { shortDate, today } from '../engine/dates';
import { MOIS_VALIDE, moisParDefaut, rangerDocuments, titreDocument, TYPES_DOCUMENT, type DocContrat, type TypeDocument } from '../engine/documents';
import { FichierRefuse, preparerFichier } from '../ui/fichier';
import { Banner, Sheet } from '../ui/kit';
import { Icon } from '../ui/icons';

const cloud = () => import('../cloud');

const MESSAGES: Record<string, string> = {
  compte: 'Connecte-toi pour garder tes documents.',
  cle: 'Entre ta clé de secours pour ouvrir le coffre.',
  reseau: 'Pas de réseau. Réessaie plus tard.',
  absent: 'Document introuvable en ligne.',
  illisible: 'Document illisible avec ta clé.',
  format: 'Choisis une photo ou un PDF.',
  taille: 'Fichier trop lourd (10 Mo au plus).',
  image: 'Photo illisible. Essaie en PDF.',
};

function message(e: unknown): string {
  const r = (e as { raison?: string }).raison;
  return (r && MESSAGES[r]) || 'Le document n’a pas pu être traité.';
}

/**
 * Coffre d'un contrat, rangé par catégorie (T-157). Sur la fiche : avec l'ajout. Dans « Mes documents » : `titre` (prénom de
 * l'enfant), sans l'ajout, et rien si le contrat n'a aucun document.
 */
export function DocumentsCard({ cid, titre }: { cid: string; titre?: string }) {
  useStore();
  const cl = useCloud();
  const c = state.contracts.find((x) => x.id === cid);
  const [type, setType] = useState<TypeDocument>('contrat');
  const [mois, setMois] = useState(() => moisParDefaut(today()));
  const [busy, setBusy] = useState(false);
  const [vue, setVue] = useState<{ d: DocContrat; url: string; b: Blob } | null>(null);
  const [aSupprimer, setASupprimer] = useState<string | null>(null);
  useEffect(() => () => { if (vue) URL.revokeObjectURL(vue.url); }, [vue]);
  if (!c) return null;
  const groupes = rangerDocuments(c.documents ?? []);
  if (titre !== undefined && groupes.length === 0) return null;
  const ajout = titre === undefined;
  const hid = `docs-t-${cid}`;
  const connecte = !!cl.email && cl.status !== 'off' && cl.status !== 'choice';
  const pret = !isDemo() && connecte && !cl.cleManquante;

  const ajouter = async (f: File | undefined) => {
    if (!f) return;
    // Contrôle de la n° 101 : sans sélecteur de mois, le champ est un texte libre ; un mois mal écrit est refusé.
    if (type === 'bulletin' && !MOIS_VALIDE.test(mois)) { toast('Indique le mois payé (ex. 2026-11).', undefined, 'warn'); return; }
    setBusy(true);
    try {
      const prepare = await preparerFichier(f);
      const m = type === 'bulletin' ? mois : undefined;
      await (await cloud()).ajouterDocument(cid, type, prepare, m);
      toast(`${titreDocument({ type, mois: m })} gardé`, undefined, 'ok');
    } catch (e) {
      toast(e instanceof FichierRefuse ? MESSAGES[e.raison] : message(e), undefined, 'warn');
    } finally {
      setBusy(false);
    }
  };

  const ouvrir = async (d: DocContrat) => {
    setBusy(true);
    try {
      const b = await (await cloud()).lireDocument(d);
      setVue({ d, url: URL.createObjectURL(b), b });
    } catch (e) {
      toast(message(e), undefined, 'warn');
    } finally {
      setBusy(false);
    }
  };

  // Le fichier déchiffré est gardé en mémoire (la règle de sécurité du site interdit de relire une adresse blob: par fetch).
  const enregistrer = async (d: DocContrat, url: string, b: Blob) => {
    const nom = `${titreDocument(d)} ${c.child} ${d.mois ?? d.ajoutLe}.${d.mime === 'application/pdf' ? 'pdf' : 'jpg'}`;
    const f = new File([b], nom, { type: d.mime });
    // Sur téléphone : feuille de partage (« Enregistrer dans Fichiers ») ; sinon, téléchargement.
    if (navigator.canShare?.({ files: [f] })) {
      try { await navigator.share({ files: [f] }); } catch { /* annulé */ }
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = nom;
    a.click();
  };

  const ligne = (d: DocContrat) => (
    <li class="docs-ligne">
      <button class="docs-ouvrir" type="button" disabled={busy || !pret} onClick={() => void ouvrir(d)}>
        <span class="docs-type">{titreDocument(d)}</span>
        <span class="hint">{d.mime === 'application/pdf' ? 'PDF' : 'Photo'} · {shortDate(d.ajoutLe)}</span>
      </button>
      {aSupprimer === d.id ? (
        <button class="btn btn-danger" type="button" disabled={busy} onClick={async () => {
          setASupprimer(null);
          await (await cloud()).supprimerDocument(cid, d.id);
          toast(`${titreDocument(d)} supprimé`);
        }}>Supprimer</button>
      ) : (
        <button class="icon-btn" type="button" aria-label={`Supprimer : ${titreDocument(d).toLowerCase()} du ${shortDate(d.ajoutLe)}`} disabled={busy} onClick={() => setASupprimer(d.id)}>
          <Icon name="trash" />
        </button>
      )}
    </li>
  );

  return (
    <section class="card stack-sm" aria-labelledby={hid}>
      <h2 id={hid} class="row"><Icon name="file" />{titre ?? 'Documents'}</h2>
      {isDemo() ? (
        <p class="hint">Avec un compte, tes documents sont gardés ici, chiffrés.</p>
      ) : !connecte ? (
        <p class="hint">{MESSAGES.compte}</p>
      ) : cl.cleManquante ? (
        <Banner tone="info">{MESSAGES.cle}</Banner>
      ) : null}
      {groupes.map((g) => (
        <div class="docs-groupe">
          <h3 class="docs-cat">{g.l}</h3>
          <ul class="docs-liste">{g.docs.map(ligne)}</ul>
        </div>
      ))}
      {pret && ajout && (
        <div class="stack-sm">
          <label class="field">
            <span class="label">Type de document</span>
            <select class="input" value={type} onChange={(e) => setType((e.target as HTMLSelectElement).value as TypeDocument)}>
              {TYPES_DOCUMENT.map((t) => <option value={t.k}>{t.l}</option>)}
            </select>
          </label>
          {type === 'bulletin' && (
            <label class="field">
              <span class="label">Mois payé</span>
              <input class="input" type="month" value={mois} max={today().slice(0, 7)} required
                onInput={(e) => setMois((e.target as HTMLInputElement).value.trim())} />
            </label>
          )}
          <label class={`btn btn-outline btn-block${busy ? ' disabled' : ''}`}>
            <Icon name="plus" />{busy ? 'Envoi…' : 'Ajouter une photo ou un PDF'}
            <input class="sr-only" type="file" accept="image/*,application/pdf" disabled={busy}
              onChange={(e) => { const i = e.target as HTMLInputElement; void ajouter(i.files?.[0]); i.value = ''; }} />
          </label>
        </div>
      )}
      {vue && (
        <Sheet title={titreDocument(vue.d)} onClose={() => setVue(null)}>
          <div class="stack-sm">
            {vue.d.mime === 'application/pdf'
              ? <a class="btn btn-outline btn-block" href={vue.url} target="_blank" rel="noopener">Ouvrir le PDF</a>
              : <img class="docs-image" src={vue.url} alt={titreDocument(vue.d)} />}
            <button class="btn btn-primary btn-block" type="button" onClick={() => void enregistrer(vue.d, vue.url, vue.b)}>Enregistrer sur le téléphone</button>
          </div>
        </Sheet>
      )}
    </section>
  );
}
