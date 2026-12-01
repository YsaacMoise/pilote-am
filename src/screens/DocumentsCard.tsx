// T-155 (décision du DG du 01/12/2026) : coffre de documents du contrat, sur la fiche de l'enfant. Photo ou PDF chiffré sur
// le téléphone avant l'envoi (cloud.ts, sync/coffre.ts) ; la clé de secours et sa copie scellée chez Arvela le protègent
// contre la perte du téléphone.
import { useEffect, useState } from 'preact/hooks';
import { useCloud } from '../cloud-state';
import { isDemo } from '../db';
import { state, toast, useStore } from '../store';
import { shortDate } from '../engine/dates';
import { libelleDocument, TYPES_DOCUMENT, type DocContrat, type TypeDocument } from '../engine/documents';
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

export function DocumentsCard({ cid }: { cid: string }) {
  useStore();
  const cl = useCloud();
  const c = state.contracts.find((x) => x.id === cid);
  const [type, setType] = useState<TypeDocument>('contrat');
  const [busy, setBusy] = useState(false);
  const [vue, setVue] = useState<{ d: DocContrat; url: string; b: Blob } | null>(null);
  const [aSupprimer, setASupprimer] = useState<string | null>(null);
  useEffect(() => () => { if (vue) URL.revokeObjectURL(vue.url); }, [vue]);
  if (!c) return null;
  const docs = [...(c.documents ?? [])].sort((a, b) => (a.ajoutLe < b.ajoutLe ? 1 : -1));
  const connecte = !!cl.email && cl.status !== 'off' && cl.status !== 'choice';
  const pret = !isDemo() && connecte && !cl.cleManquante;

  const ajouter = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const prepare = await preparerFichier(f);
      await (await cloud()).ajouterDocument(cid, type, prepare);
      toast(`${libelleDocument(type)} gardé`, undefined, 'ok');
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
    const nom = `${libelleDocument(d.type)} ${c.child} ${d.ajoutLe}.${d.mime === 'application/pdf' ? 'pdf' : 'jpg'}`;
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

  return (
    <section class="card stack-sm" aria-labelledby="docs-t">
      <h2 id="docs-t" class="row"><Icon name="file" />Documents</h2>
      {isDemo() ? (
        <p class="hint">Avec un compte, tes documents sont gardés ici, chiffrés.</p>
      ) : !connecte ? (
        <p class="hint">{MESSAGES.compte}</p>
      ) : cl.cleManquante ? (
        <Banner tone="info">{MESSAGES.cle}</Banner>
      ) : null}
      {docs.length > 0 && (
        <ul class="docs-liste">
          {docs.map((d) => (
            <li class="docs-ligne">
              <button class="docs-ouvrir" type="button" disabled={busy || !pret} onClick={() => void ouvrir(d)}>
                <span class="docs-type">{libelleDocument(d.type)}</span>
                <span class="hint">{d.mime === 'application/pdf' ? 'PDF' : 'Photo'} · {shortDate(d.ajoutLe)}</span>
              </button>
              {aSupprimer === d.id ? (
                <button class="btn btn-danger" type="button" disabled={busy} onClick={async () => {
                  setASupprimer(null);
                  await (await cloud()).supprimerDocument(cid, d.id);
                  toast(`${libelleDocument(d.type)} supprimé`);
                }}>Supprimer</button>
              ) : (
                <button class="icon-btn" type="button" aria-label={`Supprimer : ${libelleDocument(d.type).toLowerCase()} du ${shortDate(d.ajoutLe)}`} disabled={busy} onClick={() => setASupprimer(d.id)}>
                  <Icon name="trash" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {pret && (
        <div class="stack-sm">
          <label class="field">
            <span class="label">Type de document</span>
            <select class="input" value={type} onChange={(e) => setType((e.target as HTMLSelectElement).value as TypeDocument)}>
              {TYPES_DOCUMENT.map((t) => <option value={t.k}>{t.l}</option>)}
            </select>
          </label>
          <label class={`btn btn-outline btn-block${busy ? ' disabled' : ''}`}>
            <Icon name="plus" />{busy ? 'Envoi…' : 'Ajouter une photo ou un PDF'}
            <input class="sr-only" type="file" accept="image/*,application/pdf" disabled={busy}
              onChange={(e) => { const i = e.target as HTMLInputElement; void ajouter(i.files?.[0]); i.value = ''; }} />
          </label>
        </div>
      )}
      {vue && (
        <Sheet title={libelleDocument(vue.d.type)} onClose={() => setVue(null)}>
          <div class="stack-sm">
            {vue.d.mime === 'application/pdf'
              ? <a class="btn btn-outline btn-block" href={vue.url} target="_blank" rel="noopener">Ouvrir le PDF</a>
              : <img class="docs-image" src={vue.url} alt={libelleDocument(vue.d.type)} />}
            <button class="btn btn-primary btn-block" type="button" onClick={() => void enregistrer(vue.d, vue.url, vue.b)}>Enregistrer sur le téléphone</button>
          </div>
        </Sheet>
      )}
    </section>
  );
}
