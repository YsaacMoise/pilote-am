// T-157 (décision du DG du 01/12/2026) : tous les documents du coffre, enfant par enfant puis par catégorie
// (utile pour les impôts, la retraite ou un dossier France Travail). L'ajout se fait sur la fiche de l'enfant.
import { useStore } from '../store';
import { shortDate } from '../engine/dates';
import { Topbar } from '../ui/kit';
import { DocumentsCard } from './DocumentsCard';

export function MesDocuments() {
  const s = useStore();
  const cs = [...s.contracts].filter((c) => (c.documents ?? []).length > 0).sort((a, b) => a.child.localeCompare(b.child, 'fr') || a.start.localeCompare(b.start));
  // Contrôle de la n° 101 : deux contrats au même prénom se distinguent par la famille, puis par la date de début.
  const titre = (c: (typeof cs)[number]) => {
    const memes = cs.filter((x) => x.child === c.child);
    if (memes.length < 2) return c.child;
    const parFamille = memes.filter((x) => x.family === c.family).length === 1 && c.family.trim();
    return parFamille ? `${c.child} · Famille ${c.family}` : `${c.child} · depuis le ${shortDate(c.start)}`;
  };
  return (
    <>
      <Topbar title="Mes documents" back="#/plus" screen="documents" />
      <main class="stack">
        {cs.length === 0 ? (
          <p class="hint">Aucun document. Ajoute-les depuis la fiche de chaque enfant.</p>
        ) : cs.map((c) => <DocumentsCard key={c.id} cid={c.id} titre={titre(c)} />)}
      </main>
    </>
  );
}
