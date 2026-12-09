import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scraper_chatgpt_avaliacao import PAUSA_ENTRE_CICLOS, bloquear_execucao, reservar_lote


class RitmoLotesTest(unittest.TestCase):
    def setUp(self):
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        self.ritmo = Path(pasta.name) / "ritmo-lotes.json"
        self.agora = 100_000
        self.pausas = []
        tempo = patch("scraper_chatgpt_avaliacao.time.time", side_effect=lambda: self.agora)
        espera = patch("scraper_chatgpt_avaliacao.time.sleep", side_effect=self.avancar)
        for simulacao in (tempo, espera):
            simulacao.start()
            self.addCleanup(simulacao.stop)

    def avancar(self, segundos):
        self.pausas.append(segundos)
        self.agora += segundos

    def test_retoma_apos_tres_horas_e_quinze_minutos_a_partir_do_oitavo_lote(self):
        for _ in range(8):
            with reservar_lote(self.ritmo) as enviar:
                enviar()
                self.agora += 120
        fim_do_ciclo = self.agora
        self.assertEqual(self.pausas, [])

        with reservar_lote(self.ritmo) as enviar:
            self.assertEqual(self.agora, fim_do_ciclo + PAUSA_ENTRE_CICLOS)
            enviar()
        self.assertEqual(sum(self.pausas), 3 * 3600 + 15 * 60)
        self.assertEqual(json.loads(self.ritmo.read_text())["usados"], 1)

    def test_falha_antes_do_envio_nao_conta(self):
        with self.assertRaises(RuntimeError):
            with reservar_lote(self.ritmo):
                raise RuntimeError("interrompido")
        self.assertFalse(self.ritmo.exists())

    def test_preserva_envios_interrompidos_e_reinicia_contagem_expirada(self):
        with self.assertRaises(RuntimeError):
            with reservar_lote(self.ritmo) as enviar:
                enviar()
                raise RuntimeError("interrompido")
        self.assertEqual(json.loads(self.ritmo.read_text())["usados"], 1)

        self.agora += PAUSA_ENTRE_CICLOS
        with reservar_lote(self.ritmo) as enviar:
            enviar()
        self.assertEqual(self.pausas, [])
        self.assertEqual(json.loads(self.ritmo.read_text())["usados"], 1)

    def test_sem_pausa_continua_com_ciclo_cheio(self):
        for _ in range(9):
            with reservar_lote(self.ritmo, sem_pausa=True) as enviar:
                enviar()
        self.assertEqual(self.pausas, [])
        self.assertEqual(json.loads(self.ritmo.read_text())["usados"], 9)

    def test_impede_rodadas_simultaneas_na_mesma_pasta(self):
        with bloquear_execucao(self.ritmo):
            with self.assertRaisesRegex(RuntimeError, "Já existe uma execução"):
                with bloquear_execucao(self.ritmo):
                    self.fail("Uma segunda execução conseguiu abrir a sessão.")
        with bloquear_execucao(self.ritmo):
            pass
