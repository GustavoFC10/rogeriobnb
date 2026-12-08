"""Captura automatizada de páginas de anúncios do Airbnb.

Lê os anúncios do arquivo de coleta selecionado e salva, por imóvel,
o texto renderizado, HTML, metadados, imagens encontradas e screenshots.
O navegador roda em modo headless e não requer interação manual.

Instalação:
    python -m pip install playwright pillow
    python -m playwright install chromium

Uso:
    npm run viagem -- capturar <viagem> --limite 10
"""

from __future__ import annotations

import argparse
from io import BytesIO
import json
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from PIL import Image
from playwright.sync_api import (
    Error as PlaywrightError,
    TimeoutError as PlaywrightTimeoutError,
    sync_playwright,
)

if __package__:
    from .preparar_lotes_gpt import (
        MARCADOR_GALERIA, SELETOR_DIALOGO_GALERIA, galeria_completa, localizar_imagem_galeria, metadados_galeria,
    )
else:
    from preparar_lotes_gpt import (
        MARCADOR_GALERIA, SELETOR_DIALOGO_GALERIA, galeria_completa, localizar_imagem_galeria, metadados_galeria,
    )


SINAIS_DE_BLOQUEIO = (
    "captcha",
    "access denied",
    "acesso negado",
    "unusual traffic",
    "tráfego incomum",
    "verify you are human",
    "verifique se você é humano",
    "robot or human",
)


def argumentos() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Captura automaticamente páginas de anúncios do Airbnb."
    )
    parser.add_argument(
        "--entrada",
        type=Path,
        required=True,
        help="JSON da coleta da viagem.",
    )
    parser.add_argument(
        "--saida",
        type=Path,
        required=True,
        help="Pasta de capturas da viagem.",
    )
    parser.add_argument(
        "--limite",
        type=int,
        default=0,
        help="Limita a quantidade processada; 0 significa todos.",
    )
    parser.add_argument(
        "--inicio",
        type=int,
        default=1,
        help="Posição inicial 1-based no JSON de entrada (padrão: 1).",
    )
    parser.add_argument(
        "--airbnb-id",
        type=str,
        help="Processa somente o anúncio com este ID.",
    )
    parser.add_argument("--sem-galeria", action="store_true", help="Refaz só capturas existentes sem galeria validada.")
    parser.add_argument("--listar", action="store_true", help="Lista os anúncios selecionados sem abrir o navegador.")
    parser.add_argument("--debug-galeria", action="store_true", help="Grava diagnóstico e screenshots das tentativas de abrir o tour.")
    parser.add_argument(
        "--intervalo",
        type=float,
        default=3.0,
        help="Pausa em segundos entre anúncios (padrão: 3).",
    )
    parser.add_argument(
        "--timeout",
        type=int,
        default=60000,
        help="Tempo limite de navegação em milissegundos (padrão: 60000).",
    )
    return parser.parse_args()


def carregar_anuncios(caminho: Path) -> list[dict[str, Any]]:
    with caminho.open("r", encoding="utf-8-sig") as arquivo:
        dados = json.load(arquivo)

    anuncios = dados.get("imoveis") if isinstance(dados, dict) else None
    if not isinstance(anuncios, list):
        raise ValueError("O JSON de entrada precisa conter uma lista em 'imoveis'.")

    validos = [item for item in anuncios if isinstance(item, dict) and item.get("url")]
    if not validos:
        raise ValueError("Não encontrei anúncios com URL no JSON de entrada.")
    return validos


def obter_id(anuncio: dict[str, Any], indice: int) -> str:
    airbnb_id = anuncio.get("airbnb_id")
    if airbnb_id:
        return re.sub(r"[^a-zA-Z0-9_-]", "_", str(airbnb_id))

    match = re.search(r"/rooms/(\d+)", str(anuncio.get("url", "")))
    if match:
        return match.group(1)
    return f"anuncio_{indice:03d}"


def extrair_pagina(page: Any) -> dict[str, Any]:
    return page.evaluate(
        """() => ({
            titulo_pagina: document.title,
            url_final: location.href,
            idioma: document.documentElement.lang || null,
            estado_documento: document.readyState,
            texto: document.body ? document.body.innerText : '',
            metadados: [...document.querySelectorAll('meta')].map(m => ({
                nome: m.name || m.getAttribute('property') || m.getAttribute('itemprop'),
                conteudo: m.content
            })).filter(m => m.nome && m.conteudo),
            imagens: [...document.images].map(i => ({
                alt: i.alt || null,
                url: i.currentSrc || i.src || null,
                largura: i.naturalWidth || null,
                altura: i.naturalHeight || null
            })).filter(i => i.url),
            json_ld: [...document.querySelectorAll('script[type="application/ld+json"]')]
                .map(s => s.textContent).filter(Boolean)
        })"""
    )


def determinar_status(http_status: int | None, texto: str, erro: str | None) -> str:
    if erro and not texto.strip():
        return "sem_acesso"

    texto_minusculo = texto.lower()
    if any(sinal in texto_minusculo for sinal in SINAIS_DE_BLOQUEIO):
        return "acesso_parcial_ou_bloqueado"
    if http_status is not None and http_status >= 400:
        return "acesso_parcial_ou_bloqueado"
    if len(texto.strip()) < 500:
        return "acesso_parcial"
    return "acesso_completo"


def url_da_galeria(url_anuncio: str) -> str:
    partes = urlsplit(url_anuncio)
    parametros = dict(parse_qsl(partes.query, keep_blank_values=True))
    parametros["modal"] = "PHOTO_TOUR_SCROLLABLE"
    return urlunsplit(
        (partes.scheme, partes.netloc, partes.path, urlencode(parametros), partes.fragment)
    )


def clicar_por_nome(page: Any, padrao: str, timeout_ms: int = 5000, debug: dict | None = None) -> bool:
    """Clica no primeiro botão cujo nome acessível corresponda ao padrão informado."""
    botao = page.get_by_role("button", name=re.compile(padrao, re.IGNORECASE))
    try:
        quantidade = botao.count()
        visivel = quantidade > 0 and botao.first.is_visible()
        if debug is not None:
            debug.update(encontrados=quantidade, primeiro_visivel=visivel)
        if visivel:
            botao.first.click(timeout=timeout_ms)
            return True
    except PlaywrightError as exc:
        if debug is not None:
            debug["erro"] = str(exc)
    return False


def registrar_debug_galeria(pagina: Any, pasta: Path, etapas: list, nome: str, **dados: Any) -> None:
    partes = urlsplit(pagina.url)
    etapa = {"etapa": nome, "url": urlunsplit((partes.scheme, partes.netloc, partes.path, "", "")),
             "modal_na_url": dict(parse_qsl(partes.query)).get("modal"), **dados}
    etapas.append(etapa)
    try:
        etapa["dom"] = pagina.evaluate("""() => {
            const visivel = el => Boolean(el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
            const rotulo = el => (el.getAttribute('aria-label') || el.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 160);
            return {
                titulo: document.title,
                dialogos: Array.from(document.querySelectorAll('[role="dialog"], dialog, [aria-modal="true"]'),
                    el => ({ rotulo: rotulo(el), visivel: visivel(el) })).slice(0, 15),
                controles: Array.from(document.querySelectorAll('button, a, [role="button"]'),
                    el => ({ rotulo: rotulo(el), visivel: visivel(el), test_id: el.getAttribute('data-testid') }))
                    .filter(el => /foto|photo|galeria|gallery|necess.rio|necessary|tradu|translat/i.test(el.rotulo + ' ' + el.test_id))
                    .slice(0, 25),
                imagens: document.images.length,
            };
        }""")
    except PlaywrightError as exc:
        etapa["erro_dom"] = str(exc)
    try:
        imagem = f"{len(etapas):02d}-{nome}.png"
        pagina.screenshot(path=str(pasta / imagem), timeout=5000)
        etapa["screenshot"] = imagem
    except PlaywrightError as exc:
        etapa["erro_screenshot"] = str(exc)


def capturar_galeria(
    browser: Any,
    url_anuncio: str,
    pasta_anuncio: Path,
    timeout_ms: int,
    pasta_debug: Path | None = None,
) -> dict[str, Any]:
    """Abre o diálogo do tour, rola o seu contêiner e une capturas da tela real."""
    pagina = browser.new_page(
        locale="pt-BR",
        timezone_id="America/Sao_Paulo",
        viewport={"width": 1440, "height": 1200},
    )
    pagina.set_default_navigation_timeout(timeout_ms)
    pagina.set_default_timeout(15000)
    url_galeria = url_da_galeria(url_anuncio)
    resposta = None
    erro = None
    dados_pagina: dict[str, Any] = {}
    passos_rolagem = 0
    dimensoes: dict[str, Any] = {}
    nome_imagem = "galeria_completa.png"
    imagem_salva = False
    galeria_aberta = False
    botao_fotos_clicado = False
    etapas: list[dict[str, Any]] = []
    motivo_rolagem = None
    if pasta_debug:
        pasta_debug.mkdir(parents=True, exist_ok=True)

    try:
        # O parâmetro modal sozinho não abre o tour em todas as sessões. Primeiro
        # carrega o anúncio, resolve o consentimento e aciona o botão da própria página.
        resposta = pagina.goto(url_anuncio, wait_until="domcontentloaded")
        pagina.wait_for_timeout(5000)
        if pasta_debug:
            registrar_debug_galeria(pagina, pasta_debug, etapas, "pagina-anuncio", http=resposta.status if resposta else None)

        debug_cookie = {} if pasta_debug else None
        clicou_cookie = clicar_por_nome(pagina, r"somente o necessário|only necessary", debug=debug_cookie)
        if clicou_cookie:
            pagina.wait_for_timeout(1200)

        debug_botao = {} if pasta_debug else None
        botao_fotos_clicado = clicar_por_nome(pagina, r"mostrar.*fotos|show.*photos", timeout_ms=8000, debug=debug_botao)
        if botao_fotos_clicado:
            pagina.wait_for_timeout(4000)

        dialogo = pagina.locator(SELETOR_DIALOGO_GALERIA).filter(visible=True).first
        dialogo_aberto = dialogo.count() > 0
        if pasta_debug:
            registrar_debug_galeria(pagina, pasta_debug, etapas, "apos-botao", consentimento=debug_cookie,
                                    cookie_clicado=clicou_cookie, botao_fotos=debug_botao,
                                    fotos_clicado=botao_fotos_clicado, seletor=SELETOR_DIALOGO_GALERIA, dialogo_visivel=dialogo_aberto)
        if not dialogo_aberto:
            # O clique pode atualizar a URL sem abrir o modal. Navega explicitamente
            # para a URL com modal=PHOTO_TOUR_SCROLLABLE e confirma o diálogo real.
            resposta = pagina.goto(url_galeria, wait_until="domcontentloaded")
            pagina.wait_for_timeout(5000)
            debug_cookie = {} if pasta_debug else None
            clicou_cookie = clicar_por_nome(pagina, r"somente o necessário|only necessary", debug=debug_cookie)
            if clicou_cookie:
                pagina.wait_for_timeout(1200)
            dialogo_aberto = dialogo.count() > 0
            if pasta_debug:
                registrar_debug_galeria(pagina, pasta_debug, etapas, "apos-url-do-tour", http=resposta.status if resposta else None,
                                        consentimento=debug_cookie, cookie_clicado=clicou_cookie, dialogo_visivel=dialogo_aberto)

        # O body do Airbnb fica travado quando o tour abre como diálogo. A rolagem
        # correta fica no conteúdo dentro do diálogo visível do tour.
        galeria_aberta = dialogo_aberto
        pagina.wait_for_timeout(1200)
        dimensoes = dialogo.evaluate("""(dialogo, marcador) => {
            const candidatos = [dialogo, ...dialogo.querySelectorAll('*')].filter(el => {
                const estilo = getComputedStyle(el);
                const caixa = el.getBoundingClientRect();
                return caixa.width > 100 && caixa.height > 100
                    && el.scrollHeight > el.clientHeight + 80
                    && ['auto', 'scroll', 'hidden'].includes(estilo.overflowY);
            });
            candidatos.sort((a, b) => (b.scrollHeight - b.clientHeight) - (a.scrollHeight - a.clientHeight));
            const scroller = candidatos[0] || dialogo;
            window.__airbnbGalleryScroller = scroller;
            scroller.scrollTop = 0;
            const caixa = scroller.getBoundingClientRect();
            return {
                dialogo_encontrado: true,
                marcador_galeria: dialogo.querySelector(`[data-testid="${marcador}"]`) ? marcador : null,
                rotulo_dialogo: dialogo.getAttribute('aria-label'),
                quantidade_imagens: dialogo.querySelectorAll('img').length,
                scroller_tag: scroller.tagName,
                scroller_classe: String(scroller.className || '').slice(0, 200),
                altura_conteudo: scroller.scrollHeight,
                altura_visivel: scroller.clientHeight,
                max_scroll: Math.max(0, scroller.scrollHeight - scroller.clientHeight),
                candidatos_scroll: candidatos.length,
                scroll_clip: {
                    x: Math.max(0, caixa.left),
                    y: Math.max(0, caixa.top),
                    width: Math.min(innerWidth, caixa.right) - Math.max(0, caixa.left),
                    height: Math.min(innerHeight, caixa.bottom) - Math.max(0, caixa.top)
                }
            };
        }""", MARCADOR_GALERIA) if galeria_aberta else {"dialogo_encontrado": False}

        dados_pagina = extrair_pagina(pagina)
        (pasta_anuncio / "galeria.html").write_text(pagina.content(), encoding="utf-8")

        if galeria_aberta and dimensoes.get("max_scroll", 0) > 0:
            telas: list[tuple[bytes, int]] = []
            sem_avanco = 0
            motivo_rolagem = "limite-de-telas"
            for _ in range(80):
                estado = pagina.evaluate("""() => {
                    const el = window.__airbnbGalleryScroller;
                    return {topo: el.scrollTop, altura: el.scrollHeight, janela: el.clientHeight};
                }""")
                telas.append((pagina.screenshot(clip=dimensoes["scroll_clip"]), round(estado["topo"])))
                maximo = max(0, estado["altura"] - estado["janela"])
                if estado["topo"] >= maximo - 5:
                    pagina.wait_for_timeout(1000)
                    novo_estado = pagina.evaluate("""() => {
                        const el = window.__airbnbGalleryScroller;
                        return {topo: el.scrollTop, altura: el.scrollHeight};
                    }""")
                    if novo_estado["altura"] <= estado["altura"] + 5:
                        motivo_rolagem = "fim-do-tour"
                        break
                    continue

                proximo = min(maximo, estado["topo"] + max(400, int(estado["janela"] * 0.75)))
                pagina.evaluate("topo => { window.__airbnbGalleryScroller.scrollTop = topo; }", proximo)
                pagina.wait_for_timeout(700)
                passos_rolagem += 1
                topo_novo = pagina.evaluate("() => window.__airbnbGalleryScroller.scrollTop")
                if topo_novo <= estado["topo"] + 2:
                    caixa = dialogo.bounding_box()
                    if caixa:
                        pagina.mouse.move(caixa["x"] + caixa["width"] / 2, caixa["y"] + caixa["height"] / 2)
                        pagina.mouse.wheel(0, max(400, int(estado["janela"] * 0.75)))
                        pagina.wait_for_timeout(700)
                        topo_novo = pagina.evaluate("() => window.__airbnbGalleryScroller.scrollTop")
                sem_avanco = sem_avanco + 1 if topo_novo <= estado["topo"] + 2 else 0
                if sem_avanco >= 2:
                    motivo_rolagem = "sem-avanco"
                    break

            dimensoes["telas_capturadas"] = len(telas)
            dimensoes["scroll_final"] = telas[-1][1] if telas else 0
            if telas:
                primeira = Image.open(BytesIO(telas[0][0])).convert("RGB")
                largura, altura = primeira.size
                composta = Image.new("RGB", (largura, altura), "white")
                composta.paste(primeira, (0, 0))
                topo_anterior = telas[0][1]
                fim_composto = altura
                for bytes_tela, topo_atual in telas[1:]:
                    tela = Image.open(BytesIO(bytes_tela)).convert("RGB")
                    deslocamento = max(0, topo_atual - topo_anterior)
                    corte_superior = max(0, altura - deslocamento)
                    if corte_superior < altura:
                        faixa = tela.crop((0, corte_superior, largura, altura))
                        nova = Image.new("RGB", (largura, fim_composto + faixa.height), "white")
                        nova.paste(composta, (0, 0))
                        nova.paste(faixa, (0, fim_composto))
                        composta = nova
                        fim_composto += faixa.height
                    topo_anterior = topo_atual
                composta.save(pasta_anuncio / nome_imagem, optimize=True)
                imagem_salva = True
        elif galeria_aberta:
            motivo_rolagem = "tour-sem-rolagem"
            # Sem área interna rolável, a própria página completa é a captura adequada.
            pagina.screenshot(
                path=str(pasta_anuncio / nome_imagem), full_page=True, timeout=timeout_ms
            )
            imagem_salva = True
        else:
            erro = "O diálogo Tour por fotos não abriu; não foi gerada uma captura de galeria."
    except PlaywrightTimeoutError as exc:
        erro = f"Tempo limite: {exc}"
        try:
            dados_pagina = extrair_pagina(pagina)
        except PlaywrightError:
            pass
    except PlaywrightError as exc:
        erro = str(exc)
        try:
            dados_pagina = extrair_pagina(pagina)
        except PlaywrightError:
            pass
    finally:
        try:
            if pasta_debug:
                registrar_debug_galeria(pagina, pasta_debug, etapas, "resultado", galeria_aberta=galeria_aberta,
                                        imagem_salva=imagem_salva, motivo_rolagem=motivo_rolagem,
                                        passos_rolagem=passos_rolagem, dimensoes=dimensoes, erro=erro)
                try:
                    (pasta_debug / "pagina-final.html").write_text(pagina.content(), encoding="utf-8")
                except PlaywrightError as exc:
                    etapas[-1]["erro_html"] = str(exc)
        finally:
            pagina.close()

    status_galeria = determinar_status(
        resposta.status if resposta else None,
        dados_pagina.get("texto", ""),
        erro,
    )
    if not galeria_aberta and status_galeria == "acesso_completo":
        status_galeria = "acesso_parcial"
    if not imagem_salva and status_galeria == "acesso_completo":
        status_galeria = "acesso_parcial"
    if pasta_debug:
        etapas[-1]["status_galeria"] = status_galeria
        caminho_debug = pasta_debug / "diagnostico.json"
        caminho_debug.write_text(json.dumps(etapas, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"    Debug da galeria: {caminho_debug}")

    return {
        "url_solicitada": url_galeria,
        "url_final": dados_pagina.get("url_final"),
        "status_http": resposta.status if resposta else None,
        "status_captura": status_galeria,
        "erro": erro,
        "galeria_aberta": galeria_aberta,
        "botao_fotos_clicado": botao_fotos_clicado,
        "pagina": dados_pagina,
        "rolagens_para_carregar_imagens": passos_rolagem,
        "dimensoes_documento": dimensoes,
        "imagem_completa": nome_imagem if imagem_salva else None,
        "html": "galeria.html" if (pasta_anuncio / "galeria.html").exists() else None,
    }


def capturar_anuncio(
    browser: Any,
    anuncio: dict[str, Any],
    indice: int,
    total: int,
    pasta_saida: Path,
    timeout_ms: int,
    pasta_debug: Path | None = None,
) -> dict[str, Any]:
    airbnb_id = obter_id(anuncio, indice)
    pasta_anuncio = pasta_saida / airbnb_id
    pasta_anuncio.mkdir(parents=True, exist_ok=True)

    pagina = browser.new_page(
        locale="pt-BR",
        timezone_id="America/Sao_Paulo",
        viewport={"width": 1440, "height": 1000},
    )
    pagina.set_default_navigation_timeout(timeout_ms)
    pagina.set_default_timeout(15000)

    resposta = None
    erro = None
    html = ""
    captura_pagina: dict[str, Any] = {}

    print(f"[{indice}/{total}] {airbnb_id} - {anuncio.get('titulo', '')}")
    try:
        resposta = pagina.goto(str(anuncio["url"]), wait_until="domcontentloaded")
        # Dá tempo para conteúdo dinâmico e chamadas iniciais terminarem.
        pagina.wait_for_timeout(5000)

        # Rola gradualmente para carregar imagens e seções com carregamento tardio.
        altura_anterior = 0
        estavel = 0
        for _ in range(30):
            altura = pagina.evaluate("document.body ? document.body.scrollHeight : 0")
            if altura == altura_anterior:
                estavel += 1
                if estavel >= 3:
                    break
            else:
                estavel = 0
                altura_anterior = altura
            pagina.evaluate("window.scrollBy(0, Math.max(700, window.innerHeight * 0.8))")
            pagina.wait_for_timeout(350)

        pagina.evaluate("window.scrollTo(0, 0)")
        pagina.wait_for_timeout(500)
        captura_pagina = extrair_pagina(pagina)
        html = pagina.content()

        pagina.screenshot(path=str(pasta_anuncio / "tela_inicial.png"))
        pagina.screenshot(
            path=str(pasta_anuncio / "pagina_completa.png"),
            full_page=True,
            timeout=timeout_ms,
        )
    except PlaywrightTimeoutError as exc:
        erro = f"Tempo limite: {exc}"
        try:
            captura_pagina = extrair_pagina(pagina)
            html = pagina.content()
            pagina.screenshot(path=str(pasta_anuncio / "tela_apos_timeout.png"))
        except PlaywrightError:
            pass
    except PlaywrightError as exc:
        erro = str(exc)
        try:
            captura_pagina = extrair_pagina(pagina)
            html = pagina.content()
            pagina.screenshot(path=str(pasta_anuncio / "tela_apos_erro.png"))
        except PlaywrightError:
            pass
    finally:
        pagina.close()

    http_status = resposta.status if resposta else None
    texto = captura_pagina.get("texto", "")
    status = determinar_status(http_status, texto, erro)

    galeria = capturar_galeria(
        browser=browser,
        url_anuncio=str(anuncio["url"]),
        pasta_anuncio=pasta_anuncio,
        timeout_ms=timeout_ms,
        pasta_debug=pasta_debug,
    )

    (pasta_anuncio / "pagina.html").write_text(html, encoding="utf-8")
    registro = {
        "airbnb_id": airbnb_id,
        "capturado_em_utc": datetime.now(timezone.utc).isoformat(),
        "status_captura": status,
        "status_http": http_status,
        "url_solicitada": anuncio.get("url"),
        "erro": erro,
        "registro_original": anuncio,
        "pagina": captura_pagina,
        "galeria": galeria,
        "arquivos": {
            "html": "pagina.html",
            "screenshot_inicial": "tela_inicial.png" if (pasta_anuncio / "tela_inicial.png").exists() else None,
            "screenshot_completa": "pagina_completa.png" if (pasta_anuncio / "pagina_completa.png").exists() else None,
            "imagem_galeria_completa": galeria["imagem_completa"],
            "html_galeria": galeria["html"],
        },
    }
    (pasta_anuncio / "captura.json").write_text(
        json.dumps(registro, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(f"    {status} (HTTP {http_status if http_status is not None else 'sem resposta'})")
    return {
        "airbnb_id": airbnb_id,
        "url": anuncio.get("url"),
        "status_captura": status,
        "status_galeria": galeria["status_captura"],
        "erro_galeria": galeria["erro"],
        **({"debug_galeria": str(pasta_debug / "diagnostico.json")} if pasta_debug else {}),
        "rolagens_para_carregar_galeria": galeria["rolagens_para_carregar_imagens"],
        "dimensoes_galeria": galeria["dimensoes_documento"],
        "status_http": http_status,
        "erro": erro,
        "pasta": str(pasta_anuncio),
    }


def tem_galeria_validada(pasta: Path) -> bool:
    captura = json.loads((pasta / "captura.json").read_text(encoding="utf-8-sig"))
    imagem = localizar_imagem_galeria(captura, pasta)
    return galeria_completa(captura, imagem, pasta / "galeria.html") and metadados_galeria(imagem) is not None


def recapturar_galeria(pasta_saida: Path, **kwargs) -> dict[str, Any]:
    with TemporaryDirectory(dir=pasta_saida) as temporario:
        resultado = capturar_anuncio(pasta_saida=Path(temporario), **kwargs)
        nova = Path(resultado["pasta"])
        destino = pasta_saida / resultado["airbnb_id"]
        recuperada = tem_galeria_validada(nova)
        if recuperada:
            for arquivo in nova.iterdir():
                if arquivo.is_file() and arquivo.name != "captura.json":
                    arquivo.replace(destino / arquivo.name)
            (nova / "captura.json").replace(destino / "captura.json")
        else:
            print("    Galeria ainda pendente. Captura anterior preservada.")
        return {**resultado, "pasta": str(destino), "galeria_recuperada": recuperada}


def main() -> None:
    args = argumentos()
    iniciado_em = datetime.now(timezone.utc).isoformat()
    caminho_entrada = args.entrada.resolve()
    pasta_saida = args.saida.resolve()

    anuncios = carregar_anuncios(caminho_entrada)
    total_anuncios = len(anuncios)
    indice_inicial = args.inicio
    if args.airbnb_id:
        anuncios = [item for item in anuncios if str(item.get("airbnb_id")) == args.airbnb_id]
        if not anuncios:
            raise ValueError(f"Não encontrei o airbnb_id {args.airbnb_id} no JSON de entrada.")
        total_anuncios = len(anuncios)
        indice_inicial = 1
    else:
        if args.inicio < 1:
            raise ValueError("--inicio precisa ser 1 ou maior.")
        anuncios = anuncios[args.inicio - 1 :]
    if args.sem_galeria:
        pendentes = []
        for indice, anuncio in enumerate(anuncios, start=indice_inicial):
            pasta = pasta_saida / obter_id(anuncio, indice)
            if (pasta / "captura.json").is_file() and not tem_galeria_validada(pasta):
                pendentes.append({**anuncio, "airbnb_id": pasta.name})
        anuncios = pendentes
        indice_inicial = 1
        total_anuncios = len(anuncios)
    if args.limite > 0:
        anuncios = anuncios[: args.limite]
    if args.listar:
        for indice, anuncio in enumerate(anuncios, start=indice_inicial):
            print(f"{obter_id(anuncio, indice)} - {anuncio.get('titulo', '')}")
        print(f"Selecionados: {len(anuncios)} anúncios.")
        return
    if not anuncios:
        print("Nenhum anúncio selecionado.")
        return
    pasta_saida.mkdir(parents=True, exist_ok=True)
    capturar = recapturar_galeria if args.sem_galeria else capturar_anuncio
    sessao_debug = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")

    resultados: list[dict[str, Any]] = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        try:
            for indice, anuncio in enumerate(anuncios, start=indice_inicial):
                pasta_debug = pasta_saida / "debug-galeria" / obter_id(anuncio, indice) / sessao_debug if args.debug_galeria else None
                resultado = capturar(
                    browser=browser,
                    anuncio=anuncio,
                    indice=indice,
                    total=total_anuncios,
                    pasta_saida=pasta_saida,
                    timeout_ms=args.timeout,
                    pasta_debug=pasta_debug,
                )
                resultados.append(resultado)
                if indice < len(anuncios) and args.intervalo > 0:
                    time.sleep(args.intervalo)
        finally:
            browser.close()

    manifesto = {
        "entrada": str(caminho_entrada),
        "saida": str(pasta_saida),
        "iniciado_em_utc": iniciado_em,
        "finalizado_em_utc": datetime.now(timezone.utc).isoformat(),
        "total_processado": len(resultados),
        "contagem_por_status": {
            status: sum(1 for item in resultados if item["status_captura"] == status)
            for status in sorted({item["status_captura"] for item in resultados})
        },
        "resultados": resultados,
    }
    caminho_manifesto = pasta_saida / ("manifesto-recaptura.json" if args.sem_galeria else "manifesto.json")
    caminho_manifesto.write_text(
        json.dumps(manifesto, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"Concluído: {len(resultados)} anúncios. Manifesto: {caminho_manifesto}")


if __name__ == "__main__":
    sys.stdout.reconfigure(errors="replace")
    main()
