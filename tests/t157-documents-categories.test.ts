// T-157 : rangement du coffre par catégories, bulletins de salaire par mois.
import { describe, expect, it } from 'vitest';
import { categorieDe, libelleMois, moisParDefaut, rangerDocuments, titreDocument, TYPES_DOCUMENT, type DocContrat } from '../src/engine/documents';

const doc = (id: string, type: DocContrat['type'], ajoutLe: string, mois?: string): DocContrat =>
  ({ id, type, ajoutLe, mime: 'application/pdf', taille: 10, k: 'k', ...(mois ? { mois } : {}) });

describe('T-157 catégories du coffre', () => {
  it('chaque type a une catégorie', () => {
    expect(TYPES_DOCUMENT.map((t) => [t.k, categorieDe(t.k)])).toEqual([
      ['contrat', 'contrat'], ['avenant', 'contrat'], ['bulletin', 'paie'],
      ['certificat', 'fin'], ['attestation', 'fin'], ['solde', 'fin'], ['autre', 'autre'],
    ]);
  });

  it('type inconnu (fichier d’une version plus récente) : rangé dans Autres, sans erreur', () => {
    expect(categorieDe('inconnu' as DocContrat['type'])).toBe('autre');
    expect(titreDocument({ type: 'inconnu' as DocContrat['type'] })).toBe('Autre document');
  });

  it('titre du bulletin avec son mois', () => {
    expect(titreDocument({ type: 'bulletin', mois: '2026-11' })).toBe('Bulletin de salaire novembre 2026');
    expect(titreDocument({ type: 'bulletin' })).toBe('Bulletin de salaire');
    expect(titreDocument({ type: 'bulletin', mois: '2026-13' })).toBe('Bulletin de salaire');
    expect(titreDocument({ type: 'avenant', mois: '2026-11' })).toBe('Avenant');
    expect(libelleMois('2027-01')).toBe('janvier 2027');
  });

  it('mois par défaut : le mois précédent', () => {
    expect(moisParDefaut('2026-12-01')).toBe('2026-11');
    expect(moisParDefaut('2027-01-15')).toBe('2026-12');
  });

  it('ordre des catégories et des documents ; catégories vides omises', () => {
    const g = rangerDocuments([
      doc('a', 'autre', '2026-10-01'),
      doc('b', 'bulletin', '2026-12-01', '2026-11'),
      doc('c', 'bulletin', '2026-12-01', '2026-09'),
      doc('d', 'contrat', '2026-01-05'),
      doc('e', 'avenant', '2026-06-01'),
      doc('f', 'bulletin', '2026-11-03', '2026-10'),
    ]);
    expect(g.map((x) => x.l)).toEqual(['Contrat', 'Paie', 'Autres']);
    expect(g[0].docs.map((d) => d.id)).toEqual(['e', 'd']);
    expect(g[1].docs.map((d) => d.id)).toEqual(['b', 'f', 'c']);
    expect(rangerDocuments([])).toEqual([]);
  });
});
