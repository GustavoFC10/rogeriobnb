"""Scraper 0. Reúne links dos resultados de busca do Airbnb por cidade."""

from __future__ import annotations

import argparse
import json
import math
import re
from datetime import date
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import parse_qs, quote, urlencode, urlsplit

from playwright.sync_api import Error as PlaywrightError, Page, TimeoutError as PlaywrightTimeoutError, sync_playwright


AIRBNB = "https://www.airbnb.com.br"
HOSTS_AIRBNB = {"airbnb.com.br", "www.airbnb.com.br", "airbnb.com", "www.airbnb.com"}
FILTROS_NUMERICOS = {
    "quartos_min": "min_bedrooms",
    "camas_min": "min_beds",
    "banheiros_min": "min_bathrooms",
    "preco_min_brl": "price_min",
    "preco_max_brl": "price_max",
}
TIPOS_ESPACO = {
    "inteiro": "Entire home/apt",
    "privativo": "Private room",
    "compartilhado": "Shared room",
    "hotel": "Hotel room",
}
DATAS_E_HOSPEDES = {"checkin": "check_in", "checkout": "check_out", "hospedes": "adults"}
DATAS_NA_PAGINACAO = {"check_in": "checkin", "check_out": "checkout"}
PARAMETROS_RESERVADOS = {
    "query", "currency", "adults", "children", "infants", "pets", "guests",
    "check_in", "check_out", "items_offset", "cursor", "place_id",
} | set(FILTROS_NUMERICOS.values()) | set(DATAS_NA_PAGINACAO.values()) | {"room_types[]", "amenities[]"}
SELETOR_ANUNCIOS = 'main a[href*="/rooms/"], [role="main"] a[href*="/rooms/"]'
PROXIMA_PAGINA = re.compile(r"^(?:próxim[ao](?: página)?|página seguinte|avançar|next(?: page)?)$", re.I)
NAVEGACAO_RESULTADOS = re.compile(r"paginação|pagination", re.I)
SEM_RESULTADOS = re.compile(
    r"nenhuma hospedagem encontrada|nenhum resultado encontrado|nenhuma acomodação encontrada|"
    r"não encontramos (?:nenhuma|acomodações|resultados)|não há acomodações disponíveis|"
    r"no results found|no (?:homes|stays|listings) found|no exact matches",
    re.I,
)
ACESSO_INTERROMPIDO = re.compile(
    r"access denied|acesso negado|verifique se você é humano|verify you are human|"
    r"unusual traffic|tráfego incomum|pardon our interruption",
    re.I,
)


def ler_objeto(caminho: Path) -> dict:
    dados = json.loads(caminho.read_text(encoding="utf-8-sig"))
    if not isinstance(dados, dict):
        raise ValueError(f"{caminho} deve conter um objeto JSON.")
    return dados


def ler_busca(caminho: Path, viagem: dict) -> tuple[list[str], dict, dict]:
    busca = ler_objeto(caminho)
    campos_desconhecidos = busca.keys() - {"cidades", "filtros", "parametros_airbnb"}
    if campos_desconhecidos:
        raise ValueError(f"Campos desconhecidos em {caminho}: {', '.join(sorted(campos_desconhecidos))}.")
    cidades = busca.get("cidades")
    if not isinstance(cidades, list) or not cidades or any(not isinstance(c, str) or not c.strip() for c in cidades):
        raise ValueError("Informe ao menos uma cidade em 'cidades', de preferência com estado e país.")
    cidades = list({cidade.strip().casefold(): cidade.strip() for cidade in cidades}.values())

    filtros = busca.get("filtros", {})
    extras = busca.get("parametros_airbnb", {})
    if not isinstance(filtros, dict) or not isinstance(extras, dict):
        raise ValueError("'filtros' e 'parametros_airbnb' devem ser objetos JSON.")
    desconhecidos = filtros.keys() - DATAS_E_HOSPEDES.keys() - FILTROS_NUMERICOS.keys() - {"tipos_espaco", "comodidades_ids"}
    if desconhecidos:
        raise ValueError(f"Filtros desconhecidos: {', '.join(sorted(desconhecidos))}.")
    contexto = {campo: filtros.get(campo, viagem.get(campo)) for campo in DATAS_E_HOSPEDES}
    contexto["teto_total_brl"] = viagem.get("teto_total_brl")
    datas = []
    for campo in ("checkin", "checkout"):
        valor = contexto[campo]
        if not isinstance(valor, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", valor):
            raise ValueError(f"Informe '{campo}' no formato AAAA-MM-DD.")
        datas.append(date.fromisoformat(valor))
    if datas[0] >= datas[1]:
        raise ValueError("O checkout deve ocorrer após o check-in.")
    if type(contexto["hospedes"]) is not int or contexto["hospedes"] < 1:
        raise ValueError("'hospedes' deve ser um número inteiro positivo de adultos.")

    parametros = {chave: contexto[campo] for campo, chave in DATAS_E_HOSPEDES.items()}
    parametros["currency"] = "BRL"
    for campo, chave in FILTROS_NUMERICOS.items():
        if campo not in filtros:
            continue
        valor = filtros[campo]
        if type(valor) not in (int, float) or not math.isfinite(valor) or valor < 0:
            raise ValueError(f"'{campo}' deve ser um número não negativo.")
        if campo in {"quartos_min", "camas_min"} and type(valor) is not int:
            raise ValueError(f"'{campo}' deve ser um número inteiro.")
        parametros[chave] = valor
    if parametros.get("price_min", 0) > parametros.get("price_max", math.inf):
        raise ValueError("'preco_min_brl' deve ser menor ou igual a 'preco_max_brl'.")

    tipos = filtros.get("tipos_espaco", [])
    if not isinstance(tipos, list) or any(not isinstance(t, str) or t not in TIPOS_ESPACO for t in tipos):
        raise ValueError(f"'tipos_espaco' aceita: {', '.join(TIPOS_ESPACO)}.")
    if tipos:
        parametros["room_types[]"] = list(dict.fromkeys(TIPOS_ESPACO[tipo] for tipo in tipos))
    comodidades = filtros.get("comodidades_ids", [])
    if not isinstance(comodidades, list) or any(type(i) is not int or i < 1 for i in comodidades):
        raise ValueError("'comodidades_ids' deve ser uma lista de IDs numéricos positivos do Airbnb.")
    if comodidades:
        parametros["amenities[]"] = list(dict.fromkeys(comodidades))

    for chave, valor in extras.items():
        if not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]*(?:\[\])?", chave) or chave in PARAMETROS_RESERVADOS:
            raise ValueError(f"Parâmetro adicional inválido ou reservado: {chave}.")
        valores = valor if isinstance(valor, list) else [valor]
        if not valores or any(type(v) not in (str, int, float, bool) or isinstance(v, float) and not math.isfinite(v) for v in valores):
            raise ValueError(f"Use texto, número, true/false ou uma lista desses valores em '{chave}'.")
        parametros[chave] = [str(v).lower() if isinstance(v, bool) else v for v in valores]
    return cidades, parametros, contexto


def url_busca(cidade: str, parametros: dict) -> str:
    destino = quote("--".join("-".join(regiao.split()) for regiao in cidade.split(",") if regiao.strip()), safe="")
    return f"{AIRBNB}/s/{destino}/homes?{urlencode({'query': cidade, **parametros}, doseq=True)}"


def links_anuncios(hrefs: list[str]) -> list[str]:
    ids = {}
    for href in hrefs:
        url = urlsplit(href)
        caminho = re.fullmatch(r"/rooms/([0-9]+)/?", url.path)
        if url.scheme == "https" and url.hostname in HOSTS_AIRBNB and caminho:
            ids[caminho[1]] = None
    return list(ids)


def conferir_pagina(pagina: Page, parametros: dict) -> None:
    url = urlsplit(pagina.url)
    if url.scheme != "https" or url.hostname not in HOSTS_AIRBNB or not re.fullmatch(r"/s/.+/homes/?", url.path):
        raise ValueError(f"O Airbnb redirecionou a busca para uma página inesperada: {pagina.url}")
    recebidos = parse_qs(url.query)
    # A moeda pode ser aplicada à sessão sem permanecer na URL da busca.
    for chave, valor in parametros.items():
        if chave == "currency":
            continue
        valores = valor if isinstance(valor, list) else [valor]
        valores_url = recebidos.get(chave, recebidos.get(DATAS_NA_PAGINACAO.get(chave), []))
        if not set(map(str, valores)).issubset(valores_url):
            raise ValueError(f"O Airbnb não manteve '{chave}' na URL da busca. Confira o filtro no navegador.")


def buscar_cidade(pagina: Page, cidade: str, parametros: dict, limite: int | None) -> tuple[list[str], int, bool]:
    resposta = pagina.goto(url_busca(cidade, parametros), wait_until="domcontentloaded")
    if resposta is not None and resposta.status >= 400:
        raise ValueError(f"O Airbnb respondeu HTTP {resposta.status} na busca por {cidade}.")
    resultados = pagina.locator(SELETOR_ANUNCIOS)
    sem_resultados = pagina.get_by_text(SEM_RESULTADOS)
    acesso_interrompido = pagina.get_by_text(ACESSO_INTERROMPIDO)
    paginador = pagina.get_by_role("navigation", name=NAVEGACAO_RESULTADOS)
    proximos = pagina.locator('a[rel~="next"][href]').or_(paginador.get_by_role("link", name=PROXIMA_PAGINA)).or_(
        paginador.get_by_role("button", name=PROXIMA_PAGINA)
    )
    ids = {}
    paginas_vistas = set()
    while True:
        resultados.or_(sem_resultados).or_(acesso_interrompido).filter(visible=True).first.wait_for()
        if acesso_interrompido.first.is_visible():
            raise ValueError(f"O Airbnb interrompeu o acesso durante a busca por {cidade}.")
        conferir_pagina(pagina, parametros)
        if resultados.first.is_visible() and not paginador.count():
            try:
                paginador.first.wait_for(timeout=5000)
            except PlaywrightTimeoutError:
                pass
        # O Airbnb pode renderizar os primeiros cards antes de terminar a lista.
        hrefs = pagina.evaluate(
            """async seletor => {
                const ler = () => [...document.querySelectorAll(seletor)]
                    .filter(link => link.getClientRects().length).map(link => link.href);
                let links = ler();
                let ultimaMudanca = performance.now();
                const prazo = ultimaMudanca + 5000;
                while (performance.now() < prazo && performance.now() - ultimaMudanca < 1200) {
                    await new Promise(resolve => setTimeout(resolve, 200));
                    const atuais = ler();
                    if (JSON.stringify(atuais) !== JSON.stringify(links)) {
                        links = atuais;
                        ultimaMudanca = performance.now();
                    }
                }
                return links;
            }""",
            SELETOR_ANUNCIOS,
        )
        ids_pagina = links_anuncios(hrefs)
        if not ids_pagina and not sem_resultados.first.is_visible():
            raise ValueError(f"A busca por {cidade} abriu sem links reconhecíveis ou indicação de busca vazia.")
        assinatura = (pagina.url, tuple(ids_pagina))
        if assinatura in paginas_vistas:
            raise ValueError(f"A paginação de {cidade} retornou a uma página já coletada.")
        paginas_vistas.add(assinatura)
        ids.update(dict.fromkeys(ids_pagina))
        numero = len(paginas_vistas)
        print(f"{cidade} · página {numero} · {len(ids_pagina)} anúncios", flush=True)

        proximo = proximos.filter(visible=True).first
        if not proximo.count() or not proximo.is_enabled():
            return list(ids), numero, False
        if limite is not None and numero >= limite:
            return list(ids), numero, True
        proximo.click()
        pagina.wait_for_function(
            """({seletor, anteriores}) => {
                const links = [...document.querySelectorAll(seletor)].filter(link => link.getClientRects().length);
                return links.some(link => !anteriores.includes(link.href));
            }""",
            arg={"seletor": SELETOR_ANUNCIOS, "anteriores": hrefs},
        )


def gravar_coleta(saida: Path, dados: dict, substituir: bool) -> None:
    saida.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=saida.parent, delete=False) as arquivo:
        temporario = Path(arquivo.name)
    try:
        temporario.write_text(json.dumps(dados, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        if substituir:
            temporario.replace(saida)
        else:
            saida.hardlink_to(temporario)
    finally:
        temporario.unlink(missing_ok=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", required=True, type=Path, help="JSON preenchido com as cidades e os filtros.")
    parser.add_argument("--viagem", required=True, type=Path, help="Configuração padrão da viagem.")
    parser.add_argument("--saida", required=True, type=Path, help="Arquivo JSON da coleta.")
    parser.add_argument("--listar", action="store_true", help="Mostra as buscas sem abrir o navegador ou gravar.")
    parser.add_argument("--visivel", action="store_true", help="Abre a janela do Chromium.")
    parser.add_argument("--limite-paginas", type=int, help="Máximo de páginas por cidade.")
    parser.add_argument("--timeout", type=int, default=60_000, help="Tempo limite de navegação em milissegundos.")
    parser.add_argument("--substituir", action="store_true", help="Substitui um arquivo de coleta existente.")
    args = parser.parse_args()

    gravada = False
    try:
        if args.timeout < 1 or args.limite_paginas is not None and args.limite_paginas < 1:
            raise ValueError("Informe valores positivos para --timeout e --limite-paginas.")
        viagem = ler_objeto(args.viagem)
        cidades, parametros, contexto = ler_busca(args.config, viagem)
        if args.listar:
            for cidade in cidades:
                print(f"{cidade}\n{url_busca(cidade, parametros)}")
            return
        if args.saida.resolve() in {args.config.resolve(), args.viagem.resolve()}:
            raise ValueError("Escolha um arquivo de saída diferente das configurações.")
        if args.saida.exists() and not args.substituir:
            raise ValueError(f"{args.saida} já existe. Use --saida para gravar em outro arquivo ou --substituir para refazer a coleta.")
        imoveis = {}
        fontes = []
        reserva = urlencode({chave: parametros[chave] for chave in (*DATAS_E_HOSPEDES.values(), "currency")})
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=not args.visivel)
            try:
                pagina = browser.new_page(locale="pt-BR", viewport={"width": 1440, "height": 1000})
                pagina.set_default_timeout(args.timeout)
                for indice, cidade in enumerate(cidades, start=1):
                    ids, paginas, limitada = buscar_cidade(pagina, cidade, parametros, args.limite_paginas)
                    fontes.append({"cidade": cidade, "paginas": paginas, "anuncios": len(ids), "limitada": limitada})
                    for id_anuncio in ids:
                        imoveis.setdefault(id_anuncio, {
                            "airbnb_id": id_anuncio,
                            "url": f"{AIRBNB}/rooms/{id_anuncio}?{reserva}",
                        })
                    gravar_coleta(args.saida, {
                        "metadados": {
                            "local": viagem.get("local"),
                            **contexto,
                            "status": "concluida" if indice == len(cidades) else "parcial",
                            "total_buscas_planejadas": len(cidades),
                            "total_registros_unicos": len(imoveis),
                            "buscas": fontes,
                        },
                        "imoveis": list(imoveis.values()),
                    }, args.substituir or gravada)
                    gravada = True
                    print(f"{cidade} · {indice}/{len(cidades)} destinos · {len(imoveis)} imóveis únicos salvos em {args.saida}.", flush=True)
            finally:
                browser.close()
        if not imoveis:
            raise ValueError("As buscas terminaram sem links de imóveis.")
        print(f"Coleta concluída com {len(imoveis)} imóveis únicos.")
    except KeyboardInterrupt:
        mensagem = f" Coleta parcial disponível em {args.saida}." if gravada else ""
        parser.exit(130, f"Coleta interrompida.{mensagem}\n")
    except (ValueError, OSError, PlaywrightError) as erro:
        parser.exit(1, f"Falha na coleta: {erro}\n")


if __name__ == "__main__":
    main()
