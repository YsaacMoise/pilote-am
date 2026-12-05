// T-049 : réglage des rappels d'arrivée et de départ (Réglages). Le module du compte en ligne n'est chargé qu'à l'ouverture de l'écran.
import { useEffect, useState } from 'preact/hooks';
import { Switch } from '../ui/kit';
import { logUsage, toast, useStore } from '../store';
import type { EtatRappel } from '../rappels-cloud';

const rappels = () => import('../rappels-cloud');

export function RappelDepart() {
  useStore();
  const [etat, setEtat] = useState<EtatRappel | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const relire = () => rappels().then((r) => setEtat(r.etatRappel())).catch(() => setEtat('indisponible'));
  useEffect(() => { void relire(); }, []);
  if (!etat || etat === 'indisponible') return null;

  const agir = async (f: (r: typeof import('../rappels-cloud')) => Promise<string | void>) => {
    setOccupe(true); setErr(''); setMsg('');
    try {
      const m = await f(await rappels());
      if (m) setMsg(m);
    } catch (e) {
      setErr((e as Error).message || 'Ça n’a pas marché. Réessaie avec du réseau.');
    } finally {
      setOccupe(false);
      void relire();
    }
  };

  return (
    <section class="card">
      <fieldset>
        <legend>Rappels de pointage</legend>
        {etat === 'installer' && <p class="hint">Ouvre Arvela depuis l’écran d’accueil de l’iPhone pour recevoir les rappels. <a href="#/installer">Installer Arvela</a></p>}
        {etat === 'compte' && <p class="hint">Il faut un compte en ligne. <a href="#/compte">Compte</a></p>}
        {etat === 'refuse' && <p class="hint">Les notifications d’Arvela sont refusées sur ce téléphone. Autorise-les dans ses réglages (Notifications, Arvela), puis reviens ici.</p>}
        {(etat === 'coupe' || etat === 'actif') && (
          <Switch
            label="Me rappeler une arrivée ou un départ non noté"
            hint="5 minutes après l’heure prévue. Le son et la vibration se règlent dans les notifications du téléphone."
            checked={etat === 'actif'}
            onChange={(v) => {
              if (occupe) return;
              // iOS : la demande d'autorisation part dans le geste, avant tout chargement.
              const permis = v ? Notification.requestPermission() : null;
              void agir(async (r) => { await permis; return v ? r.activerRappels() : r.couperRappels(); });
            }}
          />
        )}
        {etat === 'actif' && (
          <button class="btn btn-ghost btn-block" type="button" disabled={occupe} onClick={() => void agir(async (r) => {
            const n = await r.envoyerEssai();
            return n ? 'Essai envoyé. Il arrive en quelques secondes.' : 'Aucun téléphone à joindre. Coupe puis réactive les rappels.';
          })}>{occupe ? 'Envoi…' : 'Envoyer un essai'}</button>
        )}
        {msg && <p class="hint" role="status">{msg}</p>}
        {err && <p class="err" role="alert">{err}</p>}
      </fieldset>
    </section>
  );
}

let proposeVu = false;

/**
 * T-049 : dans le bandeau des départs non pointés d'Aujourd'hui, le bouton qui active le rappel (seulement s'il est possible
 * et pas encore actif sur ce téléphone). L'appui sert de geste pour la demande d'autorisation du téléphone.
 */
export function BoutonRappel() {
  const [etat, setEtat] = useState<EtatRappel | null>(null);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => { void rappels().then((r) => setEtat(r.etatRappel())).catch(() => setEtat('indisponible')); }, []);
  useEffect(() => {
    if (etat === 'coupe' && !proposeVu) { proposeVu = true; logUsage('rappel_propose', 'aujourdhui'); }
  }, [etat]);
  if (etat !== 'coupe') return null;
  return (
    <button class="btn btn-outline" type="button" disabled={occupe} onClick={() => {
      setOccupe(true);
      // iOS : la demande d'autorisation part dans le geste, avant tout chargement.
      const permis = Notification.requestPermission();
      void rappels().then(async (r) => {
        try {
          await permis;
          await r.activerRappels();
          toast('Rappels activés : 5 minutes après chaque arrivée ou départ prévu non noté.');
        } catch (e) {
          toast((e as Error).message || 'Ça n’a pas marché. Réessaie avec du réseau.');
        } finally {
          setEtat(r.etatRappel());
          setOccupe(false);
        }
      });
    }}>Me le rappeler</button>
  );
}
