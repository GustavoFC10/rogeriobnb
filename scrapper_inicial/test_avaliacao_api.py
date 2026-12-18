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
from repetir_premium import ler, repetir
from scraper_chatgpt_avaliacao import main, modelo_de_avaliacao


EXEMPLO = {
    "schema_version": "3.0.0",
    "metodologia_version": "teste-1.0.0",
    "avaliacoes": [{"airbnb_id": "", "titulo": "", "casos_especiais": [], "criterios": {"localizacao": {"nota": None}}}],
}


def resposta_api(ident, usage=None):
    resultado = {**EXEMPLO, "avaliacoes": [{**EXEMPLO["avaliacoes"][0], "airbnb_id": ident}]}
    resposta = {"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(resultado)}}]}
    if usage is not None:
        resposta["usage"] = usage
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

    def test_repeticao_retomada_sem_reenvio_e_sem_alterar_base(self):
        base = self.pasta / "original"
        destino = self.pasta / "nova"
        (base / ".openrouter").mkdir(parents=True)
        ids = ["102", "101"]
        manifesto = dict(status="completed", model=MODELO_OPENROUTER, selected_ids=ids,
                         requested_count=2, result_count=2)
        arquivo = base / "manifesto.json"
        arquivo.write_text(json.dumps(manifesto), encoding="utf-8")
        prompt = self.pasta / "prompt-avaliacao-api.md"
        prompt.write_text(self.prompt.read_text(encoding="utf-8").replace(
            '"nota": null', '"nota": null, "pontos_negativos": []'), encoding="utf-8")
        (self.pacotes / "lote_01").rename(self.pacotes / "prontos")

        def resposta(ident, nota):
            item = dict(EXEMPLO["avaliacoes"][0], airbnb_id=ident,
                        criterios={"localizacao": {"nota": nota, "pontos_negativos": []}})
            return json.dumps(dict(EXEMPLO, avaliacoes=[item]))

        for ident in ids:
            (base / ".openrouter" / f"{ident}-orig.json").write_text(resposta(ident, 7), encoding="utf-8")
        with patch.dict(os.environ, OPENROUTER_API_KEY="teste"), redirect_stdout(StringIO()), patch.object(
            AvaliadorOpenRouter, "avaliar", side_effect=[resposta("102", 8), RuntimeError("pausa"), resposta("101", None)]
        ) as api:
            repetir(self.pasta, base, destino, False)
            api.assert_not_called()
            with self.assertRaisesRegex(RuntimeError, "pausa"):
                repetir(self.pasta, base, destino, True)
            self.assertEqual(ler(destino / "manifesto.json")["result_count"], 1)
            repetir(self.pasta, base, destino, True)
            repetir(self.pasta, base, destino, True)
            self.assertEqual(api.call_count, 3)
            self.assertEqual(ler(arquivo), manifesto)
            itens = ler(destino / "avaliacao_amostra.json")["avaliacoes"]
            self.assertEqual([x["airbnb_id"] for x in itens], ids)
            resumo = ler(destino / "comparacao.json")["localizacao"]
            self.assertEqual((resumo["pares"], resumo["variacao"]), (1, 1))
            prompt.write_text("Novo texto\n" + prompt.read_text(encoding="utf-8"), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "mudou"):
                repetir(self.pasta, base, destino, True)

    def test_prompt_da_api_e_exclusivo_do_premium_e_alias(self):
        api = self.prompt.with_name("prompt-avaliacao-api.md")
        api.write_text(self.prompt.read_text(encoding="utf-8"), encoding="utf-8")
        for fluxo in ("premium", "provisorio", "openrouter", "padrao", "freestyle"):
            esperado = api if fluxo in ("premium", "provisorio", "openrouter") else self.prompt
            self.assertIn(f"Prompt de avaliação: {esperado.name}", self.executar("--fluxo", fluxo))

    def test_luna_6_envia_somente_parametros_compativeis_e_pede_uso(self):
        cliente = AvaliadorOpenRouter("teste", "Avalie.", modelo_de_avaliacao(EXEMPLO), 30)

        self.assertEqual(cliente.opcoes["model"], "openai/gpt-6-luna")
        self.assertEqual(cliente.opcoes["max_tokens"], 6144)
        self.assertNotIn("temperature", cliente.opcoes)
        self.assertNotIn("max_completion_tokens", cliente.opcoes)
        self.assertEqual(cliente.opcoes["usage"], {"include": True})

    def test_registra_custo_e_progresso_de_uso_reportados_pelo_openrouter(self):
        cliente = AvaliadorOpenRouter("teste", "Avalie.", modelo_de_avaliacao(EXEMPLO), 30)
        cliente.total_avaliacoes = 2
        galeria = (self.pacotes / "lote_01" / "101" / "galeria_completa.png").read_bytes()
        uso = {"prompt_tokens": 120, "completion_tokens": 35, "cost": 0.0000296}

        with patch("avaliacao_api.urlopen", return_value=resposta_api("101", uso)), redirect_stdout(StringIO()) as log:
            cliente.avaliar('{"airbnb_id":"101"}', galeria)

        self.assertEqual(cliente.chamadas_concluidas, 1)
        self.assertEqual(cliente.tokens_entrada, 120)
        self.assertEqual(cliente.tokens_saida, 35)
        self.assertEqual(cliente.custo_usd, 0.0000296)
        self.assertIn("1/2 chamadas concluídas", log.getvalue())
        self.assertIn("US$ 0.000030", log.getvalue())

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
            self.assertEqual(corpo["model"], "openai/gpt-6.1-terra")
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

    def test_provisorio_nao_bloqueia_premium_e_respeita_definitivo(self):
        def enviar(pedido, timeout):
            corpo = json.loads(pedido.data)
            enviados.append(corpo["model"])
            return resposta_api(json.loads(corpo["messages"][1]["content"][0]["text"])["airbnb_id"])

        enviados = []
        with patch.dict(os.environ, OPENROUTER_API_KEY="teste", OPENROUTER_MODEL="openai/gpt-6-luna"), \
                patch("avaliacao_api.urlopen", side_effect=enviar):
            for fluxo in ("provisorio", "provisorio", "premium", "premium", "provisorio"):
                self.executar("--executar", "--fluxo", fluxo)
            self.assertEqual(enviados, ["openai/gpt-6-luna"] * 2 + ["openai/gpt-6.1-terra"] * 2)
            for pasta in (self.saida, self.saida / "provisorias"):
                self.assertTrue((pasta / "avaliacao_lote_01.json").exists())
                self.assertTrue((pasta / "checkpoint.json").exists())
            self.assertIn("0 lotes pendentes", self.executar("--fluxo", "provisorio", "--airbnb-id", "101"))

    def test_promocao_individual_preserva_o_restante_do_lote_beta(self):
        with patch.dict(os.environ, OPENROUTER_API_KEY="teste"), \
                patch("avaliacao_api.urlopen", side_effect=lambda req, timeout: resposta_api(
                    json.loads(json.loads(req.data)["messages"][1]["content"][0]["text"])["airbnb_id"])) as api:
            self.executar("--executar", "--fluxo", "provisorio")
            self.executar("--executar", "--fluxo", "premium", "--airbnb-id", "101")
            self.assertIn("0 lotes pendentes", self.executar("--fluxo", "provisorio"))
            self.executar("--executar", "--fluxo", "provisorio")
            self.assertEqual(api.call_count, 3)

    def test_beta_aproveita_fotos_sem_print_apenas_com_captura_completa(self):
        (self.pasta / "site").mkdir()
        ids = ["103", "104", "105"]
        (self.pasta / "site/galerias.json").write_text(json.dumps({"103": [{}], "104": [{}]}))
        (self.pacotes / "manifesto.json").write_text(json.dumps({"pendentes": [{"airbnb_id": i} for i in ids]}))
        for ident in ids:
            captura = self.pasta / "capturas" / ident
            captura.mkdir(parents=True)
            status = "sem_acesso" if ident == "104" else "acesso_completo"
            (captura / "captura.json").write_text(json.dumps({"status_captura": status}))
            pacote = self.pacotes / "pendentes_sem_galeria" / ident
            pacote.mkdir(parents=True)
            (pacote / "dados.json").write_text(json.dumps({"airbnb_id": ident}))
        beta = ("--fluxo", "provisorio", "--galeria", "separadas")
        plano = self.executar(*beta)
        self.assertIn("avaliacao_avulsa_103.json", plano)
        self.assertNotIn("avulsa_104", plano)
        self.assertNotIn("avulsa_105", plano)
        self.assertNotIn("avulsa", self.executar("--fluxo", "padrao"))
        with patch.dict(os.environ, OPENROUTER_API_KEY="teste"), \
                patch("galeria_premium.Galerias.preparar", return_value=({}, (b"foto",))), \
                patch("avaliacao_api.urlopen", return_value=resposta_api("103")) as api:
            self.executar(*beta, "--executar", "--airbnb-id", "103")
            self.assertIn("0 lotes pendentes", self.executar(*beta, "--airbnb-id", "103"))
            api.assert_called_once()

    def test_premium_e_alias_usam_openrouter(self):
        for fluxo, modelo in (("premium", ""), ("openrouter", "openai/gpt-6-luna")):
            with self.subTest(fluxo=fluxo):
                def enviar(pedido, timeout):
                    corpo = json.loads(pedido.data)
                    conteudo = corpo["messages"][1]["content"]
                    self.assertEqual(pedido.full_url, URL_OPENROUTER)
                    self.assertEqual(pedido.get_header("Authorization"), "Bearer chave-de-teste")
                    self.assertEqual(corpo["model"], "openai/gpt-6.1-terra")
                    self.assertNotIn("temperature", corpo)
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
