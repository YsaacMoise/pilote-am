"""T-077 (MB7) : region du contrat, Alsace-Moselle et Mayotte.
Specification : regles/t077-decisions.md (R1 a R4) ; textes : regles/t077-alsace-moselle.md, t077-mayotte.md.
Chaque attendu est chiffre a la main depuis ces textes (calcul ecrit en commentaire)."""

import os
import sys
import unittest
from datetime import date

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import moteur_b as m  # noqa: E402

LUN_VEN = {0, 1, 2, 3, 4}
MAR_VEN = {1, 2, 3, 4}
LUN_JEU = {0, 1, 2, 3}


def R(s, k):
    assert s["statut"] in ("ok", "provisoire"), s
    return s["resultat"][k]


class Base(unittest.TestCase):
    def refus(self, s, code):
        self.assertEqual(s["statut"], "non_gere", s)
        self.assertEqual(s["code"], code, s)
        return s.get("details", {})


class R0Perimetre(Base):
    """R0 : 57, 67, 68 -> Alsace-Moselle ; 976 -> Mayotte ; autres outre-mer hors B."""

    def test_regions(self):
        self.assertEqual(R(m.verifier_perimetre("57"), "region"), "alsace_moselle")
        self.assertEqual(R(m.verifier_perimetre("68"), "region"), "alsace_moselle")
        self.assertEqual(R(m.verifier_perimetre("976"), "region"), "mayotte")
        self.assertEqual(R(m.verifier_perimetre("75"), "region"), "metropole")
        self.refus(m.verifier_perimetre("971"), "EXCLU-HORS-METROPOLE")

    def test_region_inconnue(self):
        self.assertEqual(m.brut_depuis_net(100, date(2026, 1, 1), "reunion")["statut"], "erreur_saisie")


class R1PartNetBrut(Base):
    """R1 : brut = arrondi(net x 10 000 / part), demi vers le haut."""

    def test_metropole(self):
        # 391 / 0,7810 = 500,64 -> 501 (cas C-NET-04 : 3,91 EUR net pour 5 EUR brut).
        self.assertEqual(R(m.brut_depuis_net(391, date(2023, 1, 1)), "brut_estime_centimes"), 501)

    def test_alsace_moselle_avant_et_apres_avril_2022(self):
        # Mars 2022 : 1,50 % -> part 7 660 ; 391 / 0,7660 = 510,44 -> 510.
        s = m.brut_depuis_net(391, date(2022, 3, 31), "alsace_moselle")
        self.assertEqual(R(s, "part_net_pour_dix_mille"), 7660)
        self.assertEqual(R(s, "brut_estime_centimes"), 510)
        # Avril 2022 : 1,30 % -> part 7 680 ; 391 / 0,7680 = 509,11 -> 509.
        s = m.brut_depuis_net(391, date(2022, 4, 1), "alsace_moselle")
        self.assertEqual(R(s, "part_net_pour_dix_mille"), 7680)
        self.assertEqual(R(s, "brut_estime_centimes"), 509)
        # 2026 : 10,00 EUR / 0,7680 = 13,0208 -> 13,02 EUR.
        self.assertEqual(R(m.brut_depuis_net(1000, date(2026, 1, 15), "alsace_moselle"), "brut_estime_centimes"), 1302)

    def test_mayotte(self):
        # 11,80 % de cotisations salariales -> part 8 820 ; 3,28 / 0,8820 = 3,7188 -> 3,72 ; 10 / 0,882 = 11,338 -> 11,34.
        self.assertEqual(R(m.brut_depuis_net(328, date(2026, 6, 15), "mayotte"), "brut_estime_centimes"), 372)
        self.assertEqual(R(m.brut_depuis_net(1000, date(2022, 2, 1), "mayotte"), "brut_estime_centimes"), 1134)

    def test_concorde_avec_le_repere_urssaf_de_mayotte(self):
        # Controle t077-mayotte 4.a : 4,20 EUR x 88,20 % = 3,7044 -> 3,70 EUR publie ; en sens inverse 3,70 / 0,882 = 4,195 -> 4,20.
        self.assertEqual(R(m.brut_depuis_net(370, date(2026, 6, 15), "mayotte"), "brut_estime_centimes"), 420)


class R2Minimum(Base):
    """R2 : repere net Urssaf par region ; minimum legal a Mayotte avec le SMIC de Mayotte."""

    def test_repere_net(self):
        attendus = {date(2025, 1, 15): (274, 269, 308), date(2025, 4, 1): (286, 281, 321),
                    date(2026, 5, 31): (286, 281, 321), date(2026, 6, 15): (328, 323, 370)}
        for d, (me, am, my) in attendus.items():
            self.assertEqual(R(m.repere_net_minimum(d), "repere_net_centimes"), me)
            self.assertEqual(R(m.repere_net_minimum(d, "alsace_moselle"), "repere_net_centimes"), am)
            self.assertEqual(R(m.repere_net_minimum(d, "mayotte"), "repere_net_centimes"), my)

    def test_repere_net_absent_avant_2025(self):
        self.refus(m.repere_net_minimum(date(2024, 12, 31), "mayotte"), "REPERE-NET-ABSENT")

    def test_minimum_mayotte_smic_local(self):
        # 01/01/2022 : 0,281 x 7,98 = 2,24238 EUR < grille 2,97 EUR -> 2,97 EUR, origine conventionnelle.
        s = m.minimum_horaire_brut(date(2022, 1, 1), region="mayotte")
        self.assertEqual(R(s, "minimum_centimes"), 297)
        self.assertEqual(R(s, "origine"), "conventionnel")
        self.assertEqual(R(s, "minimum_legal_exact_centimes"), "112119/500")
        # Metropole : 0,281 x 10,57 = 2,97017 EUR > 2,97 EUR -> minimum legal.
        self.assertEqual(R(m.minimum_horaire_brut(date(2022, 1, 1)), "origine"), "legal")

    def test_taux_297_conforme_a_mayotte_seulement(self):
        # 2,97 EUR >= 2,97 EUR (grille) et >= 2,2424 EUR (Mayotte) ; 2,97 EUR < 2,97017 EUR (metropole).
        self.assertTrue(R(m.verifier_taux_horaire(297, date(2022, 1, 1), region="mayotte"), "conforme"))
        self.assertFalse(R(m.verifier_taux_horaire(297, date(2022, 1, 1)), "conforme"))

    def test_minimum_2026(self):
        # 01/06/2026 : grille 4,20 EUR ; 0,281 x 9,56 = 2,686 EUR.
        self.assertEqual(R(m.minimum_horaire_brut(date(2026, 6, 15), region="mayotte"), "minimum_centimes"), 420)
        self.assertEqual(R(m.minimum_horaire_brut(date(2026, 6, 15), region="alsace_moselle"), "minimum_centimes"), 420)

    def test_smic_non_releve_a_mayotte(self):
        # T-011 : SMIC de Mayotte releve au 01/12/2026 (decret n° 2026-1082, art. 1er, 2°) ; au-dela du
        # 31/12/2026, aucune valeur relevee : refus comme en metropole.
        self.refus(m.minimum_horaire_brut(date(2027, 1, 1), region="mayotte"), "SMIC-NON-RELEVE")

    def test_titre_mayotte(self):
        # T-103 (R5) : CCN art. 2 (KALIARTI000043941800) : « également applicable à Mayotte » pour les AM ; annexe 5
        # sans exception : minimum avec titre 4,37 EUR (> 0,281 x 9,56 EUR). Ancien refus A77-TITRE-MAYOTTE.
        r = m.minimum_horaire_brut(date(2026, 6, 15), titre_am_ap=True, region="mayotte")
        self.assertEqual(r["resultat"]["minimum_centimes"], 437)


class R3FeriesLocaux(Base):
    """T-103 (R1, R4) remplace les deux lectures de T-077 (R3).
    R1 : C. trav. L3134-1, al. 2 : le chapitre du droit local (dont L3134-13) ne s'applique pas « a l'education des
    enfants » ni « aux emplois a domicile par une personne physique » : Vendredi saint et 26/12 = jours ordinaires.
    R4 : C. trav. L3422-2, 1° : le 27 avril a Mayotte « [est un jour ferie] » ; CCN 47.2 : ferie ordinaire."""

    def test_liste(self):
        self.assertEqual(m.feries_locaux(2026, "alsace_moselle"), {})
        self.assertEqual(m.feries_locaux(2026, "mayotte"), {})
        self.assertEqual(m.feries_locaux(2026, "metropole"), {})

    def test_jour_prevu_non_travaille_a_confirmer(self):
        # Alsace-Moselle : le Vendredi saint n'est pas un ferie (erreur de saisie s'il est donne comme ferie).
        self.assertEqual(m.ferie_chome(date(2026, 4, 3), MAR_VEN, region="alsace_moselle")["statut"], "erreur_saisie")
        # Mayotte : 27/04/2026 (lundi), voisins vendredi 24/04 et mardi 28/04 : maintenu.
        r = m.ferie_chome(date(2026, 4, 27), LUN_VEN, region="mayotte")
        self.assertEqual(R(r, "jours_condition"), ["2026-04-24", "2026-04-28"])
        self.assertTrue(R(r, "remuneration_maintenue"))

    def test_jour_non_prevu_sans_effet(self):
        self.assertFalse(R(m.ferie_chome(date(2025, 4, 27), LUN_VEN, region="mayotte"), "jour_habituellement_travaille"))

    def test_pas_un_ferie_en_metropole(self):
        self.assertEqual(m.ferie_chome(date(2026, 4, 3), LUN_VEN)["statut"], "erreur_saisie")
        self.assertEqual(m.ferie_chome(date(2026, 4, 27), LUN_VEN)["statut"], "erreur_saisie")

    def test_ferie_national_voisin(self):
        # Lundi de Paques 06/04/2026 : le vendredi 03/04 est un jour ordinaire en Alsace-Moselle.
        self.assertTrue(R(m.ferie_chome(date(2026, 4, 6), LUN_VEN, region="alsace_moselle"), "remuneration_maintenue"))
        s = m.ferie_chome(date(2025, 12, 25), LUN_JEU, presence_veille="absence_am", region="alsace_moselle")
        self.assertFalse(R(s, "remuneration_maintenue"))
        self.assertTrue(R(m.ferie_chome(date(2026, 4, 6), LUN_VEN, region="mayotte"), "remuneration_maintenue"))

    def test_ferie_local_travaille(self):
        # Plus de ferie « local » : la fonction refuse la saisie ; le 27/04 travaille a Mayotte suit ferie_travaille.
        self.assertEqual(m.ferie_local_travaille(date(2026, 4, 27), "mayotte", 480, 500)["statut"], "erreur_saisie")
        self.assertEqual(m.ferie_travaille(date(2026, 4, 27))["code"], "A-33")

    def test_decompte_cp(self):
        # Alsace-Moselle, du 22/12/2025 a la reprise du 05/01/2026 : 26/12 ordinaire : 10 jours.
        self.assertEqual(R(m.decompte_jours_cp(date(2025, 12, 22), date(2026, 1, 5), LUN_VEN, region="alsace_moselle"),
                           "jours_decomptes"), 10)
        # Mayotte, du 20/04 au 04/05/2026 : 27/04 et 01/05 feries : 20-25, 28-30/04, 02/05 = 10 jours.
        self.assertEqual(R(m.decompte_jours_cp(date(2026, 4, 20), date(2026, 5, 4), LUN_VEN, region="mayotte"),
                           "jours_decomptes"), 10)

    def test_decompte_sans_ferie_local(self):
        self.assertEqual(R(m.decompte_jours_cp(date(2026, 9, 7), date(2026, 9, 14), LUN_VEN, region="alsace_moselle"),
                           "jours_decomptes"), 6)


class R4MaintienDroitLocal(Base):
    """T-103 (R3, decision du DG du 24/11/2026) : maladie de l'AM ou de son enfant en Alsace-Moselle : salaire
    maintenu (L1226-23), moins les indemnites journalieres saisies."""

    def test_alsace_moselle_a_confirmer(self):
        for t in ("am_maladie", "am_enfant_malade"):
            for an in ("complete", "incomplete"):
                self.assertFalse(R(m.qualifier_absence(t, an, "alsace_moselle"), "deductible"))
        self.assertEqual(R(m.maintien_droit_local(4200), "deduction_ij_centimes"), 4200)
        self.refus(m.maintien_droit_local(), "R3-IJ-MANQUANTES")

    def test_mayotte_et_metropole_retenue(self):
        for reg in ("mayotte", "metropole"):
            self.assertTrue(R(m.qualifier_absence("am_maladie", "complete", reg), "deductible"))
            self.assertTrue(R(m.qualifier_absence("am_enfant_malade", "incomplete", reg), "deductible"))

    def test_autres_absences_inchangees(self):
        self.assertTrue(R(m.qualifier_absence("am_convenance_personnelle", "complete", "alsace_moselle"), "deductible"))
        self.assertFalse(R(m.qualifier_absence("enfant_non_prevue", "complete", "alsace_moselle"), "deductible"))

class R4Montant(Base):

    def test_montant_a_confirmer(self):
        # Montant a confirmer = salaire des jours selon l'art. 111. 52 semaines x 40 h x 5,00 EUR / 12 = 866,67 EUR ;
        # 2 jours de 8 h en septembre 2026 (22 jours prevus x 480 min = 10 560 min) :
        # 86 667 x 960 / 10 560 = 7 878,8 -> 78,79 EUR.
        self.assertEqual(R(m.mensualisation(52, 2400, 500), "salaire_mensualise_centimes"), 86667)
        self.assertEqual(R(m.prevu_du_mois(2026, 9, {i: 480 for i in range(5)}, "complete"), "prevu_minutes"), 10560)
        self.assertEqual(R(m.deduction_absence("complete", 86667, 960, 10560), "deduction_centimes"), 7879)


if __name__ == "__main__":
    unittest.main()
