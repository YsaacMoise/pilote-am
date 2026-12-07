# T-159 : format d'échange du calcul « abattement_annuel » (fixé par la direction le 07/12/2026)

Dans une situation du comparateur (verification/comparateur-ab/generer_situations.py), un calcul :
  {"id": "<id>", "type": "abattement_annuel", "annee": 2026}
(champ facultatif "jusqu_au": "AAAA-MM" pour s'arrêter à la fin de ce mois ; sinon décembre de l'année.)

Sorties, en centimes ou en nombres, clés exactes :
- "<id>.abattement_brut" : somme, sur chaque jour de garde de l'année, de facteur × SMIC horaire en vigueur ce jour-là × min(1, durée de présence du jour ÷ 8 h). Facteur 3, ou 4 si le contrat porte le régime majoré de l'abattement (enfant pour lequel l'AM perçoit la majoration prévue par le texte). Le SMIC est celui de la région du contrat (Mayotte : son SMIC propre). Le total annuel est arrondi une seule fois, au centime le plus proche (convention de comparaison). Avant toute limitation par les sommes reçues (plafond non comparé ici).
- "<id>.jours_garde" : nombre de jours de garde comptés (jours où l'enfant est présent ou prévu présent, durée > 0 ; ni absences, ni congés, ni fériés chômés).
- "<id>.jours_courts" : parmi eux, nombre de jours de moins de 8 h.
Si le SMIC d'un jour de l'année n'est pas relevé (au-delà de la date de vérification du moteur), le moteur refuse la sortie (refus visible, pas une valeur partielle).
Valeurs du SMIC horaire brut 2026 (métropole) : 12,02 € jusqu'au 31/05, 12,31 € du 01/06 au 30/11, 12,51 € dès le 01/12 ; Mayotte : 9,33 €, puis 9,56 €, puis 9,71 € aux mêmes dates (à vérifier dans les barèmes déjà relevés de chaque moteur, ne pas les copier d'ici).

## Décisions de la direction après la relecture indépendante (07/12/2026)
- Présence pointée un jour de préavis dispensé : le jour compte, pour sa durée pointée (garde effective, BOFiP § 480).
- Saisie contradictoire le même jour (présence et absence de l'enfant, ou présence et congé ou absence de l'AM) : le jour ne compte pas. Choix prudent : une déduction fiscale ne se fonde pas sur une saisie qui se contredit.
- Date du jour : le comparateur calcule l'année entière (sa date du jour est fixée au 31/12/2027). Les jours « prévus » sans événement comptent pour leur durée prévue jusqu'à la fin de la période demandée.
