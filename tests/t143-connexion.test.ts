// T-143 : un champ vide à la connexion donne un message clair, jamais « Ça n’a pas marché ».
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/sync/backend-firebase', () => ({
  createBackend: () => { throw new Error('le service ne doit pas être appelé'); },
}));

import { messageFor, resetPassword, signIn } from '../src/cloud';

describe('connexion : champs vides (T-143)', () => {
  it('codes du service traduits', () => {
    expect(messageFor('auth/missing-password')).toBe('Écris ton mot de passe.');
    expect(messageFor('auth/missing-email')).toBe('Écris ton adresse e-mail.');
    expect(messageFor('auth/inconnu')).toBe('Ça n’a pas marché. Réessaie dans un instant.');
  });
  it('mot de passe vide refusé avant tout appel au service', async () => {
    await expect(signIn('sonia@exemple.fr', '')).rejects.toThrow('Écris ton mot de passe.');
  });
  it('adresse vide refusée avant tout appel au service', async () => {
    await expect(signIn('   ', 'Motdepasse-solide')).rejects.toThrow('Écris ton adresse e-mail.');
    await expect(resetPassword('')).rejects.toThrow('Écris ton adresse e-mail.');
  });
});
