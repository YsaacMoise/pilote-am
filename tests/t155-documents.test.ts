// T-155 (décision du DG du 01/12/2026) : coffre de documents du contrat.
import { describe, expect, it } from 'vitest';
import { nouveauSecret, ouvrirCle, ouvrirFichier, scellerFichier } from '../src/sync/coffre';
import { caseDeFin, heureDeId, ID_DOCUMENT, nouvelId, orphelins, AGE_ORPHELIN_MS, type DocContrat } from '../src/engine/documents';

const doc = (id: string): DocContrat => ({ id, type: 'contrat', ajoutLe: '2026-12-01', mime: 'application/pdf', taille: 3, k: 'x' });

describe('T-155 : chiffrement des fichiers', () => {
  it('aller-retour, et rien de lisible dans le fichier envoyé', async () => {
    const c = await ouvrirCle(nouveauSecret());
    const clair = new TextEncoder().encode('%PDF-1.7 certificat de travail de Sonia');
    const s = await scellerFichier(c, 'id1', clair);
    expect(s[0]).toBe(1);
    expect(s.length).toBe(clair.length + 29);
    expect(new TextDecoder().decode(s)).not.toContain('Sonia');
    expect(new TextDecoder().decode(await ouvrirFichier(c, 'id1', s))).toBe('%PDF-1.7 certificat de travail de Sonia');
  });
  it('un fichier déplacé sous un autre identifiant, une autre clé ou un octet changé : illisible', async () => {
    const c = await ouvrirCle(nouveauSecret());
    const s = await scellerFichier(c, 'id1', new Uint8Array([1, 2, 3]));
    await expect(ouvrirFichier(c, 'id2', s)).rejects.toThrow();
    await expect(ouvrirFichier(await ouvrirCle(nouveauSecret()), 'id1', s)).rejects.toThrow();
    const abime = s.slice(); abime[20] ^= 1;
    await expect(ouvrirFichier(c, 'id1', abime)).rejects.toThrow();
    const v2 = s.slice(); v2[0] = 2;
    await expect(ouvrirFichier(c, 'id1', v2)).rejects.toThrow();
  });
  it('deux envois du même fichier ne se ressemblent pas (vecteur au hasard)', async () => {
    const c = await ouvrirCle(nouveauSecret());
    const a = await scellerFichier(c, 'id1', new Uint8Array(32));
    const b = await scellerFichier(c, 'id1', new Uint8Array(32));
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
  });
});

describe('T-155 : identifiants et fichiers orphelins', () => {
  const now = Date.UTC(2026, 11, 1, 12);
  it('identifiant : heure d’ajout puis 16 caractères, au format des règles du stockage', () => {
    const id = nouvelId(now, new Uint8Array(16).map((_, i) => i * 17));
    expect(id).toMatch(ID_DOCUMENT);
    expect(heureDeId(id)).toBe(now);
    expect(heureDeId('photo.jpg')).toBeNull();
  });
  it('orphelin : cité par aucun contrat et vieux de plus d’un jour', () => {
    const vieux = nouvelId(now - AGE_ORPHELIN_MS - 1, new Uint8Array(16));
    const recent = nouvelId(now - 1000, new Uint8Array(16).fill(1));
    const cite = nouvelId(now - 10 * AGE_ORPHELIN_MS, new Uint8Array(16).fill(2));
    const contrats = [{ documents: [doc(cite)] }, {}];
    expect(orphelins([vieux, recent, cite, 'inconnu'], contrats, now)).toEqual([vieux]);
  });
  it('les documents de fin cochent leur case', () => {
    expect(caseDeFin('certificat')).toBe('certificat');
    expect(caseDeFin('attestation')).toBe('attestation');
    expect(caseDeFin('solde')).toBe('solde');
    expect(caseDeFin('contrat')).toBeUndefined();
    expect(caseDeFin('autre')).toBeUndefined();
  });
});
