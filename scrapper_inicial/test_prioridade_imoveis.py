import json
import tempfile
import unittest
from pathlib import Path

from organizar_lotes import ARQUIVO_FILA, organizar
from prioridade_imoveis import calcular_prioridade


class PrioridadeTest(unittest.TestCase):
    def setUp(self):
        self.viagem = {"hospedes": 5, "teto_total_brl": 1000}
        self.adequado = {
            "capacidade": {"quartos": 3, "camas_total": 4, "banheiros_total": 2},
            "avaliacoes": {"nota_geral": 4.9, "total_anunciado": 18},
        }

    def test_orcamento_so_gera_impedimento_se_confirmado(self):
        dados = {**self.adequado, "reserva": {"preco_total_brl": 1100}}
        self.assertEqual(calcular_prioridade(dados, self.viagem).alertas, ())
        dados["reserva"]["parametros_confirmados_na_pagina"] = True
        prioridade = calcular_prioridade(dados, self.viagem)
        self.assertIn("preço confirmado acima do teto", prioridade.alertas)
        self.assertLess(prioridade.imovel, calcular_prioridade({}, self.viagem).imovel)

    def test_reorganiza_pendentes_e_preserva_lotes_com_resultado(self):
        with tempfile.TemporaryDirectory() as pasta:
            raiz = Path(pasta)
            pacotes = raiz / "pacotes"
            avaliacoes = raiz / "avaliacoes"
            rodada = avaliacoes / "rodadas" / "revisao"
            rodada.mkdir(parents=True)
            (rodada / "avaliacao_lote_01.json").touch()

            for origem, ident, dados in (
                ("lote_01", "100", {}),
                ("lote_01", "150", {}),
                ("lote_03", "200", {}),
                ("prontos", "300", self.adequado),
            ):
                pacote = pacotes / origem / ident
                pacote.mkdir(parents=True)
                (pacote / "dados.json").write_text(json.dumps({"airbnb_id": ident, **dados}), encoding="utf-8")
            fila = organizar(pacotes, avaliacoes, None, self.viagem, por_lote=1)
            self.assertEqual(fila["lotes"]["lote_01"], {"100": "lote_01", "150": "lote_01"})
            self.assertEqual(fila["lotes"]["lote_04"], {"300": "prontos"})
            self.assertEqual(fila["lotes"]["lote_05"], {"200": "lote_03"})
            self.assertEqual(next(iter(fila["lotes"])), "lote_04")
            self.assertNotIn("lote_03", fila["lotes"])

            (pacotes / ARQUIVO_FILA).write_text(json.dumps(fila), encoding="utf-8")
            (avaliacoes / "avaliacao_lote_05.json").touch()
            publicados = raiz / "publicados"
            publicados.mkdir()
            (publicados / "200.json").touch()
            self.assertEqual(organizar(pacotes, avaliacoes, publicados, self.viagem, por_lote=1), fila)
