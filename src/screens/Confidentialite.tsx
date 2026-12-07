// Politique de confidentialité d'Arvela : ce qui est gardé, où, pourquoi, combien de temps, qui y accède, et comment agir.
// Réécrite après l'audit du 30 octobre 2026 (C-030, C-032, C-033, C-140, C-144, C-152, C-153, C-156, C-159).
import { toast } from '../store';
import { LEGAL, TEXTE_PARENTS } from '../legal';
import { shareText } from '../share';
import { Topbar } from '../ui/kit';
import { Icon } from '../ui/icons';

export function Confidentialite({ back = '#/plus' }: { back?: string }) {
  return (
    <>
      <Topbar title="Confidentialité" back={back} screen="confidentialite" />
      <main class="prose-page">
        <p class="muted">Mise à jour le {LEGAL.maj}. Arvela est en phase de test jusqu’au {LEGAL.finTest}.</p>

        <section class="card stack-sm">
          <h2>L’essentiel</h2>
          <p>Tes données servent à une seule chose : faire marcher l’app pour toi. Elles ne sont ni vendues, ni louées, ni utilisées pour de la publicité.</p>
          <p>Ce que tu saisis est rangé sur ton téléphone, avec une copie dans ton compte, hébergée à Paris. Aucun autre compte de l’app ne peut y accéder.</p>
          <p>Dans l’app, la mesure d’usage est allumée par défaut, sans ton nom ni ce que tu écris ; tu peux l’éteindre en un geste dans Plus › Réglages. Elle ne reçoit jamais ce que tu écris ou choisis : ni prénoms, ni noms, ni horaires, ni montants, ni carnet, ni motifs d’absence. L’écran n’est jamais enregistré.</p>
        </section>

        <section class="card stack-sm">
          <h2>Qui est responsable</h2>
          <p>{LEGAL.responsable}. Pour toute question sur tes données : {LEGAL.contact}. Voir aussi les <a href="#/mentions">mentions légales</a>.</p>
          <p>Pour les données des enfants et des parents que tu saisis, c’est toi qui décides de ce que tu notes, comme dans un cahier. Arvela les garde et les traite pour ton compte, uniquement pour faire marcher l’app. Les engagements d’Arvela pour ces données (contrat de l’article 28 du RGPD) sont dans les <a href="#/conditions">conditions d’utilisation</a>.</p>
        </section>

        <section class="card stack-sm">
          <h2>Qui peut voir tes données</h2>
          <p><b>Toi</b>, sur ton téléphone et dans ton compte.</p>
          <p><b>L’éditeur d’Arvela (YKM)</b> peut techniquement accéder à la copie en ligne, comme pour tout service en ligne. Il s’engage à ne la consulter qu’avec ton accord, au cas par cas, pour t’aider à résoudre un problème. Le comptage des totaux de la nuit se fait sans personne : il n’en voit que les nombres. Il lit en revanche tes remarques « Ça coince » et, sauf si tu l’as éteinte, la mesure d’usage.</p>
          <p><b>Une analyse automatique chaque semaine</b> : un assistant d’intelligence artificielle (Claude, de la société Anthropic), lancé par l’éditeur, lit la mesure d’usage pour en faire un résumé. Il ne lit ni tes contrats, ni tes journées, ni ton carnet.</p>
          <p><b>Les prestataires techniques</b> : Google (hébergement et comptes), PostHog (mesure d’usage) et OVHcloud (e-mails de contact@arvela.fr et de la copie scellée), qui traitent les données pour le compte d’Arvela. Avant d’ajouter ou de changer un prestataire qui touche aux données que tu saisis, Arvela te prévient au moins 15 jours avant, par e-mail à l’adresse de ton compte.</p>
          <p><b>Des relecteurs de sécurité</b>, mandatés par l’éditeur, peuvent lire le code et les réglages des services. Ils ne lisent pas tes données.</p>
        </section>

        <section class="card stack-sm">
          <h2>Ce qui est gardé, où et pourquoi</h2>
          <h3>Ton compte</h3>
          <p>Ton adresse e-mail et ton mot de passe, pour te connecter et retrouver tes données sur un autre appareil. Ils sont gérés par Google Firebase Authentication (société Google Ireland Limited), un service qui fonctionne depuis les États-Unis. Google garde aussi l’adresse internet de connexion quelques semaines, pour la sécurité.</p>
          <h3>Ce que tu saisis</h3>
          <p>Les contrats (prénom de l’enfant, nom de la famille, horaires, taux, indemnités, avenants), les journées (arrivées, départs, absences et leur motif, sans diagnostic), tes congés et absences (avec leur motif quand le calcul en a besoin : congé maternité, paternité ou de naissance, accident du travail ou maladie professionnelle, formation obligatoire, absence payée et si les parents la comptent pour les congés, sans aucun arrêt ni certificat ; l’examen médical de grossesse n’est jamais envoyé : en ligne, c’est une « absence payée » sans motif ; les parents voient seulement « absente »), les chiffres des bulletins que tu contrôles, le carnet de liaison, tes remarques « Ça coince » et tes réglages.</p>
          <p>Tout est d’abord enregistré sur ton téléphone. Une copie est gardée dans ta base Google Firebase, hébergée à Paris. Elle permet de retrouver tes données si tu changes de téléphone. Des règles de sécurité empêchent tout autre compte de la lire. Chaque nuit, des totaux anonymes sont calculés, comme le nombre de comptes : seuls ces nombres sont gardés, dans PostHog, sans rien qui te désigne.</p>
          <p>Les fichiers PDF des bulletins sont lus sur ton téléphone et ne sont pas envoyés : seuls les chiffres que tu enregistres sont gardés.</p>
          <h3>Ce qui est chiffré de bout en bout</h3>
          <p>Le carnet de liaison (toutes les notes : soins, températures, médicaments, repas, sommeil, notes libres), la case « Enfant en situation de handicap ou de maladie » et le secret et le code du lien des parents sont chiffrés sur ton téléphone avant de partir (AES-GCM 256 bits, Web Crypto du navigateur). La clé vient de ta clé de secours, qui reste sur tes appareils : ni Arvela, ni Google, ni personne d’autre ne peut lire ces données dans ta copie en ligne, sauf si tu demandes à Arvela de récupérer ta clé par la copie scellée décrite plus bas. En ligne restent lisibles l’enfant, la date et l’heure d’une note, pas son contenu. Limite : les sauvegardes quotidiennes de la base faites avant ce chiffrement gardent ces données en clair jusqu’à 98 jours, et les copies techniques de Google jusqu’à 180 jours.</p>
          <p>Ta clé de secours (26 lettres et chiffres) s’affiche dans Plus › Compte. Elle permet de lire ces données sur un nouvel appareil. Pour ne pas la perdre, Plus › Compte propose : une clé d’accès Face ID ou empreinte (le téléphone tire de cette clé d’accès, après Face ID, un secret qui chiffre ta clé de secours ; la clé d’accès est copiée par Apple dans le trousseau iCloud, ou par Google dans son gestionnaire de mots de passe ; Arvela ne reçoit que le résultat chiffré ; sur un nouveau téléphone relié au même compte Apple ou Google et connecté à ton compte Arvela, Face ID suffit ; quiconque peut déverrouiller un appareil relié à ce compte Apple ou Google et se connecter à ton compte Arvela peut donc ouvrir ces données) ; l’envoi de la clé à toi-même par e-mail (ta messagerie, rien ne passe par Arvela) ; l’impression ; un fichier.</p>
          <p>Copie scellée chez Arvela (quand elle est en place : Plus › Compte, « Copie Arvela : oui ») : ta clé de secours est aussi chiffrée sur ton téléphone avec la clé publique d’une clé Google Cloud KMS de niveau HSM (boîtier matériel), à Paris. Cette copie ne s’ouvre que si tu le demandes depuis ton compte, avec une adresse e-mail confirmée, 72 heures après ta demande (annulable depuis chacun de tes téléphones), avec un e-mail à chaque demande, annulation et ouverture ; si l’adresse du compte change, l’ancienne est prévenue et aucune demande n’est possible pendant 72 heures ; chaque étape est tracée, puis effacée avec ton compte. Arvela ne s’en sert jamais autrement. Limite : la personne qui contrôle les comptes d’administration d’Arvela pourrait techniquement la faire ouvrir ; Arvela protège ces comptes (double authentification) et s’engage à ne jamais le faire.</p>
          <p><b>Si tu perds ta clé de secours et tous tes appareils, sans Face ID utilisable ni copie scellée en place, le carnet et la case handicap ne peuvent plus être lus, par personne.</b> Le reste (contrats, journées, absences, montants) se retrouve toujours avec ton compte, car le calcul de la paie en a besoin.</p>
          <h3>Le carnet de liaison</h3>
          <p>Les soins (température, médicament, petite chute) touchent à la santé de l’enfant. Ne les note qu’avec l’accord écrit des parents (RGPD, article 9.2.a) : le message prêt à envoyer, plus bas, le leur demande ; l’app te demande de confirmer cet accord à la première note de soin d’un enfant, et garde sa date. S’ils le retirent, tu le dis dans la fiche de l’enfant : ses notes de santé sont effacées. Le carnet ne remplace pas le registre des médicaments que tu dois tenir.</p>
          <h3>Le lien pour les parents (seulement si tu le crées)</h3>
          <p>Depuis la fiche d’un enfant, tu peux créer un lien privé pour ses parents. Ils y voient son prénom, ton prénom, les arrivées, départs et absences des 7 derniers jours, le carnet de ces 7 jours, et les montants du mois et du mois précédent (contrat terminé : ses deux derniers mois). Ni le nom de la famille, ni les autres enfants.</p>
          <p>Ces informations sont chiffrées sur ton téléphone avant de partir. La copie en ligne (Google Firebase, à Paris) ne peut être lue qu’avec le lien et le code à 4 chiffres que tu donnes de vive voix. Le secret du lien et le code sont gardés dans ton compte, chiffrés de bout en bout avec ta clé de secours : Arvela ne peut pas les lire. Les soins et températures n’apparaissent sur le lien que si les parents ont donné leur accord écrit. Le code protège d’un lien transféré par erreur ; il ne résiste pas longtemps à quelqu’un qui aurait le lien et s’acharnerait : ne publie jamais le lien.</p>
          <p>À la fin d’un contrat, le lien se ferme seul deux mois après la déclaration du dernier mois. Tu es prévenue 7 jours avant et tu peux le garder un mois de plus.</p>
          <p>Couper le lien (ou supprimer le contrat, ou ton compte) efface tout de suite le contenu de la copie en ligne. Il ne reste qu’une trace vide (le numéro du lien, le numéro technique de ton compte et une date) pour que personne ne puisse recréer le lien.</p>
          <h3>Les documents du contrat (seulement si tu en ajoutes)</h3>
          <p>Photo ou PDF ajouté sur la fiche d’un enfant : chiffré sur ton téléphone avant l’envoi, stocké à Paris (Google Firebase), illisible pour Arvela. Un document supprimé est effacé en ligne.</p>
          <h3>Les rappels d’arrivée et de départ (dès que ton téléphone les autorise)</h3>
          <p>Ton téléphone calcule les rappels et envoie à Arvela le jour, l’heure prévue et le nombre d’enfants, sans prénom. Le serveur à Paris les fait partir par Google Firebase, puis par le service de notification de ton téléphone (Apple ou Google), qui ne peut pas les lire. Chaque rappel est effacé dès l’envoi. Couper les rappels dans Réglages efface tout.</p>
          <h3>La mesure d’usage (sauf si tu l’éteins)</h3>
          <p>Quand tu utilises l’app (jamais sur le site avant ton inscription, ni sur la page des parents), pour savoir ce qui sert et ce qui coince, elle envoie à PostHog (serveurs en Europe, à Francfort) le nom des écrans ouverts et des gestes faits (par exemple « arrivée pointée », « mois envoyé », ou le type d’une erreur affichée, jamais son texte), la version de l’app, un identifiant tiré au hasard, et les caractéristiques techniques que PostHog relève lui-même : modèle de téléphone, système, navigateur, taille d’écran, langue et fuseau horaire. Rien de ce que tu écris ou choisis n’est envoyé, l’écran n’est jamais enregistré, l’adresse internet de ton téléphone n’est pas gardée et aucune localisation n’en est tirée. Ces données ne sont jamais reliées à ton compte ni à d’autres données, et ne servent qu’à des statistiques pour Arvela. L’identifiant est renouvelé au moins tous les 13 mois.</p><p>Arvela applique les conditions fixées par la CNIL pour la mesure d’audience sans consentement ; ce choix est en cours de vérification par un juriste. La mesure repose sur l’intérêt légitime d’Arvela à améliorer l’app. Tu peux t’y opposer à tout moment : éteins-la dans Plus › Réglages ; l’envoi s’arrête et l’identifiant est effacé du téléphone.</p>
          <h3>La dictée</h3>
          <p>Si tu dictes avec le micro du clavier, c’est ton téléphone qui transcrit ta voix : selon tes réglages, Apple ou Google peut recevoir l’enregistrement. Arvela ne reçoit que le texte.</p>
          <h3>L’hébergement du site</h3>
          <p>Le site arvela.fr est servi par Google Firebase Hosting, qui garde l’adresse internet des visites quelques mois pour détecter les abus.</p>
          <h3>La protection contre les robots</h3>
          <p>Pour que seule l’app puisse utiliser ton compte et ta base, Arvela utilise Firebase App Check avec reCAPTCHA Enterprise (Google Cloud). Quand l’app se connecte au service en ligne, reCAPTCHA observe de façon invisible des signaux techniques du navigateur pour vérifier qu’il ne s’agit pas d’un robot. Google agit pour le compte d’Arvela et n’utilise pas ces données pour la publicité. Le jeton de vérification est gardé sur ton téléphone 7 jours au plus.</p>
        </section>

        <section class="card stack-sm">
          <h2>Pourquoi Arvela a le droit de traiter ces données</h2>
          <p><b>Ton compte :</b> parce que tu as accepté les <a href="#/conditions">conditions d’utilisation</a> (contrat).</p>
          <p><b>La protection contre les robots et les journaux du site :</b> pour la sécurité (intérêt légitime).</p>
          <p><b>Tes remarques « Ça coince » :</b> pour corriger l’app (intérêt légitime).</p>
          <p>Tu peux t’opposer à ces deux derniers ou demander d’en limiter l’usage en écrivant à {LEGAL.email}.</p>
          <p><b>Ce que tu saisis sur les enfants et les parents :</b> c’est toi qui décides ; Arvela le traite pour ton compte, selon le contrat des conditions d’utilisation.</p>
        </section>

        <section class="card stack-sm">
          <h2>Combien de temps</h2>
          <p><b>Ton compte et ce que tu saisis :</b> tant que ton compte existe. Si tu supprimes ton compte, la copie en ligne est effacée tout de suite. Elle disparaît des sauvegardes quotidiennes d’Arvela sous 98 jours, et Google l’efface de ses propres copies techniques sous 180 jours au plus.</p>
          <p><b>Le carnet et la case handicap ou maladie :</b> effacés automatiquement, sur ton téléphone et en ligne, 5 ans après la fin du dernier contrat de l’enfant. Cette durée couvre le délai de prescription de droit commun (article 2224 du Code civil), pour te protéger en cas de litige ; la CNIL recommande 3 ans au plus aux crèches. Puis ils disparaissent des sauvegardes sous 98 jours.</p>
          <p><b>Le lien pour les parents :</b> tant que tu ne le coupes pas. Son contenu est effacé avec le contrat ou le compte ; la trace vide qui empêche de le recréer reste, sans contenu.</p>
          <p><b>Les rappels :</b> effacés dès l’envoi ; l’adresse de notification du téléphone, quand tu coupes les rappels, te déconnectes ou après 60 jours sans ouvrir l’app.</p>
          <p><b>La mesure d’usage :</b> les événements sont gardés 1 an au plus (la CNIL recommande 25 mois au plus).</p>
          <p><b>Sur ton téléphone :</b> tant que tu gardes l’app. Tu restes libre de tout effacer.</p>
          <p><b>À la fin du test, le {LEGAL.finTest} :</b> l’éditeur te demande si tu veux continuer. Si tu arrêtes, tu fais d’abord une sauvegarde (Plus › Sauvegarde), puis ta copie en ligne et ta mesure d’usage sont effacées sous 30 jours.</p>
        </section>

        <section class="card stack-sm">
          <h2>Où vont les données hors d’Europe</h2>
          <p>La base de données est à Paris et la mesure d’usage à Francfort. La connexion au compte passe par Google aux États-Unis. Le résumé hebdomadaire de la mesure d’usage passe par Anthropic, aux États-Unis, sous forme de statistiques seulement. Google est certifié au cadre de protection des données entre l’Union européenne et les États-Unis (le « Data Privacy Framework »), qui autorise ce transfert. PostHog et Google sont des sociétés américaines : la loi américaine peut leur demander l’accès à des données, même stockées en Europe.</p>
        </section>

        <section class="card stack-sm">
          <h2>Tes droits et comment les exercer</h2>
          <p><b>Consulter et emporter tes données :</b> Plus › Sauvegarde crée un fichier complet que tu gardes où tu veux.</p>
          <p><b>Corriger :</b> directement dans l’app.</p>
          <p><b>Effacer :</b> Plus › Compte › Supprimer mon compte efface la copie en ligne. Tu peux aussi effacer les données du téléphone en supprimant l’app. Pour effacer ta mesure d’usage déjà envoyée, écris à {LEGAL.email}.</p>
          <p><b>T’opposer à la mesure d’usage :</b> éteins-la dans Plus › Réglages.</p>
          <p><b>Toute autre demande :</b> {LEGAL.contact}.</p>
          <p>Si tu estimes que tes droits ne sont pas respectés, tu peux saisir la CNIL (Commission nationale de l’informatique et des libertés), l’autorité française chargée des données personnelles, sur cnil.fr.</p>
        </section>

        <section class="card stack-sm">
          <h2>Stockage sur l’appareil</h2>
          <p>Arvela n’utilise pas de cookies publicitaires. L’app garde tes données et tes préférences dans la mémoire de ton téléphone. Sauf si tu l’as éteinte, la mesure d’usage y garde aussi un identifiant tiré au hasard, renouvelé au moins tous les 13 mois et effacé dès que tu l’éteins. Quand tu utilises ton compte, la protection contre les robots y dépose un jeton de vérification et un cookie technique de reCAPTCHA, nécessaires à la sécurité et sans usage publicitaire.</p>
        </section>

        <section class="card stack-sm">
          <h2>Informer les parents et leur demander leur accord</h2>
          <p>Les parents qui t’emploient doivent savoir que tu notes les informations de leur enfant dans une app. Pour le carnet de liaison, il te faut leur accord écrit. Voici un message prêt à leur envoyer : garde leur réponse.</p>
          <blockquote class="quote-box">{TEXTE_PARENTS.split('\n\n').map((p) => <p>{p}</p>)}</blockquote>
          <button class="btn btn-secondary btn-block" onClick={async () => {
            const r = await shareText(TEXTE_PARENTS);
            if (r === 'copied') toast('Message copié : colle-le dans ton message aux parents.');
            else if (r === 'failed') toast('Impossible de copier le message sur cet appareil.');
          }}><Icon name="share" />Envoyer ce message aux parents</button>
        </section>

        <section class="card stack-sm">
          <h2>Changements</h2>
          <p>Si cette politique change, la nouvelle version sera affichée ici avec sa date. En cas de changement important, l’app te prévient.</p>
        </section>
      </main>
    </>
  );
}
