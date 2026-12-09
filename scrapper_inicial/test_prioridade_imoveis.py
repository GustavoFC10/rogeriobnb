import tempfile
import unittest
from pathlib import Path

from preparar_lotes_gpt import organizar_lotes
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

    def test_imovel_novo_recebe_lote_priorizado_e_existente_conserva_o_seu(self):
        with tempfile.TemporaryDirectory() as pasta:
            saida = Path(pasta)
            pacote = saida / "lote_03" / "100"
            pacote.mkdir(parents=True)
            (pacote / "dados.json").write_text("{}", encoding="utf-8")
            lotes = organizar_lotes([
                ("200", {}, None),
                ("100", self.adequado, None),
                ("300", self.adequado, None),
            ], saida, por_lote=1, viagem=self.viagem)
        self.assertEqual(
            [(lote, [item[0] for item in itens]) for lote, itens in lotes],
            [("lote_03", ["100"]), ("lote_04", ["300"]), ("lote_05", ["200"])],
        )
