# Rappels d'arrivée et de départ (T-049)

Demandés par le DG le 05/12/2026. Conception : calculateur-arvela, rapports/T-049-conception-rappel.md.

## Fonctionnement

- Le téléphone de l'AM calcule les rappels des 7 prochains jours avec le moteur de paie (src/rappels-pointage.ts) : 5 minutes après chaque arrivée ou départ prévu non noté. Jamais un jour d'absence, de congé, férié chômé ou hors contrat. Plusieurs enfants à la même heure : un seul rappel.
- Il écrit en base, à chaque changement, l'écart avec ce qui est déjà en ligne (src/rappels-cloud.ts) : collection `rappels` (jour, heure prévue, type, heure d'envoi, nombre d'enfants ; aucun prénom).
- Chaque minute, la fonction `rappelsEnvoi` (functions/rappels, Paris) envoie les rappels dus aux jetons de la collection `appareils` par Firebase Cloud Messaging, puis les efface. Un rappel en retard de plus de 15 minutes est jeté.
- Le service worker affiche la notification ; la toucher ouvre Aujourd'hui sur les trois choix d'heure (« À 17 h 30 », « Maintenant », « Autre heure »). « Déjà noté » si le pointage a été fait entre-temps.
- Actifs par défaut (décision du DG du 07/12/2026). Aujourd'hui : carte « Rappels de pointage » (Activer / Plus tard, cachée 3 jours) tant que le téléphone n'a pas donné son autorisation : iOS exige un toucher de l'AM, c'est la seule étape qu'Arvela ne peut pas faire à sa place. Téléphone déjà autorisé : activé sans rien demander. Réglages › Rappels de pointage : couper, réactiver, envoyer un essai.
- iPhone : seulement depuis l'écran d'accueil (iOS 16.4 ou plus). Le son et la vibration se règlent dans les notifications du téléphone.

## Mise en service (direction, une seule fois)

Prérequis : forfait Blaze (déjà là) ; `gcloud` et `firebase` connectés au compte d'administration (Cloud Shell).

1. Clé Web Push : console Firebase › Paramètres du projet › Cloud Messaging › Configuration Web › Certificats Web Push › Générer une paire de clés. Copier la clé publique dans `VAPID_PROD` (src/firebase-config.ts), par la demande de fusion. Elle est publique par conception.
2. API : `gcloud services enable fcm.googleapis.com cloudscheduler.googleapis.com --project arvela-app`.
3. Compte de service dédié :

```
gcloud iam service-accounts create arvela-rappels --project arvela-app --display-name "Arvela : rappels de pointage"
gcloud projects add-iam-policy-binding arvela-app --member serviceAccount:arvela-rappels@arvela-app.iam.gserviceaccount.com --role roles/datastore.user
gcloud projects add-iam-policy-binding arvela-app --member serviceAccount:arvela-rappels@arvela-app.iam.gserviceaccount.com --role roles/firebasecloudmessaging.admin
gcloud projects add-iam-policy-binding arvela-app --member serviceAccount:arvela-rappels@arvela-app.iam.gserviceaccount.com --role roles/logging.logWriter
```

Clé d'API web : si ses restrictions d'API sont activées (console Google Cloud, Identifiants), y autoriser Firebase Installations API et FCM Registration API.

4. Avant la fusion (sinon la suppression de compte de la version en ligne ne trouve pas les nouvelles collections) : règles publiées. Puis, depuis main : `firebase deploy --only functions:rappels,firestore:rules --project arvela-app` depuis une copie à jour de main. Le site part par la publication habituelle (GitHub Actions).
5. Vérifier : Réglages › Rappels de pointage › activer › « Envoyer un essai » ; journaux de `rappelsEnvoi` dans la console (une ligne « rappels » à chaque envoi) ; tâche Cloud Scheduler `firebase-schedule-rappelsEnvoi-europe-west9` sans erreur 403.

## Coût

Une exécution par minute (environ 44 000 par mois) et 2 tâches Cloud Scheduler sur le compte de facturation (statsNuit, rappelsEnvoi) : dans les parts gratuites. Firebase Cloud Messaging est gratuit.

## Retrait

`firebase functions:delete rappelsEnvoi rappelEssai --region europe-west9 --project arvela-app`, vider `VAPID_PROD`, puis effacer les collections `appareils` et `rappels`.
