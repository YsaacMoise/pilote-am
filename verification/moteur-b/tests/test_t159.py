"""T-159 : abattement fiscal des assistants maternels (CGI art. 80 sexies ; BOFiP BOI-RSA-CHAMP-10-20-10, § 480
et 490). Chaque attendu est calcule a la main depuis les textes (calcul en commentaire).
SMIC horaire brut : metropole 12,02 EUR (jusqu'au 31/05/2026), 12,31 EUR (01/06 au 30/11/2026), 12,51 EUR (des le
01/12/2026) ; Mayotte 9,33 ; 9,56 ; 9,71 EUR."""

import os
import sys
import unittest
from datetime import date, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import moteur_b as m  # noqa: E402


def R(s, k):
    assert s["statut"] in ("ok", "provisoire"), s
    return s["resultat"][k]


def jours(du, au, minutes):
    d, out = du, []
    while d <= au:
        out.append((d, minutes))
        d += timedelta(days=1)
    return out


class Abattement(unittest.TestCase):
    def test_jour_plein_trois_smic(self):
        # CGI 80 sexies al. 1 : 3 x 12,31 = 36,93 EUR (9 h, au moins 8 h : abattement plein, BOFiP § 480).
        r = m.abattement_assistant_maternel([(date(2026, 9, 1), 540)])
        self.assertEqual(R(r, "abattement_brut_centimes"), 3693)
        self.assertEqual(R(r, "jours_garde"), 1)
        self.assertEqual(R(r, "jours_courts"), 0)

    def test_huit_heures_exactement(self):
        # BOFiP § 480 : « au moins egale a huit heures » : plein. 3 x 12,02 = 36,06 EUR ; pas un jour court.
        r = m.abattement_assistant_maternel([(date(2026, 3, 2), 480)])
        self.assertEqual(R(r, "abattement_brut_centimes"), 3606)
        self.assertEqual(R(r, "jours_courts"), 0)

    def test_prorata_sous_huit_heures(self):
        # BOFiP § 480 : (3 SMIC x heures) / 8. 6 h au 01/12/2026 : 3 x 12,51 x 6 / 8 = 28,1475 EUR -> 28,15 EUR.
        r = m.abattement_assistant_maternel([(date(2026, 12, 1), 360)])
        self.assertEqual(R(r, "abattement_exact_centimes"), "11259/4")
        self.assertEqual(R(r, "abattement_brut_centimes"), 2815)
        self.assertEqual(R(r, "jours_courts"), 1)

    def test_majore_quatre_smic(self):
        # CGI 80 sexies al. 2 : 4 x SMIC. Decembre 2026, 22 jours de 9 h : 22 x 4 x 12,51 = 1 100,88 EUR.
        js = [(d, 540) for d, _ in jours(date(2026, 12, 1), date(2026, 12, 31), 0)
              if d.weekday() < 5 and d != date(2026, 12, 25)]
        self.assertEqual(len(js), 22)
        r = m.abattement_assistant_maternel(js, majore=True)
        self.assertEqual(R(r, "abattement_brut_centimes"), 110088)
        self.assertEqual(R(r, "facteur"), 4)

    def test_smic_de_chaque_jour(self):
        # BOFiP § 490, remarque 1 : SMIC « en vigueur au cours de la periode de garde ». 30/11 et 01/12/2026, 9 h :
        # 3 x 12,31 + 3 x 12,51 = 36,93 + 37,53 = 74,46 EUR.
        r = m.abattement_assistant_maternel([(date(2026, 11, 30), 540), (date(2026, 12, 1), 540)])
        self.assertEqual(R(r, "abattement_brut_centimes"), 7446)
        self.assertEqual(sorted(q["smic_centimes"] for q in R(r, "par_smic")), [1231, 1251])

    def test_annee_2026_metropole(self):
        # 252 jours (101 a 12,02 ; 129 a 12,31 ; 22 a 12,51) : 3 x (101 x 12,02 + 129 x 12,31 + 22 x 12,51)
        # = 9 231,69 EUR. Feries chomes : jours a 0 minute (pas de garde effective, BOFiP § 480).
        fer = {date(2026, 1, 1), date(2026, 4, 6), date(2026, 5, 1), date(2026, 5, 8), date(2026, 5, 14),
               date(2026, 5, 25), date(2026, 7, 14), date(2026, 11, 11), date(2026, 12, 25)}
        js = [(d, 540 if d.weekday() < 5 and d not in fer else 0)
              for d, _ in jours(date(2026, 1, 1), date(2026, 12, 31), 0)]
        r = m.abattement_assistant_maternel(js)
        self.assertEqual(R(r, "abattement_brut_centimes"), 923169)
        self.assertEqual(R(r, "jours_garde"), 252)

    def test_mayotte(self):
        # T-103 (R6) : SMIC de Mayotte. 01/06/2026 : 3 x 9,56 = 28,68 EUR ; 01/12/2026 : 3 x 9,71 = 29,13 EUR.
        r = m.abattement_assistant_maternel([(date(2026, 6, 1), 540), (date(2026, 12, 1), 540)], region="mayotte")
        self.assertEqual(R(r, "abattement_brut_centimes"), 5781)

    def test_alsace_moselle_smic_national(self):
        # Alsace-Moselle : SMIC de metropole. 3 x 12,02 = 36,06 EUR.
        r = m.abattement_assistant_maternel([(date(2026, 2, 2), 540)], region="alsace_moselle")
        self.assertEqual(R(r, "abattement_brut_centimes"), 3606)

    def test_zero_minute_ne_compte_pas(self):
        r = m.abattement_assistant_maternel([(date(2026, 9, 1), 0), (date(2026, 9, 2), 540)])
        self.assertEqual(R(r, "jours_garde"), 1)
        self.assertEqual(R(r, "abattement_brut_centimes"), 3693)

    def test_arrondi_une_seule_fois(self):
        # Cinq jours de 1 h en decembre 2026 : jour = 3 x 12,51 / 8 = 4,69125 EUR ; total exact 5 x 469,125
        # = 2 345,625 centimes -> 2 346 (arrondi une fois, format T-159), et non 5 x 469 = 2 345 (arrondi par jour).
        js = [(date(2026, 12, d), 60) for d in (1, 2, 3, 4, 7)]
        r = m.abattement_assistant_maternel(js)
        self.assertEqual(R(r, "abattement_exact_centimes"), "18765/8")
        self.assertEqual(R(r, "abattement_brut_centimes"), 2346)


class Refus(unittest.TestCase):
    def test_2027_smic_non_releve(self):
        r = m.abattement_assistant_maternel([(date(2027, 1, 4), 540)])
        self.assertEqual(r["statut"], "non_gere")
        self.assertEqual(r["code"], "SMIC-NON-RELEVE")

    def test_avant_2022(self):
        r = m.abattement_assistant_maternel([(date(2021, 12, 31), 540)])
        self.assertEqual(r["code"], "BAREME-ABSENT")

    def test_24_heures(self):
        # CGI 80 sexies al. 3 (une fois le SMIC en plus) : non calcule.
        r = m.abattement_assistant_maternel([(date(2026, 9, 1), 1440)])
        self.assertEqual(r["code"], "ABAT-24H")

    def test_saisies_invalides(self):
        d = date(2026, 9, 1)
        self.assertEqual(m.abattement_assistant_maternel([(d, 540), (d, 300)])["statut"], "erreur_saisie")
        self.assertEqual(m.abattement_assistant_maternel([(d, -1)])["statut"], "erreur_saisie")
        self.assertEqual(m.abattement_assistant_maternel([(d, 5.0)])["statut"], "erreur_saisie")
        self.assertEqual(m.abattement_assistant_maternel([(d, 540)], majore=1)["statut"], "erreur_saisie")


if __name__ == "__main__":
    unittest.main()
