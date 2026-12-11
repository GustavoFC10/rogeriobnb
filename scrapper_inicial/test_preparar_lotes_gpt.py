import base64
import json
import tempfile
import unittest
from html import escape
from pathlib import Path
from unittest.mock import patch

from preparar_lotes_gpt import (
    MODELO_PADRAO, LeitorHTML, aplicar_contexto_coleta, fotos_individuais, galeria_completa, ler_json, main, montar_dados,
)


class FotosIndividuaisTest(unittest.TestCase):
    def test_completar_indice_so_adiciona_galerias_ausentes(self):
        with tempfile.TemporaryDirectory() as diretorio:
            raiz = Path(diretorio)
            capturas = raiz / "capturas"
            indice = raiz / "galerias.json"
            base = "https://a0.muscache.com/im/pictures"
            originais = {"101": [{"url": f"{base}/publicada.jpg"}], "103": [{"url": f"{base}/sem-captura.jpg"}]}
            indice.write_text(json.dumps(originais), encoding="utf-8")
            for airbnb_id in ["101", "102"]:
                pasta = capturas / airbnb_id
                pasta.mkdir(parents=True)
                dados = {"airbnb_id": airbnb_id, "pagina": {"json_ld": [
                    {"@type": "VacationRental", "identifier": airbnb_id, "image": f"{base}/{airbnb_id}.jpg"}
                ]}}
                (pasta / "captura.json").write_text(json.dumps(dados), encoding="utf-8")

            argumentos = ["preparar_lotes_gpt.py", "--capturas", str(capturas),
                          "--entrada", str(raiz / "coleta.json"), "--saida", str(raiz / "pacotes"),
                          "--indice-fotos", str(indice), "--somente-fotos", "--completar-indice"]
            with patch("sys.argv", argumentos):
                main()
                modificado = indice.stat().st_mtime_ns
                main()
                self.assertEqual(indice.stat().st_mtime_ns, modificado)
            self.assertEqual(ler_json(indice), {**originais, "102": [{"url": f"{base}/102.jpg?im_w=720"}]})
            self.assertFalse((raiz / "pacotes").exists())

    def test_combina_capa_e_tour_sem_duplicatas_ou_fotos_de_outro_anuncio(self):
        base = "https://a0.muscache.com/im/pictures"
        capa = f"{base}/foto-legada.jpg"
        quarto = f"{base}/hosting/Hosting-101/original/quarto.jpeg"
        outro = f"{base}/hosting/Hosting-102/original/outro.jpeg"
        identificador = base64.b64encode(b"DemandStayListing:101").decode()
        identificador_outro = base64.b64encode(b"DemandStayListing:102").decode()
        html = LeitorHTML()
        html.consultas = [
            ({"demandStayListingId": identificador}, {"pdpPresentation": {
                "heroMedia": {"edges": [{"node": {"image": {"uri": capa}}}]},
                "mediaTour": {"stops": [{"name": "Quarto", "items": [{"image": {"uri": quarto}}]}]},
            }}),
            ({"demandStayListingId": identificador_outro}, {"pdpPresentation": {
                "heroMedia": {"edges": [{"node": {"image": {"uri": outro}}}]},
            }}),
        ]
        captura = {"pagina": {"json_ld": [
            json.dumps({"@type": "VacationRental", "identifier": identificador, "image": [f"{capa}?im_w=240"]}),
            json.dumps({"@type": "VacationRental", "identifier": identificador_outro, "image": [outro]}),
        ]}}
        self.assertEqual(fotos_individuais(captura, "101", html), [
            {"url": f"{capa}?im_w=720"},
            {"url": f"{quarto}?im_w=720", "legenda": "Quarto"},
        ])


class NormalizacaoAnuncioTest(unittest.TestCase):
    def normalizar(
        self, descricao, *, titulo="Casa no Balneário Ipanema", camas="Quarto 1\n1 cama de casal",
        quadro="Reservar\nVocê ainda não será cobrado",
        politica="Cancelamento gratuito antes de 7 de janeiro",
        politica_quadro="Cancelamento gratuito antes de 7 de janeiro",
        regras="Check-in: 15:00 - 19:00\nCheckout antes das 10:00",
        perfil="3 anos de hospedagem\nTaxa de resposta: 100%\nResponde em até 1 hora",
        animais=True, elegibilidade=None, comodidades=None, extras=None,
    ):
        identificador = base64.b64encode(b"DemandStayListing:101").decode()
        consulta = {
            "variables": {
                "demandStayListingId": identificador,
                "dateRange": {"startDate": "2027-02-06", "endDate": "2027-02-09"},
                "guestCounts": {"numberOfAdults": 8},
            },
            "data": {"node": {
                "petPolicy": {"isAllowed": animais},
                "pdpPresentation": {
                    "bookIt": {"availability": {"eligibility": elegibilidade}},
                    "amenities": comodidades,
                },
            }},
        }
        estado = json.dumps({"niobeClientData": [["StaysPdpSections:{}", consulta]]})
        html = (
            f"<h1>{escape(titulo)}</h1><script id='data-deferred-state-0' type='application/json'>{estado}</script>"
            '<button data-testid="homes-pdp-cta-btn">Reservar</button>'
        )
        texto = "\n".join([
            titulo, "Anfitriã(o): Anfitrião de exemplo", "3 anos hospedando",
            "Sobre este espaço", descricao, "Onde você vai dormir", camas,
            "O que esse lugar oferece", "Cozinha", "Mostrar todas as 15 comodidades",
            "Total: R$ 1.996", "CHECK-IN", "06/02/2027", "CHECKOUT", "09/02/2027", "HÓSPEDES", "8 hóspedes",
            politica_quadro, quadro, "Denunciar este anúncio",
            "Onde você estará", "Pontal do Paraná, Paraná, Brasil", "Conheça seu anfitrião", perfil,
            "O que você deve saber", regras, politica, "Mais acomodações nas proximidades",
            "Outra casa a 700 m da praia no Balneário Canoas",
        ])
        captura = {"airbnb_id": "101", "capturado_em_utc": "2026-12-07T00:00:00Z", "pagina": {"texto": texto}}
        with tempfile.TemporaryDirectory() as pasta:
            caminho = Path(pasta)
            pagina = caminho / "pagina.html"
            pagina.write_text(html, encoding="utf-8")
            for nome, dados in (extras or {}).items():
                (caminho / nome).write_text(json.dumps(dados), encoding="utf-8")
            modelo = ler_json(MODELO_PADRAO)
            aplicar_contexto_coleta(modelo, {"checkin": "2027-02-06", "checkout": "2027-02-09", "hospedes": 8, "teto_total_brl": 2400})
            return montar_dados(captura, {}, modelo, caminho, pagina, caminho / "galeria.html", None)

    def test_normaliza_declaracoes_e_ignora_imoveis_sugeridos(self):
        dados = self.normalizar(
            "A 450 metros do mar. Casa com 2 suítes. Garagem para 1 carro médio.",
            camas="Quarto 1\n1 cama de casal\n1 colchão extra\nSala de estar\n1 sofá-cama",
        )
        self.assertEqual(dados["localizacao"]["distancia_praia_m_declarada"], 450)
        self.assertEqual(dados["localizacao"]["bairro_balneario"], "Ipanema")
        self.assertEqual(dados["capacidade"]["suites"], 2)
        camas = dados["capacidade"]["distribuicao_camas"]
        self.assertEqual([ambiente["ambiente"] for ambiente in camas], ["Quarto 1", "Sala de estar"])
        self.assertEqual([cama["tipo"] for cama in camas[0]["camas"]], ["cama de casal", "colchão extra"])
        self.assertEqual(dados["comodidades"]["detalhes"]["vagas_estacionamento"], 1)
        self.assertTrue(dados["comodidades"]["destaques_normalizados"]["garagem"])
        self.assertEqual(dados["reserva"]["disponibilidade"], "oferta_exibida")
        self.assertTrue(dados["reserva"]["botao_reservar_habilitado"])
        self.assertEqual(dados["reserva"]["cancelamento_gratuito_ate"], "2027-01-07")
        self.assertEqual(dados["regras"]["checkin_a_partir"], "15:00")
        self.assertEqual(dados["regras"]["checkin_ate"], "19:00")
        self.assertEqual(dados["regras"]["checkout_ate"], "10:00")
        self.assertTrue(dados["regras"]["animais_permitidos"])
        self.assertEqual(dados["anfitriao"]["tempo_hospedando_texto"], "3 anos")
        self.assertEqual(dados["anfitriao"]["taxa_resposta_pct"], 100)
        self.assertEqual(dados["anfitriao"]["tempo_resposta_texto"], "Responde em até 1 hora")
        self.assertNotIn("Outra casa", dados["texto_complementar"])

    def test_suprime_valores_concorrentes(self):
        dados = self.normalizar(
            "No Balneário Canoas: a 0,5 km da praia. Garagem para 2 carros. Casa com 1 suíte.\n"
            "Garagem para 3 carros. São 2 suítes. Não aceita animais de estimação.",
            titulo="Casa no Balneário Ipanema a 300 m do mar",
            camas="Quarto 1\n1 cama de casal\nQuarto 1\n2 camas de solteiro",
            quadro="Reservar\nVocê ainda não será cobrado\nEssas datas não estão disponíveis",
            politica="Cancelamento gratuito antes de 9 de janeiro",
            regras="Check-in: 15:00 - 19:00\nCheck-in depois das 16:00\nCheckout antes das 10:00\nCheckout antes das 12:00",
            perfil="5 anos de hospedagem\nTaxa de resposta: 100%\nTaxa de resposta: 90%\nResponde em até 1 hora\nResponde em até um dia",
        )
        self.assertIsNone(dados["localizacao"]["distancia_praia_m_declarada"])
        self.assertIsNone(dados["localizacao"]["distancia_praia_texto"])
        self.assertIsNone(dados["localizacao"]["bairro_balneario"])
        self.assertIsNone(dados["capacidade"]["suites"])
        self.assertEqual(dados["capacidade"]["distribuicao_camas"], [])
        self.assertIsNone(dados["comodidades"]["detalhes"]["vagas_estacionamento"])
        self.assertEqual(dados["reserva"]["disponibilidade"], "nao_verificado")
        self.assertIsNone(dados["reserva"]["politica_cancelamento_texto"])
        self.assertIsNone(dados["reserva"]["cancelamento_gratuito_ate"])
        self.assertIsNone(dados["regras"]["checkin_a_partir"])
        self.assertIsNone(dados["regras"]["checkin_ate"])
        self.assertIsNone(dados["regras"]["checkout_ate"])
        self.assertIsNone(dados["regras"]["animais_permitidos"])
        self.assertIsNone(dados["anfitriao"]["tempo_hospedando_texto"])
        self.assertIsNone(dados["anfitriao"]["taxa_resposta_pct"])
        self.assertIsNone(dados["anfitriao"]["tempo_resposta_texto"])
        self.assertTrue(all(item["valor_original"] is None and item["valor_capturado"] is None
                            for item in dados["captura"]["divergencias"]))

    def test_le_lista_completa_e_distingue_ausencia_de_dado_faltante(self):
        dados = self.normalizar("Casa perto da praia.", comodidades={"seeAllAmenitiesGroups": [
            {"title": "Aquecimento e refrigeração", "amenities": [
                {"title": "Ar-condicionado split", "available": True},
                {"title": "Ventilador de teto", "available": None},
            ]},
            {"title": "Não incluso", "amenities": [
                {"title": "Wi-Fi", "available": False},
            ]},
            {"title": "Cozinha e sala de jantar", "amenities": [
                {"title": "Itens básicos de cozinha", "available": True},
                {"title": "Utensílios para churrasco", "available": True},
            ]},
        ]})
        amenidades = dados["comodidades"]
        destaques = amenidades["destaques_normalizados"]
        self.assertEqual(amenidades["cobertura"], "completo")
        self.assertIs(destaques["ar_condicionado"], True)
        self.assertIs(destaques["wifi"], False)
        self.assertIsNone(destaques["ventilador"])
        self.assertIsNone(destaques["churrasqueira"])
        self.assertIsNone(destaques["cozinha"])

    def test_incorpora_descricao_expandida_e_amostra_ordenada(self):
        dados = self.normalizar("Resumo de um imóvel.", extras={
            "descricao-completa.json": {"airbnb_id": "101", "texto": "Sobre este espaço\nA 250 metros da praia."},
            "comentarios-anuncio.json": {"airbnb_id": "101", "ordem": "recentes", "comentarios": [
                {"referencia": "avaliacao_1", "data": "2026-11", "nota": 5, "texto": "O Wi-Fi funcionou bem.",
                 "duracao_estadia_texto": None, "resposta_anfitriao": None},
            ]},
        })
        self.assertEqual(dados["anuncio"]["descricao_integral"], "A 250 metros da praia.")
        self.assertEqual(dados["localizacao"]["distancia_praia_m_declarada"], 250)
        self.assertEqual(dados["avaliacoes"]["total_capturado"], 1)
        self.assertEqual(dados["avaliacoes"]["comentarios"][0]["data"], "2026-11")
        self.assertIn("Amostra de 1 comentário mais recente.", dados["captura"]["limitacoes"])

    def test_usa_a_lista_de_comodidades_mais_recente(self):
        comodidades = {"seeAllAmenitiesGroups": [{"amenities": [{"title": "Wi-Fi", "available": True}]}]}
        extra = {"airbnb_id": "101", "itens": [{"nome": "Wi-Fi", "disponivel": False, "categoria": None, "detalhes": None}]}
        for data, esperado in (("2026-12-08T00:00:00Z", False), ("2026-12-06T00:00:00Z", True)):
            with self.subTest(data=data):
                dados = self.normalizar("Casa perto da praia.", comodidades=comodidades, extras={
                    "comodidades-anuncio.json": {**extra, "capturado_em_utc": data},
                })
                self.assertIs(dados["comodidades"]["destaques_normalizados"]["wifi"], esperado)

    def test_unidades_equivalentes_e_politicas_explicitas(self):
        dados = self.normalizar(
            "A 0,45 km da praia. Casa com suíte. Bairro tranquilo.",
            titulo="Casa a 450 m do mar", quadro="Essas datas não estão disponíveis\nAlterar datas",
            regras="Check-in flexível\nCheckout rápido", animais=False,
        )
        self.assertEqual(dados["localizacao"]["distancia_praia_m_declarada"], 450)
        self.assertIsNone(dados["localizacao"]["bairro_balneario"])
        self.assertIsNone(dados["capacidade"]["suites"])
        self.assertEqual(dados["reserva"]["disponibilidade"], "indisponivel")
        self.assertIsNone(dados["regras"]["checkin_a_partir"])
        self.assertIsNone(dados["regras"]["checkout_ate"])
        self.assertFalse(dados["regras"]["animais_permitidos"])

    def test_faixa_de_distancia_e_restricao_de_reserva(self):
        dados = self.normalizar(
            "Entre 200 e 400 metros da praia.", quadro="Reserva mediante análise",
            animais=None, elegibilidade="EXPERIENCED_GUESTS_ONLY",
        )
        self.assertIsNone(dados["localizacao"]["distancia_praia_m_declarada"])
        self.assertIn("200 e 400", dados["localizacao"]["distancia_praia_texto"])
        self.assertEqual(dados["reserva"]["disponibilidade"], "restricao_reserva")
        self.assertIsNone(dados["regras"]["animais_permitidos"])

    def test_varias_praias_e_prazo_relativo(self):
        dados = self.normalizar(
            "A 300 metros da Praia de Ipanema e a 300 metros da Praia de Leste.",
            politica="Cancelamento gratuito por 24 horas.", politica_quadro="Cancelamento gratuito por 24 horas.",
        )
        self.assertIsNone(dados["localizacao"]["distancia_praia_m_declarada"])
        self.assertIsNone(dados["localizacao"]["praia_nome_declarado"])
        self.assertIsNone(dados["reserva"]["cancelamento_gratuito_ate"])
        self.assertIn("por 24 horas", dados["reserva"]["politica_cancelamento_texto"])


class GaleriaTest(unittest.TestCase):
    def test_valida_tour_sem_rotulo_com_marcador_e_rolagem_completa(self):
        dimensoes = {"dialogo_encontrado": True, "marcador_galeria": "photo-viewer-section",
                     "max_scroll": 900, "scroll_final": 900, "telas_capturadas": 2}
        captura = {"galeria": {"galeria_aberta": True, "dimensoes_documento": dimensoes}}
        with tempfile.TemporaryDirectory() as pasta:
            imagem = Path(pasta) / "galeria_completa.png"
            imagem.touch()
            html = Path(pasta) / "galeria.html"
            html.write_text('<div role="dialog" aria-label="" aria-modal="true"><div data-testid="photo-viewer-section"></div></div>', encoding="utf-8")
            self.assertTrue(galeria_completa(captura, imagem, html))
            dimensoes["scroll_final"] = 250
            self.assertFalse(galeria_completa(captura, imagem, html))
            dimensoes["scroll_final"] = 900
            html.write_text('<div role="dialog" aria-label="Compartilhar"></div>', encoding="utf-8")
            self.assertFalse(galeria_completa(captura, imagem, html))


if __name__ == "__main__":
    unittest.main()
