import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from rpa_base.cache import marcar_como_processado, salvar_checkpoint
from scraper_chatgpt_avaliacao import PAUSA_ENTRE_CICLOS, bloquear_execucao, executar_freestyle, reservar_lote


class CheckpointTest(unittest.TestCase):
    def test_reaplica_substituicao_apos_winerror_5_e_preserva_dados_se_persistir(self):
        erro = PermissionError(13, "Acesso negado")
        erro.winerror = 5
        anterior = {"processados": ["lote_01"], "falhas": {}}
        posterior = {"processados": ["lote_01", "lote_02"], "falhas": {}}
        substituir = Path.replace
        with tempfile.TemporaryDirectory() as pasta:
            arquivo = Path(pasta) / "checkpoint.json"
            arquivo.write_text(json.dumps(anterior), encoding="utf-8")
            tentativas = 0

            def substituir_apos_liberar(temporario, destino):
                nonlocal tentativas
                tentativas += 1
                self.assertEqual(json.loads(destino.read_text()), anterior)
                if tentativas < 3:
                    raise erro
                return substituir(temporario, destino)

            with patch.object(Path, "replace", substituir_apos_liberar), patch("rpa_base.cache.time.sleep") as espera:
                salvar_checkpoint(str(arquivo), posterior)
                self.assertEqual([chamada.args[0] for chamada in espera.call_args_list], [0.2, 0.4])
            self.assertEqual(json.loads(arquivo.read_text()), posterior)

            with patch.object(Path, "replace", side_effect=erro), patch("rpa_base.cache.time.sleep"):
                with self.assertRaises(PermissionError):
                    salvar_checkpoint(str(arquivo), anterior)
            self.assertEqual(json.loads(arquivo.read_text()), posterior)
            self.assertEqual(list(arquivo.parent.iterdir()), [arquivo])

    def test_lote_ja_confirmado_so_regrava_quando_ha_falha_para_limpar(self):
        with tempfile.TemporaryDirectory() as pasta:
            arquivo = str(Path(pasta) / "checkpoint.json")
            anterior = {"processados": ["lote_01"], "falhas": {"lote_02": "Saída inacessível"}}
            salvar_checkpoint(arquivo, anterior)
            with patch("rpa_base.cache.salvar_checkpoint", wraps=salvar_checkpoint) as salvar:
                marcar_como_processado(arquivo, "lote_01")
                salvar.assert_not_called()
                marcar_como_processado(arquivo, "lote_02")
                marcar_como_processado(arquivo, "lote_02")
                salvar.assert_called_once()
            self.assertEqual(json.loads(Path(arquivo).read_text()), {
                "processados": ["lote_01", "lote_02"], "falhas": {},
            })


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


class FreestyleTest(unittest.TestCase):
    def test_envia_por_atalho_importa_download_e_retoma_sem_reenviar(self):
        modelo = {"schema_version": "1", "metodologia_version": "teste", "avaliacoes": [{"airbnb_id": "101"}]}
        with tempfile.TemporaryDirectory() as pasta:
            raiz = Path(pasta)
            downloads = raiz / "Downloads"
            downloads.mkdir()
            checkpoint = raiz / "checkpoint.json"
            ritmo = raiz / "ritmo-lotes.json"
            args = SimpleNamespace(downloads=downloads, reenviar_pendente=False)
            pendentes = []
            for n, airbnb_id in enumerate(("101", "102"), 1):
                dados = raiz / f"{airbnb_id}.json"
                imagem = raiz / f"{airbnb_id}.png"
                dados.write_text("{}", encoding="utf-8")
                imagem.write_bytes(b"imagem")
                par = SimpleNamespace(airbnb_id=airbnb_id, dados_json=dados, imagem_galeria=imagem)
                lote = f"lote_0{n}"
                pendentes.append((lote, [par], raiz / f"avaliacao_{lote}.json"))

            def download(nome, airbnb_id):
                caminho = downloads / nome
                dados = {**modelo, "avaliacoes": [{"airbnb_id": airbnb_id}]}
                caminho.write_text(json.dumps(dados), encoding="utf-8")
                return caminho

            antigo = download("avaliacao_lote_01.json", "101")
            os.utime(antigo, (1, 1))
            eventos = []

            def esperar(segundos):
                eventos.append("download")
                if eventos.count("download") == 1:
                    download("avaliacao_lote_01 (1).json", "101")
                else:
                    raise KeyboardInterrupt

            with (
                patch("scraper_chatgpt_avaliacao.aguardar_inicio_processo", side_effect=lambda **_: eventos.append("atalho")),
                patch("rpa_base.edge_gui.EdgeAberto") as edge,
                patch("scraper_chatgpt_avaliacao.time.sleep", side_effect=esperar),
            ):
                edge.return_value.enviar.side_effect = lambda *a, **kw: eventos.append("envio")
                with self.assertRaises(KeyboardInterrupt):
                    executar_freestyle(args, pendentes, checkpoint, ritmo, "Avalie.", modelo)
                self.assertEqual(eventos, ["atalho", "envio", "download", "atalho", "envio", "download"])
                self.assertEqual(edge.return_value.iniciar_chat.call_count, 2)
                self.assertEqual(edge.return_value.anexar.call_count, 2)
                self.assertEqual(json.loads(checkpoint.read_text())["processados"], ["lote_01"])

                download("avaliacao_lote_02.json", "102")
                executar_freestyle(args, pendentes[1:], checkpoint, ritmo, "Avalie.", modelo)
                self.assertEqual(edge.return_value.enviar.call_count, 2)
                estado = json.loads(checkpoint.read_text())
                self.assertEqual(estado["processados"], ["lote_01", "lote_02"])
                self.assertEqual(estado["freestyle_envios"], {})
                self.assertTrue(pendentes[1][2].is_file())
