// T-157 (décision du DG du 01/12/2026) : tous les documents du coffre, enfant par enfant puis par catégorie
// (utile pour les impôts, la retraite ou un dossier France Travail). L'ajout se fait sur la fiche de l'enfant.
import { useStore } from '../store';
import { Topbar } from '../ui/kit';
import { DocumentsCard } from './DocumentsCard';

export function MesDocuments() {
  const s = useStore();
  const cs = [...s.contracts].filter((c) => (c.documents ?? []).length > 0).sort((a, b) => a.child.localeCompare(b.child, 'fr'));
  return (
    <>
      <Topbar title="Mes documents" back="#/plus" screen="documents" />
      <main class="stack">
        {cs.length === 0 ? (
          <p class="hint">Aucun document. Ajoute-les depuis la fiche de chaque enfant.</p>
        ) : cs.map((c) => <DocumentsCard key={c.id} cid={c.id} titre={c.child} />)}
      </main>
    </>
  );
}
