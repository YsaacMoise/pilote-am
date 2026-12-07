// T-049 : réglage des rappels d'arrivée et de départ (Réglages). Le module du compte en ligne n'est chargé qu'à l'ouverture de l'écran.
import { useEffect, useState } from 'preact/hooks';
import { Banner, Switch } from '../ui/kit';
import { logUsage, toast, useStore } from '../store';
import { useCloud } from '../cloud-state';
import type { EtatRappel } from '../rappels-cloud';

const rappels = () => import('../rappels-cloud');

export function RappelDepart() {
  useStore();
  useCloud();
  const [mod, setMod] = useState<typeof import('../rappels-cloud') | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [, setTour] = useState(0);
  useEffect(() => { void rappels().then(setMod).catch(() => {}); }, []);
  const relire = () => setTour((n) => n + 1);
  let etat: EtatRappel | null = null;
  try { etat = mod ? mod.etatRappel() : null; } catch { etat = 'indisponible'; }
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
      relire();
    }
  };

  return (
    <section class="card">
      <fieldset>
        <legend>Rappels de pointage</legend>
        {etat === 'installer' && <p class="hint">Ouvre Arvela depuis l’écran d’accueil de l’iPhone pour recevoir les rappels. <a href="#/installer">Installer Arvela</a></p>}
        {etat === 'compte' && <p class="hint">Il faut un compte en ligne. <a href="#/compte">Compte</a></p>}
        {etat === 'refuse' && <p class="hint">Les notifications d’Arvela sont refusées sur ce téléphone. Autorise-les dans ses réglages (Notifications, Arvela), puis reviens ici.</p>}
        {(etat === 'coupe' || etat === 'proposer' || etat === 'actif') && (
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
 * T-049 (demande du DG du 07/12/2026 : rappels activés d'office) : carte en haut d'Aujourd'hui tant que le téléphone n'a pas
 * donné son autorisation. Un seul toucher : iOS n'accepte la demande d'autorisation qu'après un geste de l'AM, c'est la seule
 * étape qui ne peut pas être faite à sa place. « Plus tard » la cache 3 jours.
 */
export function PropositionRappel() {
  useStore();
  useCloud(); // l'état se relit quand le compte se branche (au lancement, il ne l'est pas encore)
  const [mod, setMod] = useState<typeof import('../rappels-cloud') | null>(null);
  const [cache, setCache] = useState(false);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => { void rappels().then(setMod).catch(() => {}); }, []);
  const voir = !!mod && !cache && (occupe || mod.proposerRappel());
  useEffect(() => {
    if (voir && !proposeVu) { proposeVu = true; logUsage('rappel_propose', 'aujourdhui'); }
  }, [voir]);
  if (!voir) return null;
  return (
    <Banner tone="info" icon="clock">
      <strong>Rappels de pointage</strong>
      <span>5 minutes après une arrivée ou un départ non noté.</span>
      <div class="btn-row">
        <button class="btn btn-primary" type="button" disabled={occupe} onClick={() => {
          setOccupe(true);
          // iOS : la demande d'autorisation part dans le geste, avant tout chargement.
          const permis = Notification.requestPermission();
          void rappels().then(async (r) => {
            try {
              await permis;
              await r.activerRappels();
              toast('Rappels activés.');
            } catch (e) {
              toast((e as Error).message || 'Ça n’a pas marché. Réessaie avec du réseau.');
            } finally {
              setOccupe(false);
            }
          });
        }}>{occupe ? 'Activation…' : 'Activer'}</button>
        <button class="btn btn-ghost" type="button" disabled={occupe} onClick={() => {
          mod?.plusTard();
          setCache(true);
        }}>Plus tard</button>
      </div>
    </Banner>
  );
}
