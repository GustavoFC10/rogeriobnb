"""Normaliza capturas do scraper e prepara pares dados.json + galeria para o ChatGPT.

Estrutura gerada:
    pacotes/
      lote_01/<airbnb_id>/dados.json
      lote_01/<airbnb_id>/galeria_completa.png (ou .webp)
      pendentes_sem_galeria/<airbnb_id>/dados.json
      manifesto.json

Uso:
    npm run viagem -- preparar <viagem>
    npm run viagem -- preparar <viagem> --por-lote 5
    npm run viagem -- preparar <viagem> --airbnb-id 1819037701526189535

Dependências:
    python -m pip install Pillow jsonschema

O script usa o modelo e o schema fornecidos. Dados preliminares não são
promovidos a valores confirmados do anúncio; informações ausentes ficam null.
"""

from __future__ import annotations

import argparse
import base64
import copy
import filecmp
import json
import re
import shutil
from datetime import date, datetime, timezone
from decimal import Decimal
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from unicodedata import normalize
from urllib.parse import urlsplit, urlunsplit
from uuid import uuid4

from PIL import Image

if __package__:
    from .prioridade_imoveis import calcular_prioridade
else:
    from prioridade_imoveis import calcular_prioridade


RAIZ = Path(__file__).resolve().parent
MODELO_PADRAO = RAIZ / "modelo_dados.json"
SCHEMA_PADRAO = RAIZ / "dados.schema.json"
ARQUIVOS_EXTRAS = {
    "descricao": "descricao-completa.json",
    "avaliacoes": "comentarios-anuncio.json",
    "comodidades": "comodidades-anuncio.json",
}

STATUS_MAP = {
    "acesso_completo": "completo",
    "acesso_parcial": "parcial",
    "acesso_parcial_ou_bloqueado": "parcial",
    "sem_acesso": "sem_acesso",
    "erro": "erro",
}

LINHAS_NAVEGACAO = {
    "pular para o conteúdo",
    "acomodações",
    "experiências",
    "serviços",
    "comece sua busca",
    "local",
    "qualquer lugar",
    "check-in/checkout",
    "qualquer dia",
    "hóspedes",
    "hóspedes?",
    "torne-se um anfitrião",
    "compartilhar",
    "salvar",
    "mostrar todas as fotos",
}

SECOES_FIM_DESCRICAO = {
    "onde você vai dormir",
    "onde voce vai dormir",
    "o que esse lugar oferece",
    "o que este lugar oferece",
    "o que não é oferecido",
    "o que nao e oferecido",
    "selecione as datas de check-in",
    "disponibilidade",
    "avaliações",
    "avaliacoes",
    "regras da casa",
    "onde você estará",
    "conheça seu anfitrião",
    "conheça sua anfitriã",
    "o que você deve saber",
}

FIM_ANUNCIO = {"mais acomodações nas proximidades", "acomodações semelhantes", "rodapé do site", "seção de rodapé", "secao de rodape"}
INICIO_COMODIDADES = {"o que esse lugar oferece", "o que este lugar oferece"}
INICIO_INDISPONIVEIS = {"o que não é oferecido", "o que nao e oferecido"}
FIM_COMODIDADES = re.compile(
    r"^(?:mostrar todas as (?:\d+ )?comodidades\b|\d+ noites?(?: em\b|$)|"
    r"(?:check-in|check-?out|onde você vai dormir|selecione as datas(?: de check-in)?|"
    r"disponibilidade|avaliações|onde você estará|limpar datas)$|"
    r"\d{1,2} de \w+\.? de \d{4}\s*[-–—]|total:|r\$\s*\d)",
    re.IGNORECASE,
)
VALOR_BRL = r"R\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(,\d{2})?(?![\d.,])"
PARAMETROS_RESERVA = re.compile(
    r"^check-in\n(\d{2}/\d{2}/\d{4})\ncheck-?out\n(\d{2}/\d{2}/\d{4})\n"
    r"(?:hóspedes\n)?(\d+) hóspedes?\b",
    re.IGNORECASE | re.MULTILINE,
)
MESES = {
    nome: numero for numero, nome in enumerate(
        "janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro".split(),
        start=1,
    )
}
ESTRELAS_COMENTARIO = re.compile(r"avaliação,\s*([1-5])\s+estrelas?", re.IGNORECASE)
FIM_AVALIACOES = re.compile(
    r"^(?:mostrar todas as [\d.]+ avaliações|como funcionam as avaliações|"
    r"onde você estará|conheça seu anfitrião|o que você deve saber)$",
    re.IGNORECASE,
)
FORMATOS_GALERIA = {"PNG": "galeria_completa.png", "WEBP": "galeria_completa.webp"}
MARCADOR_GALERIA = "photo-viewer-section"
SELETOR_DIALOGO_GALERIA = (
    '[role="dialog"][aria-label="Tour por fotos"], '
    f'[role="dialog"][aria-modal="true"]:has([data-testid="{MARCADOR_GALERIA}"])'
)
FONTE_TEXTO = "texto_renderizado"
NUMEROS_EXTENSO = {
    "zero": 0, "um": 1, "uma": 1, "dois": 2, "duas": 2, "três": 3, "tres": 3,
    "quatro": 4, "cinco": 5, "seis": 6, "sete": 7, "oito": 8, "nove": 9, "dez": 10,
}
QUANTIDADE = r"(?:\d+|" + "|".join(NUMEROS_EXTENSO) + ")"
Candidato = tuple[Any, str, str]


def argumentos() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Prepara dados normalizados e pares de arquivos para avaliação visual."
    )
    parser.add_argument("--capturas", type=Path, required=True)
    parser.add_argument("--entrada", type=Path, required=True)
    parser.add_argument("--modelo", type=Path, default=MODELO_PADRAO)
    parser.add_argument("--schema", type=Path, default=SCHEMA_PADRAO)
    parser.add_argument("--saida", type=Path, required=True)
    parser.add_argument("--viagem", type=Path, help="Configuração da viagem para priorizar imóveis novos.")
    parser.add_argument(
        "--por-lote", type=int, default=5,
        help="Quantidade máxima de imóveis por lote (padrão: 5).",
    )
    parser.add_argument("--airbnb-id", help="Processa somente este imóvel, se houver captura.")
    parser.add_argument("--indice-fotos", type=Path, help="Grava as fotos individuais para o catálogo.")
    parser.add_argument("--somente-fotos", action="store_true", help="Atualiza apenas o índice de fotos individuais.")
    parser.add_argument(
        "--sem-validacao",
        action="store_true",
        help="Não valida os dados contra o JSON Schema, mesmo se jsonschema estiver instalado.",
    )
    args = parser.parse_args()
    if args.somente_fotos and not args.indice_fotos:
        parser.error("--somente-fotos exige --indice-fotos.")
    return args


class LeitorHTML(HTMLParser):
    """Lê título, H1 e metadados sem reter scripts ou markup no JSON final."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.titulo: list[str] = []
        self.h1: list[str] = []
        self.metas: dict[str, str] = {}
        self._em_title = False
        self._nivel_h1 = 0
        self._estado: list[str] | None = None
        self.consultas: list[tuple[dict, dict]] = []
        self._botao: tuple[list[str], bool] | None = None
        self.botoes_reserva: list[tuple[str, bool]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        atributos = {chave.lower(): valor or "" for chave, valor in attrs}
        if tag.lower() == "title":
            self._em_title = True
        elif tag.lower() == "h1":
            self._nivel_h1 += 1
        elif tag.lower() == "meta":
            chave = atributos.get("property") or atributos.get("name") or atributos.get("itemprop")
            conteudo = atributos.get("content")
            if chave and conteudo:
                self.metas[chave.lower()] = conteudo.strip()
        elif tag == "script" and re.fullmatch(r"data-deferred-state-\d+", atributos.get("id", "")):
            self._estado = []
        elif tag == "button" and atributos.get("data-testid") == "homes-pdp-cta-btn":
            habilitado = "disabled" not in atributos and atributos.get("aria-disabled", "").lower() != "true"
            self._botao = ([], habilitado)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "title":
            self._em_title = False
        elif tag.lower() == "h1" and self._nivel_h1:
            self._nivel_h1 -= 1
        elif tag == "script" and self._estado is not None:
            bruto = "".join(self._estado)
            self._estado = None
            try:
                estado = json.loads(bruto)
            except ValueError:
                return
            if isinstance(estado, dict):
                for consulta in estado.get("niobeClientData") or []:
                    if (isinstance(consulta, list) and len(consulta) == 2
                            and str(consulta[0]).startswith("StaysPdpSections:") and isinstance(consulta[1], dict)):
                        variaveis = consulta[1].get("variables") or {}
                        no = (consulta[1].get("data") or {}).get("node") or {}
                        self.consultas.append((variaveis, no))
        elif tag == "button" and self._botao is not None:
            partes, habilitado = self._botao
            self.botoes_reserva.append((" ".join(partes).casefold(), habilitado))
            self._botao = None

    def handle_data(self, data: str) -> None:
        if self._estado is not None:
            self._estado.append(data)
            return
        valor = " ".join(data.split())
        if not valor:
            return
        if self._em_title:
            self.titulo.append(valor)
        if self._nivel_h1:
            self.h1.append(valor)
        if self._botao is not None:
            self._botao[0].append(valor)


def ler_json(caminho: Path) -> Any:
    with caminho.open("r", encoding="utf-8-sig") as arquivo:
        return json.load(arquivo)


def ler_extra(pasta: Path, tipo: str, airbnb_id: str) -> dict[str, Any]:
    caminho = pasta / ARQUIVOS_EXTRAS[tipo]
    if not caminho.is_file():
        return {}
    extra = ler_json(caminho)
    return extra if isinstance(extra, dict) and extra.get("airbnb_id") == airbnb_id else {}


def ler_html(caminho: Path | None) -> LeitorHTML:
    leitor = LeitorHTML()
    if caminho and caminho.exists():
        leitor.feed(caminho.read_text(encoding="utf-8", errors="replace"))
    return leitor


def texto_limpo(texto: str | None, titulo: str | None) -> str | None:
    if not texto:
        return None
    linhas = [" ".join(l.split()) for l in texto.splitlines()]
    inicio = 0
    if titulo:
        for i, linha in enumerate(linhas):
            if linha.casefold() == titulo.casefold():
                inicio = i
                break

    saida: list[str] = []
    anterior = None
    for linha in linhas[inicio:]:
        if not linha:
            continue
        normalizada = linha.casefold()
        if normalizada in FIM_ANUNCIO:
            break
        if normalizada in LINHAS_NAVEGACAO:
            continue
        if normalizada.startswith("para navegar neste calendário"):
            continue
        if len(linha) <= 2 and linha.isdigit():
            continue
        if linha == anterior:
            continue
        saida.append(linha)
        anterior = linha
    return "\n".join(saida).strip() or None


def trecho_entre(linhas: list[str], inicios: set[str], fins: set[str]) -> list[str]:
    indice = None
    for i, linha in enumerate(linhas):
        if linha.casefold().strip() in inicios:
            indice = i + 1
            break
    if indice is None:
        return []
    saida = []
    for linha in linhas[indice:]:
        if linha.casefold().strip() in fins:
            break
        if linha.strip():
            saida.append(linha.strip())
    return saida


def registrar_divergencia(dados: dict[str, Any], campo: str, observacao: str) -> None:
    dados["captura"]["divergencias"].append({
        "campo": campo, "valor_original": None, "valor_capturado": None, "observacao": observacao,
    })


def valor_unico(dados: dict[str, Any], campo: str, candidatos: list[Candidato]) -> Any:
    distintos = {valor for valor, _, _ in candidatos}
    if len(distintos) > 1:
        registrar_divergencia(dados, campo, "Foram encontradas informações incompatíveis para este campo.")
    if len(distintos) != 1:
        return None
    valor, trecho, fonte = candidatos[0]
    dados["captura"]["evidencias"].append({"campo": campo, "fonte_ref": fonte, "trecho": trecho})
    return valor


def sem_acentos(texto: str) -> str:
    return "".join(letra for letra in normalize("NFD", texto.casefold()) if not "\u0300" <= letra <= "\u036f")


def inteiro_declarado(texto: str) -> int:
    texto = texto.casefold()
    return int(texto) if texto.isdecimal() else NUMEROS_EXTENSO[texto]


def descricao_json_ld(pagina: dict[str, Any], airbnb_id: str) -> str | None:
    for bruto in pagina.get("json_ld") or []:
        if not isinstance(bruto, (str, dict)):
            continue
        try:
            entrada = json.loads(bruto) if isinstance(bruto, str) else bruto
        except ValueError:
            continue
        if (isinstance(entrada, dict) and entrada.get("@type") == "VacationRental"
                and str(entrada.get("identifier")) == airbnb_id and isinstance(entrada.get("description"), str)):
            return entrada["description"].strip() or None
    return None


def consultas_do_imovel(html: LeitorHTML, airbnb_id: str) -> list[tuple[dict, dict]]:
    consultas = []
    for variaveis, no in html.consultas:
        if not isinstance(variaveis, dict) or not isinstance(no, dict):
            continue
        codificado = variaveis.get("demandStayListingId")
        if not isinstance(codificado, str):
            continue
        try:
            identificador = base64.b64decode(codificado, validate=True).decode("ascii")
        except ValueError:
            continue
        if identificador == f"DemandStayListing:{airbnb_id}":
            consultas.append((variaveis, no))
    return consultas


def comodidades_estruturadas(consultas: list[tuple[dict, dict]]) -> list[dict[str, Any]]:
    for _, no in consultas:
        secao = (no.get("pdpPresentation") or {}).get("amenities") or {}
        itens = []
        for grupo in secao.get("seeAllAmenitiesGroups") or []:
            for item in grupo.get("amenities") or []:
                nome, disponivel = item.get("title"), item.get("available")
                if not isinstance(nome, str) or not nome.strip() or not isinstance(disponivel, bool):
                    continue
                itens.append({
                    "nome": nome.strip(),
                    "disponivel": disponivel,
                    "categoria": grupo.get("title"),
                    "detalhes": (item.get("subtitle") or {}).get("text") or None,
                })
        if itens:
            return itens
    return []


UNIDADE_DISTANCIA = r"quil[oô]metros?|kms?|metros?|mts?|m"
MEDIDA_PRAIA = (
    r"(?P<limite>menos de|mais de|até|no máximo|no mínimo|cerca de|aproximadamente)?\s*"
    rf"(?<![\w.,])(?:(?:entre\s+)?(?P<de>\d+(?:[,.]\d+)?)\s*(?P<unidade_de>{UNIDADE_DISTANCIA})?\s*(?:a|até|e|[-–])\s*)?"
    rf"(?P<numero>\d+(?:[,.]\d+)?)\s*(?P<unidade>{UNIDADE_DISTANCIA})\b"
)
DESTINO_PRAIA = (
    r"(?P<praia>praia(?:\s+(?:d[aoe]\s+)?(?-i:[A-ZÀ-ÖØ-Ý][^\W\d_]+)"
    r"(?:\s+(?:d[aoe]s?|(?-i:[A-ZÀ-ÖØ-Ý][^\W\d_]+))){0,3}|\s+central)?|mar|orla)\b"
)
DISTANCIAS_PRAIA = [
    re.compile(rf"{MEDIDA_PRAIA}\s*(?:d[aoe]|até\s+[ao])\s+{DESTINO_PRAIA}", re.I),
    re.compile(rf"\b{DESTINO_PRAIA}\s*[:,–-]?\s*(?:(?:fica|está)\s+)?(?:[aà]\s+)?{MEDIDA_PRAIA}", re.I),
]
TEMPO_OU_QUADRAS = re.compile(
    rf"\b({QUANTIDADE})\s+(minutos?|quadras?)\s*(a pé|de carro)?\s+(?:d[aoe]|até\s+[ao])\s+{DESTINO_PRAIA}", re.I,
)


def parse_distancia_praia(dados: dict[str, Any], trechos: list[tuple[str, str]]) -> None:
    local = dados["localizacao"]
    campo = "localizacao.distancia_praia_m_declarada"
    medidas = []
    for trecho, fonte in trechos:
        for padrao in DISTANCIAS_PRAIA:
            for m in padrao.finditer(trecho):
                if re.search(r"\bn[ãa]o\s+(?:fica|est[áa])\s+[aà]?\s*$", trecho[:m.start()], re.I):
                    continue
                escala = 1_000 if m["unidade"].casefold().startswith(("km", "quil")) else 1
                valor = Decimal(m["numero"].replace(",", ".")) * escala
                escala_de = escala
                if m["unidade_de"]:
                    escala_de = 1_000 if m["unidade_de"].casefold().startswith(("km", "quil")) else 1
                de = Decimal(m["de"].replace(",", ".")) * escala_de if m["de"] else None
                limite = (m["limite"] or "").casefold()
                if limite in {"cerca de", "aproximadamente"}:
                    limite = ""
                medidas.append(((valor, de, limite), m["praia"], m[0].strip(), fonte))
    destinos = {sem_acentos(nome): nome for _, nome, _, _ in medidas if sem_acentos(nome).startswith("praia ")}
    if len({chave for chave, _, _, _ in medidas}) > 1 or len(destinos) > 1:
        registrar_divergencia(dados, campo, "Há distâncias ou praias diferentes na captura. A distância ficou sem valor.")
        return
    if medidas:
        # Mantém o trecho que identifica a praia quando as outras declarações só dizem mar ou praia.
        (valor, de, limite), _, texto, fonte = next(
            (medida for medida in medidas if sem_acentos(medida[1]) in destinos), medidas[0],
        )
        local["distancia_praia_texto"] = texto
        local["praia_nome_declarado"] = next(iter(destinos.values()), None)
        if de is None and not limite:
            local["distancia_praia_m_declarada"] = valor_unico(dados, campo, [(float(valor), texto, fonte)])
        return

    alternativas = []
    for trecho, fonte in trechos:
        for m in TEMPO_OU_QUADRAS.finditer(trecho):
            chave = (inteiro_declarado(m[1]), m[2].casefold().rstrip("s"), (m[3] or "").casefold())
            alternativas.append((chave, m["praia"], m[0], fonte))
    destinos = {sem_acentos(nome): nome for _, nome, _, _ in alternativas if sem_acentos(nome).startswith("praia ")}
    if len({chave for chave, _, _, _ in alternativas}) > 1 or len(destinos) > 1:
        registrar_divergencia(dados, "localizacao.distancia_praia_texto", "Há indicações de proximidade diferentes na captura.")
    elif alternativas:
        _, _, texto, fonte = next(
            (medida for medida in alternativas if sem_acentos(medida[1]) in destinos), alternativas[0],
        )
        local["distancia_praia_texto"] = valor_unico(dados, "localizacao.distancia_praia_texto", [(texto, texto, fonte)])
        local["praia_nome_declarado"] = next(iter(destinos.values()), None)


def parse_balneario(dados: dict[str, Any], titulo: str, trechos: list[tuple[str, str]]) -> None:
    candidatos = []
    grafias = {}
    rotulo = r"(?:balne[aá]rio|bal\.|bairro)\s+(?:d[aoe]\s+)?"
    for trecho, fonte in trechos:
        if trecho == titulo:
            inicios = list(re.finditer(rf"\b{rotulo}", trecho, re.I))
        else:
            inicios = list(re.finditer(rf"(?:^|[,;:]\s*|\b(?:no|na|em)\s+){rotulo}", trecho, re.I))
            inicios.extend(re.finditer(r"\bno coração de\s+(?=[A-ZÀ-ÖØ-Ý])", trecho))
        for inicio in inicios:
            antes = trecho[:inicio.start()]
            if re.search(r"\b(?:praia|mar|perto|pr[oó]xim[oa]|acesso|até)\s*(?:(?:d[aoe]|[aà])\s+)?$", antes, re.I):
                continue
            nome = re.split(
                r"[^\w\s]|\s+(?:em|fica|está|a\s+\d|[aà]s?|para|pert[oae]|com|e\s+\w+|munic[ií]pio|tradução)\b",
                trecho[inicio.end():], maxsplit=1, flags=re.I,
            )[0].strip()
            if not nome or len(nome.split()) > 4 or nome[0].isdigit():
                continue
            if re.search(r"\bbairro\b", inicio[0], re.I) and not nome[0].isupper():
                continue
            chave = sem_acentos(nome)
            if chave.split()[0] in {"tranquilo", "familiar", "residencial", "seguro", "calmo", "popular"}:
                continue
            grafias.setdefault(chave, nome[:1].upper() + nome[1:])
            candidatos.append((chave, trecho[inicio.start():inicio.end() + len(nome)].strip(), fonte))
    escolhido = valor_unico(dados, "localizacao.bairro_balneario", candidatos)
    dados["localizacao"]["bairro_balneario"] = grafias.get(escolhido)


def parse_comodidades(
    linhas: list[str], comodidades: dict[str, Any], texto_descricao: list[str],
    itens_estruturados: list[dict[str, Any]] | None = None,
) -> dict[str, str]:
    grupos: dict[str, dict[str, dict[str, Any]]] = {"disponiveis": {}, "indisponiveis": {}}
    grupo = None
    ultimo_indisponivel = None
    for linha in linhas:
        chave = linha.casefold()
        if chave in INICIO_COMODIDADES:
            grupo = "disponiveis"
            continue
        if grupo is None:
            continue
        if FIM_COMODIDADES.match(linha):
            total = re.fullmatch(r"mostrar todas as (\d+) comodidades", linha, re.IGNORECASE)
            if total:
                comodidades["total_disponiveis_anunciado"] = int(total[1])
            break
        if chave in INICIO_INDISPONIVEIS:
            grupo = "indisponiveis"
            continue
        if re.fullmatch(r"e mais \d+", chave) or chave == ultimo_indisponivel:
            continue
        prefixo = re.match(r"indispon[ií]vel:\s*", linha, re.IGNORECASE)
        item = linha[prefixo.end():] if prefixo else linha
        destino = "indisponiveis" if prefixo else grupo
        if item:
            grupos[destino].setdefault(item.casefold(), {"nome": item, "categoria": None, "detalhes": None})
        ultimo_indisponivel = item.casefold() if prefixo else None

    if itens_estruturados:
        grupos = {"disponiveis": {}, "indisponiveis": {}}
        for item in itens_estruturados:
            destino = "disponiveis" if item["disponivel"] else "indisponiveis"
            grupos[destino][item["nome"].casefold()] = {chave: item[chave] for chave in ("nome", "categoria", "detalhes")}
        comodidades["cobertura"] = "completo"

    disponiveis = grupos["disponiveis"]
    indisponiveis = grupos["indisponiveis"]
    comodidades["disponiveis"] = [item for chave, item in disponiveis.items() if chave not in indisponiveis]
    comodidades["indisponiveis"] = list(indisponiveis.values())

    termos = {
        "piscina": r"^piscinas?|acesso [aà] piscina", "churrasqueira": r"churrasqueiras?",
        "ar_condicionado": r"ar[\s‐‑–-]+condicionado|air conditioning", "ventilador": r"ventilador(?:es)?",
        "wifi": r"wi[-\s]?fi", "tv": r"tv|televisão", "cozinha": r"^(?:mini)?cozinha",
        "geladeira": r"refrigerador|geladeira", "micro_ondas": r"micro-?ondas",
        "garagem": r"garagem", "estacionamento_gratuito": r"estacionamento gratuito",
        "maquina_lavar": r"máquina (?:de )?lavar", "detector_fumaca": r"detector de fumaça",
        "detector_monoxido_carbono": r"detector de monóxido de carbono",
    }
    evidencias = {}
    for campo, termo in termos.items():
        padrao = re.compile(rf"\b(?:{termo})\b", re.IGNORECASE)
        oferecido = any(padrao.search(nome) for nome in disponiveis)
        negado = any(padrao.search(nome) for nome in indisponiveis)
        if oferecido and negado and itens_estruturados:
            comodidades["destaques_normalizados"][campo] = None
        elif negado:
            comodidades["destaques_normalizados"][campo] = False
        elif oferecido:
            comodidades["destaques_normalizados"][campo] = True
        elif campo in {"churrasqueira", "ventilador"}:
            for linha in texto_descricao:
                # Avalia a menção na sua frase para preservar listas e quantidades.
                for frase in re.split(r"(?<=[.!?;])\s+", linha):
                    mencao = padrao.search(frase)
                    if not mencao:
                        continue
                    antes, depois = frase[:mencao.start()], frase[mencao.end():]
                    if re.search(r"\b(?:não|sem|trazer|levar|instalar)\b[^,;]*$", antes, re.IGNORECASE):
                        continue
                    if re.match(r"\s+(?:não|indispon[ií]ve(?:l|is)|desativad[oa]s?)\b", depois, re.IGNORECASE):
                        continue
                    comodidades["destaques_normalizados"][campo] = True
                    evidencias[campo] = frase
                    break
                if campo in evidencias:
                    break
    return evidencias


def parse_preco_reserva(linhas: list[str], reserva: dict[str, Any]) -> str | None:
    texto = "\n".join(linhas)
    quadros = list(PARAMETROS_RESERVA.finditer(texto))
    if len({m.groups() for m in quadros}) != 1:
        return None
    parametros = quadros[0]
    try:
        datas = [datetime.strptime(valor, "%d/%m/%Y").date().isoformat() for valor in parametros.groups()[:2]]
    except ValueError:
        return None
    hospedes = int(parametros[3])
    reserva["parametros_confirmados_na_pagina"] = (
        datas == [reserva["checkin"], reserva["checkout"]] and hospedes == reserva["hospedes_consulta"]
    )
    if not reserva["parametros_confirmados_na_pagina"]:
        return None

    # O preço exibido imediatamente antes dos parâmetros pertence ao quadro de reserva.
    quadro = "\n".join(texto[:parametros.start()].splitlines()[-8:])
    desconto = re.search(
        rf"^o preço original era {VALOR_BRL} e o novo preço total é {VALOR_BRL}$",
        quadro, re.IGNORECASE | re.MULTILINE,
    )
    totais = list(re.finditer(rf"^total:\s*{VALOR_BRL}$", quadro, re.IGNORECASE | re.MULTILINE))
    antes = None
    if desconto:
        antes = Decimal(desconto[1].replace(".", "") + (desconto[2] or "").replace(",", "."))
        inteiro, centavos = desconto.groups()[2:]
        evidencia = desconto[0]
    elif totais and len({total.groups() for total in totais}) == 1:
        inteiro, centavos = totais[-1].groups()
        evidencia = totais[-1][0]
    else:
        return None

    valor = Decimal(inteiro.replace(".", "") + (centavos or "").replace(",", "."))
    reserva["preco_total_brl"] = float(valor)
    if hospedes > 0:
        reserva["preco_por_pessoa_brl"] = float(round(valor / hospedes, 2))
    if reserva["noites"]:
        reserva["preco_por_noite_brl"] = float(round(valor / reserva["noites"], 2))
    if antes is not None and antes >= valor:
        reserva["preco_antes_desconto_brl"] = float(antes)
        reserva["desconto_brl"] = float(antes - valor)
    return evidencia


def linhas_apos_parametros(texto: str, parametros: re.Match[str]) -> list[str]:
    return re.split(r"\ndenunciar este anúncio\b", texto[parametros.end():], maxsplit=1, flags=re.I)[0].splitlines()[1:10]


def parse_disponibilidade(
    dados: dict[str, Any], linhas: list[str], html: LeitorHTML, consultas: list[tuple[dict, dict]],
) -> None:
    reserva = dados["reserva"]
    texto = "\n".join(linhas)
    quadros = list(PARAMETROS_RESERVA.finditer(texto))
    if len({m.groups() for m in quadros}) > 1:
        registrar_divergencia(dados, "reserva.disponibilidade", "A página exibe mais de uma combinação de datas ou hóspedes.")
        return
    candidatos = []
    if quadros and reserva["parametros_confirmados_na_pagina"]:
        for m in quadros:
            quadro = linhas_apos_parametros(texto, m)
            estados = {linha.casefold(): linha for linha in quadro}
            if "reservar" in estados and "você ainda não será cobrado" in estados:
                candidatos.append(("oferta_exibida", estados["reservar"] + " · " + estados["você ainda não será cobrado"], FONTE_TEXTO))
            if "essas datas não estão disponíveis" in estados:
                candidatos.append(("indisponivel", estados["essas datas não estão disponíveis"], FONTE_TEXTO))
    if reserva["parametros_confirmados_na_pagina"] is not False:
        for variaveis, no in consultas:
            datas = variaveis.get("dateRange") or {}
            hospedes = variaveis.get("guestCounts") or {}
            contagem = (hospedes.get("numberOfAdults") or 0) + (hospedes.get("numberOfChildren") or 0)
            if (datas.get("startDate"), datas.get("endDate"), contagem) != (
                reserva["checkin"], reserva["checkout"], reserva["hospedes_consulta"],
            ):
                continue
            quadro = (no.get("pdpPresentation") or {}).get("bookIt") or {}
            if (quadro.get("availability") or {}).get("eligibility") == "EXPERIENCED_GUESTS_ONLY":
                candidatos.append(("restricao_reserva", "Reserva restrita a hóspedes experientes na captura.", "dados_estruturados"))

    disponibilidade = valor_unico(dados, "reserva.disponibilidade", candidatos)
    if disponibilidade:
        reserva["disponibilidade"] = disponibilidade
    if disponibilidade == "oferta_exibida":
        botoes = [(habilitado, "Botão Reservar exibido no quadro de reserva.", "pagina_html")
                  for rotulo, habilitado in html.botoes_reserva if rotulo == "reservar"]
        reserva["botao_reservar_habilitado"] = valor_unico(dados, "reserva.botao_reservar_habilitado", botoes)


PRAZO_CANCELAMENTO = re.compile(
    r"^cancelamento gratuito\s+(?:antes de\s+(?P<dia>\d{1,2})\s+de\s+(?P<mes>[a-zç]+)"
    r"(?:\s+de\s+(?P<ano>\d{4}))?|por\s+(?P<horas>\d+)\s+horas?)\b", re.I,
)


def parse_cancelamento(dados: dict[str, Any], quadro: list[str], regras: list[str]) -> None:
    reserva = dados["reserva"]
    politicas = list(dict.fromkeys(linha for linha in quadro + regras if re.match(r"^cancelamento gratuito\b", linha, re.I)))
    if not politicas:
        return
    # O resumo do quadro é frequentemente o início do parágrafo completo das regras.
    completas = [p for p in politicas if not any(q != p and q.casefold().startswith(p.casefold().rstrip(".") + ".")
                                                for q in politicas)]
    reserva["politica_cancelamento_texto"] = valor_unico(dados, "reserva.politica_cancelamento_texto", [
        (linha, linha, FONTE_TEXTO) for linha in completas
    ])
    if not reserva["parametros_confirmados_na_pagina"]:
        return
    try:
        checkin = date.fromisoformat(reserva["checkin"])
        data_captura = date.fromisoformat((dados["captura"].get("capturado_em_utc") or "")[:10])
    except (ValueError, TypeError):
        return
    candidatos = []
    for linha in politicas:
        m = PRAZO_CANCELAMENTO.match(linha)
        if not m:
            continue
        if m["horas"]:
            candidatos.append((f"relativo:{m['horas']}", linha, FONTE_TEXTO))
            continue
        mes = MESES.get(m["mes"].casefold())
        if mes is None:
            continue
        try:
            ano = int(m["ano"]) if m["ano"] else checkin.year
            prazo = date(ano, mes, int(m["dia"]))
            if not m["ano"] and prazo > checkin:
                prazo = prazo.replace(year=ano - 1)
        except ValueError:
            continue
        candidatos.append((prazo, linha, FONTE_TEXTO))
    prazos = {valor for valor, _, _ in candidatos}
    if len(prazos) == 1 and isinstance(candidatos[0][0], date) and data_captura <= candidatos[0][0] <= checkin:
        reserva["cancelamento_gratuito_ate"] = valor_unico(dados, "reserva.cancelamento_gratuito_ate", [
            (valor.isoformat(), trecho, fonte) for valor, trecho, fonte in candidatos
        ])
    elif len(prazos) > 1:
        registrar_divergencia(dados, "reserva.cancelamento_gratuito_ate", "Há prazos de cancelamento gratuito diferentes na captura.")


HORARIO = r"(?:[01]?\d|2[0-3])[:h](?:[0-5]\d)?"
CHECKIN_REGRAS = re.compile(rf"^check[- ]?in\s*(?::|das?\b|depois das?\b|a partir das?\b)?\s*({HORARIO})\b"
                            rf"(?:\s*(?:[-–—]|às|a|até)\s*({HORARIO})\b)?", re.I)
FIM_CHECKIN = re.compile(rf"^check[- ]?in\s+(?:at[ée](?:\s+[aà]s?)?|antes das?)\s+({HORARIO})\b", re.I)
CHECKOUT_REGRAS = re.compile(rf"^check[- ]?out\s*(?::|[aà]s?\b|at[ée](?:\s+[aà]s?)?\b|antes das?\b)\s*({HORARIO})\b", re.I)


def hora_declarada(texto: str) -> str:
    hora, minuto = re.split(r"[:h]", texto.casefold())
    return f"{int(hora):02d}:{minuto or '00'}"


def parse_horarios(dados: dict[str, Any], linhas: list[str]) -> None:
    regras = dados["regras"]
    inicios, fins, saidas = [], [], []
    flexivel = [linha for linha in linhas if re.fullmatch(r"check[- ]?in flex[ií]vel", linha, re.I)]
    for linha in linhas:
        if m := CHECKIN_REGRAS.match(linha):
            inicios.append((hora_declarada(m[1]), linha, FONTE_TEXTO))
            if m[2]:
                fins.append((hora_declarada(m[2]), linha, FONTE_TEXTO))
        elif m := FIM_CHECKIN.match(linha):
            fins.append((hora_declarada(m[1]), linha, FONTE_TEXTO))
        if m := CHECKOUT_REGRAS.match(linha):
            saidas.append((hora_declarada(m[1]), linha, FONTE_TEXTO))
    if flexivel and (inicios or fins):
        campo = "regras.checkin_a_partir" if inicios else "regras.checkin_ate"
        registrar_divergencia(dados, campo, "A captura indica check-in flexível e também um horário fixo.")
    elif len({valor for valor, _, _ in inicios}) > 1:
        valor_unico(dados, "regras.checkin_a_partir", inicios)
    else:
        regras["checkin_a_partir"] = valor_unico(dados, "regras.checkin_a_partir", inicios)
        regras["checkin_ate"] = valor_unico(dados, "regras.checkin_ate", fins)
    regras["checkout_ate"] = valor_unico(dados, "regras.checkout_ate", saidas)
    if not (inicios or fins):
        regras["outras_restricoes"].extend(dict.fromkeys(flexivel))


def parse_animais(
    dados: dict[str, Any], regras: list[str], trechos: list[tuple[str, str]], consultas: list[tuple[dict, dict]],
) -> None:
    candidatos = []
    for _, no in consultas:
        politica = (no.get("petPolicy") or {}).get("isAllowed")
        if isinstance(politica, bool):
            candidatos.append((politica, "A política de animais do anúncio indica " + ("permissão." if politica else "proibição."), "dados_estruturados"))
    rotulos = {"permitido animais", "animais permitidos", "permitidos animais", "animais de estimação permitidos"}
    for chave, permitido in (("disponiveis", True), ("indisponiveis", False)):
        for item in dados["comodidades"][chave]:
            nome = item["nome"] or ""
            if nome.casefold() in rotulos:
                candidatos.append((permitido, nome, FONTE_TEXTO))
    for trecho, fonte in trechos + [(linha, FONTE_TEXTO) for linha in regras]:
        for frase in re.split(r"(?<=[.!?;])\s+|,\s*", trecho):
            negativa = re.search(
                r"\bn[ãa]o\s+(?:aceita(?:mos)?|permite|s[ãa]o permitidos|(?:é\s+)?permitid[oa])\s+"
                r"(?:animais(?: de estimação)?|pets?)\s*[.!?]?$|\banimais(?: de estimação)? n[ãa]o permitidos\s*[.!?]?$", frase, re.I,
            )
            positiva = re.search(r"(?<!não )(?<!nao )\b(?:aceita(?:mos)? pets|pets s[ãa]o bem-vindos|pet friendly|permitido animais)\b", frase, re.I)
            if negativa:
                candidatos.append((False, negativa[0].strip(), fonte))
            if positiva:
                candidatos.append((True, positiva[0].strip(), fonte))
    dados["regras"]["animais_permitidos"] = valor_unico(dados, "regras.animais_permitidos", candidatos)


def parse_anfitriao(dados: dict[str, Any], cabecalho: list[str], perfil: list[str]) -> None:
    anfitriao = dados["anfitriao"]
    campo = "anfitriao.tempo_hospedando_texto"
    etiquetas = []
    for i, linha in enumerate(cabecalho[:-1]):
        if re.match(r"^anfitri[ãa](?:o|\(o\))?\s*:", linha, re.I):
            etiquetas.append(cabecalho[i + 1])
    duracoes = []
    anos = []
    grafias = {}
    inicio_coanfitrioes = next((i for i, linha in enumerate(perfil) if linha.casefold() == "coanfitriões"), len(perfil))
    for linha in perfil[:inicio_coanfitrioes] + etiquetas:
        m = re.fullmatch(r"(?:superhost\s*·\s*)?(?:hospeda há\s+)?(\d+)\s+(anos?|m[eê]s(?:es)?)(?: de hospedagem| hospedando)?", linha, re.I)
        if m:
            duracao = int(m[1]) * (12 if m[2].casefold().startswith("ano") else 1)
            duracoes.append((duracao, linha, FONTE_TEXTO))
            grafias.setdefault(duracao, f"{m[1]} {m[2].casefold()}")
        elif m := re.fullmatch(r"começou a hospedar em (\d{4})", linha, re.I):
            anos.append((int(m[1]), linha, FONTE_TEXTO))
    if duracoes:
        anfitriao["tempo_hospedando_texto"] = grafias.get(valor_unico(dados, campo, duracoes))
    elif ano := valor_unico(dados, campo, anos):
        anfitriao["tempo_hospedando_texto"] = f"Começou a hospedar em {ano}"

    taxa = []
    tempo = []
    frases_tempo = {}
    for linha in perfil:
        if (m := re.fullmatch(r"taxa de resposta:\s*(\d{1,3})\s*%", linha, re.I)) and int(m[1]) <= 100:
            taxa.append((int(m[1]), linha, FONTE_TEXTO))
        elif m := re.fullmatch(r"responde\s+(?:em|dentro de)\s+(.{1,60})", linha, re.I):
            chave = re.sub(r"\buma hora\b", "1 hora", m[1].casefold().rstrip("."))
            chave = re.sub(r"\bum dia\b", "1 dia", chave)
            frases_tempo.setdefault(chave, linha)
            tempo.append((chave, linha, FONTE_TEXTO))
    anfitriao["taxa_resposta_pct"] = valor_unico(dados, "anfitriao.taxa_resposta_pct", taxa)
    anfitriao["tempo_resposta_texto"] = frases_tempo.get(valor_unico(dados, "anfitriao.tempo_resposta_texto", tempo))


def parse_avaliacoes(linhas: list[str], avaliacoes: dict[str, Any]) -> None:
    fim = next((i for i, linha in enumerate(linhas) if FIM_AVALIACOES.fullmatch(linha)), len(linhas))
    linhas = linhas[:fim]
    texto = "\n".join(linhas)
    resumo = re.search(
        r"^([0-5](?:,\d+)?) de 5 estrelas? de (\d+(?:\.\d{3})*) comentários?$",
        texto, re.IGNORECASE | re.MULTILINE,
    )
    total = re.search(
        r"^(?:[0-5](?:,\d+)? · )?(\d+(?:\.\d{3})*) avalia[çc](?:[õo]es|[ãa]o)$",
        texto, re.IGNORECASE | re.MULTILINE,
    )
    sem_avaliacoes = re.search(
        r"^(?:novo · )?(?:ainda n[ãa]o tem avalia[çc][õo]es|sem avalia[çc][õo]es(?: \(ainda\))?)$",
        texto, re.IGNORECASE | re.MULTILINE,
    )
    if resumo:
        avaliacoes["nota_geral"] = float(resumo[1].replace(",", "."))
        avaliacoes["total_anunciado"] = int(resumo[2].replace(".", ""))
    elif sem_avaliacoes and not total:
        avaliacoes.update({"total_anunciado": 0, "total_capturado": 0})
        return
    else:
        if total:
            avaliacoes["total_anunciado"] = int(total[1].replace(".", ""))
        pontuacao = re.search(r"^pontuação: ([0-5](?:,\d+)?) de 5 estrelas\.?$", texto, re.IGNORECASE | re.MULTILINE)
        if pontuacao:
            avaliacoes["nota_geral"] = float(pontuacao[1].replace(",", "."))

    comentarios = avaliacoes["comentarios"]
    indices = [(i, nota) for i, linha in enumerate(linhas) if (nota := ESTRELAS_COMENTARIO.fullmatch(linha))]
    for pos, (indice, nota) in enumerate(indices):
        limite = len(linhas)
        if pos + 1 < len(indices):
            proximo = indices[pos + 1][0]
            perfil = re.search(r"\bno Airbnb$|,\s*\S", linhas[proximo - 1], re.IGNORECASE)
            limite = proximo - (2 if perfil else 1)
        bloco = [linha for linha in linhas[indice + 1:limite] if linha not in {",", "·"}]
        if not bloco:
            continue
        mes_ano = re.fullmatch(r"([a-zç]+) de (\d{4})", bloco[0], re.IGNORECASE)
        data = None
        if mes_ano and (mes := MESES.get(mes_ano[1].casefold())):
            data = f"{mes_ano[2]}-{mes:02d}"
            bloco = bloco[1:]
        elif re.fullmatch(r"hoje|ontem|\d+ (?:dias?|semanas?|m[eê]s(?:es)?) atrás", bloco[0], re.IGNORECASE):
            bloco = bloco[1:]
        estadia = None
        if bloco and bloco[0].startswith("Ficou "):
            estadia, *bloco = bloco
        elif bloco and bloco[0].startswith("Viajou com "):
            bloco = bloco[1:]

        separador = next((i for i, linha in enumerate(bloco) if re.match(r"resposta (?:de|do|da)\b", linha, re.IGNORECASE)), len(bloco))
        resposta = "\n".join(bloco[separador + 1:]) or None
        corpo = [linha for linha in bloco[:separador] if linha not in {"Mostrar mais", "Mostrar original"}]
        if len(corpo) > 1 and corpo[0].endswith("…"):
            previa = corpo[0].removesuffix("…").rstrip()
            if " ".join(corpo[1:]).startswith(previa):
                corpo = corpo[1:]
        if not corpo:
            continue
        comentarios.append({
            "referencia": f"avaliacao_{len(comentarios) + 1}", "data": data, "nota": int(nota[1]),
            "texto": "\n".join(corpo), "duracao_estadia_texto": estadia, "resposta_anfitriao": resposta,
        })
    if comentarios:
        avaliacoes["total_capturado"] = len(comentarios)


def parse_capacidade(texto: str) -> dict[str, Any]:
    resultado: dict[str, Any] = {
        "hospedes": None, "quartos": None, "camas": None,
        "banheiros": None, "banheiros_texto": None,
    }
    for linha in texto.splitlines():
        if "hóspede" not in linha.casefold() and "hospede" not in linha.casefold():
            continue
        partes = re.split(r"\s*[·•]\s*", linha)
        for parte in partes:
            m = re.search(r"(\d+)\s+hóspedes?", parte, re.IGNORECASE)
            if m:
                resultado["hospedes"] = int(m.group(1))
            m = re.search(r"(\d+)\s+quartos?", parte, re.IGNORECASE)
            if m:
                resultado["quartos"] = int(m.group(1))
            m = re.search(r"(\d+)\s+camas?", parte, re.IGNORECASE)
            if m:
                resultado["camas"] = int(m.group(1))
            # Exige dígitos antes e depois do separador decimal, se houver.
            # O padrão anterior também capturava pontuação isolada (".") e
            # causava ValueError ao converter para float.
            m = re.search(r"(\d+(?:[,.]\d+)?)\s+banheiros?", parte, re.IGNORECASE)
            if m:
                resultado["banheiros_texto"] = parte.strip()
                numero = float(m.group(1).replace(",", "."))
                if numero.is_integer():
                    resultado["banheiros"] = int(numero)
    return resultado


def parse_suites(dados: dict[str, Any], trechos: list[tuple[str, str]]) -> None:
    candidatos = []
    for trecho, fonte in trechos:
        for m in re.finditer(rf"\b({QUANTIDADE})(?:\s+deles)?\s+su[ií]tes?\b", trecho, re.I):
            if not re.search(r"\b(?:at[ée]|mais de|menos de|cerca de|\d+\s+(?:a|ou|e)|n[ãa]o\s+(?:tem|possui))\s*$", trecho[:m.start()], re.I):
                candidatos.append((inteiro_declarado(m[1]), m[0], fonte))
        if m := re.search(r"\b(?:sem su[ií]tes?|n[ãa]o (?:tem|possui) su[ií]tes?)\b", trecho, re.I):
            candidatos.append((0, m[0], fonte))
    dados["capacidade"]["suites"] = valor_unico(dados, "capacidade.suites", candidatos)


TIPOS_CAMA = (
    (r"camas? de casal", "cama de casal", 2), (r"camas? de solteiro", "cama de solteiro", 1),
    (r"camas? queen(?: size)?", "cama queen", 2), (r"camas? king(?: size)?", "cama king", 2),
    (r"beliches?", "beliche", 2), (r"triliches?", "triliche", 3),
    (r"sof[aá]s?[- ]camas?", "sofá-cama", None), (r"sof[aá]s?", "sofá", None),
    (r"colch(?:[ãa]o|[õo]es) extra(?:s)?", "colchão extra", None),
    (r"colch(?:[ãa]o|[õo]es) de casal", "colchão de casal", 2),
    (r"colch(?:[ãa]o|[õo]es) de solteiro", "colchão de solteiro", 1),
    (r"colch(?:[ãa]o|[õo]es) de ar", "colchão de ar", None),
    (r"camas? infantil|camas? infantis", "cama infantil", 1), (r"ber[çc]os?", "berço", 1),
    (r"camas? de vi[uú]va", "cama de viúva", None), (r"redes?", "rede", None),
)
AMBIENTE_DORMIR = re.compile(r"^(?:quarto|su[ií]te|sala|[áa]rea|espa[çc]o|est[uú]dio|loft)\b", re.I)


def parse_distribuicao_camas(dados: dict[str, Any], linhas: list[str]) -> None:
    capacidade = dados["capacidade"]
    capacidade["descricao_distribuicao"] = "\n".join(linhas) or None
    campo = "capacidade.distribuicao_camas"
    blocos: list[tuple[str, list[str]]] = []
    for linha in linhas:
        if AMBIENTE_DORMIR.match(linha):
            blocos.append((linha, []))
        elif blocos:
            blocos[-1][1].append(linha)

    ambientes = {}
    for ambiente, descricoes in blocos:
        camas = []
        fontes_camas = []
        for linha in dict.fromkeys(descricoes):
            total_anterior = len(camas)
            for item in re.split(r"\s*(?:,|;| e )\s*", linha):
                m = re.fullmatch(r"(\d+)\s+(.+)", item)
                if not m:
                    continue
                tipo = m[2].casefold()
                nome, pessoas = next(
                    ((canonico, pessoas) for padrao, canonico, pessoas in TIPOS_CAMA if re.fullmatch(padrao, tipo)),
                    (tipo, None),
                )
                # Outros tipos de cama também podem aparecer no bloco, com capacidade indeterminada.
                if pessoas is None and not re.match(r"camas?|colch|sof[aá]|redes?|futons?|beliches?", tipo):
                    continue
                camas.append({"tipo": nome, "quantidade": int(m[1]), "capacidade_pessoas_por_unidade": pessoas})
            if len(camas) > total_anterior:
                fontes_camas.append(linha)
        if not camas:
            continue
        chave = sem_acentos(ambiente)
        valor = {"ambiente": ambiente, "camas": camas, "texto_original": "\n".join(fontes_camas)}
        ordem = lambda item: (item["tipo"], item["quantidade"])
        if chave in ambientes and sorted(ambientes[chave]["camas"], key=ordem) != sorted(camas, key=ordem):
            registrar_divergencia(dados, campo, "A captura descreve arranjos diferentes para um mesmo ambiente.")
            return
        ambientes.setdefault(chave, valor)
    capacidade["distribuicao_camas"] = list(ambientes.values())
    capacidade["ambientes_declarados"] = [f"{v['ambiente']}: {v['texto_original']}" for v in ambientes.values()]
    if ambientes:
        amostra = "\n".join(capacidade["ambientes_declarados"])
        valor_unico(dados, campo, [(True, amostra, FONTE_TEXTO)])


VAGA_ESTACIONAMENTO = re.compile(
    rf"\b(?:(?:garagem|estacionamento|vaga|vagas|espaço|quintal)\s+(?:[\w-]+\s+){{0,3}}?"
    rf"(?:para|pra|cabem)\s+(?:até\s+)?(?P<carros>{QUANTIDADE})\s+(?:carros?|ve[ií]culos?|vagas?)\b|"
    rf"(?P<vagas>{QUANTIDADE})\s+vagas?(?:\s+(?:de garagem|de estacionamento|cobertas?|descobertas?))?\b)", re.I,
)


def parse_garagem(dados: dict[str, Any], trechos: list[tuple[str, str]]) -> None:
    comodidades = dados["comodidades"]
    garagem, quantidades, cobertas = [], [], []
    for grupo, disponivel in (("disponiveis", True), ("indisponiveis", False)):
        for item in comodidades[grupo]:
            if re.search(r"\bgaragem\b", item["nome"] or "", re.I):
                garagem.append((disponivel, item["nome"], FONTE_TEXTO))
    for trecho, fonte in trechos:
        for frase in re.split(r"(?<=[.!?;])\s+|,\s*", trecho):
            if not frase.strip():
                continue
            negada = re.search(r"\b(?:sem|n[ãa]o (?:tem|possui|oferece))\s+garagem\b|\bgaragem (?:indisponível|n[ãa]o oferecida)\b", frase, re.I)
            garagem_mencionada = re.search(r"\bgaragem\b", frase, re.I)
            if negada:
                garagem.append((False, frase, fonte))
            elif garagem_mencionada and not re.search(r"\b(?:perto|pr[oó]xim[oa])\s+da\s+garagem\b", frase, re.I):
                garagem.append((True, frase, fonte))
            if negada or re.search(r"\b(?:rua|via pública)\b", frase, re.I):
                continue
            for m in VAGA_ESTACIONAMENTO.finditer(frase):
                resto = frase[m.end():]
                if re.match(r"\s*(?:a|ou|[-–])\s*\d", resto, re.I):
                    continue
                quantidade = inteiro_declarado(m["carros"] or m["vagas"])
                tem_cobertura = bool(re.search(r"\bcobert[oa]s?\b", m[0], re.I) or re.match(r"\s+cobert[oa]s?\b", resto, re.I))
                if tem_cobertura:
                    cobertas.append((quantidade, frase, fonte))
                if not tem_cobertura or re.search(r"\b(?:garagem|estacionamento)\b", m[0], re.I):
                    quantidades.append((quantidade, frase, fonte))
    comodidades["destaques_normalizados"]["garagem"] = valor_unico(dados, "comodidades.destaques_normalizados.garagem", garagem)
    if len({valor for valor, _, _ in garagem}) > 1:
        quantidades = [candidato for candidato in quantidades if not re.search(r"\bgaragem\b", candidato[1], re.I)]
        cobertas = [candidato for candidato in cobertas if not re.search(r"\bgaragem\b", candidato[1], re.I)]
    if quantidades and cobertas and min(qtd for qtd, _, _ in quantidades) < max(qtd for qtd, _, _ in cobertas):
        registrar_divergencia(dados, "comodidades.detalhes.vagas_estacionamento", "A quantidade de vagas cobertas supera o total declarado.")
    else:
        comodidades["detalhes"]["vagas_estacionamento"] = valor_unico(dados, "comodidades.detalhes.vagas_estacionamento", quantidades)
        comodidades["detalhes"]["vagas_cobertas"] = valor_unico(dados, "comodidades.detalhes.vagas_cobertas", cobertas)


def valor_enum_acomodacao(texto: str) -> str:
    inicio = texto[:500].casefold()
    if "espaço inteiro" in inicio or "entire place" in inicio:
        return "inteira"
    if "quarto privativo" in inicio or "private room" in inicio:
        return "quarto_privativo"
    if "quarto compartilhado" in inicio or "shared room" in inicio:
        return "compartilhada"
    return "nao_verificado"


def imagens_unicas(captura: dict[str, Any], airbnb_id: str) -> list[dict[str, Any]]:
    pagina = (captura.get("galeria") or {}).get("pagina") or {}
    prefixo = f"Hosting-{airbnb_id}"
    por_caminho: dict[str, dict[str, Any]] = {}
    for imagem in pagina.get("imagens") or []:
        url = imagem.get("url")
        if not url or prefixo not in url:
            continue
        caminho = urlsplit(url).path
        existente = por_caminho.get(caminho)
        if existente is None or (not existente.get("alt") and imagem.get("alt")):
            por_caminho[caminho] = imagem
    return list(por_caminho.values())


def fotos_individuais(captura: dict[str, Any], airbnb_id: str, html: LeitorHTML) -> list[dict[str, str]]:
    fotos: dict[str, dict[str, str]] = {}

    def adicionar(url: Any, legenda: Any = None) -> None:
        if not isinstance(url, str):
            return
        try:
            partes = urlsplit(url)
        except ValueError:
            return
        if (partes.scheme != "https" or not re.fullmatch(r"a\d+\.muscache\.com", partes.netloc)
                or not re.fullmatch(r"/im/pictures/.+\.(?:jpe?g|png|webp)", partes.path, re.IGNORECASE)):
            return
        foto = fotos.setdefault(partes.path, {"url": urlunsplit(partes._replace(query="im_w=720", fragment=""))})
        if isinstance(legenda, str) and legenda.strip():
            foto.setdefault("legenda", legenda.strip())

    def adicionar_imagem(item: dict, ambiente: str | None = None) -> None:
        imagem = item.get("image") or {}
        texto = ((imagem.get("caption") or {}).get("user") or {})
        adicionar(imagem.get("uri"), texto.get("localizedString") or imagem.get("altText") or ambiente)

    for _, no in consultas_do_imovel(html, airbnb_id):
        apresentacao = no.get("pdpPresentation") or {}
        for borda in (apresentacao.get("heroMedia") or {}).get("edges") or []:
            adicionar_imagem(borda.get("node") or {})
        for parada in (apresentacao.get("mediaTour") or {}).get("stops") or []:
            for item in parada.get("items") or []:
                adicionar_imagem(item, parada.get("name"))

    identificador = base64.b64encode(f"DemandStayListing:{airbnb_id}".encode("ascii")).decode("ascii")
    for bruto in (captura.get("pagina") or {}).get("json_ld") or []:
        try:
            dados = json.loads(bruto) if isinstance(bruto, str) else bruto
        except ValueError:
            continue
        if (isinstance(dados, dict) and dados.get("@type") == "VacationRental"
                and str(dados.get("identifier")) in {airbnb_id, identificador}):
            imagens = dados.get("image")
            if isinstance(imagens, list):
                for url in imagens:
                    adicionar(url)
            elif isinstance(imagens, str):
                adicionar(imagens)
    for foto in imagens_unicas(captura, airbnb_id):
        adicionar(foto.get("url"), foto.get("alt"))
    return list(fotos.values())


def localizar_imagem_galeria(captura: dict[str, Any], pasta: Path) -> Path | None:
    nome = (captura.get("galeria") or {}).get("imagem_completa") or captura.get("arquivos", {}).get("imagem_galeria_completa")
    nomes = dict.fromkeys([nome, *FORMATOS_GALERIA.values()])
    return next((pasta / item for item in nomes if item and (pasta / item).is_file()), None)


def galeria_completa(captura: dict[str, Any], imagem: Path | None, galeria_html: Path) -> bool:
    if not imagem or not imagem.is_file():
        return False
    galeria = captura.get("galeria") or {}
    dimensoes = galeria.get("dimensoes_documento") or {}
    # Capturas antigas marcavam o parâmetro da URL como sucesso mesmo sem o modal.
    if galeria.get("galeria_aberta") is not True or dimensoes.get("dialogo_encontrado") is not True:
        return False
    if not galeria_html.exists():
        return False
    html = galeria_html.read_text(encoding="utf-8", errors="replace")
    tour_com_rotulo = re.search(r'role="dialog"[^>]*aria-label="Tour por fotos"', html, re.IGNORECASE)
    tour_com_marcador = dimensoes.get("marcador_galeria") == MARCADOR_GALERIA and re.search(
        rf'<[^>]+\bdata-testid="{MARCADOR_GALERIA}"', html
    )
    if not (tour_com_rotulo or tour_com_marcador):
        return False
    max_scroll = dimensoes.get("max_scroll")
    if max_scroll is None:
        return False
    if max_scroll <= 0:
        return True
    scroll_final = dimensoes.get("scroll_final")
    telas = dimensoes.get("telas_capturadas", 0)
    tolerancia = max(40, int(dimensoes.get("altura_visivel", 0) * 0.05))
    return isinstance(scroll_final, (int, float)) and telas > 1 and scroll_final >= max_scroll - tolerancia


def metadados_galeria(caminho: Path | None) -> tuple[str, int, int] | None:
    if not caminho:
        return None
    try:
        with Image.open(caminho, formats=list(FORMATOS_GALERIA)) as imagem:
            return FORMATOS_GALERIA[imagem.format], imagem.width, imagem.height
    except (OSError, Image.DecompressionBombError):
        return None


def coberturas(dados: dict[str, Any], pagina_presente: bool, galeria_presente: bool) -> None:
    dados["anuncio"]["cobertura"] = "parcial" if pagina_presente else "nao_capturado"
    dados["reserva"]["cobertura"] = "parcial"
    dados["localizacao"]["cobertura"] = "parcial"
    dados["capacidade"]["cobertura"] = "parcial" if pagina_presente else "nao_capturado"
    if dados["comodidades"]["cobertura"] != "completo":
        dados["comodidades"]["cobertura"] = "parcial" if pagina_presente else "nao_capturado"
    dados["avaliacoes"]["cobertura"] = "parcial" if pagina_presente else "nao_capturado"
    dados["anfitriao"]["cobertura"] = "parcial" if pagina_presente else "nao_capturado"
    dados["regras"]["cobertura"] = "parcial" if pagina_presente else "nao_capturado"
    dados["galeria"]["cobertura"] = (
        "completo" if galeria_presente
        else "parcial" if dados["galeria"]["fotos"]
        else "nao_capturado"
    )


def montar_dados(
    captura: dict[str, Any],
    original: dict[str, Any],
    modelo: dict[str, Any],
    pasta_captura: Path,
    pagina_html: Path,
    galeria_html: Path,
    imagem_galeria: Path | None,
    html_info: LeitorHTML | None = None,
) -> dict[str, Any]:
    dados = copy.deepcopy(modelo)
    airbnb_id = str(captura.get("airbnb_id") or original.get("airbnb_id") or "")
    extra_descricao = ler_extra(pasta_captura, "descricao", airbnb_id)
    extra_avaliacoes = ler_extra(pasta_captura, "avaliacoes", airbnb_id)
    pagina = captura.get("pagina") or {}
    galeria = captura.get("galeria") or {}
    texto = pagina.get("texto") or ""
    linhas = [" ".join(linha.split()) for linha in texto.splitlines() if linha.strip()]
    fim_anuncio = next((i for i, linha in enumerate(linhas) if linha.casefold() in FIM_ANUNCIO), len(linhas))
    linhas = linhas[:fim_anuncio]
    if html_info is None:
        html_info = ler_html(pagina_html)
    consultas = consultas_do_imovel(html_info, airbnb_id)
    h1 = " ".join(html_info.h1).strip() or None
    title_html = " ".join(html_info.titulo).strip() or None
    titulo, fonte_titulo = next(
        ((valor, fonte) for valor, fonte in (
            (h1, "pagina_html"), (original.get("titulo"), "registro_original"),
            (title_html, "pagina_html"), (pagina.get("titulo_pagina"), FONTE_TEXTO),
        ) if valor), (None, None),
    )
    capturado_em = captura.get("capturado_em_utc")
    status_pag = STATUS_MAP.get(captura.get("status_captura"), "nao_verificado")
    fotos = imagens_unicas(captura, airbnb_id)
    imagem_info = (
        metadados_galeria(imagem_galeria) if galeria_completa(captura, imagem_galeria, galeria_html) else None
    )
    nome_imagem = imagem_info[0] if imagem_info else None

    dados["airbnb_id"] = airbnb_id or None
    dados["url"] = original.get("url") or captura.get("url_solicitada")
    dados["titulo"] = titulo

    dados["captura"].update({
        "capturado_em_utc": capturado_em,
        "url_final": pagina.get("url_final") or captura.get("url_solicitada"),
        "status_http": captura.get("status_http"),
        "status": status_pag,
        "idioma": pagina.get("idioma"),
        "fontes": [
            {"referencia": "registro_original", "tipo": "registro_original", "url": original.get("url"), "capturado_em_utc": original.get("coletado_em")},
            {"referencia": "pagina_html", "tipo": "pagina_anuncio", "url": "pagina.html", "capturado_em_utc": capturado_em},
            {"referencia": "texto_renderizado", "tipo": "texto_renderizado", "url": original.get("url"), "capturado_em_utc": capturado_em},
            {"referencia": "dados_estruturados", "tipo": "dados_estruturados", "url": original.get("url"), "capturado_em_utc": capturado_em},
            {"referencia": "galeria_html", "tipo": "galeria", "url": "galeria.html", "capturado_em_utc": capturado_em},
        ],
    })

    dados["coleta_original"].update({
        "coletado_em_utc": original.get("coletado_em"),
        "titulo": original.get("titulo"),
        "localidade": original.get("localidade"),
        "tipo": original.get("tipo"),
        "preco_total_brl": original.get("preco_total_brl"),
        "preco_por_pessoa_brl": original.get("preco_por_pessoa_brl"),
        "nota": original.get("nota"),
        "numero_avaliacoes": original.get("numero_avaliacoes"),
        "quartos": original.get("quartos"),
        "camas": original.get("camas"),
        "banheiros_texto": original.get("banheiros_texto") or None,
        "datas_exatas": original.get("datas_exatas"),
        "disponibilidade_texto": original.get("disponibilidade"),
        "hospedes_consulta": original.get("hospedes_consulta"),
        "dentro_teto": original.get("dentro_teto"),
    })

    desc_ld = descricao_json_ld(pagina, airbnb_id)
    inicio_desc_ld = " ".join((desc_ld or "").split("\n")[0].split())
    fim_destaques = SECOES_FIM_DESCRICAO | {"saiba mais sobre os resumos", "sobre este espaço", "o espaço"}
    if inicio_desc_ld:
        fim_destaques.add(inicio_desc_ld.casefold())
    destaques = trecho_entre(
        linhas,
        {"destaques do anúncio", "destaques do anuncio"},
        fim_destaques,
    )
    fim_perfil = next((i for i, linha in enumerate(destaques) if re.match(r"^anfitri[ãa](?:o|\(o\))?\s*:", linha, re.I)), len(destaques))
    destaques = destaques[:fim_perfil]
    pares_destaques = []
    for i in range(0, len(destaques), 2):
        pares_destaques.append(" — ".join(destaques[i:i + 2]))
    resumo_desc = trecho_entre(
        linhas,
        {"saiba mais sobre os resumos", "sobre este espaço", "o espaço"},
        SECOES_FIM_DESCRICAO,
    )
    descricao_extra = (extra_descricao.get("texto") or "").strip()
    linhas_desc = descricao_extra.splitlines()
    if linhas_desc and linhas_desc[0].strip().casefold() in {"sobre este espaço", "about this space"}:
        linhas_desc = linhas_desc[1:]
    descricao_extra = "\n".join(linhas_desc).strip()
    descricao = descricao_extra or "\n".join(resumo_desc).strip() or desc_ld
    dados["anuncio"].update({
        "tipo_propriedade": original.get("tipo"),
        "tipo_acomodacao": valor_enum_acomodacao(texto),
        "descricao_integral": descricao,
        "destaques": pares_destaques,
        "superhost": True if re.search(r"\bsuperhost\b", texto, re.IGNORECASE) else None,
        "preferido_dos_hospedes": True if re.search(r"preferido dos hóspedes|guest favorite", texto, re.IGNORECASE) else None,
    })

    reserva = dados["reserva"]
    reserva.update({
        "checkin": original.get("checkin") or reserva["checkin"],
        "checkout": original.get("checkout") or reserva["checkout"],
        "hospedes_consulta": original.get("hospedes_consulta") or reserva["hospedes_consulta"],
        "parametros_confirmados_na_pagina": None,
        "preco_total_brl": None,
        "preco_por_pessoa_brl": None,
        "disponibilidade": "nao_verificado",
    })
    try:
        reserva["noites"] = (date.fromisoformat(reserva["checkout"]) - date.fromisoformat(reserva["checkin"])).days
    except (TypeError, ValueError):
        pass
    evidencia_preco = parse_preco_reserva(linhas, reserva)
    parse_disponibilidade(dados, linhas, html_info, consultas)
    if evidencia_preco is None and original.get("preco_total_brl") is not None:
        reserva["observacoes"].append(
            "A coleta original exibia um preço preliminar; não foi confirmado na página individual."
        )

    if original.get("localidade"):
        dados["localizacao"]["cidade"] = original["localidade"]
    if original.get("parana_identificado") is True:
        dados["localizacao"]["estado"] = "Paraná"
    if re.search(r"\bBrasil\b", texto, re.IGNORECASE):
        dados["localizacao"]["pais"] = "Brasil"
    trechos = [(titulo, fonte_titulo)] if titulo else []
    trecho_desc = descricao_extra.splitlines() if descricao_extra else resumo_desc
    fonte_desc = "descricao_completa" if descricao_extra else FONTE_TEXTO
    trechos.extend((linha, fonte_desc) for linha in trecho_desc)
    trechos.extend((linha, FONTE_TEXTO) for linha in destaques)
    trechos.extend((linha.strip(), "dados_estruturados") for linha in (desc_ld or "").splitlines() if linha.strip())
    bairro = trecho_entre(
        linhas, {"onde você estará", "onde voce estara"}, {"conheça seu anfitrião", "conheça sua anfitriã", "o que você deve saber"},
    )
    trechos.extend((linha, FONTE_TEXTO) for linha in bairro)
    trechos = list(dict.fromkeys(trechos))
    parse_distancia_praia(dados, trechos)
    parse_balneario(dados, titulo or "", trechos)

    capacidade = parse_capacidade(texto)
    dados["capacidade"].update({
        "hospedes_max": capacidade["hospedes"],
        "quartos": capacidade["quartos"] if capacidade["quartos"] is not None else original.get("quartos"),
        "camas_total": capacidade["camas"] if capacidade["camas"] is not None else None,
        "banheiros_total": capacidade["banheiros"],
        "banheiros_texto": capacidade["banheiros_texto"],
    })
    secao_dormir = trecho_entre(
        linhas,
        {"onde você vai dormir", "onde voce vai dormir"},
        (SECOES_FIM_DESCRICAO | INICIO_COMODIDADES) - {"onde você vai dormir", "onde voce vai dormir"},
    )
    parse_distribuicao_camas(dados, secao_dormir)
    parse_suites(dados, trechos)

    comodidades_capturadas = captura.get("comodidades") or {}
    itens_comodidades = comodidades_capturadas.get("itens") or comodidades_estruturadas(consultas)
    extra_comodidades = ler_extra(pasta_captura, "comodidades", airbnb_id)
    data_comodidades = comodidades_capturadas.get("capturado_em_utc") or capturado_em or ""
    if extra_comodidades.get("itens") and (
        not itens_comodidades or (extra_comodidades.get("capturado_em_utc") or "") >= data_comodidades
    ):
        itens_comodidades = extra_comodidades["itens"]
        dados["captura"]["fontes"].append({
            "referencia": "comodidades_anuncio", "tipo": "dados_estruturados", "url": ARQUIVOS_EXTRAS["comodidades"],
            "capturado_em_utc": extra_comodidades.get("capturado_em_utc"),
        })
    evidencias_comodidades = parse_comodidades(
        linhas, dados["comodidades"], trecho_desc + destaques + (desc_ld or "").splitlines(), itens_comodidades,
    )
    legendas = [(foto["alt"], "galeria_html") for foto in fotos if foto.get("alt")]
    parse_garagem(dados, trechos + legendas)
    parse_avaliacoes(linhas, dados["avaliacoes"])
    comentarios_extras = extra_avaliacoes.get("comentarios") or []
    if comentarios_extras:
        dados["avaliacoes"].update(comentarios=comentarios_extras, total_capturado=len(comentarios_extras))
    elif extra_avaliacoes.get("status") == "sem_avaliacoes":
        dados["avaliacoes"].update(nota_geral=None, comentarios=[], total_capturado=0, total_anunciado=0)
    for referencia, tipo, extra in (
        ("descricao_completa", "descricao", extra_descricao),
        ("comentarios_anuncio", "avaliacoes", extra_avaliacoes),
    ):
        if extra:
            dados["captura"]["fontes"].append({
                "referencia": referencia, "tipo": "texto_renderizado", "url": ARQUIVOS_EXTRAS[tipo],
                "capturado_em_utc": extra.get("capturado_em_utc"),
            })
    perfil_anfitriao = trecho_entre(
        linhas, {"conheça seu anfitrião", "conheça sua anfitriã"}, {"o que você deve saber", "airbnb"},
    )
    fim_cabecalho = next((i for i, linha in enumerate(linhas) if linha.casefold() in fim_destaques - {"regras da casa"}), len(linhas))
    parse_anfitriao(dados, linhas[:fim_cabecalho], perfil_anfitriao)
    dados["anfitriao"]["superhost"] = dados["anuncio"]["superhost"]
    regras = trecho_entre(linhas, {"o que você deve saber"}, {"airbnb"})
    texto_pagina = "\n".join(linhas)
    quadro_reserva = [linha for m in PARAMETROS_RESERVA.finditer(texto_pagina) for linha in linhas_apos_parametros(texto_pagina, m)]
    parse_cancelamento(dados, quadro_reserva, regras)
    parse_horarios(dados, regras)
    parse_animais(dados, regras, trechos, consultas)

    dados["galeria"].update({
        "total_fotos_anunciado": None,
        "total_fotos_capturado": len(fotos),
        "total_fotos_nos_mosaicos": len(fotos) if imagem_info else None,
        "foto_capa_url": fotos[0].get("url") if fotos else None,
        "fotos": [
            {
                "numero": i,
                "url_original": foto.get("url"),
                "legenda_original": foto.get("alt"),
                "ambiente_declarado": (
                    re.sub(r"^imagem\s+\d+\s+de\s+", "", foto.get("alt", ""), flags=re.IGNORECASE)
                    if foto.get("alt") and re.match(r"^imagem\s+\d+\s+de\s+", foto["alt"], re.IGNORECASE)
                    else None
                ),
                "mosaico_arquivo": nome_imagem,
                "posicao_no_mosaico": i if imagem_info else None,
            }
            for i, foto in enumerate(fotos, start=1)
        ],
        "observacoes": [
            "A imagem anexada é uma captura da interface original do tour, unida a partir das rolagens do diálogo."
        ] if imagem_info else ["Não foi possível confirmar uma captura completa da galeria."]
    })
    if imagem_info:
        arquivo, largura, altura = imagem_info
        dados["galeria"]["mosaicos"] = [{
            "arquivo": arquivo,
            "largura_px": largura,
            "altura_px": altura,
            "numeros_fotos": list(range(1, len(fotos) + 1)),
        }]

    dados["texto_complementar"] = texto_limpo(texto, titulo)
    coberturas(dados, bool(texto), bool(imagem_info))
    if descricao_extra:
        dados["anuncio"]["cobertura"] = "parcial"
    if comentarios_extras:
        dados["avaliacoes"]["cobertura"] = "parcial"
    # Preserva o zero capturado para anúncios novos sem avaliações.
    if dados["avaliacoes"]["total_anunciado"] == 0:
        dados["avaliacoes"]["cobertura"] = "completo"

    limitacoes = []
    if captura.get("erro"):
        limitacoes.append(str(captura["erro"]))
    if galeria.get("erro"):
        limitacoes.append(str(galeria["erro"]))
    if not imagem_info:
        limitacoes.append("Não há captura completa validada da galeria; o imóvel não entra nos lotes visuais.")
    if evidencia_preco is None:
        limitacoes.append("Preço e disponibilidade atuais não são confirmados pela coleta original.")
    if comentarios_extras:
        total = len(comentarios_extras)
        unidade = "comentário" if total == 1 else "comentários"
        recente = "mais recente" if total == 1 else "mais recentes"
        ordem_comentarios = recente if extra_avaliacoes.get("ordem") == "recentes" else "na ordem exibida pelo Airbnb"
        limitacoes.append(f"Amostra de {total} {unidade} {ordem_comentarios}.")
    dados["captura"]["limitacoes"] = list(dict.fromkeys(limitacoes))

    campos_nao_capturados = []
    if reserva["preco_total_brl"] is None:
        campos_nao_capturados.append("reserva.preco_total_brl")
    if reserva["disponibilidade"] == "nao_verificado":
        campos_nao_capturados.append("reserva.disponibilidade")
    if not dados["avaliacoes"]["comentarios"] and dados["avaliacoes"]["total_anunciado"] != 0:
        campos_nao_capturados.append("avaliacoes.comentarios")
    if dados["regras"]["regras_integral"] is None:
        campos_nao_capturados.append("regras.regras_integral")
    dados["captura"]["campos_nao_capturados"] = campos_nao_capturados

    evidencias = dados["captura"]["evidencias"]
    if titulo:
        evidencias.append({"campo": "titulo", "fonte_ref": fonte_titulo, "trecho": titulo})
    if original.get("preco_total_brl") is not None:
        evidencias.append({
            "campo": "coleta_original.preco_total_brl",
            "fonte_ref": "registro_original",
            "trecho": f"Preço preliminar da busca: R$ {original['preco_total_brl']}; não confirmado no anúncio.",
        })
    if evidencia_preco:
        evidencias.append({
            "campo": "reserva.preco_total_brl", "fonte_ref": "texto_renderizado", "trecho": evidencia_preco,
        })
    for campo, trecho in evidencias_comodidades.items():
        evidencias.append({
            "campo": f"comodidades.destaques_normalizados.{campo}", "fonte_ref": "texto_renderizado", "trecho": trecho,
        })
    if capacidade["hospedes"] is not None:
        evidencias.append({
            "campo": "capacidade.hospedes_max",
            "fonte_ref": "texto_renderizado",
            "trecho": next((l for l in linhas if "hóspede" in l.casefold()), None),
        })
    dados["captura"]["evidencias"] = evidencias

    return dados


def validar_schema(dados: dict[str, Any], schema: dict[str, Any], habilitado: bool) -> list[str]:
    if not habilitado:
        return []
    try:
        from jsonschema import Draft202012Validator
    except ImportError as exc:
        raise RuntimeError(
            "Validação pedida pelo schema, mas falta jsonschema. Instale com: python -m pip install jsonschema"
        ) from exc
    erros = sorted(Draft202012Validator(schema).iter_errors(dados), key=lambda e: "/".join(map(str, e.path)))
    return [f"{'.'.join(map(str, e.path)) or '$'}: {e.message}" for e in erros]


def aplicar_contexto_coleta(modelo: dict[str, Any], contexto: dict[str, Any]) -> None:
    reserva = modelo["reserva"]
    chaves = {"checkin": "checkin", "checkout": "checkout", "hospedes": "hospedes_consulta", "teto_total_brl": "teto_total_brl"}
    for origem, destino in chaves.items():
        if origem in contexto:
            reserva[destino] = contexto[origem]
    if "checkin" in contexto or "checkout" in contexto:
        reserva["noites"] = None


def organizar_lotes(prontos, pasta_saida: Path, por_lote: int, viagem: dict):
    lotes_existentes = {}
    ultimo_numero = 0
    for pasta in sorted(pasta_saida.glob("lote_*")):
        nome = re.fullmatch(r"lote_(\d+)", pasta.name)
        if not nome or not pasta.is_dir():
            continue
        ultimo_numero = max(ultimo_numero, int(nome[1]))
        for arquivo in pasta.glob("*/dados.json"):
            airbnb_id = arquivo.parent.name
            if airbnb_id in lotes_existentes:
                raise ValueError(f"O imóvel {airbnb_id} aparece em mais de um lote de {pasta_saida}.")
            lotes_existentes[airbnb_id] = pasta.name

    grupos = {}
    novos = []
    for item in prontos:
        airbnb_id, dados, _ = item
        lote = lotes_existentes.get(airbnb_id)
        if lote:
            grupos.setdefault(lote, []).append(item)
        else:
            prioridade = calcular_prioridade(dados, viagem)
            novos.append((-prioridade.imovel, airbnb_id, item))
    novos.sort(key=lambda novo: novo[:2])
    for inicio in range(0, len(novos), por_lote):
        ultimo_numero += 1
        grupos[f"lote_{ultimo_numero:02d}"] = [item for _, _, item in novos[inicio:inicio + por_lote]]
    return sorted(grupos.items(), key=lambda grupo: int(grupo[0].split("_")[1]))


def main() -> None:
    args = argumentos()
    if args.por_lote < 1:
        raise ValueError("--por-lote precisa ser pelo menos 1.")

    arquivos_captura = sorted(args.capturas.glob("*/captura.json"))
    if args.airbnb_id:
        arquivos_captura = [
            p for p in arquivos_captura
            if p.parent.name == args.airbnb_id
        ]
    if not arquivos_captura:
        raise ValueError(f"Nenhum captura.json encontrado em {args.capturas}.")

    viagem = {}
    if not args.somente_fotos:
        modelos = ler_json(args.modelo)
        schema = ler_json(args.schema)
        coleta = ler_json(args.entrada)
        originais = {str(item.get("airbnb_id")): item for item in coleta.get("imoveis", [])}
        viagem = ler_json(args.viagem) if args.viagem else {}
        aplicar_contexto_coleta(modelos, coleta.get("metadados") or {})
        args.saida.mkdir(parents=True, exist_ok=True)
    prontos: list[tuple[str, dict[str, Any], Path]] = []
    pendentes: list[dict[str, Any]] = []
    erros_schema: list[dict[str, Any]] = []
    indice = ler_json(args.indice_fotos) if args.indice_fotos and args.airbnb_id and args.indice_fotos.is_file() else {}

    for caminho in arquivos_captura:
        captura = ler_json(caminho)
        airbnb_id = str(captura.get("airbnb_id") or caminho.parent.name)
        pagina_html = caminho.parent / "pagina.html"
        html_info = None
        if args.indice_fotos:
            html_info = ler_html(pagina_html)
            fotos = fotos_individuais(captura, airbnb_id, html_info)
            if fotos:
                indice[airbnb_id] = fotos
            else:
                indice.pop(airbnb_id, None)
        if args.somente_fotos:
            continue
        original = captura.get("registro_original") or originais.get(airbnb_id, {})
        imagem_origem = localizar_imagem_galeria(captura, caminho.parent)
        galeria_html = caminho.parent / "galeria.html"

        dados = montar_dados(
            captura=captura,
            original=original,
            modelo=modelos,
            pasta_captura=caminho.parent,
            pagina_html=pagina_html,
            galeria_html=galeria_html,
            imagem_galeria=imagem_origem,
            html_info=html_info,
        )
        erros = validar_schema(dados, schema, not args.sem_validacao)
        if erros:
            erros_schema.append({"airbnb_id": airbnb_id, "erros": erros})
            continue

        if imagem_origem and dados["galeria"]["cobertura"] == "completo":
            prontos.append((airbnb_id, dados, imagem_origem))
        else:
            motivo = (
                "captura da galeria incompleta ou não validada"
                if imagem_origem else "arquivo da galeria ausente"
            )
            pendentes.append({"airbnb_id": airbnb_id, "dados": dados, "motivo": motivo})

    if args.indice_fotos:
        args.indice_fotos.parent.mkdir(parents=True, exist_ok=True)
        tmp = args.indice_fotos.with_name(f"{args.indice_fotos.name}.{uuid4().hex}.tmp")
        try:
            tmp.write_text(json.dumps(indice, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
            tmp.replace(args.indice_fotos)
        finally:
            tmp.unlink(missing_ok=True)
        print(f"Fotos individuais: {sum(map(len, indice.values()))} em {len(indice)} imóveis.")
    if args.somente_fotos:
        return

    lotes: list[dict[str, Any]] = []
    for nome_lote, itens in organizar_lotes(prontos, args.saida, args.por_lote, viagem):
        pasta_lote = args.saida / nome_lote
        pasta_lote.mkdir(parents=True, exist_ok=True)
        for airbnb_id, dados, imagem_origem in itens:
            pasta_item = pasta_lote / airbnb_id
            pasta_item.mkdir(parents=True, exist_ok=True)
            nome_imagem = dados["galeria"]["mosaicos"][0]["arquivo"]
            imagem_destino = pasta_item / nome_imagem
            if not imagem_destino.is_file() or not filecmp.cmp(imagem_origem, imagem_destino, shallow=False):
                shutil.copy2(imagem_origem, imagem_destino)
            (pasta_item / "dados.json").write_text(
                json.dumps(dados, ensure_ascii=False, indent=2), encoding="utf-8"
            )
        itens_lote = []
        for arquivo in sorted(pasta_lote.glob("*/dados.json")):
            airbnb_id = arquivo.parent.name
            mosaicos = (ler_json(arquivo).get("galeria") or {}).get("mosaicos") or []
            nomes = [mosaico["arquivo"] for mosaico in mosaicos] or [
                nome for nome in ("galeria_completa.png", "galeria_completa.webp")
                if (arquivo.parent / nome).is_file()
            ]
            itens_lote.append({
                "airbnb_id": airbnb_id,
                "arquivos": [f"{airbnb_id}/dados.json", *(f"{airbnb_id}/{nome}" for nome in nomes)],
            })
        manifesto_lote = {
            "lote": nome_lote,
            "total_pares": len(itens_lote),
            "itens": itens_lote,
        }
        (pasta_lote / "manifesto_lote.json").write_text(
            json.dumps(manifesto_lote, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        lotes.append(manifesto_lote)

    pasta_pendentes = args.saida / "pendentes_sem_galeria"
    for item in pendentes:
        pasta_item = pasta_pendentes / item["airbnb_id"]
        pasta_item.mkdir(parents=True, exist_ok=True)
        (pasta_item / "dados.json").write_text(
            json.dumps(item["dados"], ensure_ascii=False, indent=2), encoding="utf-8"
        )

    manifesto = {
        "gerado_em_utc": datetime.now(timezone.utc).isoformat(),
        "schema": str(args.schema.resolve()),
        "modelo": str(args.modelo.resolve()),
        "total_capturas": len(arquivos_captura),
        "total_pares_prontos": len(prontos),
        "total_pendentes_sem_galeria": len(pendentes),
        "total_com_erro_de_schema": len(erros_schema),
        "por_lote": args.por_lote,
        "lotes": lotes,
        "pendentes": [{"airbnb_id": p["airbnb_id"], "motivo": p["motivo"]} for p in pendentes],
        "erros_schema": erros_schema,
    }
    (args.saida / "manifesto.json").write_text(
        json.dumps(manifesto, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(
        f"Concluído: {len(prontos)} pares prontos em {len(lotes)} lotes; "
        f"{len(pendentes)} sem galeria e {len(erros_schema)} com erro de schema."
    )


if __name__ == "__main__":
    main()
