"""Avalia a fila de imóveis e valida os pareceres gerados.

Prévia: npm run viagem -- planejar <viagem>
Execução: npm run viagem -- avaliar <viagem> --lote lote_01
No Windows, abra o ChatGPT no Edge, deixe a janela em primeiro plano e pressione Shift+J.
Modo alternativo: use --playwright para iniciar um navegador com perfil separado.
"""

from __future__ import annotations

import argparse
import copy
import json
import math
import os
import re
import shutil
import subprocess
import time
from contextlib import contextmanager, nullcontext
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from statistics import mean
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING
from uuid import uuid4

from rpa_base import PararExecucao, aguardar, aguardar_inicio_processo
from rpa_base.cache import carregar_cache, carregar_checkpoint, marcar_como_processado, salvar_checkpoint
from organizar_lotes import bloquear_fila, ler_fila, lotes_legados
from prioridade_imoveis import Prioridade, calcular_prioridade

if TYPE_CHECKING:
    from playwright.sync_api import Locator, Page
    from avaliacao_api import AvaliadorOpenRouter, Galeria
    from galeria_premium import Galerias
    from rpa_base.edge_gui import Controle, EdgeAberto


PASTA_PERFIS = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "rogeriobnb"
NAVEGADOR_PADRAO = "msedge" if os.name == "nt" else "chromium"
URL_CHATGPT = "https://chatgpt.com/"
LOTES_POR_CICLO = 8
PAUSA_ENTRE_CICLOS = 3 * 3600 + 15 * 60
FLUXOS_API = ("premium", "provisorio")
FLUXOS = ("padrao", "freestyle", *FLUXOS_API, "openrouter")
CHAVES_IGNORADAS_API = {"detector_fumaca", "detector_monoxido_carbono", "cameras_externas"}
AVISO_IGNORADO_API = re.compile(
    r"(?:indisponível:\s*|não (?:há|tem) )?"
    r"\b(?:"
    r"(?:detectors?|alarms?|alarmes?)\s+(?:de\s+)?"
    r"(?:fuma[cç]a|fumo|smoke|mon[oó]xido(?:\s+de)?\s+carbono|carbon\s+monoxide|co)"
    r"|(?:smoke|carbon\s+monoxide)\s+(?:detectors?|alarms?)"
    r"|c[âa]meras? de seguran[çc]a(?: na (?:parte|área) externa(?: da propriedade)?)?"
    r"|(?:exterior |outdoor )?security cameras?(?: on property)?"
    r")(?: não (?:informado|é necessário))?\.?",
    re.IGNORECASE,
)
INTERFACE_AIRBNB = re.compile(
    r"Mostrar mais|Ver mais|Mostrar todas as \d+ comodidades|Mostrando \d+ de \d+ itens|"
    r"Limpar datas|Você ainda não será cobrado|Denunciar este anúncio|Saiba mais sobre os resumos|"
    r"Como funcionam as avaliações|Enviar mensagem ao anfitrião|"
    r"Superhosts são anfitriões experientes, com ótimas avaliações e que se empenham em oferecer estadias incríveis para os hóspedes\.|"
    r"Achado! Este espaço costuma estar sempre reservado|"
    r"A localização exata será fornecida após a confirmação da reserva\.|"
    r"Para ajudar a se proteger, sempre use o Airbnb para fazer pagamentos e se comunicar com os anfitriões\.|"
    r"Confira essas informações para ter uma estadia tranquila\.|"
    r"Consulte a política completa deste anfitrião para saber mais\.",
    re.IGNORECASE,
)
RODAPE_AIRBNB = re.compile(
    r"(?m)^Airbnb\n(?:[^\n]+\n){0,5}(?:Explore outras opções em [^\n]+ e nos arredores|Descubra outras opções)\n"
)

SELETOR_COMPOSITOR = '#prompt-textarea[contenteditable="true"], textarea#prompt-textarea'
SELETOR_TURNO_USUARIO = '[data-message-author-role="user"]'
SELETOR_TURNO_ASSISTENTE = '[data-message-author-role="assistant"]'
SELETOR_PARAR = (
    '[data-testid="stop-button"], button[aria-label*="Stop generating" i], '
    'button[aria-label*="Parar de gerar" i], button[aria-label*="Interromper" i]'
)
SELETOR_COPIAR_TURNO = (
    '[data-testid="copy-turn-action-button"], button[aria-label="Copy" i]:not(.markdown *), '
    'button[aria-label="Copy response" i], button[aria-label="Copiar" i]:not(.markdown *), '
    'button[aria-label="Copiar resposta" i]'
)
SELETOR_REMOVER_ANEXO = (
    '[data-testid="remove-attachment"], button[aria-label*="Remove file" i], '
    'button[aria-label*="Remove attachment" i], button[aria-label*="Remove image" i], '
    'button[aria-label*="Remover arquivo" i], button[aria-label*="Remover anexo" i], '
    'button[aria-label*="Remover imagem" i]'
)


@dataclass(frozen=True)
class ParAvaliacao:
    airbnb_id: str
    lote: str
    dados_json: Path
    imagem_galeria: Path | None
    prioridade: Prioridade


def limpar_texto_airbnb(texto: str) -> str:
    texto = texto.replace("\r\n", "\n")
    rodape = RODAPE_AIRBNB.search(texto)
    if rodape:
        texto = texto[:rodape.start()]
    texto = re.sub(r"(?m)^(?:[DSTQ]\n){7,}(?=Limpar datas$)", "", texto)
    linhas = []
    for linha in texto.splitlines():
        if INTERFACE_AIRBNB.fullmatch(linha.strip()):
            continue
        # Um aviso de segurança pode também listar escadas ou outros riscos.
        partes = linha.split(", ")
        restantes = [p for p in partes if not AVISO_IGNORADO_API.fullmatch(p.strip())]
        if restantes:
            linhas.append(", ".join(restantes))
    return "\n".join(linhas).strip()


def preparar_dados_temporarios_api(dados: dict) -> dict:
    """Limpa a cópia premium sem editar descrições, relatos nem o pacote original."""
    preparado = copy.deepcopy(dados)
    comodidades = preparado.get("comodidades") or {}
    destaques = comodidades.get("destaques_normalizados") or {}
    for chave in CHAVES_IGNORADAS_API:
        destaques.pop(chave, None)
    for campo in ("disponiveis", "indisponiveis"):
        itens = comodidades.get(campo)
        if isinstance(itens, list):
            comodidades[campo] = []
            for item in itens:
                nome = (item.get("nome") or item.get("label")) if isinstance(item, dict) else item
                if not AVISO_IGNORADO_API.fullmatch(str(nome).strip()):
                    comodidades[campo].append(item)
    if isinstance(preparado.get("texto_complementar"), str):
        preparado["texto_complementar"] = limpar_texto_airbnb(preparado["texto_complementar"])
    return preparado


def argumentos() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Planeja e avalia lotes de imóveis.")
    parser.add_argument("--lotes", type=Path, required=True)
    parser.add_argument("--saida", type=Path, required=True)
    parser.add_argument("--prompt", type=Path, required=True)
    parser.add_argument("--viagem", type=Path, help="Configuração da viagem para priorizar a fila.")
    parser.add_argument("--fluxo", choices=FLUXOS,
                        help="Sobrescreve fluxoAvaliacao da viagem nesta execução.")
    parser.add_argument("--galeria", choices=("captura", "mosaico", "separadas"),
                        help="Formato das imagens no premium. Mosaico e separadas usam o índice de fotos da viagem.")
    parser.add_argument("--ordem-lotes", action="store_true", help="Segue a ordem numérica dos lotes preparados.")
    parser.add_argument("--checkpoint", type=Path, help="Padrão: checkpoint.json na pasta de saída.")
    parser.add_argument("--navegador", choices=("msedge", "chrome", "chromium"), default=NAVEGADOR_PADRAO,
                        help=f"Navegador usado para o ChatGPT (padrão: {NAVEGADOR_PADRAO}).")
    parser.add_argument("--perfil", type=Path, help="Diretório do perfil dedicado ao ChatGPT.")
    parser.add_argument("--lote", help="Processa somente este lote, por exemplo lote_02.")
    parser.add_argument("--limite-lotes", type=int, help="Número máximo de lotes pendentes por execução.")
    parser.add_argument("--sem-pausa", action="store_true", help="Ignora a pausa local entre ciclos nesta execução.")
    parser.add_argument("--reenviar-pendente", action="store_true",
                        help="No freestyle, permite reenviar com Shift+J um lote enviado cujo resultado não foi salvo.")
    parser.add_argument("--rodada", help="Salva uma nova rodada em uma pasta separada, por exemplo dados-atualizados.")
    parser.add_argument("--airbnb-id", help="Avalia um único imóvel e grava uma saída individual.")
    parser.add_argument("--downloads", type=Path, default=Path.home() / "Downloads",
                        help="Pasta de downloads configurada no Edge, usada no modo GUI.")
    parser.add_argument("--playwright", action="store_true", help="Usa o navegador com perfil separado.")
    modo = parser.add_mutually_exclusive_group()
    modo.add_argument("--login", action="store_true", help="Abre o navegador em modo normal para login manual no ChatGPT.")
    modo.add_argument("--executar", action="store_true", help="Envia as avaliações pendentes pelo fluxo selecionado.")
    parser.add_argument("--timeout-resposta", type=int, default=900)
    parser.add_argument("--timeout-download", "--timeout-copia", type=int, default=60)
    args = parser.parse_args()
    if args.limite_lotes is not None and args.limite_lotes < 1:
        parser.error("--limite-lotes deve ser pelo menos 1.")
    if args.rodada is not None and not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", args.rodada):
        parser.error("Use letras minúsculas, números e hífens no nome da rodada.")
    if args.perfil is None:
        sufixo = {"msedge": "-edge", "chrome": "-chrome", "chromium": ""}[args.navegador]
        args.perfil = PASTA_PERFIS / f"chatgpt{sufixo}"
    args.perfil = args.perfil.expanduser().resolve()
    if min(args.timeout_resposta, args.timeout_download) < 1:
        parser.error("Os limites de tempo devem ser positivos.")
    return args


def abrir_login_manual(navegador: str, perfil: Path) -> None:
    if navegador == "chromium":
        from playwright.sync_api import sync_playwright

        with sync_playwright() as playwright:
            executavel = Path(playwright.chromium.executable_path)
    else:
        fabricante, pasta, comando = {
            "msedge": ("Microsoft", "Edge", "microsoft-edge"),
            "chrome": ("Google", "Chrome", "google-chrome"),
        }[navegador]
        encontrado = shutil.which(f"{navegador}.exe" if os.name == "nt" else comando)
        candidatos = [Path(encontrado)] if encontrado else []
        candidatos.extend(
            Path(os.environ[raiz]) / fabricante / pasta / "Application" / f"{navegador}.exe"
            for raiz in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA") if os.environ.get(raiz)
        )
        executavel = next((caminho for caminho in candidatos if caminho.is_file()), None)

    if executavel is None or not executavel.is_file():
        raise FileNotFoundError(f"Navegador {navegador} ausente. Escolha um navegador instalado com --navegador.")
    subprocess.Popen(
        [str(executavel), f"--user-data-dir={perfil}", "--new-window", URL_CHATGPT],
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    print("Faça login no ChatGPT na janela aberta. Depois feche as janelas desse perfil e execute o lote.")


def aguardar_sessao_chatgpt(pagina: Page) -> None:
    from playwright.sync_api import TimeoutError as TimeoutPlaywright

    rotulo = re.compile(r"^(?:log\s*in|sign in|entrar|fazer login|iniciar sessão)$", re.I)
    login = (pagina.get_by_test_id("login-button").or_(pagina.get_by_role("button", name=rotulo))
             .or_(pagina.get_by_role("link", name=rotulo))).filter(visible=True)
    compositor = pagina.locator(SELETOR_COMPOSITOR).filter(visible=True)
    try:
        login.or_(compositor).first.wait_for(timeout=30_000)
    except TimeoutPlaywright as exc:
        raise RuntimeError("O ChatGPT não exibiu o compositor. Confira a página e use --login se a sessão tiver expirado.") from exc
    if login.count():
        raise RuntimeError("O perfil está sem sessão do ChatGPT. Rode o script com --login e entre pelo navegador normal.")


def acessar_anexo(operacao, *args, **kwargs):
    for espera in (0.4, 0.8, 1.6, 3.2):
        try:
            return operacao(*args, **kwargs)
        except PermissionError:
            time.sleep(espera)
    return operacao(*args, **kwargs)


def descobrir_pares(pasta_lotes: Path, lotes: dict[str, dict[str, str]], lote: str | None,
                    airbnb_id: str | None, viagem: dict) -> list[ParAvaliacao]:
    pares = []
    ids_vistos = set()
    selecionados = (
        (nome, ident, origem)
        for nome, itens in lotes.items() if not lote or lote == nome
        for ident, origem in itens.items() if not airbnb_id or airbnb_id == ident
    )
    for nome_lote, ident, origem in selecionados:
        pasta = pasta_lotes / origem / ident
        caminho_dados = pasta / "dados.json"
        dados = json.loads(acessar_anexo(caminho_dados.read_text, encoding="utf-8-sig"))
        if pasta.name != str(dados.get("airbnb_id")) or not re.fullmatch(r"[A-Za-z0-9_-]+", pasta.name):
            raise ValueError(f"ID inválido ou divergente em {caminho_dados}.")
        if pasta.name in ids_vistos:
            raise ValueError(f"O imóvel {pasta.name} aparece em mais de um lote selecionado.")
        ids_vistos.add(pasta.name)

        mosaicos = (dados.get("galeria") or {}).get("mosaicos") or []
        nomes = [mosaico.get("arquivo") for mosaico in mosaicos] if mosaicos else [
            nome for nome in ("galeria_completa.png", "galeria_completa.webp") if (pasta / nome).is_file()
        ]
        if len(nomes) != 1 or nomes[0] not in {"galeria_completa.png", "galeria_completa.webp"}:
            raise ValueError(f"A galeria de {pasta.name} não identifica um único PNG ou WebP.")
        imagem = pasta / nomes[0]
        if not imagem.is_file():
            raise FileNotFoundError(f"Galeria indicada no JSON ausente: {imagem}")
        pares.append(ParAvaliacao(pasta.name, nome_lote, caminho_dados, imagem, calcular_prioridade(dados, viagem)))
    return pares


def avulsos_com_fotos(pacotes: Path, viagem: dict, na_fila: set[str], filtro: str | None):
    """O Luna usa fotos individuais mesmo quando falhou a captura de tela do tour."""
    manifesto = pacotes / "manifesto.json"
    indice = pacotes.parent / "site" / "galerias.json"
    if not manifesto.is_file() or not indice.is_file():
        return []
    fotos = json.loads(indice.read_text(encoding="utf-8-sig"))
    pares = []
    for item in json.loads(manifesto.read_text(encoding="utf-8-sig"))["pendentes"]:
        ident = item["airbnb_id"]
        if not re.fullmatch(r"\d+", ident) or ident in na_fila or filtro not in (None, ident) or not fotos.get(ident):
            continue
        captura = pacotes.parent / "capturas" / ident / "captura.json"
        if json.loads(captura.read_text(encoding="utf-8-sig")).get("status_captura") != "acesso_completo":
            continue
        arquivo = pacotes / "pendentes_sem_galeria" / ident / "dados.json"
        dados = json.loads(arquivo.read_text(encoding="utf-8-sig"))
        if str(dados["airbnb_id"]) != ident:
            raise ValueError(f"ID divergente em {arquivo}.")
        pares.append(ParAvaliacao(ident, "avulsa", arquivo, None, calcular_prioridade(dados, viagem)))
        na_fila.add(ident)
    return sorted(pares, key=lambda par: -par.prioridade.imovel)


def carregar_prompt(caminho: Path) -> tuple[str, dict]:
    texto = caminho.read_text(encoding="utf-8-sig")
    for bloco in re.findall(r"```json\s*\n(.*?)\n```", texto, re.DOTALL | re.IGNORECASE):
        modelo = json.loads(bloco)
        if isinstance(modelo, dict) and modelo.get("avaliacoes"):
            return texto, modelo
    raise ValueError(f"O prompt {caminho} deve conter o exemplo JSON da avaliação do lote.")


def preparar_anexos(pares: list[ParAvaliacao], pasta: Path, prompt: str, nome_saida: str) -> tuple[list[Path], str]:
    arquivos = []
    vinculos = []
    for par in pares:
        dados = pasta / f"dados_{par.airbnb_id}.json"
        galeria = pasta / f"galeria_{par.airbnb_id}{par.imagem_galeria.suffix}"
        acessar_anexo(shutil.copyfile, par.dados_json, dados)
        acessar_anexo(shutil.copyfile, par.imagem_galeria, galeria)
        arquivos.extend((dados, galeria))
        vinculos.append(f"- {par.airbnb_id} — {dados.name} e {galeria.name}")

    mensagem = (
        "Use os pares de anexos a seguir para identificar os imóveis.\n\n"
        + "\n".join(vinculos)
        + "\n\n"
        + prompt.rstrip()
        + f"\n\nNesta execução, use o nome {nome_saida} para o arquivo solicitado. "
        f"O link de download deve exibir o nome {nome_saida}."
    )
    return arquivos, mensagem


def iniciar_chat(pagina: Page) -> None:
    pagina.keyboard.press("Control+Shift+O")
    pagina.locator(SELETOR_COMPOSITOR).wait_for()
    pagina.locator(SELETOR_TURNO_USUARIO).first.wait_for(state="detached")
    pagina.locator(SELETOR_TURNO_ASSISTENTE).first.wait_for(state="detached")
    if pagina.locator(SELETOR_REMOVER_ANEXO).count():
        raise RuntimeError("O novo chat ainda contém anexos de um rascunho anterior.")


def anexar_arquivos(pagina: Page, arquivos: list[Path]) -> None:
    from playwright.sync_api import expect

    anexos = pagina.locator(SELETOR_REMOVER_ANEXO)
    for quantidade, arquivo in enumerate(arquivos, start=1):
        with pagina.expect_file_chooser(timeout=10_000) as evento:
            pagina.keyboard.press("Control+u")
        evento.value.set_files(arquivo)
        expect(anexos).to_have_count(quantidade, timeout=60_000)


def turnos_assistente(pagina: Page) -> Locator:
    return pagina.locator("article").filter(has=pagina.locator(SELETOR_TURNO_ASSISTENTE))


def enviar_prompt(pagina: Page, mensagem: str) -> int:
    turnos_usuario = pagina.locator(SELETOR_TURNO_USUARIO)
    contagem_usuario = turnos_usuario.count()
    contagem_assistente = turnos_assistente(pagina).count()
    pagina.locator(SELETOR_COMPOSITOR).fill(mensagem)
    pagina.get_by_test_id("send-button").click(timeout=120_000)
    turnos_usuario.nth(contagem_usuario).wait_for(state="attached")
    return contagem_assistente


def formato_reserva(marcadores: tuple[str, str]) -> str:
    inicio, fim = marcadores
    return (
        "Coloque o JSON completo em um único bloco de código. Na primeira linha do bloco escreva "
        f"apenas {inicio}. Na última linha escreva apenas {fim}. Escreva o código final somente "
        "depois de fechar o objeto JSON. Entre as duas linhas, escreva somente o objeto JSON da avaliação."
    )


def json_entre_marcadores(textos: list[str], marcadores: tuple[str, str]) -> str:
    inicio, fim = map(re.escape, marcadores)
    partes = [trecho for texto in textos for trecho in re.findall(
        rf"^[ \t]*{inicio}[ \t]*\r?\n(.*?)\r?\n[ \t]*{fim}[ \t]*\r?$", texto, re.MULTILINE | re.DOTALL,
    )]
    if len(partes) != 1:
        raise ValueError("A resposta em texto precisa conter um único JSON entre os dois códigos desta execução.")
    return partes[0].strip()


def extrair_json_marcado(turno: Locator, marcadores: tuple[str, str]) -> str:
    return json_entre_marcadores(turno.locator(SELETOR_TURNO_ASSISTENTE).all_inner_texts(), marcadores)


def aguardar_resposta(
    pagina: Page, timeout: int, apos: int = 0, marcadores: tuple[str, str] | None = None,
    somente_marcadores: bool = False,
) -> tuple[Locator, bool]:
    from playwright.sync_api import TimeoutError as TimeoutPlaywright

    try:
        sinal = pagina.wait_for_function(
            """({assistente, parar, copiar, apos, marcadores, somenteMarcadores}) => {
                const artigos = Array.from(document.querySelectorAll('article'));
                const turnos = artigos.filter(artigo => artigo.querySelector(assistente));
                if (turnos.length <= apos) return false;
                const turno = turnos.at(-1);
                if (marcadores && Array.from(turno.querySelectorAll(assistente)).some(elemento => {
                    const linhas = elemento.innerText.split('\\n').map(linha => linha.trim());
                    const inicio = linhas.indexOf(marcadores[0]);
                    return inicio >= 0 && linhas.indexOf(marcadores[1], inicio + 2) > inicio;
                })) return 'marcado';
                const gerando = Array.from(document.querySelectorAll(parar)).some(elemento =>
                    elemento.getClientRects().length && getComputedStyle(elemento).visibility === 'visible');
                return !somenteMarcadores && !gerando && turno.querySelector(copiar) && 'arquivo';
            }""",
            arg={
                "assistente": SELETOR_TURNO_ASSISTENTE, "parar": SELETOR_PARAR, "copiar": SELETOR_COPIAR_TURNO,
                "apos": apos, "marcadores": list(marcadores) if marcadores else None,
                "somenteMarcadores": somente_marcadores,
            },
            polling=350,
            timeout=timeout * 1_000,
        ).json_value()
    except TimeoutPlaywright as exc:
        raise TimeoutError(f"O ChatGPT não indicou o fim da resposta dentro de {timeout} s.") from exc
    return turnos_assistente(pagina).last, sinal == "marcado"


def baixar_avaliacao(pagina: Page, turno: Locator, nome: str, destino: Path, timeout: int) -> None:
    padrao_nome = re.compile(re.escape(nome), re.I)
    link = turno.get_by_role("link", name=padrao_nome).or_(turno.get_by_role("button", name=padrao_nome))
    if not link.filter(visible=True).count():
        link = turno.locator('a[download$=".json" i], a[href^="sandbox:" i][href*=".json" i]').or_(
            turno.get_by_role("link", name=re.compile(r"^(download|baixar)(?: (?:file|arquivo))?$", re.I)),
        ).or_(turno.get_by_role("button", name=re.compile(r"^(download|baixar)(?: (?:file|arquivo))?$", re.I)))
    link = link.filter(visible=True)
    if link.count() != 1:
        raise ValueError(f"A resposta terminou, mas não apresentou um único download para {nome}.")
    with pagina.expect_download(timeout=timeout * 1_000) as evento:
        link.click()
    evento.value.save_as(destino)


def validar_estrutura(valor: object, modelo: object, campo: str) -> None:
    if isinstance(modelo, dict) and isinstance(valor, dict) and valor.keys() == modelo.keys():
        for chave, exemplo in modelo.items():
            validar_estrutura(valor[chave], exemplo, f"{campo}.{chave}")
    elif isinstance(modelo, list) and isinstance(valor, list):
        if modelo:
            for indice, item in enumerate(valor):
                validar_estrutura(item, modelo[0], f"{campo}[{indice}]")
    elif modelo is None and (valor is None or type(valor) is int or (type(valor) is float and math.isfinite(valor))):
        if campo.endswith(".nota") and valor is not None and (not 0 <= valor <= 10 or valor * 2 % 1):
            raise ValueError(f"Nota fora da escala especificada em {campo}.")
    elif type(modelo) in (str, bool) and type(valor) is type(modelo):
        if campo.endswith(".confianca") and valor not in {"alto", "medio", "baixo", "insuficiente"}:
            raise ValueError(f"Confiança inválida em {campo}.")
    else:
        raise ValueError(f"Estrutura incompatível com o prompt em {campo}.")


def modelo_de_avaliacao(modelo: dict) -> dict:
    exemplo = {**modelo["avaliacoes"][0], "casos_especiais": [{"id": "", "justificativa": ""}]}
    return {**modelo, "avaliacoes": [exemplo]}


def ler_avaliacao(texto: str, modelo: dict, ids_esperados: set[str]) -> dict:
    def chaves_unicas(itens: list[tuple[str, object]]) -> dict:
        dados = dict(itens)
        if len(dados) != len(itens):
            raise ValueError("O JSON contém campos duplicados.")
        return dados

    def rejeitar_constante(constante: str) -> None:
        raise ValueError(f"Valor inválido em JSON: {constante}.")

    dados = json.loads(texto, object_pairs_hook=chaves_unicas, parse_constant=rejeitar_constante)
    modelo = modelo_de_avaliacao(modelo)
    if isinstance(dados, dict) and isinstance(dados.get("avaliacoes"), list):
        for avaliacao in dados["avaliacoes"]:
            if isinstance(avaliacao, dict):
                avaliacao.setdefault("casos_especiais", [])
    validar_estrutura(dados, modelo, "$")
    for campo in ("schema_version", "metodologia_version"):
        if dados[campo] != modelo[campo]:
            raise ValueError(f"Versão divergente em {campo}.")
    recebidos = [item["airbnb_id"] for item in dados["avaliacoes"]]
    if len(recebidos) != len(ids_esperados) or set(recebidos) != ids_esperados:
        raise ValueError(f"IDs divergentes. Esperados: {sorted(ids_esperados)}. Recebidos: {recebidos}.")
    return dados


def validar_avaliacao(caminho: Path, modelo: dict, ids_esperados: set[str]) -> None:
    ler_avaliacao(caminho.read_text(encoding="utf-8-sig"), modelo, ids_esperados)


class SaidaIndisponivel(PermissionError):
    """O arquivo de saída não pôde ser lido ou publicado nesta execução."""


def validar_saida(saida: Path, modelo: dict, ids: set[str], substituidos=None) -> None:
    for tentativa in range(3):
        try:
            texto = saida.read_text(encoding="utf-8-sig")
            if substituidos:
                # O lote BETA pode incluir imóveis que depois receberam parecer definitivo.
                lote = json.loads(texto)
                ids = ids | substituidos.intersection(a["airbnb_id"] for a in lote["avaliacoes"])
            ler_avaliacao(texto, modelo, ids)
            return
        except PermissionError as exc:
            if tentativa == 2:
                raise SaidaIndisponivel(str(exc)) from exc
            time.sleep(0.4)


def avaliacao_ja_validada(saida: Path, modelo: dict, ids: set[str]) -> bool:
    try:
        validar_saida(saida, modelo, ids)
    except (FileNotFoundError, ValueError):
        return False
    return True


def gravar_avaliacao(recebido: Path, saida: Path, modelo: dict, ids: set[str]) -> bool:
    """Publica o resultado recebido ou reutiliza uma avaliação válida que já esteja em disco."""
    for tentativa in range(4):
        try:
            if avaliacao_ja_validada(saida, modelo, ids):
                return False
            if os.name == "nt" and not saida.exists():
                # No Windows, rename falha se outra execução publicar o arquivo primeiro.
                recebido.rename(saida)
            else:
                recebido.replace(saida)
            return True
        except (PermissionError, FileExistsError) as exc:
            if tentativa == 3:
                if avaliacao_ja_validada(saida, modelo, ids):
                    return False
                if isinstance(exc, PermissionError):
                    raise SaidaIndisponivel(str(exc)) from exc
                raise
            time.sleep(0.5)


def processar_lote(
    pagina: Page, pares: list[ParAvaliacao], prompt: str, modelo: dict, saida: Path, args: argparse.Namespace,
    registrar_envio,
) -> bool:
    from playwright.sync_api import Error as ErroPlaywright

    codigo = uuid4().hex
    marcadores = (f"INICIO_JSON_{codigo}", f"FIM_JSON_{codigo}")
    ids = {par.airbnb_id for par in pares}
    saida.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=saida.parent) as pasta:
        temporario = Path(pasta)
        arquivos, mensagem = preparar_anexos(pares, temporario, prompt, saida.name)
        reserva = formato_reserva(marcadores)
        mensagem += "\n\nSe não conseguir oferecer o arquivo para download, use esta saída de reserva. " + reserva
        iniciar_chat(pagina)
        anexar_arquivos(pagina, arquivos)
        if avaliacao_ja_validada(saida, modelo, ids):
            return False
        apos = enviar_prompt(pagina, mensagem)
        registrar_envio()
        print(f"{saida.name} enviado. Aguardando a resposta do ChatGPT.", flush=True)
        recebido = temporario / saida.name
        try:
            turno, marcado = aguardar_resposta(pagina, args.timeout_resposta, apos, marcadores)
        except TimeoutError:
            if turnos_assistente(pagina).count() <= apos or pagina.locator(SELETOR_PARAR).filter(visible=True).count():
                raise
            # Um arquivo completo e válido também confirma a conclusão quando a barra final não aparece.
            turno, marcado = turnos_assistente(pagina).last, False

        try:
            if marcado:
                recebido.write_text(extrair_json_marcado(turno, marcadores) + "\n", encoding="utf-8")
            else:
                baixar_avaliacao(pagina, turno, saida.name, recebido, args.timeout_download)
            validar_avaliacao(recebido, modelo, ids)
        except (OSError, ValueError, ErroPlaywright) as exc:
            print(f"{saida.name} ainda não foi validado ({exc}). Solicitando o JSON em texto.", flush=True)
            pagina.locator(SELETOR_PARAR).filter(visible=True).first.wait_for(state="hidden", timeout=30_000)
            apos = enviar_prompt(pagina, "Reenvie a avaliação completa deste mesmo lote em texto. " + reserva)
            turno, _ = aguardar_resposta(pagina, args.timeout_resposta, apos, marcadores, somente_marcadores=True)
            recebido.write_text(extrair_json_marcado(turno, marcadores) + "\n", encoding="utf-8")
            validar_avaliacao(recebido, modelo, ids)
        return gravar_avaliacao(recebido, saida, modelo, ids)


def arquivos_de_download(pasta: Path, nome: str) -> dict[Path, tuple[int, int]]:
    arquivo = Path(nome)
    padrao = re.compile(rf"^{re.escape(arquivo.stem)}(?:\s*\(\d+\))?{re.escape(arquivo.suffix)}$", re.I)
    candidatos = {}
    if pasta.is_dir():
        for caminho in pasta.glob(f"{arquivo.stem}*{arquivo.suffix}"):
            if not padrao.fullmatch(caminho.name) or not caminho.is_file():
                continue
            try:
                info = caminho.stat()
            except OSError:
                continue
            candidatos[caminho] = (info.st_size, info.st_mtime_ns)
    return candidatos


BAIXAR_ARQUIVO = re.compile(r"^(?:baixar|download|fazer download)(?:\b|$)", re.I)
ROTULO_CARTAO = re.compile(r"^(?:código|code|abrir arquivo|open file)$", re.I)


def localizar_arquivo_gui(controles: list[Controle], nome: str) -> Controle | None:
    padrao_nome = re.compile(rf"(?<![\w.-]){re.escape(nome)}(?![\w.-])", re.I)
    nomeados = [c for c in controles if c.visivel and c.habilitado and padrao_nome.search(c.nome or "")
                and not BAIXAR_ARQUIVO.match(c.nome or "")]
    cartoes = [c for c in nomeados if c.tipo in {"Button", "Group"}]
    if cartoes:
        return max(cartoes, key=lambda c: c.y)
    textos = [c for c in nomeados if c.tipo == "Text" and padrao_nome.fullmatch(c.nome or "")]
    links = [c for c in nomeados if c.tipo == "Hyperlink"]
    if textos and (not links or max(c.y for c in textos) > max(c.y for c in links)):
        return max(textos, key=lambda c: c.y)
    if links:
        link = max(links, key=lambda c: c.y)
        subtitulos = [c for c in controles if c.visivel and ROTULO_CARTAO.fullmatch(c.nome or "")
                      and link.y < c.y <= link.y + max(125, link.altura * 6)
                      and abs(c.x - link.x) <= max(140, link.largura)]
        return min(subtitulos, key=lambda c: c.y) if subtitulos else link
    return None


def tem_limites_do_cartao(arquivo: Controle) -> bool:
    return (
        arquivo.tipo in {"Button", "Group"} and arquivo.largura > 0 and arquivo.altura > 0
        or arquivo.tipo == "Hyperlink" and arquivo.largura >= 180 and arquivo.altura >= 40
    )


def localizar_botao_baixar(arquivo: Controle, controles: list[Controle], anteriores: list[Controle]) -> Controle | None:
    botoes = [c for c in controles if c.visivel and c.habilitado and c.tipo in {"Button", "Hyperlink", "SplitButton"}
              and c.x > arquivo.x and abs(c.y - arquivo.y) <= max(26, arquivo.altura // 2)]
    tem_limites = tem_limites_do_cartao(arquivo)
    if tem_limites:
        botoes = [c for c in botoes if c.x <= arquivo.x + arquivo.largura // 2]
    nomeados = [c for c in botoes if BAIXAR_ARQUIVO.match(c.nome or "")]
    if len(nomeados) == 1:
        return nomeados[0]
    if not nomeados and tem_limites:
        revelados = [c for c in botoes if c.tipo == "Button" and not c.nome and c not in anteriores]
        if len(revelados) == 1:
            return revelados[0]
    return None


def controle_download_gui(edge: EdgeAberto, arquivo: Controle, nome: str) -> Controle:
    from rpa_base.edge_gui import PARAR, escolher_controle

    viu_cartao = arquivo.tipo != "Hyperlink" or tem_limites_do_cartao(arquivo)
    prazo = time.monotonic() + 20
    while time.monotonic() < prazo:
        edge.rolar_para_baixo()
        aguardar(0.6)
        antes = edge.controles()
        atual = localizar_arquivo_gui(antes, nome)
        if not atual or escolher_controle(antes, PARAR, "Button"):
            continue
        viu_cartao = viu_cartao or atual.tipo != "Hyperlink" or tem_limites_do_cartao(atual)
        edge.passar_mouse(atual)
        aguardar(0.5)
        depois = edge.controles()
        cartao = localizar_arquivo_gui(depois, nome)
        if not cartao or escolher_controle(depois, PARAR, "Button"):
            continue
        botao = localizar_botao_baixar(cartao, depois, antes)
        if not botao:
            continue

        # A expansão dos trechos de raciocínio pode mover o cartão depois do hover.
        time.sleep(1)
        finais = edge.controles()
        cartao_final = localizar_arquivo_gui(finais, nome)
        if cartao_final and not escolher_controle(finais, PARAR, "Button"):
            confirmado = localizar_botao_baixar(cartao_final, finais, antes)
            if confirmado and abs(confirmado.x - botao.x) <= 5 and abs(confirmado.y - botao.y) <= 5:
                return confirmado

    if not viu_cartao:
        finais = edge.controles()
        link = localizar_arquivo_gui(finais, nome)
        if link and link.tipo == "Hyperlink" and not tem_limites_do_cartao(link) and not escolher_controle(finais, PARAR, "Button"):
            return link
    raise ValueError(f"O botão Baixar não ficou disponível e estável no cartão de {nome}.")


def aguardar_resposta_gui(
    edge: EdgeAberto, nome: str, marcadores: tuple[str, str], timeout: int, *, somente_marcadores: bool = False,
) -> tuple[Controle | None, str | None]:
    from rpa_base.edge_gui import ACOES_RESPOSTA, PARAR, escolher_controle

    prazo = time.monotonic() + timeout
    resposta_sem_arquivo_desde = None
    while time.monotonic() < prazo:
        if not somente_marcadores:
            edge.rolar_para_baixo()
            aguardar(0.5)
        controles = edge.controles()
        gerando = escolher_controle(controles, PARAR, "Button") is not None
        if not somente_marcadores and not gerando:
            if arquivo := localizar_arquivo_gui(controles, nome):
                return arquivo, None
        texto = edge.copiar_pagina()
        try:
            return None, json_entre_marcadores([texto], marcadores)
        except ValueError:
            pass
        if not somente_marcadores and not gerando and escolher_controle(controles, ACOES_RESPOSTA, "Button"):
            if resposta_sem_arquivo_desde is None:
                resposta_sem_arquivo_desde = time.monotonic()
            elif time.monotonic() - resposta_sem_arquivo_desde >= 8:
                return None, None
        else:
            resposta_sem_arquivo_desde = None
        aguardar(1.8)
    raise TimeoutError("O Edge não mostrou um download da avaliação nem o código final do JSON dentro do prazo.")


def baixar_avaliacao_gui(
    edge: EdgeAberto, arquivo: Controle, pasta: Path, destino: Path, modelo: dict, ids: set[str], timeout: int,
) -> None:
    anteriores = arquivos_de_download(pasta, destino.name)
    acao = controle_download_gui(edge, arquivo, destino.name)
    edge.clicar(acao)
    print(f"Download de {destino.name} solicitado. Aguardando o arquivo.", flush=True)
    prazo = time.monotonic() + timeout
    estava_estavel: dict[Path, tuple[int, int]] = {}
    erro_validacao = None
    salvando_em_destino = False
    while time.monotonic() < prazo:
        if not salvando_em_destino and (janela := edge.dialogo_arquivo()):
            edge.preencher_dialogo(janela, str(destino))
            salvando_em_destino = True
        if salvando_em_destino:
            atuais = arquivos_de_download(destino.parent, destino.name)
        else:
            atuais = {p: info for p, info in arquivos_de_download(pasta, destino.name).items() if anteriores.get(p) != info}
        for caminho, info in atuais.items():
            if estava_estavel.get(caminho) != info:
                continue
            try:
                if caminho != destino:
                    shutil.copyfile(caminho, destino)
                validar_avaliacao(destino, modelo, ids)
            except (OSError, ValueError) as exc:
                erro_validacao = exc
                continue
            return
        estava_estavel = atuais
        aguardar(0.8)
    if erro_validacao:
        raise ValueError(f"O JSON baixado está incompleto ou inválido. {erro_validacao}") from erro_validacao
    raise TimeoutError(f"O download da avaliação não apareceu em {pasta}.")


def enviar_lote_gui(edge: EdgeAberto, arquivos: list[Path], mensagem: str, saida: Path, modelo: dict, ids: set[str]) -> bool:
    edge.iniciar_chat()
    edge.anexar(arquivos)
    if avaliacao_ja_validada(saida, modelo, ids):
        return False
    print(f"{saida.name} com {len(arquivos)} arquivos selecionados. Colando o prompt.", flush=True)
    edge.enviar(mensagem, novo=True)
    return True


def processar_lote_gui(
    edge: EdgeAberto, pares: list[ParAvaliacao], prompt: str, modelo: dict, saida: Path, args: argparse.Namespace,
    registrar_envio,
) -> bool:
    from rpa_base.edge_gui import PARAR, escolher_controle

    ids = {par.airbnb_id for par in pares}
    codigo = uuid4().hex
    marcadores = (f"INICIO_JSON_{codigo}", f"FIM_JSON_{codigo}")
    reserva = formato_reserva(marcadores)
    saida.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=saida.parent) as pasta:
        temporario = Path(pasta).resolve()
        arquivos, mensagem = preparar_anexos(pares, temporario, prompt, saida.name)
        recebido = temporario / saida.name
        if not enviar_lote_gui(
            edge, arquivos, mensagem + "\n\nSe não conseguir oferecer o arquivo para download, use esta saída de reserva. " + reserva,
            saida, modelo, ids,
        ):
            return False
        registrar_envio()
        print(f"{saida.name} enviado. Aguardando a resposta do ChatGPT.", flush=True)

        arquivo, texto = aguardar_resposta_gui(edge, saida.name, marcadores, args.timeout_resposta)
        try:
            if arquivo:
                baixar_avaliacao_gui(edge, arquivo, args.downloads, recebido, modelo, ids, args.timeout_download)
            elif texto:
                recebido.write_text(texto + "\n", encoding="utf-8")
                validar_avaliacao(recebido, modelo, ids)
            else:
                raise ValueError("A resposta terminou sem um arquivo disponível.")
        except (OSError, ValueError) as exc:
            print(f"{saida.name} ainda não foi validado ({exc}). Solicitando o JSON em texto.", flush=True)
            limite = time.monotonic() + 30
            while escolher_controle(edge.controles(), PARAR, "Button"):
                if time.monotonic() >= limite:
                    raise TimeoutError("O ChatGPT ainda está gerando a resposta.")
                aguardar(1)
            codigo = uuid4().hex
            marcadores = (f"INICIO_JSON_{codigo}", f"FIM_JSON_{codigo}")
            reserva = formato_reserva(marcadores)
            edge.enviar("Reenvie a avaliação completa deste mesmo lote em texto. " + reserva)
            _, texto = aguardar_resposta_gui(edge, saida.name, marcadores, args.timeout_resposta, somente_marcadores=True)
            recebido.write_text(texto + "\n", encoding="utf-8")
            validar_avaliacao(recebido, modelo, ids)
        return gravar_avaliacao(recebido, saida, modelo, ids)


def registrar_saida_indisponivel(
    chave: str, saida: Path, checkpoint: Path, erro: SaidaIndisponivel, *, executar: bool,
) -> None:
    estado = carregar_checkpoint(str(checkpoint))
    falhas = estado.setdefault("falhas", {})
    if chave in estado.get("processados", []) and saida.is_file():
        print(f"{saida.name}: lote já concluído no checkpoint. Arquivo temporariamente inacessível.")
        if executar and chave in falhas:
            del falhas[chave]
            salvar_checkpoint(str(checkpoint), estado)
        return

    print(f"{saida.name}: saída inacessível. Lote adiado nesta execução.")
    if executar:
        falhas[chave] = str(erro)
        salvar_checkpoint(str(checkpoint), estado)


def bloquear_execucao(ritmo: Path):
    return bloquear_fila(ritmo, "Já existe uma execução do scraper 2 ou do organizador para esta pasta de avaliações.")


def registrar_ritmo(ritmo: Path, usados: int) -> None:
    salvar_checkpoint(str(ritmo), {"usados": usados, "ultima_tentativa": time.time()})


@contextmanager
def reservar_lote(ritmo: Path, sem_pausa: bool = False):
    estado = carregar_cache(str(ritmo))
    usados = estado.get("usados", 0)
    prazo = estado.get("ultima_tentativa", 0) + PAUSA_ENTRE_CICLOS
    if time.time() >= prazo:
        usados = 0
    if usados >= LOTES_POR_CICLO and not sem_pausa:
        retomada = datetime.fromtimestamp(prazo).astimezone().strftime("%d/%m às %H:%M:%S %Z")
        print(f"{LOTES_POR_CICLO} lotes neste ciclo. Retomada automática em {retomada}.", flush=True)
        while (restante := prazo - time.time()) > 0:
            time.sleep(min(restante, 60))
        usados = 0

    enviado = False

    def registrar_envio():
        nonlocal enviado
        enviado = True
        registrar_ritmo(ritmo, usados + 1)

    try:
        yield registrar_envio
    finally:
        if enviado:
            registrar_ritmo(ritmo, usados + 1)


def executar_pendentes(pendentes, checkpoint: Path, ritmo: Path | None, modelo: dict, processar, endereco, sem_pausa: bool) -> None:
    for chave, itens, saida in pendentes:
        try:
            ids = {item.airbnb_id for item in itens}
            salvo = False
            if not avaliacao_ja_validada(saida, modelo, ids):
                reserva = reservar_lote(ritmo, sem_pausa) if ritmo is not None else nullcontext()
                with reserva as registrar_envio:
                    salvo = processar(itens, saida, registrar_envio)
        except PararExecucao:
            raise
        except SaidaIndisponivel as exc:
            registrar_saida_indisponivel(chave, saida, checkpoint, exc, executar=True)
            continue
        except Exception as exc:
            estado = carregar_checkpoint(str(checkpoint))
            mensagem = f"{exc}\nConversa: {endereco()}" if endereco else str(exc)
            estado.setdefault("falhas", {})[chave] = mensagem
            salvar_checkpoint(str(checkpoint), estado)
            raise
        marcar_como_processado(str(checkpoint), chave)
        print(f"Salvo e validado: {saida}" if salvo else f"{saida.name}: avaliação já validada.")


def aguardar_download_manual(downloads: Path, saida: Path, modelo: dict, ids: set[str], desde_ns: int) -> None:
    print(f"Baixe {saida.name} manualmente em {downloads}. Também pode salvá-lo em {saida.parent}.", flush=True)
    vistos = {}
    with TemporaryDirectory(dir=saida.parent) as pasta:
        recebido = Path(pasta) / saida.name
        while not avaliacao_ja_validada(saida, modelo, ids):
            arquivos = arquivos_de_download(downloads, saida.name)
            for caminho, info in sorted(arquivos.items(), key=lambda item: item[1][1], reverse=True):
                if info[1] < desde_ns or vistos.get(caminho) == info:
                    continue
                try:
                    shutil.copyfile(caminho, recebido)
                    validar_avaliacao(recebido, modelo, ids)
                except OSError:
                    continue
                except ValueError as exc:
                    vistos[caminho] = info
                    print(f"{caminho.name} não foi importado ({exc}). Baixe o JSON completo deste lote.", flush=True)
                    continue
                gravar_avaliacao(recebido, saida, modelo, ids)
                return
            time.sleep(0.8)


def executar_freestyle(args, pendentes, checkpoint: Path, ritmo: Path, prompt: str, modelo: dict) -> None:
    from rpa_base.edge_gui import EdgeAberto

    print("Freestyle no Edge. Use Ctrl+C no terminal para encerrar.", flush=True)
    for chave, itens, saida in pendentes:
        ids = {item.airbnb_id for item in itens}
        estado = carregar_checkpoint(str(checkpoint))
        envios = estado.setdefault("freestyle_envios", {})
        enviado_em = None if args.reenviar_pendente else envios.get(chave)
        saida.parent.mkdir(parents=True, exist_ok=True)
        if enviado_em is None and not avaliacao_ja_validada(saida, modelo, ids):
            print(f"Com o ChatGPT no Edge em primeiro plano, pressione Shift+J para enviar {saida.name}.", flush=True)
            while True:
                aguardar_inicio_processo(tecla_finalizar=None, mostrar_alerta=False)
                try:
                    edge = EdgeAberto(aguardar_atalho=False)
                    if edge.verificar_chatgpt():
                        break
                    print("Abra o ChatGPT no Edge e pressione Shift+J novamente.", flush=True)
                except RuntimeError as exc:
                    print(f"{exc} Pressione Shift+J novamente quando estiver pronto.", flush=True)
            with TemporaryDirectory(dir=saida.parent) as pasta:
                arquivos, mensagem = preparar_anexos(itens, Path(pasta).resolve(), prompt, saida.name)
                desde_ns = time.time_ns()
                with reservar_lote(ritmo, sem_pausa=True) as registrar_envio:
                    if enviar_lote_gui(edge, arquivos, mensagem, saida, modelo, ids):
                        enviado_em = desde_ns
                        envios[chave] = enviado_em
                        salvar_checkpoint(str(checkpoint), estado)
                        registrar_envio()
                        print(f"{saida.name} enviado.", flush=True)
        if enviado_em is not None:
            aguardar_download_manual(args.downloads, saida, modelo, ids, enviado_em)
        if chave in envios:
            envios.pop(chave, None)
            salvar_checkpoint(str(checkpoint), estado)
        marcar_como_processado(str(checkpoint), chave)
        print(f"Salvo e validado: {saida}", flush=True)


def selecionar_pendentes(grupos, pasta_resultados: Path, checkpoint: Path, modelo: dict, args, fluxo: str,
                         substituidos=None):
    envios = carregar_checkpoint(str(checkpoint)).get("freestyle_envios", {}) if fluxo == "freestyle" and args.executar else {}
    if envios:
        grupos = dict(sorted(grupos.items(), key=lambda grupo: grupo[0] not in envios))
    pendentes = []
    for chave, itens in grupos.items():
        saida = pasta_resultados / f"avaliacao_{chave}.json"
        if saida.is_file():
            try:
                ids = {item.airbnb_id for item in itens}
                validar_saida(saida, modelo, ids, (substituidos or {}).get(chave))
            except SaidaIndisponivel as exc:
                registrar_saida_indisponivel(chave, saida, checkpoint, exc, executar=args.executar)
                continue
            except (ValueError, OSError) as exc:
                print(f"{saida.name}: resultado anterior inválido ({exc}).")
            else:
                print(f"{saida.name}: avaliação já validada.")
                if args.executar:
                    if chave in envios:
                        estado = carregar_checkpoint(str(checkpoint))
                        estado["freestyle_envios"].pop(chave, None)
                        salvar_checkpoint(str(checkpoint), estado)
                    marcar_como_processado(str(checkpoint), chave)
                continue
        envio = f"{len(itens)} chamadas via OpenRouter" if fluxo in FLUXOS_API else f"{2 * len(itens)} anexos"
        print(f"{saida.name}: {len(itens)} imóveis e {envio}.")
        if not args.executar and not args.ordem_lotes:
            for item in itens:
                alertas = " · " + "; ".join(item.prioridade.alertas) if item.prioridade.alertas else ""
                print(f"  {item.airbnb_id} · prioridade {item.prioridade.imovel:+.3f}{alertas}")
        pendentes.append((chave, itens, saida))
        if len(pendentes) == args.limite_lotes:
            break
    return pendentes


def main() -> None:
    args = argumentos()
    if args.login:
        abrir_login_manual(args.navegador, args.perfil)
        return
    ritmo = args.saida / "ritmo-lotes.json"
    with bloquear_execucao(ritmo) if args.executar else nullcontext():
        executar_fila(args, ritmo)


def executar_fila(args, ritmo: Path) -> None:
    viagem = json.loads(args.viagem.read_text(encoding="utf-8-sig")) if args.viagem else {}
    fluxo = args.fluxo or viagem.get("fluxoAvaliacao", "padrao")
    if fluxo not in FLUXOS:
        raise ValueError(f"Use {', '.join(FLUXOS)} em fluxoAvaliacao no viagem.json.")
    if fluxo == "openrouter":
        fluxo = "premium"
    if args.galeria is None:
        args.galeria = viagem.get("galeriaPremium", "captura") if fluxo in FLUXOS_API else "captura"
    if args.galeria not in ("captura", "mosaico", "separadas"):
        raise ValueError("galeriaPremium inválida no viagem.json.")
    if fluxo not in FLUXOS_API and args.galeria != "captura":
        raise ValueError("--galeria mosaico ou separadas exige o fluxo premium ou provisorio.")
    if args.reenviar_pendente and (fluxo != "freestyle" or not args.executar):
        raise ValueError("--reenviar-pendente exige uma execução com --fluxo freestyle.")
    if fluxo == "freestyle" and args.executar and (os.name != "nt" or args.playwright or args.navegador != "msedge"):
        raise ValueError("O fluxo freestyle usa a janela do Microsoft Edge no Windows, pelo modo GUI.")
    fila = ler_fila(args.lotes)
    lotes = fila[1] if fila is not None else lotes_legados(args.lotes)
    if not args.lote:
        prontos_na_fila = {ident for itens in lotes.values() for ident, origem in itens.items() if origem == "prontos"}
        novos = (args.lotes / "prontos").glob("*/dados.json")
        if any(p.parent.name not in prontos_na_fila and args.airbnb_id in (None, p.parent.name) for p in novos):
            raise ValueError("Há pacotes preparados fora da fila. Execute npm run viagem -- organizar <viagem>.")
    if args.ordem_lotes:
        lotes = dict(sorted(lotes.items(), key=lambda grupo: int(grupo[0].split("_")[1])))
    pares = descobrir_pares(args.lotes, lotes, args.lote, args.airbnb_id, viagem)
    if fluxo == "provisorio" and args.galeria == "separadas" and not args.lote and not args.rodada:
        pares.extend(avulsos_com_fotos(args.lotes, viagem, {p.airbnb_id for p in pares}, args.airbnb_id))
    if not pares:
        raise ValueError(f"Nenhum par de dados e galeria corresponde à seleção em {args.lotes}.")
    caminho_prompt = args.prompt
    if fluxo in FLUXOS_API and caminho_prompt.name == "prompt-avaliacao.md":
        alternativa = caminho_prompt.with_name("prompt-avaliacao-api.md")
        if alternativa.is_file():
            caminho_prompt = alternativa
    prompt, modelo = carregar_prompt(caminho_prompt)
    print(f"Prompt de avaliação: {caminho_prompt.name}")
    provisorio = fluxo == "provisorio"
    if fluxo in FLUXOS_API:
        from avaliacao_api import MODELO_OPENROUTER, MODELO_PREMIUM
        args.fluxo = fluxo
        args.modelo_api = MODELO_OPENROUTER if provisorio else MODELO_PREMIUM
        print(f"Fluxo {fluxo}: {args.modelo_api} via OpenRouter. Galeria: {args.galeria}.")
    pasta_resultados = args.saida / "provisorias" if provisorio else args.saida
    if args.rodada:
        pasta_resultados = pasta_resultados / "rodadas" / args.rodada
    checkpoint = args.checkpoint or pasta_resultados / "checkpoint.json"
    grupos: dict[str, list[ParAvaliacao]] = {}
    definitivos = {}
    substituidos = {}
    for par in pares:
        if provisorio and not args.rodada:
            publicado = args.saida.parent / "site" / "avaliacoes" / f"{par.airbnb_id}.json"
            if publicado.is_file():
                item = json.loads(acessar_anexo(publicado.read_text, encoding="utf-8-sig"))
                if (item.get("metodologia_version") == modelo.get("metodologia_version")
                        and item.get("fluxo_avaliacao") != "provisorio"):
                    substituidos.setdefault(par.lote, set()).add(par.airbnb_id)
                    continue
            if par.lote not in definitivos:
                definitivos[par.lote] = set()
                for arq in args.saida.glob(f"avaliacao_{par.lote}*.json"):
                    if not re.fullmatch(rf"avaliacao_{re.escape(par.lote)}(?:_\d+)?\.json", arq.name):
                        continue
                    lote = json.loads(acessar_anexo(arq.read_text, encoding="utf-8-sig"))
                    if lote.get("metodologia_version") == modelo.get("metodologia_version"):
                        definitivos[par.lote].update(h["airbnb_id"] for h in lote["avaliacoes"])
            if par.airbnb_id in definitivos[par.lote]:
                substituidos.setdefault(par.lote, set()).add(par.airbnb_id)
                continue
        chave = f"{par.lote}_{par.airbnb_id}" if args.airbnb_id or par.lote == "avulsa" else par.lote
        grupos.setdefault(chave, []).append(par)
    if fila is None and not args.ordem_lotes:
        grupos = dict(sorted(grupos.items(), key=lambda grupo: -mean(par.prioridade.lote for par in grupo[1])))
        for itens in grupos.values():
            itens.sort(key=lambda par: (-par.prioridade.imovel, par.airbnb_id))

    pendentes = selecionar_pendentes(grupos, pasta_resultados, checkpoint, modelo, args, fluxo, substituidos)
    if not args.executar:
        print(f"{len(pendentes)} lotes pendentes. Saída em {pasta_resultados}.")
        print("Prévia concluída. Use --executar para iniciar as avaliações.")
    elif pendentes:
        if fluxo in FLUXOS_API:
            executar_premium(args, pendentes, checkpoint, prompt, modelo)
        elif fluxo == "freestyle":
            try:
                executar_freestyle(args, pendentes, checkpoint, ritmo, prompt, modelo)
            except PararExecucao:
                print("Execução encerrada pelo usuário.")
        else:
            executar_com_navegador(args, pendentes, checkpoint, ritmo, prompt, modelo)


def entrada_par_api(par: ParAvaliacao, galerias: Galerias | None = None) -> tuple[str, Galeria]:
    dados = json.loads(acessar_anexo(par.dados_json.read_text, encoding="utf-8-sig"))
    dados = preparar_dados_temporarios_api(dados)
    if galerias is None:
        if par.imagem_galeria is None:
            raise ValueError(f"Captura de galeria ausente para {par.airbnb_id}.")
        galeria = acessar_anexo(par.imagem_galeria.read_bytes)
    else:
        dados["galeria"], galeria = galerias.preparar(par.airbnb_id)
    return json.dumps(dados, ensure_ascii=False, separators=(",", ":")), galeria


def avaliar_par_api(par: ParAvaliacao, pasta: Path, cliente: AvaliadorOpenRouter, modelo: dict,
                    assinatura_esperada: str | None = None, galerias: Galerias | None = None,
                    *, entrada: tuple[str, Galeria] | None = None) -> dict:
    dados, galeria = entrada if entrada is not None else entrada_par_api(par, galerias)
    assinatura = cliente.identificar_entrada(dados, galeria)
    if assinatura_esperada is not None and assinatura != assinatura_esperada:
        raise ValueError(f"Os dados ou a galeria de {par.airbnb_id} mudaram durante a rodada.")
    cache = pasta / f"{par.airbnb_id}-{assinatura}.json"
    ids = {par.airbnb_id}
    try:
        return ler_avaliacao(acessar_anexo(cache.read_text, encoding="utf-8-sig"), modelo, ids)
    except (FileNotFoundError, ValueError):
        pass

    try:
        resultado = ler_avaliacao(cliente.avaliar(dados, galeria), modelo, ids)
    except (OSError, ValueError, RuntimeError) as exc:
        raise RuntimeError(f"Imóvel {par.airbnb_id}: {exc}") from exc
    salvar_checkpoint(str(cache), resultado)
    return resultado


def executar_premium(args, pendentes, checkpoint: Path, prompt: str, modelo: dict) -> None:
    from concurrent.futures import ThreadPoolExecutor

    from avaliacao_api import AvaliadorOpenRouter

    chave = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not chave:
        raise RuntimeError("Preencha OPENROUTER_API_KEY em scrapper_inicial/.env.openrouter.local.")
    modelo_router = args.modelo_api
    cliente = AvaliadorOpenRouter(chave, prompt, modelo_de_avaliacao(modelo), args.timeout_resposta, modelo=modelo_router)
    galerias = None
    if args.galeria != "captura":
        from galeria_premium import Galerias
        galerias = Galerias(args.lotes.parent, args.galeria)
    cliente.total_avaliacoes = sum(len(itens) for _, itens, _ in pendentes)

    def processar(itens, saida: Path, _registrar_envio) -> bool:
        pasta = saida.parent / ".openrouter"
        resultados = executor.map(lambda item: avaliar_par_api(item, pasta, cliente, modelo, galerias=galerias), itens)
        lote = {**modelo, "avaliacoes": [resultado["avaliacoes"][0] for resultado in resultados]}
        ids = {item.airbnb_id for item in itens}
        with TemporaryDirectory(dir=saida.parent) as temporaria:
            recebido = Path(temporaria) / saida.name
            recebido.write_text(json.dumps(lote, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            validar_avaliacao(recebido, modelo, ids)
            return gravar_avaliacao(recebido, saida, modelo, ids)

    with ThreadPoolExecutor(max_workers=4) as executor:
        executar_pendentes(pendentes, checkpoint, None, modelo, processar, None, False)
    print(
        f"Resumo OpenRouter: {cliente.chamadas_concluidas} chamadas, "
        f"{cliente.tokens_entrada} tokens de entrada, {cliente.tokens_saida} de saída, "
        f"custo informado US$ {cliente.custo_usd:.6f}.",
        flush=True,
    )


def executar_com_navegador(args, pendentes, checkpoint: Path, ritmo: Path, prompt: str, modelo: dict) -> None:
    if os.name == "nt" and not args.playwright:
        from rpa_base.edge_gui import EdgeAberto

        try:
            edge = EdgeAberto()
            executar_pendentes(
                pendentes, checkpoint, ritmo, modelo,
                lambda itens, saida, envio: processar_lote_gui(edge, itens, prompt, modelo, saida, args, envio),
                lambda: URL_CHATGPT, args.sem_pausa,
            )
        except PararExecucao:
            print("Execução encerrada pelo usuário.")
        return

    from playwright.sync_api import Error as ErroPlaywright, sync_playwright

    with sync_playwright() as playwright:
        try:
            navegador = playwright.chromium.launch_persistent_context(
                str(args.perfil), channel=None if args.navegador == "chromium" else args.navegador,
                headless=False, accept_downloads=True,
            )
        except ErroPlaywright as exc:
            raise RuntimeError(
                f"Falha ao abrir {args.navegador}. Confira se o navegador está instalado e feche as janelas abertas com esse perfil."
            ) from exc
        try:
            pagina = navegador.pages[0] if navegador.pages else navegador.new_page()
            pagina.goto(URL_CHATGPT, wait_until="domcontentloaded")
            aguardar_sessao_chatgpt(pagina)
            executar_pendentes(
                pendentes, checkpoint, ritmo, modelo,
                lambda itens, saida, envio: processar_lote(pagina, itens, prompt, modelo, saida, args, envio),
                lambda: pagina.url, args.sem_pausa,
            )
        finally:
            navegador.close()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("Execução encerrada pelo usuário.")
        raise SystemExit(130)
