import json
import os
import tempfile
import unittest
from contextlib import redirect_stdout
from io import BytesIO, StringIO
from pathlib import Path
from urllib.error import HTTPError
from unittest.mock import patch

from PIL import Image

from avaliacao_api import MODELO_OPENROUTER, URL_OPENROUTER, AvaliadorOpenRouter
from scraper_chatgpt_avaliacao import main, modelo_de_avaliacao


EXEMPLO = {
    "schema_version": "3.0.0",
    "metodologia_version": "teste-1.0.0",
    "avaliacoes": [{"airbnb_id": "", "titulo": "", "casos_especiais": [], "criterios": {"localizacao": {"nota": None}}}],
}


def resposta_api(ident):
    resultado = {**EXEMPLO, "avaliacoes": [{**EXEMPLO["avaliacoes"][0], "airbnb_id": ident}]}
    resposta = {"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(resultado)}}]}
    return BytesIO(json.dumps(resposta).encode("utf-8"))


class FluxoPremiumTest(unittest.TestCase):
    def setUp(self):
        temporaria = tempfile.TemporaryDirectory()
        self.addCleanup(temporaria.cleanup)
        self.pasta = Path(temporaria.name)
        self.pacotes = self.pasta / "pacotes"
        self.saida = self.pasta / "avaliacoes"
        self.viagem = self.pasta / "viagem.json"
        self.prompt = self.pasta / "prompt-avaliacao.md"
        self.prompt.write_text(f"Avalie a hospedagem.\n\n```json\n{json.dumps(EXEMPLO)}\n```\n", encoding="utf-8")
        self.viagem.write_text("{}", encoding="utf-8")
        for ident in ("101", "102"):
            pacote = self.pacotes / "lote_01" / ident
            pacote.mkdir(parents=True)
            (pacote / "dados.json").write_text(json.dumps({"airbnb_id": ident}), encoding="utf-8")
            with Image.new("RGB", (100, 700), "white") as imagem:
                imagem.save(pacote / "galeria_completa.png")

    def executar(self, *argumentos):
        argv = ["avaliar", "--lotes", str(self.pacotes), "--saida", str(self.saida), "--viagem", str(self.viagem),
                "--prompt", str(self.prompt), "--ordem-lotes", *argumentos]
        with patch("sys.argv", argv), redirect_stdout(StringIO()) as saida:
            main()
        return saida.getvalue()

    def test_padrao_escolhe_chatgpt_e_previa_premium_e_local(self):
        with (
            patch.dict(os.environ, {"OPENROUTER_API_KEY": ""}),
            patch("scraper_chatgpt_avaliacao.executar_com_navegador") as navegador,
            patch("avaliacao_api.urlopen") as api,
        ):
            self.executar("--executar")
            navegador.assert_called_once()
            previa = self.executar("--fluxo", "premium", "--rodada", "piloto")
            self.assertIn("2 chamadas via OpenRouter", previa)
            self.assertFalse((self.saida / "rodadas" / "piloto").exists())
            with self.assertRaisesRegex(RuntimeError, "OPENROUTER_API_KEY"):
                self.executar("--executar", "--fluxo", "premium", "--rodada", "piloto")
            api.assert_not_called()

    def test_reutiliza_imovel_validado_ao_retomar_lote_premium(self):
        self.viagem.write_text('{"fluxoAvaliacao":"premium"}', encoding="utf-8")
        ids_enviados = []
        invalido = {"102"}

        def enviar(pedido, timeout):
            corpo = json.loads(pedido.data)
            conteudo = corpo["messages"][1]["content"]
            ident = json.loads(conteudo[0]["text"])["airbnb_id"]
            ids_enviados.append(ident)
            self.assertEqual(corpo["model"], MODELO_OPENROUTER)
            self.assertTrue(corpo["response_format"]["json_schema"]["strict"])
            self.assertEqual(len(conteudo[1:]), 3)
            self.assertTrue(conteudo[1]["image_url"]["url"].startswith("data:image/jpeg;base64,"))
            return resposta_api("999" if ident in invalido else ident)

        with (
            patch.dict(os.environ, {"OPENROUTER_API_KEY": "teste", "OPENROUTER_MODEL": ""}),
            patch("avaliacao_api.urlopen", side_effect=enviar),
        ):
            with self.assertRaisesRegex(RuntimeError, "Imóvel 102: IDs divergentes"):
                self.executar("--executar", "--rodada", "piloto")
            rodada = self.saida / "rodadas" / "piloto"
            lote = rodada / "avaliacao_lote_01.json"
            self.assertFalse(lote.exists())
            self.assertEqual(len(list((rodada / ".openrouter").glob("*.json"))), 1)
            self.assertCountEqual(ids_enviados, ["101", "102"])

            ids_enviados.clear()
            invalido.clear()
            self.executar("--executar", "--rodada", "piloto")
            self.assertEqual(ids_enviados, ["102"])
            self.assertEqual([item["airbnb_id"] for item in json.loads(lote.read_text())["avaliacoes"]], ["101", "102"])
            estado = json.loads((rodada / "checkpoint.json").read_text())
            self.assertEqual(estado, {"processados": ["lote_01"], "falhas": {}})
            self.assertFalse((self.saida / "ritmo-lotes.json").exists())
            self.assertFalse((self.saida / lote.name).exists())

    def test_respeita_retry_after_do_openrouter(self):
        cliente = AvaliadorOpenRouter("teste", "Avalie a hospedagem.", modelo_de_avaliacao(EXEMPLO), 30)
        galeria = (self.pacotes / "lote_01" / "101" / "galeria_completa.png").read_bytes()
        limite = HTTPError(URL_OPENROUTER, 429, "Too Many Requests", {"Retry-After": "3"}, BytesIO())
        agora = 0

        def avancar(segundos):
            nonlocal agora
            agora += segundos

        with (
            patch("avaliacao_api.urlopen", side_effect=[limite, resposta_api("101")]) as api,
            patch("avaliacao_api.time.monotonic", side_effect=lambda: agora),
            patch("avaliacao_api.time.sleep", side_effect=avancar),
        ):
            cliente.avaliar('{"airbnb_id":"101"}', galeria)
        self.assertEqual(agora, 3)
        self.assertEqual(api.call_count, 2)

    def test_premium_e_alias_usam_openrouter(self):
        for fluxo, modelo in (("premium", ""), ("openrouter", "google/gemini-2.5-flash-lite")):
            with self.subTest(fluxo=fluxo):
                def enviar(pedido, timeout):
                    corpo = json.loads(pedido.data)
                    conteudo = corpo["messages"][1]["content"]
                    self.assertEqual(pedido.full_url, URL_OPENROUTER)
                    self.assertEqual(pedido.get_header("Authorization"), "Bearer chave-de-teste")
                    self.assertEqual(corpo["model"], modelo or MODELO_OPENROUTER)
                    self.assertNotIn("reasoning_effort", corpo)
                    self.assertTrue(corpo["provider"]["require_parameters"])
                    self.assertTrue(corpo["response_format"]["json_schema"]["strict"])
                    self.assertTrue(conteudo[1]["image_url"]["url"].startswith("data:image/jpeg;base64,"))
                    return resposta_api(json.loads(conteudo[0]["text"])["airbnb_id"])

                rodada = fluxo
                with (
                    patch.dict(os.environ, {"OPENROUTER_API_KEY": "chave-de-teste", "OPENROUTER_MODEL": modelo}),
                    patch("avaliacao_api.urlopen", side_effect=enviar) as api,
                ):
                    self.executar("--executar", "--fluxo", fluxo, "--rodada", rodada)
                    self.assertEqual(api.call_count, 2)
                lote = self.saida / "rodadas" / rodada / "avaliacao_lote_01.json"
                self.assertEqual([item["airbnb_id"] for item in json.loads(lote.read_text())["avaliacoes"]], ["101", "102"])
