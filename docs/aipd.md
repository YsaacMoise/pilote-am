# Analyse d’impact relative à la protection des données (AIPD) d’Arvela

Méthode : celle de la CNIL (guides « AIPD 1 : la méthode », « AIPD 2 : les modèles », « AIPD 3 : les bases de connaissances », et logiciel PIA), dans une version courte et proportionnée à un service gratuit édité par un particulier. Quatre étapes : contexte, principes fondamentaux, risques, validation.

Réalisée le 4 novembre 2026 par l’éditeur, mise à jour le 21 novembre 2026 (demande de fusion n° 52, section 2 bis), avant l’ouverture des inscriptions à toutes les assistantes maternelles. Faite à partir du code (branche `volet-legal`) et de la configuration décrite dans AUDIT-SUIVI.md. Pièces liées : docs/registre-des-traitements.md (registre), écran Conditions d’utilisation (contrat de l’article 28), docs/points-a-faire-valider.md (questions au juriste).

## Pourquoi une AIPD

L’article 35 du RGPD impose une AIPD quand un traitement est susceptible d’engendrer un risque élevé. Les lignes directrices du G29 (WP248 rév. 01), reprises par la CNIL, donnent neuf critères ; deux critères remplis rendent l’analyse en principe nécessaire. Ici, deux critères sont remplis :

1. **Personnes vulnérables** : les données portent sur des enfants en bas âge.
2. **Données sensibles** : le carnet de liaison permet de noter des soins (température, médicament donné sur ordonnance, lavage de nez, crème, plaie désinfectée) et des incidents (chute, bosse, morsure, vomissement, saignement de nez) ; les journées notent si l’enfant est absent parce que malade ; le contrat peut indiquer un enfant en situation de handicap ou de maladie (abattement fiscal majoré) ; l’AM note ses propres arrêts (« je suis malade »). Depuis la demande n° 52 (21/11/2026) : le motif de fin de contrat peut être une inaptitude de l’AM, d’origine professionnelle ou non ; le nombre de jours d’un événement familial peut laisser deviner sa nature (annonce d’un handicap, d’une pathologie chronique ou d’un cancer chez un enfant de l’AM, décès d’un enfant). Ce sont des données de santé au sens de l’article 4.15, ou des données qui peuvent en révéler (voir 2 bis).

Les autres critères ne sont pas remplis : pas de profilage ni de décision automatique sur les personnes, pas de surveillance, pas de croisement de fichiers, pas de technologie nouvelle au sens du G29, pas d’échelle importante à ce jour.

**Qui fait l’analyse.** Pour les données des enfants et des parents, le responsable de traitement est l’assistante maternelle (choix retenu, point 1 à faire valider). Une AM seule ne peut pas analyser un logiciel qu’elle ne maîtrise pas. Arvela, comme sous-traitant, l’aide (article 28.3.f) : cette AIPD porte sur l’ensemble du service et est remise à toute utilisatrice qui la demande. Elle couvre aussi les traitements dont Arvela est responsable (compte, mesure d’usage, protection anti-robots).

---

## 1. Contexte

### Vue d’ensemble

Arvela est une application web installable (arvela.fr) pour les assistantes maternelles agréées, employées par des particuliers. Elle sert à pointer les arrivées et départs, tenir un carnet de liaison, calculer les montants à déclarer sur Pajemploi, suivre les congés, préparer une fin de contrat et estimer l’abattement fiscal. L’AM peut ouvrir aux parents un lien privé et chiffré pour suivre la journée de leur enfant.

Le service est gratuit, en phase de test jusqu’au 31 janvier 2027, édité par un particulier (YKM) qui est seul à administrer le projet.

### Données, processus et supports

| Étape | Données | Support |
|---|---|---|
| Saisie | Contrats, journées, absences, carnet, congés de l’AM, chiffres des bulletins, réglages | Téléphone de l’AM (IndexedDB), 7 copies automatiques locales |
| Copie en ligne (si compte) | Les mêmes, document par document | Google Firestore, Paris (europe-west9) |
| Sauvegarde | Toute la base | Sauvegarde quotidienne Firestore, 98 jours |
| Lien parent | Instantané de 7 jours chiffré sur le téléphone | Firestore, collection `partages` ; lu dans le navigateur des parents |
| Compte | Adresse e-mail, mot de passe, journaux de connexion | Firebase Authentication (États-Unis) |
| Mesure d’usage (utilisatrices inscrites seulement, demande de fusion n° 44) | Noms d’événements et d’écrans, version, identifiant au hasard (données pseudonymes), caractéristiques techniques | PostHog, Francfort ; résumé hebdomadaire par Claude (Anthropic) à partir de statistiques agrégées seulement |
| Anti-robots | Signaux techniques du navigateur | reCAPTCHA Enterprise (Google) |
| Bulletins PDF | Lus sur le téléphone, jamais envoyés | Téléphone |

**Mise à jour du 21/11/2026 (T-048, pointage).** La mesure d’usage reçoit huit nouveaux noms d’événements : `arrivee_heure_prevue`, `arrivee_maintenant_tardive`, `arrivee_autre_heure`, `depart_heure_prevue`, `depart_maintenant_tardif`, `depart_autre_heure`, `heure_corrigee_arrivee` et `heure_corrigee_depart`. Aucune nouvelle donnée n’est collectée : ce sont des noms fixes, sans heure, sans nom, sans identifiant. L’analyse des risques ne change pas.

Le détail des données, des destinataires et des durées est dans le registre.

---

## 2. Principes fondamentaux

### Proportionnalité et nécessité

| Principe | Constat | Appréciation |
|---|---|---|
| Finalités déterminées et légitimes | Gestion de l’accueil et de la paie par l’AM ; information des parents ; fonctionnement, sécurité et amélioration du service par Arvela. Aucune publicité, aucune revente, aucune réutilisation (Conditions, partie article 28) | Satisfaisant |
| Bases légales | Pour l’AM : exécution des contrats de travail et obligations de déclaration (paie, congés, fin de contrat) ; pour les données de santé du carnet, accord écrit des parents (article 9.2.a), demandé par le message prêt à envoyer de la politique de confidentialité. Pour Arvela : contrat (compte), intérêt légitime (mesure d’usage, anti-robots, journaux) | Satisfaisant, sous réserve : le motif « malade » d’une absence et la case handicap ou maladie servent au calcul de la paie et de l’abattement, sans accord écrit prévu. Mesure prévue n° 9. Depuis la n° 52 : données de la paie et de la fin de contrat de l’AM elle-même (section 2 bis), base proposée article 6.1.b et 6.1.c, et article 9.2.b pour l’inaptitude ; à faire valider (mesure n° 16) |
| Minimisation | Prénom de l’enfant seulement ; pas de date de naissance, d’adresse, de numéro de sécurité sociale ; coordonnées du parent employeur (e-mail, téléphone) facultatives depuis la T-122, jamais montrées aux parents ni envoyées à la mesure d’usage ; absences « sans diagnostic » ; listes fermées pour les soins ; PDF jamais envoyés ; lien parent limité à 7 jours, sans nom de famille ; mesure d’usage sans contenu saisi. Depuis le 21/11/2026 (décision du DG, « sans la raison ») : ni la nature d’un événement familial ni le type d’une absence non gérée ne sont gardés, seulement le nombre de jours ou les dates ; âge de l’AM réduit à une case (« moins de 21 ans le 30 avril »), sans date de naissance ; lieu de travail réduit au numéro du département où l’AM accueille l’enfant (T-079 ; les réponses Alsace-Moselle et Mayotte en sont déduites), sans adresse ni commune | Satisfaisant. Reste un risque : les notes libres du carnet et le champ « médicament » peuvent recevoir plus que nécessaire (rappel dans l’app : le carnet ne remplace pas le registre des médicaments) |
| Exactitude | Correction possible à tout moment ; conflits entre appareils gérés sans perte silencieuse (C-023) | Satisfaisant |
| Durées de conservation | En ligne : tant que le compte existe, effacement immédiat à la suppression, 98 jours dans les sauvegardes. Aucune purge automatique du carnet ni des contrats terminés : la conservation dépend de l’AM. Aucune durée pour un compte abandonné (R-8). Les pierres tombales des liens coupés (identifiant, uid, date, sans contenu, n° 45) sont gardées sans limite | **À améliorer** : mesures prévues n° 4, 14 et 15 |

### Droits des personnes

| Droit | Mise en œuvre | Appréciation |
|---|---|---|
| Information de l’AM | Politique de confidentialité, Conditions d’utilisation, mentions légales, lisibles avant le compte ; phrase d’acceptation à la création du compte, accord enregistré (version et date) dans les réglages copiés dans le compte ; message aux comptes existants jusqu’à leur accord | Satisfaisant |
| Information des parents | Message prêt à envoyer (politique de confidentialité), qui décrit les données, l’hébergement et l’accès possible de l’éditeur | Satisfaisant si l’AM l’envoie ; l’app ne le vérifie pas |
| Accord pour le carnet | Demandé par écrit par l’AM, réponse gardée par elle ; retrait possible, l’AM supprime alors le carnet | Satisfaisant, à la charge de l’AM |
| Accès et portabilité | Plus › Sauvegarde : fichier complet ; les parents voient les 7 derniers jours par le lien | Satisfaisant |
| Rectification et effacement | Dans l’app ; suppression du compte en un geste avec mot de passe ; effacement des événements de mesure sur demande | Satisfaisant ; effacement automatique des événements de mesure non prévu (C-157), sans lien avec le compte dans le nouveau réglage |
| Opposition | Mesure d’usage coupée en un geste dans Réglages | Satisfaisant |
| Sous-traitance | Contrat de l’article 28 dans les Conditions ; accords de traitement Google et PostHog ; cadre Anthropic non établi (mesure n° 7) | Partiel |
| Transferts hors UE | Authentification aux États-Unis ; accès possible de sociétés américaines. Garanties : Data Privacy Framework et clauses contractuelles types | Acceptable ; l’information est donnée |

### 2 bis. Données ajoutées par la demande de fusion n° 52 (mise à jour du 21 novembre 2026)

Le détail, donnée par donnée (catégorie, finalité, ce qui n’est pas gardé, contenu du lien des parents), est dans le registre, fiche B1 bis. Toutes servent au même but : **calculer la paie et la fin de contrat** selon la convention collective et le Code du travail. Toutes suivent les durées de B1 (tant que le compte existe ou jusqu’à effacement par l’AM ; sauvegardes 98 jours).

| Donnée | Données sensibles ? | Minimisation | Base légale proposée (pour l’AM) | Sur le lien des parents |
|---|---|---|---|---|
| Absence « événement familial » et nombre de jours payés prévus | Le nombre de jours peut révéler la nature (liste complète sous ce tableau). Traitée comme sensible | Nature choisie à l’écran pour proposer la durée, puis oubliée : ni enregistrée, ni envoyée, ni affichée. Les saisies d’avant sont ramenées à cette forme au chargement (src/engine/absences.ts) | 6.1.b et 6.1.c (paie selon la convention, article 48.1.3.1.1, et L3142-4) ; exception de l’article 9.2 à choisir (9.2.b ou 9.2.a), à faire valider (mesure 16) | « [prénom] absente » ; montants du mois, sans raison |
| Lien « suite de » entre deux absences « événement familial » (`suiteDe`) | Non : identifiant interne, ne révèle pas la raison | Posé seulement si l’AM répond « oui » à « C’est la suite de l’absence du … ? » ; aucun texte | 6.1.b (durée comptée par événement, article 48.1.3.1.1) | Rien |
| T-104 (décision du DG du 22/11/2026) : **raison** d’une absence de l’AM : congé maternité, congé paternité et d’accueil de l’enfant, congé supplémentaire de naissance, accident du travail ou maladie professionnelle ; pour celui-ci, sa **nature** (accident du travail, accident de trajet, maladie professionnelle) et la réponse « le premier jour est le jour de l’accident » ; dates (`leaves`, `type`, `atmp`, `jourAccident`) | **Oui** : la maternité révèle une grossesse, l’accident du travail ou la maladie professionnelle un état de santé | Raison, nature et dates seulement : ni arrêt de travail, ni certificat, ni diagnostic, ni pièce. Les anciennes saisies « non gérée » (sans raison) restent lues ; l’app demande la raison une fois. Hébergement de données de santé (CSP L1111-8) non applicable : la raison n’est pas recueillie « à l’occasion d’activités de prévention, de diagnostic, de soins ou de suivi social et médico-social » (regles/t104-absences-protegees.md) | 6.1.b et 6.1.c (paie : convention 48.1.2, 49, 64.1, 111 ; C. trav. L1225-4, L3141-5 ; CSS L433-1) ; 9.2.b (droits de la personne concernée en droit du travail et de la sécurité sociale), comme pour l’inaptitude | « [prénom] absente » ; montants du mois, sans raison (lien, texte copié, relevé) |
| T-109 : absences payées de l’AM « formation obligatoire » et **« absence payée »** (`leaves`, `type: formation` ou `remuneree`) ; dates ; pour l’absence payée, `comptePourConges` (oui ou non) | Non pour la formation et pour l’absence payée « non comptée ». **À traiter comme sensible** pour l’absence payée « comptée » (`comptePourConges` : oui) : « oui » vient de l’examen de grossesse ou de l’accord des parents ; comme Oui n’est pas le choix par défaut, il peut laisser supposer un examen, sans le prouver (RGPD, article 9 ; CJUE, 01/08/2022, C-184/20) | Type, dates et une réponse oui ou non : ni certificat, ni pièce. La formation compte dans le seuil des heures (L6321-2) ; l’absence payée, non (C. trav. L1225-16 pour l’examen). Congés : l’absence payée compte seulement si les parents l’acceptent (CCN 48.1.1.2 ; L3141-5) ; l’examen, toujours (L1225-16) | 6.1.b et 6.1.c (paie : CASF L423-5, L423-2 ; C. trav. L1225-16, L6321-2) ; 9.2.b pour l’absence payée « comptée », comme la maternité | « [prénom] absente » ; relevé : « Absente » pour l’absence payée |
| T-109 (décision du DG du 26/11/2026) : **examen médical de grossesse** | Le motif révèle une grossesse : il **n’est jamais envoyé en ligne**. Il reste seulement sur le téléphone de l’AM | En ligne : « absence payée » (identifiant, type `remuneree`, dates, `comptePourConges` : oui), sans motif ni champ propre. Cette forme, « absence payée, comptée pour les congés », est partagée avec les autres absences payées que les parents acceptent de compter ; comme ce choix n’est pas celui par défaut, elle peut laisser supposer un examen, sans le prouver : donnée à traiter comme sensible (RGPD, article 9 ; CJUE, 01/08/2022, C-184/20) ; même paie (second moteur à 0 désaccord). Une version déjà envoyée sous l’ancien type est corrigée au chargement, à l’enregistrement et à l’envoi | Hors base en ligne | « [prénom] absente » ; relevé : « Absente » |
| Case « moins de 21 ans le 30 avril » | Non (indice d’âge) | Pas de date de naissance | 6.1.b (congés pour enfants à charge, L3141-8) | Rien |
| Motif de fin, dates de la lettre, réponse sur le préavis | **Oui pour l’inaptitude** (voir ci-dessous). Faute grave reprochée et décès de l’enfant : données à forte charge personnelle | Aucun diagnostic, aucun avis médical demandé ; une seule réponse dans une liste fermée | 6.1.b et 6.1.c ; pour l’inaptitude, 9.2.b (droits de la personne concernée en droit du travail) | Rien |
| T-109 (décision de la direction du 26/11/2026) : **aucune donnée sur la grossesse** à la démission | Sans objet : la question n’est plus posée ; rien n’est enregistré qui en dépende (ni réponse, ni résultat qui la code : une donnée qui permet de déduire une donnée sensible est sensible, CJUE, 01/08/2022, C-184/20). Les anciens champs `grossesse` et `sommeDuePreavis` sont retirés à la lecture, à l’enregistrement et à l’envoi | L’écran dit les deux cas en texte (montant demandable ; rien dû en cas de grossesse, L1225-34) | — | Rien |
| T-109 : `rupture.cumulCpPreavis`, `rupture.sinistre`, `rupture.termeSinistre`, `cddEssaiFin`, `rateBrut`, `accord48h`, `essaiAutreEnfant`, `cddCasRemplacement` | Non (aucun ne dépend d’une donnée de santé) | Réponses oui ou non, dates et taux, demandées seulement dans leur cas | 6.1.b et 6.1.c (paie et fin du contrat) | Rien, sauf le brut dans les montants du mois |
| T-109 : « sept jours ouvrés » d’un événement familial d’avant 2022 : `joursEvenement` = 7, comme tout événement ; jours ouvrés comptés au calcul sur le planning de chaque contrat | Comme tout nombre de jours : peut laisser deviner la nature (liste complète du registre, fiche B1 bis, dont 7, 8 et 9). **Aucun champ propre à ce cas** : les anciennes marques `joursOuvres` et `joursEvenementContrat` sont retirées | Seulement un nombre | 6.1.b (L3142-4) | Rien |
| Alsace-Moselle, Mayotte, accueil occasionnel | Non | Numéro du département (Alsace-Moselle et Mayotte déduites) et réponse oui ou non pour l’accueil occasionnel, sans adresse ni commune. T-104 : accueil occasionnel, **périodes d’accueil** (dates et horaires prévus, `accueils`) | 6.1.b (paie de l’accueil occasionnel, convention 98.2, 109.3, 102.1.2.3) | Montants du mois |
| T-122 : contact du parent employeur (`parentEmail`, `parentTel`), facultatif ; département du profil de l’AM (`Settings.departement`) | Non | Ni adresse postale, ni numéro Pajemploi, ni autre membre de la famille ; rien n’est obligatoire | 6.1.b (exécution du contrat de travail : joindre l’employeur) et 6.1.f (ne pas redemander le département) | Rien : ni page des parents, ni mesure d’usage, ni export du pilote |
| CDD : date de fin prévue ou fin de la durée minimale (`cddTerme`, `cddTermeImprecis`), motif « remplacement » ou « autre » (`cddMotif`) (T-076) | Non. Le motif « remplacement » dit qu’une autre AM est absente, sans qui ni pourquoi | Ni nom de la personne remplacée, ni raison de son absence | 6.1.b et 6.1.c (paie du CDD, L1242-14 ; contrôles L1242-7, L1243-11) | Montants du mois |
| Fin d’un CDD : motif `fin_cdd`, dernier jour, `rupture.finCdd` (T-076) | Faute grave : forte charge personnelle. **Pas de donnée de santé** : décision D17 du 22/11/2026, les fins non gérées (dont l’inaptitude) ne sont jamais enregistrées | Liste fermée ; fins non gérées et « je continue en CDI » jamais gardées | 6.1.b et 6.1.c (indemnité de fin de contrat, L1243-8, L1243-10) | Rien |
| Horaires variables : forme (`pvForme`), semaines types et ancrage (`cycle`, `cycleAncre`) ou planning de chaque semaine (`planningsSemaines`), heures payées par mois (`heuresMensualisees`) (T-076) | Non sensibles, mais les plannings datés disent quand l’enfant est confié ou non | Seulement les heures d’accueil prévues, rien sur la famille hors de l’accueil | 6.1.b (salaire, HC, déductions et congés sur les heures prévues, articles 96.4, 98.1.2, 111) | Plages prévues des 7 derniers jours, montants du mois |
| Puissance fiscale ; trajet partagé et nombre d’enfants dans la voiture | Non | Ni immatriculation, ni prénoms des autres enfants, ni familles | 6.1.b (barème kilométrique ; partage au prorata, article 113) | Montant des kilomètres ; mois « non calculé » tant qu’une réponse manque |
| T-103 : dates du certificat médical d’un jour « malade, avec certificat » (`certifDu`, `certifAu`) ; origine des jours d’enfant malade déjà retenus (`maladieDeduitsLongue`) | Santé de l’enfant accueilli, déjà dite par le motif d’absence ; les dates ajoutent la durée de la maladie | Deux dates, rien d’autre : ni diagnostic, ni médecin, ni copie du certificat ; demandées seulement au jour « avec certificat » | 6.1.b (retenue de l’article 105 : 5 jours et absence de 14 jours calendaires) ; même exception de l’article 9.2 que le motif d’absence (mesure 16) | Rien |
| T-103 : montant net des indemnités journalières de la Sécurité sociale d’une absence de l’AM (`ijSecu`) : congé de deuil ; maladie de l’AM ou de son enfant en Alsace-Moselle | **Oui.** Sur un événement familial de 8 jours, ce montant dit qu’il s’agit d’un congé de deuil (décès d’un enfant de moins de 25 ans) ; sur une maladie, il en confirme l’indemnisation | Deux montants saisis par l’AM : les indemnités, et les salaires bruts des 3 mois d’avant versés hors de l’app (autres employeurs, sans les nommer), pour la part de chaque parent (CSS R323-4) ; ni attestation, ni numéro de sécurité sociale | 6.1.b et 6.1.c (salaire maintenu « sous déduction des indemnités journalières », convention 48.1.3.1.3 ; C. trav. L1226-23) ; exception de l’article 9.2 à faire valider (mesure 16) | Rien (le relevé et le lien des parents montrent le salaire du mois, pas la raison) |
| T-103 : jour de repos de la semaine (`reposHebdo`) ; congés pris pendant un CDD avant le suivi (`cddCpPrisAvantSuivi`) ; voiture électrique (`kmElectrique`) ; kilomètres de travail de l’année, tous parents (réglages, `kmAnnee`) | Non. Les kilomètres de l’année disent l’ampleur des trajets pour tous les parents, sans les nommer | Un jour, un nombre, une réponse oui ou non, un nombre par année | 6.1.b (jours ouvrables, article 46 ; minimum L1242-16 ; contrôle du tarif kilométrique, article 57) | Rien |

Ce que le nombre de jours peut laisser deviner (durées de src/engine/evenements.ts) : **1** : mariage ou PACS d’un enfant, décès d’un petit-enfant ou d’un grand-parent ; **2** (début avant le 21/07/2023) : seulement l’annonce d’un handicap chez un enfant ; **3** : naissance ou décès d’un proche (conjoint, parent, frère ou sœur…) ; **4** : mariage ou PACS de l’AM ; **5** : avant le 21/07/2023, décès d’un enfant ; du 21/07/2023 au 13/06/2026, seulement l’annonce d’un handicap, d’une pathologie chronique ou d’un cancer chez un enfant ; **10** (après le 13/06/2026) : seulement cette même annonce ; **12** : décès d’un enfant ; **14** : décès d’un enfant de moins de 25 ans ou qui était parent ; **0** : durée non gérée, soit le congé de deuil (décès d’un enfant de moins de 25 ans), soit le décès d’un enfant de moins de 25 ans avant le 21/07/2023, soit tout événement commencé avant le 01/01/2022.

**Le motif « inaptitude ».** Une inaptitude est constatée par le médecin du travail : la noter dit que l’AM a un problème de santé qui l’empêche de garder son emploi, et, pour « inaptitude après un accident du travail ou une maladie professionnelle », qu’il vient de son travail. C’est une donnée qui révèle l’état de santé de l’AM. Elle est nécessaire au calcul : il n’y a pas de préavis en cas d’inaptitude, et l’indemnité de rupture n’est pas la même (1/80e des salaires bruts pour une inaptitude sans lien avec le travail, 2/80e pour une inaptitude d’origine professionnelle, avec 9 mois d’ancienneté ; avenant n° 10, src/engine/fin.ts). L’app ne demande ni diagnostic ni avis médical. Le motif reste sur le téléphone de l’AM et dans son compte en ligne ; il n’est **jamais montré sur le lien des parents** (src/partage/snapshot.ts ne transmet ni le motif ni les indemnités ; vérifié le 21/11/2026 ; depuis la T-154, seulement la date de fermeture de la page, voir section 2 sexies). Les parents, employeurs, connaissent déjà ce motif par la procédure de fin de contrat.

**Ce qui reste.** Le nombre de jours d’un événement familial reste nécessaire à la paie et peut, pour certaines durées, laisser deviner la nature : la minimisation est donc partielle. Une absence enregistrée avec sa nature avant le 21/11/2026 peut rester jusqu’à 98 jours dans les sauvegardes de la base, et dans les copies automatiques du téléphone jusqu’à leur remplacement ; elle n’est plus lue avec sa nature. Le texte que l’AM copie pour l’envoyer aux parents (écran Mois) et la ligne de salaire du relevé du mois utilisent la même formulation que le lien, sans motif (depuis la T-103, plus aucune part laissée en attente). Le relevé, document que l’AM garde ou envoie, montre encore pour chaque jour le type d’absence de l’AM (« Événement familial », « Absence non gérée par l’app »…), comme sur main.

### 2 ter. Chiffrement de bout en bout des données de santé (T-121, option b, 26 novembre 2026)

Décision du DG : données de santé en ligne, chiffrées de bout en bout, sans hébergeur certifié HDS (lecture retenue : le carnet d’une AM est hors du champ de l’article L1111-8 du code de la santé publique ; point « soins » non tranché, regles/t123-hds.md ; risque si un contrôle juge l’inverse : L1115-1). Le chiffrement ne fait pas sortir du RGPD : il est une mesure de sécurité (art. 32.1.a) et, en cas de fuite, peut dispenser de prévenir chaque famille (art. 34.3.a) ; la CNIL reste notifiée (art. 33).

| Donnée | Avant | Depuis la T-121 |
|---|---|---|
| Carnet (genre, texte, température, biberon, sommeil, notes libres) | Copie en ligne en clair | Chiffré sur le téléphone ; en ligne restent l’enfant, la date et l’heure |
| Case « handicap ou maladie » | En clair | Chiffrée |
| Secret et code du lien parent | En clair dans le compte de l’AM | Chiffrés : le lien devient vraiment chiffré de bout en bout |
| Motifs utiles à la paie (malade, certificat, absences de l’AM, inaptitude, jours d’événement) | En clair | Inchangé, lisible par l’app de l’AM : un appareil resté sur une ancienne version calculerait faux sans eux |
| Durée | Tant que le compte existe | Carnet et case effacés 5 ans après la fin du dernier contrat de l’enfant (C. civ. 2224) ; CNIL : 3 ans pour les crèches |
| Base légale du carnet de santé | Accord écrit demandé par l’AM, non noté | Consentement explicite des parents (9.2.a), confirmé et daté dans l’app ; retrait : notes de santé effacées |

Clé : secret de 128 bits tiré au hasard sur le téléphone, montré à l’AM comme « clé de secours » (26 caractères) ; HKDF-SHA-256 en dérive la clé AES-GCM 256 bits et une empreinte publique. Le secret reste sur les appareils de l’AM (stockage du navigateur) ; jamais en ligne. Données déjà en ligne en clair : chiffrées par le téléphone de l’AM à partir de leur propre version en ligne, déchiffrées et comparées avant l’écriture, relues après.

Effets sur les risques : risque 1 (accès illégitime) fortement réduit pour ces données : un accès à la base, y compris par l’éditeur ou Google, ne les révèle plus, sauf dans les sauvegardes faites avant le chiffrement (98 jours au plus ; Google : 180 jours au plus). Risque 3 (disparition) : nouveau cas, la perte de la clé de secours et de tous les appareils rend ces données illisibles ; mesure : invite à garder la clé tant qu’elle ne l’est pas, fichier et affichage dans Compte, texte clair sur la conséquence. Risque résiduel : un appareil resté sur une ancienne version perd la case handicap et peut abîmer le lien des parents jusqu’à sa mise à jour ; mesure : repère d’appareil et message « mets à jour ».

### 2 quater. Clé de secours sans perte possible (T-125, 26 novembre 2026)

Demande du DG : le carnet chiffré ne doit pas être perdu avec le téléphone et la clé de secours, puisqu’il est gardé 5 ans. Quatre filets :

| Filet | Ce qui est gardé, où | Qui peut ouvrir |
|---|---|---|
| Clé d’accès Face ID ou empreinte (WebAuthn, extension PRF) | Paquet chiffré dans le compte (`kv/cleacces-…`) ; la clé d’accès dans le trousseau iCloud ou le gestionnaire Google | Quiconque déverrouille un appareil relié au compte Apple ou Google de l’AM |
| E-mail à soi-même, impression, fichier | Chez l’AM (sa messagerie, ses papiers, ses fichiers) | Quiconque y a accès |
| Copie scellée chez Arvela (décision du DG) | `kv/sequestre`, chiffrée avec une clé Cloud KMS de niveau HSM, à Paris | Les fonctions serveur d’Arvela, à la demande de l’AM connectée, après 72 h, avec e-mail et trace ; techniquement, qui contrôle les comptes d’administration d’Arvela |

Effets : risque 3 (disparition) : le carnet n’est plus perdu que si l’AM perd à la fois ses appareils, son compte Apple ou Google, sa clé (e-mail, papier, fichier) et l’accès à son compte Arvela (la copie scellée exige d’être connectée). Risque 1 (accès illégitime) : la copie scellée rouvre un chemin d’accès par Arvela que l’option b avait fermé ; mesures : clé non exportable dans un HSM, seul le compte de service des fonctions peut déchiffrer, délai de 72 h et e-mail à chaque demande (l’AM peut annuler), contenu lié au compte, journaux d’audit KMS ; **la double authentification des comptes d’administration (mesure 1) devient bloquante avant d’activer la copie scellée**. Point à revoir : l’option b reposait sur « Arvela ne peut pas lire » ; avec la copie scellée, Arvela peut techniquement rouvrir la clé, ce qui affaiblit cet argument (le chiffrement ne change de toute façon rien à la question HDS, regles/t123-hds.md).

---

### 2 quinquies. « C’est déclaré » (T-126, Vision 1.1, 26 novembre 2026)

| Donnée | Données sensibles ? | Minimisation | Base légale proposée (pour l’AM) | Sur le lien des parents |
|---|---|---|---|---|
| Mois déclarés sur Pajemploi selon l’AM (`declares` du contrat : mois → date du geste) | Non : suivi des démarches de l’employeur, sans santé ni vie personnelle | Seulement le mois et la date du geste ; ni heure, ni personne ; depuis la T-146, aussi les cases affichées au geste (ligne suivante) ; « Annuler » efface la date et les cases. Jamais lu par le calcul de la paie, absent de la mesure d’usage et de l’export du pilote | 6.1.b (exécution du contrat de travail : aide à la déclaration mensuelle) | Depuis la T-146 : seulement l’avis de changement (ligne suivante) |
| T-146 (30/11/2026) : cases Pajemploi affichées au geste (`declaresValeurs` : mois → case → valeur) | Non : montants du mois que l’app calcule déjà à partir du contrat et des journées (le contrat gardait jusqu’ici les taux, pas ces montants) ; sans santé ni vie personnelle | Seulement les cases de la déclaration du mois noté ; « Annuler » les efface ; jamais lues par le calcul | Même base que le contrat | Oui : un seul avis « le mois a changé depuis la déclaration », case par case |

Mêmes durées et mêmes mesures que les autres champs du contrat (registre, B1 et B1 bis). Risques 1 à 3 : rien de nouveau (une date de plus et, depuis la T-146, les cases du mois déclaré, dans la partie lisible du contrat, déjà copiée en ligne ; ces montants se recalculent déjà à partir des taux et des journées gardés en ligne).

## 3. Risques

Échelles de la CNIL. Gravité : négligeable, limitée, importante, maximale. Vraisemblance : négligeable, limitée, importante, maximale. Les niveaux sont ceux qui restent avec les mesures existantes, puis avec les mesures prévues.

### 2 sexies. Après la fin d’un contrat (T-154, 1er décembre 2026)

| Donnée | Données sensibles ? | Minimisation | Base légale proposée (pour l’AM) | Sur le lien des parents |
|---|---|---|---|---|
| Documents de fin reçus (`docsFin` du contrat : certificat de travail, attestation France Travail, reçu pour solde de tout compte → date notée ; pour le solde, date de signature) | Non : suivi des obligations de l’employeur (CCN socle commun, art. 69), sans santé ni vie personnelle | Seulement trois dates, ni contenu ni copie des documents | Intérêt légitime de l’AM (réclamer ses documents, connaître la limite de contestation du solde : 6 mois) | Non |
| Report du lien (`lienJusqua`) et début du préavis de fermeture (`preavisLe`) | Non | Deux dates | Intérêt légitime (fermer le lien sans surprise) | Non |
| Date de fermeture de la page des parents (`fermeLe`, dans l’instantané chiffré) | Non : laisse savoir que le contrat est terminé, ce que les parents, employeurs, savent déjà ; jamais le motif ni les indemnités | Une date | Intérêt légitime | Oui, chiffrée comme le reste |

Effet sur les durées : le contenu du lien d’un contrat terminé est effacé 2 mois après la déclaration du dernier mois (délai de modification d’une déclaration Pajemploi), avec 7 jours de préavis au moins, au lieu de rester tant que l’AM ne coupe pas le lien. Risques 1 à 3 : la durée d’exposition du lien diminue ; rien de nouveau par ailleurs. Limite : l’effacement en ligne se fait au lancement de l’app de l’AM ; si elle ne l’ouvre plus, la page se ferme quand même à la date (`fermeLe`), mais le texte chiffré reste en ligne jusqu’à la suppression du compte (garantie par les règles Firestore inscrite au registre des tâches, T-154).

### 2 septies. Coffre de documents du contrat (T-155, 1er décembre 2026)

| Donnée | Données sensibles ? | Minimisation | Base légale proposée (pour l’AM) | Sur le lien des parents |
|---|---|---|---|---|
| Fichier d’un document du contrat (photo ou PDF : contrat, avenant, bulletin de salaire depuis la T-157, certificat de travail, attestation France Travail, reçu pour solde de tout compte, autre) | Le numéro de sécurité sociale de l’AM figure sur l’attestation France Travail ; salaires et adresses sur les autres. Aucune donnée de santé demandée | Ajouté seulement par l’AM, un document à la fois. Chiffré sur le téléphone (AES-GCM 256 bits, clé du coffre) : en ligne, rien de lisible, pas même le type de fichier. Photo redessinée sur le téléphone, sans ses données cachées | Intérêt légitime de l’AM (preuves de son contrat et de ses droits) | Non |
| Description du document avec le contrat (`documents` : type, date d’ajout, mois payé d’un bulletin (`mois`, T-157), PDF ou photo, taille, empreinte de la clé) | Non | Jamais le nom du fichier | Intérêt légitime | Non |

Risque 1 (accès illégitime) : le stockage n’a que du texte chiffré ; les règles du stockage limitent chaque compte à ses fichiers (18 cas testés sur l’émulateur). Risque 2 (modification) : un fichier ne se remplace pas, l’étiquette AES-GCM refuse un fichier altéré ou déplacé. Risque 3 (disparition) : le fichier n’est pas dans les sauvegardes quotidiennes de la base ; la clé est protégée par la clé de secours, Face ID et la copie scellée chez Arvela (T-125) ; l’AM peut enregistrer chaque document sur son téléphone. Limite connue : un fichier chiffré avec une ancienne clé du coffre ne se lit que sur un appareil qui garde cette ancienne clé.

### 2 octies. Rappels d’arrivée et de départ (T-049, 5 décembre 2026)

| Donnée | Données sensibles ? | Minimisation | Base légale proposée | Sur le lien des parents |
|---|---|---|---|---|
| Jeton de notification d’un téléphone (`appareils`) | Non | Un par téléphone qui a activé les rappels ; renvoyé une fois par jour à l’ouverture ; effacé à la coupure (tous les téléphones du compte), à la déconnexion, à la suppression du compte et après 60 jours sans ouverture | Exécution du contrat (Arvela, registre A7) | Non |
| Rappel prévu (`rappels` : jour, heure prévue, arrivée ou départ, heure d’envoi, nombre d’enfants) | Non | Calculé sur le téléphone ; ni prénom, ni nom, ni contrat, ni planning ; 8 jours à l’avance au plus, heure d’envoi liée à l’heure prévue ; effacé dès l’envoi | Exécution du contrat | Non |

Risque 1 (accès illégitime) : un tiers qui lirait un rappel n’apprendrait qu’une heure de travail d’une AM, sans enfant nommé ; les règles de la base limitent chaque compte à ses documents (25 cas testés sur l’émulateur) ; un compte ne peut pas remplir la base de rappels dus tout de suite (heure d’envoi liée à l’heure prévue, 4 envois par minute et par compte au plus). Le message est chiffré jusqu’au téléphone (Web Push). Risque 2 (modification) : un rappel faux ne change aucune heure ; l’AM choisit elle-même l’heure à noter. Risque 3 (disparition) : sans effet sur les données ; le pointage reste possible sans rappel. Limite connue : un rappel peut arriver alors que l’enfant est encore là (parent en retard) ; le texte dit seulement que rien n’est noté.

### Mesures existantes (vérifiées dans le code et la configuration)

- Cloisonnement par compte dans firestore.rules, schéma contrôlé, matrice de cas exécutée sur l’émulateur à chaque envoi de code.
- Lien parent chiffré sur le téléphone (AES-GCM, PBKDF2 600 000 itérations), secret jamais envoyé au serveur, document non listable.
- HTTPS ; chiffrement au repos par Google ; base à Paris.
- Mot de passe 8 caractères et 3 types sur 4 ; blocage des essais répétés par Firebase ; réauthentification pour supprimer le compte.
- Règle CSP stricte et en-têtes de sécurité ; aucun script tiers hormis reCAPTCHA.
- Publication sans clé de service ; branche main protégée avec vérifications obligatoires.
- App Check avec reCAPTCHA Enterprise, **en mode surveillance (rien n’est bloqué)**.
- Copie sur le téléphone, 7 copies automatiques locales, sauvegarde manuelle, sauvegarde quotidienne de la base gardée 98 jours ; alerte de budget.
- Mesure d’usage sans contenu saisi, sans enregistrement d’écran ni profil, contrôlée par un test indépendant des fuites (31/10/2026) ; limitée aux utilisatrices inscrites (n° 44).
- Lien parent coupé remplacé par une pierre tombale que personne ne peut recréer (n° 45).
- Engagement écrit de l’éditeur de ne consulter les données qu’avec l’accord de l’AM.

### Risque 1. Accès illégitime aux données

| Élément | Analyse |
|---|---|
| Impacts sur les personnes | Révélation de l’état de santé d’un enfant (soins, fièvre, médicaments, incidents, handicap), de l’état de santé de l’AM (arrêt maladie, inaptitude), du nom de la famille, des horaires de présence (donc des moments où le domicile est vide), des montants de salaire. Gêne, atteinte à la vie privée, risque pour la sécurité de l’enfant si les horaires sont connus d’une personne malveillante |
| Menaces | Prise de contrôle du compte d’une AM (mot de passe réutilisé, hameçonnage) ; vol ou perte d’un téléphone non verrouillé ; lien parent transféré puis code trouvé ; prise de contrôle d’un compte administrateur de l’éditeur (Google, GitHub) ; erreur dans les règles d’accès ; demande d’une autorité étrangère à Google ou PostHog |
| Sources | Attaquant extérieur, proche de la famille ou de l’AM, éditeur lui-même, prestataires |
| Points faibles constatés | **Pas encore de double authentification sur les comptes administrateurs (C-113)** : un seul compte Google compromis donne accès à toutes les données de toutes les AM. App Check non bloquant. Code parent à 4 chiffres : avec le lien, un essai systématique des 10 000 codes hors ligne prend de quelques minutes à quelques heures selon le matériel (ordre de grandeur calculé ; la limite est reconnue dans src/partage/crypto.ts). Pas de code de verrouillage exigé sur le téléphone (C-050). Clé d’API web non restreinte (C-046). **R-1 : la fédération d’identité qui publie le site accepte tout workflow du dépôt, quelle que soit la branche** : une branche pouvait publier sur arvela.fr sans fusion, donc mettre en ligne un code qui détourne les données. R-3 : création de comptes automatisable, la protection reCAPTCHA de Firebase Authentication n’étant pas activée. R-4 : jeton App Check de 7 jours, réutilisable par un robot |
| Gravité | **Importante** : données de santé d’enfants, mais en petit nombre par compte, sans identifiant national ni adresse |
| Vraisemblance | **Importante** tant que la double authentification n’est pas activée ; **limitée** ensuite |
| Mesures prévues | 1, 1 bis, 2, 2 bis, 5, 6, 8 |

### Risque 2. Modification non désirée des données

| Élément | Analyse |
|---|---|
| Impacts | Montants faux déclarés sur Pajemploi (salaire trop ou pas assez payé), carnet erroné transmis aux parents (soin oublié ou inventé), conflit entre l’AM et les parents |
| Menaces | Compte compromis ; conflit entre deux appareils ; bug de synchronisation ; restauration d’une vieille sauvegarde |
| Mesures en place | Conflits traités sans perte silencieuse et copie automatique avant tout écrasement (C-023) ; refus d’envoi signalé par un bandeau ; annulation de chaque action ; avertissement de vérifier les montants avant déclaration ; tests du moteur de paie |
| Gravité | **Limitée** : erreurs visibles et réparables, la déclaration Pajemploi et le bulletin font foi |
| Vraisemblance | **Limitée** |
| Mesures prévues | 1, 3 |

### Risque 3. Disparition des données

| Élément | Analyse |
|---|---|
| Impacts | Perte de l’historique des journées, du carnet et des contrats ; difficulté à justifier une paie ou des congés ; perte des souvenirs du carnet |
| Menaces | Suppression par un attaquant ou par erreur ; panne ou fermeture du compte Google ; arrêt du service ; perte du téléphone sans compte |
| Mesures en place | Données d’abord sur le téléphone ; 7 copies automatiques locales ; sauvegarde complète en un geste ; sauvegarde quotidienne de la base, 98 jours ; préavis et export prévus en cas d’arrêt du service (Conditions) |
| Point faible | **Aucune restauration n’a encore été essayée (C-115)** |
| Gravité | **Limitée** |
| Vraisemblance | **Limitée** |
| Mesures prévues | 3 |

### Cartographie

| Risque | Avant mesures prévues | Après mesures prévues |
|---|---|---|
| Accès illégitime | Gravité importante, vraisemblance importante | Gravité importante, vraisemblance limitée |
| Modification non désirée | Limitée, limitée | Limitée, négligeable à limitée |
| Disparition | Limitée, limitée | Limitée, négligeable |

---

## 4. Plan d’action

| N° | Mesure | Risque | Échéance proposée | Responsable |
|---|---|---|---|---|
| 1 | Activer la double authentification sur les comptes Google, GitHub, OVHcloud et PostHog (C-113) | 1, 2 | **Avant l’ouverture des inscriptions** | YKM |
| 1 bis | Limiter la fédération d’identité à `refs/heads/main` et à l’événement push (R-1), et sortir les aperçus de ce compte de publication | 1, 2 | **Avant l’ouverture des inscriptions** | YKM |
| 2 | Rendre App Check obligatoire pour Firestore puis Authentication quand les mesures de la console montrent que les demandes de l’app sont vérifiées ; restreindre la clé d’API web au domaine (C-046) | 1 | Dans le mois qui suit l’ouverture | YKM |
| 2 bis | Activer la protection reCAPTCHA de Firebase Authentication (passage à Identity Platform) contre la création automatique de comptes (R-3) ; ramener le jeton App Check à 1 jour (R-4) | 1 | Dans le mois qui suit l’ouverture | YKM |
| 3 | Faire un essai de restauration de la base dans une base séparée, et écrire la procédure (dont : rejouer les suppressions faites depuis la sauvegarde) (C-115) | 2, 3 | Avant l’ouverture si possible, sinon sous un mois | YKM |
| 4 | Proposer l’effacement du carnet et des contrats terminés après un délai (purge, C-155) | Durées | Avant la phase 2 | Développement |
| 5 | Allonger le code du lien parent (6 chiffres ou plus) ou limiter les essais | 1 | Avant la phase 2 | Développement |
| 6 | Conseiller un code de verrouillage du téléphone à l’installation (C-050) | 1 | Avant la phase 2 | Développement |
| 7 | Analyse hebdomadaire par Claude (Anthropic) : limitée aux statistiques agrégées, jamais d’événements individuels ni d’identifiants (règle inscrite dans la tâche planifiée le 04/11/2026, **fait**). Cadre contractuel non établi : l’établir (offre commerciale avec accord de traitement), sinon cesser cette analyse | Sous-traitance | Avant l’ouverture | YKM |
| 8 | Effacer les événements de mesure d’usage sur demande dans un délai fixé, et documenter comment | Droits | Avec la mise en œuvre de la mesure par défaut | YKM |
| 9 | Message aux parents étendu au motif « malade » et à la case handicap ou maladie, avec le droit de saisir la CNIL (src/legal.ts, **fait le 04/11/2026**) | Base légale | Avant la phase 2 | Développement |
| 10 | Remettre aux AM, sur demande, ce document, le registre et la fiche de registre prête à recopier (docs/fiche-registre-assistante-maternelle.md) | Sous-traitance | À l’ouverture | YKM |
| 11 | Faire valider les six points de docs/points-a-faire-valider.md par un juriste | Tous | Avant la fin du test (31 janvier 2027) | YKM |
| 12 | Revoir cette AIPD à chaque changement important, et au plus tard avant la phase 2 | Tous | Avant la phase 2 | YKM |
| 13 | Changements de conditions : message dans l’app jusqu’à l’accord de l’utilisatrice (fait le 04/11/2026). Changements de prestataire : les Conditions promettent un e-mail au moins 15 jours avant ; prévoir comment l’envoyer (liste des adresses tirée de la console, envoi depuis contact@arvela.fr) | Sous-traitance | Avant le premier changement de prestataire | YKM |
| 14 | Fixer une durée pour les comptes inactifs (par exemple 2 ans sans connexion : e-mail d’avertissement, puis suppression) (R-8) | Durées | Avant la phase 2 | YKM et développement |
| 15 | Fixer une durée pour les pierres tombales des liens coupés (par exemple purge de celles de plus de 12 mois par une tâche d’administration) | Durées | Avant la phase 2 | Développement |
| 16 | Faire valider par le juriste les bases légales des données de la n° 52 (section 2 bis), surtout l’article 9.2.b pour le motif « inaptitude », et l’exception de l’article 9.2 (9.2.b ou 9.2.a) pour le nombre de jours d’un événement familial, qui peut révéler une donnée de santé ; examiner si l’inaptitude sans lien avec le travail peut être enregistrée sans le mot « inaptitude » (seule la règle de calcul compte) | Base légale, minimisation | Avant la fin du test (31 janvier 2027) | YKM |
| 17 | Nature de l’événement familial et type d’absence non gérée non gardés, saisies d’avant ramenées au chargement, lien des parents, texte copié et relevé sans motif d’absence de l’AM dans la ligne de salaire, lien « suite de » demandé à l’AM au lieu de la nature (décisions du DG du 21/11/2026, **fait dans la n° 52**) | Minimisation | Avec la n° 52 | Développement |

---

## 5. Validation et conclusion

**Avis des personnes concernées.** Pas recueilli de façon formelle (article 35.9). Les retours « Ça coince » des testeuses en tiennent lieu pour l’instant ; demander l’avis de deux ou trois AM et d’un parent sur le message aux parents serait utile.

**Délégué à la protection des données.** Aucun (non obligatoire).

**Conclusion.** Les finalités sont limitées, les données sont réduites au besoin, l’hébergement est en France et les droits s’exercent pour l’essentiel directement dans l’app. Le risque principal est l’accès illégitime aux données de santé des enfants. Aujourd’hui, son niveau est trop élevé pour une ouverture large, pour une raison précise : les comptes administrateurs ne sont pas protégés par une double authentification, alors qu’un seul d’entre eux donne accès à toutes les données. **Le traitement peut être ouvert à toutes les assistantes maternelles à condition que les mesures 1 et 1 bis soient faites avant l’ouverture, et la mesure 7 tranchée.** Les risques résiduels sont alors limités et ne justifient pas de consulter la CNIL avant la mise en œuvre (article 36). Les mesures 2 à 6 réduisent encore ces risques et doivent suivre selon les échéances indiquées.

**État au 4 novembre 2026 : la mesure 1 (double authentification sur les comptes d’administration) n’est pas faite. Tant qu’elle ne l’est pas, le risque 1 reste élevé et l’ouverture des inscriptions n’est pas couverte par cette analyse.** La mesure 1 bis (R-1) n’est pas faite non plus.

| Rôle | Nom | Date | Décision |
|---|---|---|---|
| Éditeur, responsable de traitement pour ses traitements propres et sous-traitant des AM | YKM | | À signer après les mesures 1 et 1 bis |

Modèle remis par le sous-traitant, que chaque AM peut reprendre à son compte.
| 25 novembre 2026 | T-104 : raison des quatre absences protégées de l’AM enregistrée (décision du DG du 22/11/2026), avec la nature de l’accident du travail ; périodes d’accueil de l’accueil occasionnel ; avenant d’un contrat à horaires variables (forme, cycle, heures payées chaque mois). Base 9.2.b ; pas d’hébergement certifié (CSP L1111-8). Rien de nouveau vers les parents. |
| 26 novembre 2026 | T-125 : filets de la clé de secours (clé d’accès PRF, e-mail, impression, fichier) et copie scellée chez Arvela (Cloud KMS HSM, Paris ; section 2 quater) ; double authentification des administrateurs bloquante avant activation |
| 26 novembre 2026 | T-121, option b : chiffrement de bout en bout du carnet, de la case handicap et du secret du lien (section 2 ter) ; consentement explicite des parents daté ; effacement à 5 ans ; risques 1 et 3 revus |
| 26 novembre 2026 | T-115 et T-116 : brut calculé depuis le net sur le téléphone (aucun calcul en ligne) ; champ oui ou non `balances.cpSaisi` (solde de congés de départ donné), sans donnée nouvelle sur la personne. Aucun risque nouveau ; rien de nouveau vers les parents. |
| 26 novembre 2026 | T-122 : contact facultatif du parent employeur, gardé avec le contrat (téléphone et compte en ligne) ; département du profil ; brouillons des contrats en cours de saisie gardés seulement sur le téléphone. Aucun risque nouveau notable : coordonnées non sensibles, facultatives, jamais vers les parents ni la mesure d’usage. |
| 26 novembre 2026 | T-127 : totaux anonymes comptés chaque nuit par une fonction serveur en lecture seule (docs/stats.md) : comptes, nouvelles, connectées, adresses confirmées ; et, seulement si le DG l'allume après sa décision sur le contrat de traitement, comptes actifs, contrats, contrats en cours, liens parents. Seuls des nombres partent vers PostHog, sans identifiant. Risque 1 : aucun accès humain nouveau ; compte de service limité à la lecture des comptes, et à la lecture de la base seulement si l'interrupteur est allumé ; texte des contrats lu en mémoire pour les seules dates, partie chiffrée jamais ouverte. Risque nouveau : la fonction lit beaucoup et a accès à internet ; une dépendance piégée pourrait faire sortir des données (mesures : deux dépendances directes de Google en versions fixes, fichier de verrouillage, lecture de la base éteinte par défaut ; à revoir à chaque mise à jour des dépendances). Risques 2 et 3 : aucune écriture (testé sur les émulateurs). Rien de nouveau vers les parents ni dans la mesure d'usage. |
| 26 novembre 2026 | T-128 : les Conditions (version 2026-11-26-3) autorisent le comptage en totaux des contrats, des liens parents et de l'activité ; nouvelle acceptation demandée aux comptes existants. Risques inchangés par rapport à la T-127 : seuls des nombres sortent, la partie chiffrée n'est jamais ouverte. |
| 26 novembre 2026 | T-126 (Vision 1.1) : champ `declares` du contrat, « C’est déclaré » (section 2 quinquies) : mois et date du geste, sans donnée sensible, jamais lu par le calcul ; aucun risque nouveau. Rien de nouveau vers les parents ni dans la mesure d’usage. Le reste de la T-126 change l’apparence de l’app, pas ses données. |
| 26 novembre 2026 | T-125 activée : clé KMS HSM créée, compte de service dédié au déchiffrement (moindre privilège, T-129), clé publique dans l'app. E-mails de la copie scellée envoyés par la boîte OVHcloud d’Arvela, prestataire déjà déclaré (adresse et texte court seulement). Risque 1 inchangé : seul le compte de service peut déchiffrer, et seulement par les fonctions, avec délai de 72 h, e-mail et trace. |
| 30 novembre 2026 | T-146 : champ `declaresValeurs` du contrat (section 2 quinquies) : cases Pajemploi au geste « C’est déclaré », pour prévenir si le mois change ensuite ; avis transmis au lien des parents. Montants déjà calculés par l’app : aucun risque nouveau. |
| 1er décembre 2026 | T-154 : après la fin d’un contrat (section 2 sexies) : dates des documents de fin, report et préavis du lien ; fermeture automatique du lien des parents ; date de fermeture sur la page des parents. Aucune donnée sensible, durée d’exposition du lien réduite. Rien de nouveau dans la mesure d’usage. |
| 1er décembre 2026 | T-157 : bulletins de salaire au coffre (salaires, déjà prévus dans le contenu chiffré), mois payé en clair avec le contrat (section 2 septies). Rien dans la mesure d’usage. |
| 1er décembre 2026 | T-155 : coffre de documents du contrat (section 2 septies) : fichiers chiffrés de bout en bout, stockés à Paris ; règles du stockage testées. Rien dans la mesure d’usage. |
