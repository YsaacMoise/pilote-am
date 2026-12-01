import { useEffect, useState } from 'preact/hooks';
import { logUsage, saveSettings, toast, useStore } from './store';
import { isDemo, setDemo, deleteDatabase } from './db';
import { Toaster } from './ui/kit';
import { Icon, type IconName } from './ui/icons';
import { Today } from './screens/Today';
import { Carnet } from './screens/Carnet';
import { Mois } from './screens/Mois';
import { Plus } from './screens/Plus';
import { Contrat } from './screens/Contrat';
import { AjoutEnfant } from './screens/AjoutEnfant';
import { AbsencesEnfant, ContratCree, FicheEnfant, ParentsEnfant } from './screens/Fiche';
import { Avenant } from './screens/Avenant';
import { Confidentialite } from './screens/Confidentialite';
import { Mentions } from './screens/Mentions';
import { Conditions } from './screens/Conditions';
import { Historique } from './screens/Historique';
import { Controle } from './screens/Controle';
import { Conges } from './screens/Conges';
import { Fin } from './screens/Fin';
import { MesDocuments } from './screens/MesDocuments';
import { Fiscal } from './screens/Fiscal';
import { Sauvegarde } from './screens/Sauvegarde';
import { Pilote } from './screens/Pilote';
import { Reglages } from './screens/Reglages';
import { Regles } from './screens/Regles';
import { Simulateur } from './screens/Simulateur';
import { Installer, Welcome } from './screens/Welcome';
import { Guide } from './screens/Guide';
import { VIDEOS_PRETES } from './ui/VideoGuide';
import { Compte } from './screens/Compte';
import { useCloud } from './cloud-state';
import { acceptationConditions, conditionsAAccepter, MESSAGE_CONDITIONS } from './legal';

/** Bandeau sur tous les écrans quand le serveur a refusé un envoi (C-023) */
function RefusBanner() {
  const c = useCloud();
  if (!c.refus || c.status === 'off') return null;
  return (
    <div class="sync-banner" role="alert">
      <Icon name="alert" size={20} />
      <p>{c.refus}</p>
      <button type="button" onClick={() => { void import('./cloud').then((m) => m.retryRejected()).then((ok) => { if (!ok) toast('Pas encore envoyé. Vérifie le réseau, puis réessaie.'); }).catch(() => {}); }}>Réessayer</button>
    </div>
  );
}

/** Conditions d'utilisation changées : message aux utilisatrices déjà installées, jusqu'à leur accord (version et date gardées). */
function ConditionsBanner() {
  const s = useStore();
  if (isDemo() || !conditionsAAccepter(s.settings)) return null;
  return (
    <div class="sync-banner cond-banner" role="region" aria-label="Conditions d’utilisation">
      <Icon name="file" size={20} />
      <p>{MESSAGE_CONDITIONS}</p>
      <div class="cond-actions">
        <a class="cond-lire" href="#/conditions">Lire</a>
        <button type="button" onClick={() => { void saveSettings({ conditionsAcceptees: acceptationConditions() }).then(() => toast('Merci, c’est noté.', undefined, 'ok')); }}>J’accepte</button>
      </div>
    </div>
  );
}

function useHash(): string {
  const [h, setH] = useState(location.hash || '#/');
  useEffect(() => {
    const f = () => {
      setH(location.hash || '#/');
      window.scrollTo(0, 0);
      // Annonce le nouvel écran aux lecteurs d'écran : le focus va sur le titre.
      requestAnimationFrame(() => {
        const h1 = document.querySelector<HTMLElement>('.topbar h1, .welcome h1');
        if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
      });
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return h;
}

const TABS: { href: string; label: string; icon: IconName; match: (p: string) => boolean }[] = [
  { href: '#/', label: 'Aujourd’hui', icon: 'today', match: (p) => p === '' },
  { href: '#/carnet', label: 'Carnet', icon: 'carnet', match: (p) => p === 'carnet' },
  { href: '#/mois', label: 'Mois', icon: 'calendar', match: (p) => p === 'mois' || p === 'controle' },
  { href: '#/plus', label: 'Plus', icon: 'more', match: (p) => !['', 'carnet', 'mois', 'controle'].includes(p) },
];

export function App() {
  const s = useStore();
  const hash = useHash();
  // Les paramètres après « ? » (lien de simulation partagé) ne font pas partie du nom de l'écran.
  const parts = hash.replace(/^#\/?/, '').split('?')[0].split('/');
  const p = parts[0] ?? '';
  useEffect(() => { if (s.ready) logUsage('ecran', p || 'aujourdhui'); }, [p, s.ready]);
  useEffect(() => {
    const title = ({
      '': 'Aujourd’hui', carnet: 'Carnet', mois: 'Mois', plus: 'Plus', contrat: 'Contrat', avenant: 'Avenant', historique: 'Historique',
      controle: 'Contrôle du bulletin', conges: 'Congés', fin: 'Fin de contrat', fiscal: 'Impôts', documents: 'Mes documents', sauvegarde: 'Sauvegarde',
      pilote: 'Données du pilote', compte: 'Compte', reglages: 'Réglages', regles: 'Comment l’app calcule', confidentialite: 'Confidentialité', mentions: 'Mentions légales', conditions: 'Conditions d’utilisation', installer: 'Installer', simulateur: 'Simuler un accueil',
      guide: 'Vidéos', bienvenue: 'Bienvenue', ajout: 'Nouvel enfant accueilli', enfant: 'Fiche de l’enfant', 'contrat-cree': 'Contrat créé',
    } as Record<string, string>)[p];
    // Avant le compte, c'est le site public : titres pensés pour les moteurs de recherche.
    const site = s.ready && !s.settings.onboarded && !isDemo();
    if (site && p === 'simulateur') document.title = 'Simulateur du coût d’une assistante maternelle · Arvela';
    else if (site && p !== 'confidentialite' && p !== 'mentions' && p !== 'conditions') document.title = 'Arvela · L’app des assistantes maternelles';
    // T-118 : un écran sans nom donne « Arvela », jamais « Arvela · Arvela ».
    else document.title = title ? `${title} · Arvela` : 'Arvela';
  }, [p, s.ready, s.settings.onboarded]);

  // Lien parent ouvert depuis l'app (rare : il s'ouvre d'habitude seul, voir main.tsx)
  if (p === 'p' && parts[1]) { location.reload(); return null; }
  if (!s.ready) return null;
  if (!s.settings.onboarded && !isDemo()) {
    // La politique de confidentialité et les conditions d'utilisation restent lisibles avant la création du compte.
    if (p === 'confidentialite') return <><Confidentialite back="#/" /><Toaster /></>;
    if (p === 'mentions') return <><Mentions back="#/" /><Toaster /></>;
    if (p === 'conditions') return <><Conditions back="#/" /><Toaster /></>;
    if (p === 'simulateur') return <><Simulateur back="#/" connecte={false} /><Toaster /></>;
    return <><Welcome /><Toaster /></>;
  }

  const assistant = p === 'ajout' || (p === 'contrat' && (parts[1] === 'nouveau' || !parts[1]));
  let screen;
  switch (p) {
    case '': screen = <Today />; break;
    case 'carnet': screen = <Carnet key={hash} cid={parts[1]} />; break;
    case 'mois': screen = <Mois month={parts[1]} cid={parts[2]} />; break;
    case 'plus': screen = <Plus />; break;
    // T-122 : un nouveau contrat passe par l'assistant ; l'écran Contrat sert à corriger un contrat existant.
    case 'contrat': screen = parts[1] === 'nouveau' || !parts[1] ? <AjoutEnfant key={hash} familleDe={parts[2] === 'famille' ? parts[3] : undefined} /> : <Contrat key={parts[1]} id={parts[1]} section={parts[2] === 'planning' ? 'planning' : undefined} />; break;
    case 'ajout': screen = <AjoutEnfant key={hash} id={parts[1]} />; break;
    case 'contrat-cree': screen = <ContratCree id={parts[1]} />; break;
    case 'enfant': screen = parts[2] === 'parents' ? <ParentsEnfant key={hash} id={parts[1]} /> : parts[2] === 'absences' ? <AbsencesEnfant id={parts[1]} /> : <FicheEnfant id={parts[1]} />; break;
    case 'avenant': screen = <Avenant key={hash} cid={parts[1]} aid={parts[2] === 'nouveau' ? undefined : parts[2]} />; break;
    case 'historique': screen = <Historique id={parts[1]} />; break;
    case 'controle': screen = <Controle key={hash} cid={parts[1]} month={parts[2]} />; break;
    case 'conges': screen = <Conges />; break;
    case 'fin': screen = <Fin key={hash} id={parts[1]} />; break;
    case 'simulateur': screen = <Simulateur back="#/plus" connecte />; break;
    case 'fiscal': screen = <Fiscal />; break;
    case 'documents': screen = <MesDocuments />; break;
    case 'sauvegarde': screen = <Sauvegarde />; break;
    case 'pilote': screen = <Pilote />; break;
    case 'reglages': screen = <Reglages />; break;
    case 'compte': screen = isDemo() ? <Today /> : <Compte />; break;
    case 'regles': screen = <Regles />; break;
    case 'confidentialite': screen = <Confidentialite />; break;
    case 'mentions': screen = <Mentions />; break;
    case 'conditions': screen = <Conditions />; break;
    case 'installer': screen = <Installer />; break;
    case 'guide': screen = VIDEOS_PRETES ? <Guide /> : <Plus />; break;
    case 'bienvenue': screen = <Welcome />; break;
    default: screen = <Today />;
  }

  return (
    <>
      {isDemo() && (
        <div class="demo-banner" role="region" aria-label="Démonstration">
          <Icon name="info" size={20} />
          <span>Démonstration</span>
          <button onClick={async () => {
            setDemo(false);
            await deleteDatabase('pam-demo');
            location.hash = '#/';
            location.reload();
          }} aria-label="Quitter la démonstration">Quitter</button>
        </div>
      )}
      {!isDemo() && <RefusBanner />}
      <ConditionsBanner />
      <div class={assistant ? 'app sans-onglets' : 'app'}>
        {screen}
        {/* T-122 : pendant l'ajout d'un enfant, « Continuer » est le seul bouton principal (la croix du haut ferme, tout est gardé). */}
        {!assistant && <nav class="tabbar" aria-label="Navigation principale">
          {TABS.map((t) => (
            <a href={t.href} aria-current={t.match(p) ? 'page' : undefined}>
              <span class="tab-ico"><Icon name={t.icon} size={26} /></span>
              {t.label}
            </a>
          ))}
        </nav>}
      </div>
      <Toaster />
    </>
  );
}
