import json
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from PIL import Image, ImageDraw

from avaliacao_api import AvaliadorOpenRouter, partes_da_galeria
from galeria_premium import (
    Foto, Galerias, LADO_MOSAICO, abrir_foto, baixar_foto, codificar, filtrar_semelhantes, jpeg,
)
from medir_galerias import comparar_galerias
from scraper_chatgpt_avaliacao import ParAvaliacao, carregar_prompt, entrada_par_api, modelo_de_avaliacao


def cena(deslocamento=0):
    imagem = Image.new("RGB", (720, 480), "white")
    desenhar = ImageDraw.Draw(imagem)
    for x in (55, 230, 455):
        desenhar.rectangle((x + deslocamento, 110, x + deslocamento + 105, 362), fill="navy")
    desenhar.ellipse((120, 55, 400, 320), fill="gray")
    return imagem


class TestGaleriaPremium(unittest.TestCase):
    def setUp(self):
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        self.viagem = Path(pasta.name)
        self.pacote = self.viagem / "pacotes/prontos/101"
        self.pacote.mkdir(parents=True)
        self.captura = self.pacote / "galeria_completa.png"
        cena().save(self.captura)
        self.dados = self.pacote / "dados.json"
        self.dados.write_text('{"airbnb_id":"101","galeria":{"observacoes":["tour antigo"]}}')
        self.par = ParAvaliacao("101", "lote", self.dados, self.captura, None)
        (self.viagem / "site").mkdir()
        indice = {"101": [{"url": f"https://a0.muscache.com/im/pictures/{i}.jpg?im_w=720",
                           "legenda": f"Quarto {i}"} for i in (1, 2)]}
        (self.viagem / "site/galerias.json").write_text(json.dumps(indice))

    def test_filtra_deslocamento_pequeno_e_preserva_quartos_e_vistas_distintas(self):
        fotos = [Foto(1, "Quarto 1", cena()), Foto(2, "Quarto 1", cena(9)),
                 Foto(3, "Quarto 2", cena()), Foto(4, "Quarto 1", cena().rotate(90))]
        mantidas, pares = filtrar_semelhantes(fotos)
        self.assertEqual([f.numero for f in mantidas], [1, 3, 4])
        self.assertEqual(pares[0][:2], (2, 1))

    def test_limites_orientacao_e_mosaico_sem_perder_fotos(self):
        vertical = self.pacote / "vertical.jpg"
        exif = Image.Exif()
        exif[274] = 6
        cena().save(vertical, exif=exif)
        foto = abrir_foto(1, "Sala", vertical)
        self.assertEqual(foto.imagem.size, (299, 448))
        cores = [(i * 14, 70, 90) for i in range(16)]
        fotos = [Foto(i, "", Image.new("RGB", (448, 448), cor)) for i, cor in enumerate(cores)]
        folhas = codificar(fotos, "mosaico")
        self.assertEqual(len(folhas), 2)
        for i, cor in enumerate(cores):
            with Image.open(BytesIO(folhas[i // 9])) as img:
                self.assertLessEqual(max(img.size), LADO_MOSAICO)
                pixel = img.getpixel((i % 3 * 451 + 220, i % 9 // 3 * 451 + 220))
                self.assertLessEqual(max(abs(a - b) for a, b in zip(pixel, cor)), 3)

    def test_indice_nao_permite_hosts_arbitrarios_e_reutiliza_download(self):
        url = "https://a0.muscache.com/im/pictures/1.jpg?im_w=720"
        with patch("galeria_premium.build_opener") as abrir:
            abrir.return_value.open.return_value = BytesIO(jpeg(cena()))
            with self.assertRaises(ValueError):
                baixar_foto(url.replace(".com/", ".com.example.org/"), self.pacote)
            self.assertEqual(baixar_foto(url, self.pacote), baixar_foto(url, self.pacote))
            abrir.assert_called_once()

    def test_entrada_e_cache_por_formato(self):
        cliente = AvaliadorOpenRouter("teste", "", {"schema_version": "1", "metodologia_version": "a"}, 10)
        assinaturas = set()
        for formato, quantidade in (("captura", 1), ("mosaico", 1), ("separadas", 2)):
            with patch("galeria_premium.baixar_foto", return_value=self.captura):
                galerias = Galerias(self.viagem, formato) if formato != "captura" else None
                texto, fotos = entrada_par_api(self.par, galerias)
            self.assertEqual(len(partes_da_galeria(fotos)), quantidade)
            assinaturas.add(cliente.identificar_entrada(texto, fotos))
            if galerias:
                self.assertNotIn("tour antigo", texto)
                self.assertEqual(json.loads(texto)["galeria"]["legendas_na_ordem_das_fotos"], ["Quarto 1", "Quarto 2"])
        self.assertEqual(len(assinaturas), 3)
        self.assertIn("tour antigo", self.dados.read_text())

    def test_medicao_somente_fotos_sem_repetir_cobranca(self):
        resposta = {"usage": {"prompt_tokens": 120}, "choices": [{"message": {"content": "Descrição"}}]}
        with patch("galeria_premium.baixar_foto", return_value=self.captura), patch(
            "medir_galerias.urlopen", side_effect=lambda *a, **kw: BytesIO(json.dumps(resposta).encode())
        ) as enviar:
            galerias = Galerias(self.viagem)
            comparar_galerias(self.viagem, galerias, "101")
            enviar.assert_not_called()
            for _ in range(2):
                comparar_galerias(self.viagem, galerias, "101", "teste")
            self.assertEqual(enviar.call_count, 3)
            for chamada in enviar.call_args_list:
                partes = json.loads(chamada.args[0].data)["messages"][0]["content"]
                self.assertNotIn("airbnb_id", partes[0]["text"])
                self.assertTrue(all(p["type"] == "image_url" for p in partes[1:]))

    def test_ordem_no_esquema_enviado_e_compatibilidade_com_manual(self):
        viagem = Path(__file__).resolve().parents[1] / "viagens/publicas/carnaval-2027"
        prompt, exemplo = carregar_prompt(viagem / "prompt-avaliacao-api.md")
        _, manual = carregar_prompt(viagem / "prompt-avaliacao.md")
        self.assertEqual(exemplo, manual)
        cliente = AvaliadorOpenRouter("teste", prompt, modelo_de_avaliacao(exemplo), 10)
        esquema = cliente.opcoes["response_format"]["json_schema"]["schema"]
        item = esquema["properties"]["avaliacoes"]["items"]["properties"]
        self.assertLess(list(item).index("analise_visual"), list(item).index("criterios"))
        self.assertLess(list(item).index("criterios"), list(item).index("elegibilidade"))
        for criterio in item["criterios"]["properties"].values():
            self.assertEqual(list(criterio["properties"]), [
                "evidencias", "pontos_positivos", "pontos_negativos", "justificativa",
                "nota", "confianca", "provisorio",
            ])
