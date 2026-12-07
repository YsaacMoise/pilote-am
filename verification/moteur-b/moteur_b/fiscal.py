"""T-159 : abattement fiscal specifique des assistants maternels (CGI art. 80 sexies).

Ecrit a partir des seuls textes, sans lire le moteur de l'app (regle d'independance, verification/LISEZ-MOI.md).

Textes lus le 07/12/2026 :
- CGI art. 80 sexies, version en vigueur depuis le 12/06/2011 (decret n° 2011-645 du 09/06/2011, art. 1er),
  https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000024189561 (WebFetch, extraits courts) :
  al. 1 : « une somme egale a trois fois le montant horaire du salaire minimum de croissance, par jour » [et par
  enfant confie] ; al. 2 : « Cette somme est portee a quatre fois le montant horaire du salaire minimum de croissance
  par jour » [et par enfant ouvrant droit a la majoration de CASF L423-13] ; al. 3 : « lorsque la duree de garde de
  l'enfant est de vingt-quatre heures consecutives », une fois le SMIC horaire en plus ; plafond : l'abattement ne
  peut exceder le total des sommes versees.
- BOFiP BOI-RSA-CHAMP-10-20-10-20170224 (version en vigueur depuis le 24/02/2017), lu en entier sur
  https://bofip.impots.gouv.fr/bofip/6377-PGP.html :
  § 480 : « Cette somme est egale, par enfant et par jour de garde effective, a : - trois fois le montant horaire du
  SMIC [...] ; - quatre fois le montant horaire du SMIC pour chaque enfant presentant des handicaps, maladies ou
  inadaptations et ouvrant droit [...] a la majoration de salaire pour sujetions exceptionnelles prevue a l'article
  L. 423-13 du CASF ». « Ces sommes forfaitaires ne peuvent etre deduites qu'en cas de garde effective de l'enfant.
  La deduction doit donc en etre refusee lorsque l'assistant maternel ou familial n'assure pas cette garde, quel
  qu'en soit le motif. » « elles sont prevues pour une duree de garde au moins egale a huit heures. En revanche,
  lorsque la duree de garde est inferieure a huit heures, elles doivent etre reduites a due concurrence, selon la
  formule suivante : (3 [ou 4] SMIC x nombre d'heures de garde effective) / 8 heures. »
  § 490 : garde de vingt-quatre heures consecutives : une fois le SMIC horaire en plus. Remarque 1 : « Le montant
  horaire du SMIC a retenir est celui (ou ceux) en vigueur au cours de la periode de garde des enfants. Il s'entend
  du SMIC brut. » Remarque 2 : l'abattement « ne peut exceder le total des sommes versees ».
  § 500 : exemple (190 jours x 4 SMIC horaire + 10 jours x 5 SMIC horaire) : decompte jour par jour.
- Mayotte : ni le CGI ni le BOFiP ne nomment Mayotte. Decision de la direction (calculateur-arvela,
  rapports/T-103-inventaire.md, ligne R6, classe A2, « BOFiP admis (DG 18/11) ») : le SMIC « en vigueur pendant la
  periode de garde » est, a Mayotte, le SMIC de Mayotte (C. trav. L3423-1 et suivants). Format T-159 : idem.

Regles retenues (identifiants propres a B) :
- R-FISC-01 (CGI 80 sexies al. 1 et 2 ; BOFiP § 480) : par jour de garde effective et par enfant, facteur x SMIC
  horaire brut ; facteur 3, ou 4 pour un enfant ouvrant droit a la majoration de CASF L423-13 (parametre majore).
- R-FISC-02 (BOFiP § 480, formule) : garde de moins de 8 heures : facteur x SMIC x heures de garde / 8 ; 8 heures
  ou plus : abattement plein (le texte ne prevoit aucune hausse entre 8 et 24 heures).
- R-FISC-03 (BOFiP § 490, remarque 1) : SMIC horaire brut en vigueur le jour de la garde (jour par jour : une annee
  qui traverse plusieurs SMIC les retient tous). SMIC de la region (Mayotte : SMIC de Mayotte, T-103 R6).
- R-FISC-04 (BOFiP § 480 : « garde effective ») : un jour sans garde effective ne compte pas, quel qu'en soit le
  motif. Le texte ne liste pas les cas : B ne qualifie pas les jours ; il recoit pour chaque jour la duree de garde
  effective (0 = pas de garde). Regle retenue par l'appelant (format T-159) : absences de l'enfant, conges et
  absences de l'AM, feries chomes, preavis dispense : 0 (aucune garde n'a lieu ces jours-la, meme si le salaire est
  maintenu) ; ferie travaille et jour hors planning avec presence : comptes.
- Garde de 24 heures consecutives (CGI 80 sexies al. 3 ; BOFiP § 490) : non calculee. Un jour de 1 440 minutes
  donne le refus ABAT-24H (la duree consecutive peut s'etendre sur deux jours civils : non decrite par un jour).
- Plafond (BOFiP § 490, remarque 2) : non applique ici ; la sortie est l'abattement « avant plafond ».
- Arrondi : total exact (fractions), arrondi une seule fois au centime le plus proche (convention de comparaison
  T-159 ; decision ARR-01 du DG, commun.vers_centimes). Aucun texte fiscal lu ne fixe l'arrondi.
"""

from datetime import date
from fractions import Fraction

from .commun import NonGere, ErreurSaisie, api, resultat_ok, vers_centimes, texte_fraction
from .baremes import smic

HUIT_HEURES = 8 * 60          # BOFiP § 480 : « duree de garde au moins egale a huit heures »
VINGT_QUATRE_HEURES = 24 * 60  # CGI 80 sexies al. 3 ; BOFiP § 490


@api("R-FISC-01", "R-FISC-02", "R-FISC-03", "R-FISC-04")
def abattement_assistant_maternel(jours, region="metropole", majore=False):
    """Abattement de l'art. 80 sexies du CGI pour UN enfant, sur une liste de jours.

    Entree : jours = liste de (date, minutes de garde effective) ; minutes entier >= 0 (0 = pas de garde) ;
    region (« metropole », « alsace_moselle », « mayotte ») ; majore (bool) : enfant ouvrant droit a la
    majoration de CASF L423-13 (facteur 4, CGI 80 sexies al. 2).
    Sortie : abattement_brut_centimes (total arrondi une fois), abattement_exact_centimes (fraction en texte),
    jours_garde (minutes > 0), jours_courts (moins de 8 h), par_smic (jours et montant exact par SMIC horaire),
    facteur. Refus : SMIC-NON-RELEVE (SMIC d'un jour non releve), BAREME-ABSENT (avant 2022), ABAT-24H."""
    if not isinstance(majore, bool):
        raise ErreurSaisie("majore : True ou False.", ["R-FISC-01"])
    facteur = 4 if majore else 3  # R-FISC-01 : CGI 80 sexies al. 1 (trois fois) et al. 2 (quatre fois)
    vus = set()
    total = Fraction(0)
    jours_garde = 0
    jours_courts = 0
    par_smic = {}
    provisoire = False
    for ligne in jours:
        try:
            d, mn = ligne
        except (TypeError, ValueError):
            raise ErreurSaisie("jours : liste de (date, minutes).", ["R-FISC-04"])
        if not isinstance(d, date) or isinstance(mn, bool) or not isinstance(mn, int):
            raise ErreurSaisie("jours : (datetime.date, minutes entieres).", ["R-FISC-04"])
        if d in vus:
            raise ErreurSaisie(f"jours : date en double ({d.isoformat()}).", ["R-FISC-04"])
        vus.add(d)
        if mn < 0 or mn > VINGT_QUATRE_HEURES:
            raise ErreurSaisie(f"minutes de garde hors de 0 a 1 440 ({d.isoformat()}).", ["R-FISC-02"])
        if mn == 0:
            continue  # R-FISC-04 : pas de garde effective, pas de deduction (BOFiP § 480)
        if mn == VINGT_QUATRE_HEURES:
            raise NonGere("ABAT-24H", ["R-FISC-01"], precision=d.isoformat())
        s, _src, p = smic(d, region)  # R-FISC-03 : SMIC brut en vigueur ce jour (BOFiP § 490, remarque 1)
        provisoire = provisoire or p
        part = min(Fraction(1), Fraction(mn, HUIT_HEURES))  # R-FISC-02 : prorata sous 8 h (BOFiP § 480)
        total += facteur * s * part
        jours_garde += 1
        if mn < HUIT_HEURES:
            jours_courts += 1
        cle = str(s)
        q = par_smic.setdefault(cle, {"smic_centimes": s, "jours": 0, "exact": Fraction(0)})
        q["jours"] += 1
        q["exact"] += facteur * s * part
    for q in par_smic.values():
        q["exact_centimes"] = texte_fraction(q.pop("exact"))
    res = {
        "abattement_brut_centimes": vers_centimes(total, "abattement 80 sexies (total)", ["R-FISC-01"]),
        "abattement_exact_centimes": texte_fraction(total),
        "jours_garde": jours_garde,
        "jours_courts": jours_courts,
        "facteur": facteur,
        "par_smic": list(par_smic.values()),
        "plafond": "non applique (BOFiP § 490, remarque 2 : limite au total des sommes versees)",
    }
    return resultat_ok(abattement_assistant_maternel.regles, res, provisoire=provisoire)
