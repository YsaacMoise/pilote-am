"""T-011 : paquet de janvier 2027 (veille du 22/12/2026, rapports/veille-2027-01.md).

Texte : decret n° 2026-1196 du 17/12/2026, NOR TRSX2634010D, JORF n° 0295 du 18/12/2026, texte n° 9.
Art. 1 : « A compter du 1er janvier 2027 [...] le montant du salaire minimum de croissance, applicable a
Mayotte, est fixe a 10,03 euros l'heure. »
Metropole et MG : aucun nouveau texte (12,51 EUR et 4,39 EUR, decret n° 2026-1082).
Cotisations 2027 non publiees : FIN_SMIC_MG_RELEVES reste au 31/12/2026, refus SMIC-NON-RELEVE inchange."""

import os
import sys
import unittest
from datetime import date

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import moteur_b as m  # noqa: E402
from moteur_b import baremes as b  # noqa: E402
from moteur_b.regions import SMIC_MAYOTTE  # noqa: E402

FIN = date(2026, 12, 31)
APRES = date(2027, 1, 1)


def lire_table(table, d):
    """Lecture directe de la table (sans la borne FIN_SMIC_MG_RELEVES) : (valeur, source)."""
    trouve = [(v, s) for debut, fin, v, s in table if d >= debut and (fin is None or d <= fin)]
    assert len(trouve) == 1, (d, trouve)
    return trouve[0]


class TableMayotte(unittest.TestCase):
    def test_31_decembre_2026(self):
        v, s = lire_table(SMIC_MAYOTTE, FIN)
        self.assertEqual(v, 971)  # decret 2026-1082, art. 1er, 2° : 9,71 EUR
        self.assertIn("2026-1082", s)

    def test_1er_janvier_2027(self):
        v, s = lire_table(SMIC_MAYOTTE, APRES)
        self.assertEqual(v, 1003)  # decret 2026-1196, art. 1 : 10,03 EUR
        self.assertIn("2026-1196", s)
        self.assertIn("JORFTEXT000055279332", s)

    def test_periode_ouverte(self):
        self.assertIsNone(SMIC_MAYOTTE[-1][1])
        self.assertEqual(lire_table(SMIC_MAYOTTE, date(2027, 6, 30))[0], 1003)

    def test_periodes_contigues(self):
        # Chaque periode commence le lendemain de la fin de la precedente.
        for (d1, f1, _, _), (d2, _, _, _) in zip(SMIC_MAYOTTE, SMIC_MAYOTTE[1:]):
            self.assertEqual((d2 - f1).days, 1, (f1, d2))


class MetropoleEtMG(unittest.TestCase):
    def test_inchanges_au_1er_janvier_2027(self):
        # Aucun texte nouveau : 12,51 EUR et 4,39 EUR (decret 2026-1082, art. 1er, 1° et art. 2).
        self.assertEqual(lire_table(b.SMIC, APRES)[0], 1251)
        self.assertEqual(lire_table(b.MG, APRES)[0], 439)

    def test_date_de_releve_inchangee(self):
        self.assertEqual(b.FIN_SMIC_MG_RELEVES, date(2026, 12, 31))


class RefusInchange(unittest.TestCase):
    def refus(self, s, code="SMIC-NON-RELEVE"):
        self.assertEqual(s["statut"], "non_gere", s)
        self.assertEqual(s["code"], code, s)

    def test_31_decembre_2026_mayotte(self):
        s = m.minimum_horaire_brut(FIN, region="mayotte")
        self.assertIn(s["statut"], ("ok", "provisoire"), s)
        # 0,281 x 971 c = 272,851 c < 420 c (grille)
        self.assertEqual(s["resultat"]["minimum_legal_exact_centimes"], "272851/1000")

    def test_refus_1er_janvier_2027(self):
        self.refus(m.minimum_horaire_brut(APRES))
        self.refus(m.minimum_horaire_brut(APRES, region="mayotte"))
        self.refus(m.baremes_du_jour(APRES))
        self.refus(m.baremes_du_jour(APRES, region="mayotte"))
        with self.assertRaises(Exception):
            b.smic(APRES, "mayotte")


if __name__ == "__main__":
    unittest.main()
