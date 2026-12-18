import json
import tempfile
import unittest
from hashlib import sha256
from pathlib import Path
from unittest.mock import patch

import repetir_premium as rp


def item(ident, nota):
    return {"airbnb_id": ident, "criterios": {"local": {"nota": nota, "pontos_negativos": []}}}


def resposta(ident, nota):
    return json.dumps({"schema_version": "1", "metodologia_version": "1",
                       "avaliacoes": [item(ident, nota)]})


class RestantesTest(unittest.TestCase):
    def setUp(self):
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        self.viagem = v = Path(pasta.name)
        self.origem, self.destino = v / "base", v / "restantes"
        (self.origem / ".openrouter").mkdir(parents=True)
        (v / "site/avaliacoes").mkdir(parents=True)
        (v / "viagem.json").write_text('{}')
        (v / "site/galerias.json").write_text('{"2":[{}],"3":[{}]}')
        for ident in "123":
            (v / f"site/avaliacoes/{ident}.json").write_text(json.dumps(item(ident, 7)))
            pasta = v / "pacotes/prontos" / ident
            pasta.mkdir(parents=True)
            (pasta / "dados.json").write_text(json.dumps({"airbnb_id": ident}))
            (pasta / "galeria_completa.png").touch()
        prompt = "```json\n" + resposta("1", None) + "\n```"
        (self.origem / "prompt-avaliacao-api.md").write_bytes(prompt.encode())
        (self.origem / ".openrouter/1-ok.json").write_text(resposta("1", 8))
        (self.origem / "manifesto.json").write_text(json.dumps(dict(
            selected_ids=["1"], requested_count=1, result_count=1, status="completed",
            model="openai/gpt-6-luna", formato_galeria="separadas",
            prompt_sha256=sha256(prompt.encode()).hexdigest())))

    def rodar(self, executar=True):
        with patch.dict("os.environ", OPENROUTER_API_KEY="teste"), patch("builtins.print"):
            rp.repetir(self.viagem, self.origem, self.destino, executar, restantes=True)

    @patch.object(rp.AvaliadorOpenRouter, "avaliar")
    @patch.object(rp.Galerias, "preparar")
    def test_previa_e_retomada_sem_reenviar(self, preparar, avaliar):
        self.rodar(False)
        preparar.assert_not_called()
        avaliar.assert_not_called()
        self.assertFalse(self.destino.exists())
        preparar.side_effect = [({}, (b"foto",)), OSError("indisponível"), ({}, (b"foto",))]
        avaliar.side_effect = lambda dados, fotos: resposta(json.loads(dados)["airbnb_id"], 8)
        with self.assertRaisesRegex(RuntimeError, "falha no preparo: 1"):
            self.rodar()
        self.assertEqual(rp.ler(self.destino / "manifesto.json")["result_count"], 1)
        self.rodar()
        self.rodar()
        self.assertEqual([c.args[0] for c in preparar.call_args_list], ["2", "3", "3"])
        self.assertEqual(avaliar.call_count, 2)
        manifesto = rp.ler(self.destino / "manifesto.json")
        self.assertEqual(manifesto["selected_ids"], ["2", "3"])
        self.assertEqual(manifesto["status"], "completed")
        self.assertEqual(rp.ler(self.destino / "comparacao.json")["local"]["variacao"], 1)

    def test_corte_inclusivo_na_fila_original(self):
        fila = {"lotes": {"lote_02": {"1": "prontos"}, "lote_305": {"2": "prontos"},
                          "lote_306": {"3": "prontos"}}}
        (self.viagem / "pacotes/fila-avaliacao.json").write_text(json.dumps(fila))
        self.assertEqual(list(rp.selecionar_restantes(self.viagem, {"1"}, 305)), ["2"])
        with self.assertRaisesRegex(ValueError, "fora"):
            rp.selecionar_restantes(self.viagem, {"3"}, 305)

    def test_recusa_base_fora_da_publicacao_ou_prompt_modificado(self):
        with self.assertRaisesRegex(ValueError, "fora"):
            rp.selecionar_restantes(self.viagem, {"4"})
        with (self.origem / "prompt-avaliacao-api.md").open("a") as arquivo:
            arquivo.write("mudou")
        with self.assertRaisesRegex(ValueError, "prompt"):
            self.rodar(False)
