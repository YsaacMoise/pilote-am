"""T-011 : paquet du SMIC du 1er decembre 2026.

Texte : decret n° 2026-1082 du 25/11/2026, JORF n° 0276 du 26/11/2026, texte n° 8
(releve mot pour mot sur Legifrance le 02/12/2026, rapports/veille-smic-2026-12.md).
Art. 1er : SMIC 12,51 EUR (metropole et DOM hors Mayotte), 9,71 EUR a Mayotte.
Art. 2 : MG 4,39 EUR (metropole et collectivites de l'article 73, Mayotte comprise).
Avant (arrete du 22/05/2026) : SMIC 12,31 EUR, Mayotte 9,56 EUR, MG 4,35 EUR.
Chaque attendu est calcule a la main depuis les textes (calcul en commentaire)."""

import os
import sys
import unittest
from datetime import date

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import moteur_b as m  # noqa: E402
from moteur_b import baremes as b  # noqa: E402

VEILLE = date(2026, 11, 30)
JOUR = date(2026, 12, 1)
FIN = date(2026, 12, 31)
APRES = date(2027, 1, 1)


def R(s, k):
    assert s["statut"] in ("ok", "provisoire"), s
    return s["resultat"][k]


class Base(unittest.TestCase):
    def refus(self, s, code):
        self.assertEqual(s["statut"], "non_gere", s)
        self.assertEqual(s["code"], code, s)


class Valeurs(Base):
    def test_smic_metropole(self):
        self.assertEqual(b.smic(VEILLE)[0], 1231)   # arrete du 22/05/2026
        self.assertEqual(b.smic(JOUR)[0], 1251)     # decret 2026-1082, art. 1er, 1°
        self.assertEqual(b.smic(FIN)[0], 1251)
        self.assertIn("2026-1082", b.smic(JOUR)[1])

    def test_smic_mayotte(self):
        self.assertEqual(b.smic(VEILLE, "mayotte")[0], 956)
        self.assertEqual(b.smic(JOUR, "mayotte")[0], 971)   # art. 1er, 2°
        self.assertIn("2026-1082", b.smic(JOUR, "mayotte")[1])

    def test_smic_alsace_moselle(self):
        # Alsace-Moselle : SMIC de metropole.
        self.assertEqual(b.smic(JOUR, "alsace_moselle")[0], 1251)

    def test_mg(self):
        self.assertEqual(b.minimum_garanti(VEILLE)[0], 435)
        self.assertEqual(b.minimum_garanti(JOUR)[0], 439)   # art. 2
        self.assertIn("2026-1082", b.minimum_garanti(JOUR)[1])

    def test_minimum_conventionnel_inchange(self):
        # Annexe 5 : avenant n° 10 (4,20 EUR ; 4,37 EUR avec titre), aucun avenant posterieur.
        self.assertEqual(b.minimum_conventionnel(JOUR)[0], 420)
        self.assertEqual(b.minimum_conventionnel(JOUR, titre_am_ap=True)[0], 437)

    def test_baremes_du_jour(self):
        s = m.baremes_du_jour(JOUR)
        self.assertEqual(s["statut"], "provisoire")  # date apres la derniere verification generale (18/11/2026)
        self.assertEqual(R(s, "smic_centimes"), 1251)
        self.assertEqual(R(s, "mg_centimes"), 439)
        # 0,281 x 1 251 c = 351,531 c
        self.assertEqual(R(s, "minimum_legal_exact_centimes"), "351531/1000")
        self.assertEqual(R(s, "minimum_applicable_exact_centimes"), "420")


class MinimumLegalD4239(Base):
    """CASF D423-9 : 0,281 x SMIC."""

    def test_veille(self):
        # 0,281 x 1 231 = 345,911 c < 420 c
        r = m.minimum_horaire_brut(VEILLE)
        self.assertEqual(R(r, "minimum_legal_exact_centimes"), "345911/1000")
        self.assertEqual(R(r, "minimum_centimes"), 420)

    def test_metropole(self):
        # 0,281 x 1 251 = 351,531 c < 420 c : minimum conventionnel
        r = m.minimum_horaire_brut(JOUR)
        self.assertEqual(R(r, "minimum_legal_exact_centimes"), "351531/1000")
        self.assertEqual(R(r, "minimum_centimes"), 420)
        self.assertEqual(R(r, "origine"), "conventionnel")

    def test_mayotte(self):
        # 0,281 x 971 = 272,851 c < 420 c
        r = m.minimum_horaire_brut(JOUR, region="mayotte")
        self.assertEqual(R(r, "minimum_legal_exact_centimes"), "272851/1000")
        self.assertEqual(R(r, "minimum_centimes"), 420)

    def test_controle_taux(self):
        self.assertFalse(R(m.verifier_taux_horaire(419, JOUR), "conforme"))
        self.assertTrue(R(m.verifier_taux_horaire(420, JOUR), "conforme"))
        self.assertEqual(R(m.verifier_taux_horaire(420, JOUR), "minimum_exact_centimes"), "420")


class Entretien(Base):
    """CCN art. 114.1 : max(2,65 EUR ; 90 % du MG x duree / 9 h), centime superieur (T-109)."""

    def test_9h_veille(self):
        # 0,9 x 435 = 391,5 c -> 392 c
        r = m.minimum_entretien_journalier(VEILLE, 9 * 60)
        self.assertEqual(R(r, "minimum_centimes"), 392)

    def test_9h(self):
        # 0,9 x 439 = 395,1 c -> 396 c
        r = m.minimum_entretien_journalier(JOUR, 9 * 60)
        self.assertEqual(R(r, "minimum_centimes"), 396)
        self.assertEqual(R(r, "details")["minimum_exact_centimes"], "3951/10")

    def test_prorata(self):
        # 6 h : 395,1 x 6 / 9 = 263,4 c < 265 c : plancher 2,65 EUR
        self.assertEqual(R(m.minimum_entretien_journalier(JOUR, 6 * 60), "minimum_centimes"), 265)
        # 7 h : 395,1 x 7 / 9 = 307,3 c -> 308 c
        self.assertEqual(R(m.minimum_entretien_journalier(JOUR, 7 * 60), "minimum_centimes"), 308)
        # 10 h : 395,1 x 10 / 9 = 439 c
        self.assertEqual(R(m.minimum_entretien_journalier(JOUR, 10 * 60), "minimum_centimes"), 439)

    def test_controle(self):
        # Conforme s'il atteint le minimum exact 395,1 c.
        self.assertFalse(R(m.verifier_entretien_journalier(395, JOUR, 9 * 60), "conforme"))
        self.assertTrue(R(m.verifier_entretien_journalier(396, JOUR, 9 * 60), "conforme"))


class Borne(Base):
    """Valeurs relevees jusqu'au 31/12/2026 seulement."""

    def test_fin_couverte(self):
        self.assertEqual(R(m.minimum_horaire_brut(FIN), "minimum_centimes"), 420)
        self.assertEqual(R(m.minimum_entretien_journalier(FIN, 9 * 60), "minimum_centimes"), 396)

    def test_refus_2027(self):
        self.refus(m.minimum_horaire_brut(APRES), "SMIC-NON-RELEVE")
        self.refus(m.minimum_horaire_brut(APRES, region="mayotte"), "SMIC-NON-RELEVE")
        self.refus(m.minimum_entretien_journalier(APRES, 9 * 60), "SMIC-NON-RELEVE")
        self.refus(m.baremes_du_jour(APRES), "SMIC-NON-RELEVE")

    def test_taux_sous_grille_en_2027(self):
        # SMIC inconnu, mais 4,00 EUR < 4,20 EUR (grille) : non conforme quel que soit le SMIC.
        self.assertFalse(R(m.verifier_taux_horaire(400, APRES), "conforme"))
        self.refus(m.verifier_taux_horaire(420, APRES), "SMIC-NON-RELEVE")


if __name__ == "__main__":
    unittest.main()
