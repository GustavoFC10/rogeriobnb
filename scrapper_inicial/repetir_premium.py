"""Repete a seleção de uma rodada premium sem alterar a fila ou publicar resultados."""
import argparse
import csv
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from statistics import mean

from avaliacao_api import AvaliadorOpenRouter, MODELO_SOL
from galeria_premium import FORMATOS, Galerias
from rpa_base.cache import salvar_checkpoint
from scraper_chatgpt_avaliacao import (
    avaliar_par_api, bloquear_execucao, carregar_prompt, descobrir_pares,
    entrada_par_api, ler_avaliacao, modelo_de_avaliacao,
)


def ler(arquivo):
    return json.loads(arquivo.read_text(encoding="utf-8-sig"))


def carregar_base(pasta, modelo):
    manifesto = ler(pasta / "manifesto.json")
    ids = manifesto["selected_ids"]
    if (manifesto["status"] != "completed" or not ids or len(set(ids)) != len(ids)
            or len(ids) != manifesto["requested_count"] or len(ids) != manifesto["result_count"]
            or not all(isinstance(i, str) and i.isdecimal() for i in ids)):
        raise ValueError("A base precisa estar completa, com IDs únicos e contagens consistentes.")
    resultados = {}
    for ident in ids:
        arquivos = list((pasta / ".openrouter").glob(f"{ident}-*.json"))
        if len(arquivos) != 1:
            raise ValueError(f"Esperava uma avaliação original para {ident}.")
        texto = arquivos[0].read_text(encoding="utf-8-sig")
        resultados[ident] = ler_avaliacao(texto, modelo, {ident})["avaliacoes"][0]
    return manifesto, resultados


def comparar(destino, base, novos):
    if set(base) != set(novos):
        raise ValueError("As rodadas têm imóveis diferentes.")
    resumo = {}
    with (destino / "comparacao.csv").open("w", encoding="utf-8-sig", newline="") as arquivo:
        tabela = csv.writer(arquivo, delimiter=";")
        tabela.writerow(["airbnb_id", "criterio", "anterior", "nova", "variacao",
                         "negativos_antes", "negativos_depois"])
        for criterio in next(iter(base.values()))["criterios"]:
            pares = []
            for ident, anterior in base.items():
                a = anterior["criterios"][criterio]
                b = novos[ident]["criterios"][criterio]
                x, y = a["nota"], b["nota"]
                delta = None
                if x is not None and y is not None:
                    pares.append((x, y))
                    delta = y - x
                tabela.writerow([ident, criterio, x, y, delta, " | ".join(a["pontos_negativos"]),
                                 " | ".join(b["pontos_negativos"])])
            resumo[criterio] = {"pares": len(pares)}
            if pares:
                resumo[criterio].update(
                    anterior=mean(x for x, y in pares), nova=mean(y for x, y in pares),
                    variacao=mean(y - x for x, y in pares),
                    variacao_absoluta_media=mean(abs(y - x) for x, y in pares),
                )
    salvar_checkpoint(str(destino / "comparacao.json"), resumo)
    print(json.dumps(resumo, ensure_ascii=False, indent=2))


def selecionar_restantes(viagem, feitos, ate_lote=None):
    publicados = {}
    for arquivo in sorted((viagem / "site/avaliacoes").glob("*.json")):
        item = ler(arquivo)
        if not arquivo.stem.isdecimal() or item["airbnb_id"] != arquivo.stem:
            raise ValueError(f"ID divergente em {arquivo}.")
        publicados[arquivo.stem] = item
    if ate_lote is not None:
        lotes = ler(viagem / "pacotes/fila-avaliacao.json")["lotes"]
        numeros = {int(nome.removeprefix("lote_")): itens for nome, itens in lotes.items()}
        if ate_lote not in numeros:
            raise ValueError(f"Lote {ate_lote} não encontrado na fila.")
        ids = {i for numero, itens in numeros.items() if numero <= ate_lote for i in itens}
        if not publicados.keys() <= {i for itens in numeros.values() for i in itens}:
            raise ValueError("Há avaliações publicadas sem lote na fila.")
        print(f"Até o lote {ate_lote}. Fora do recorte: {len(publicados.keys() - ids)} publicados.")
        publicados = {i: h for i, h in publicados.items() if i in ids}
    if not set(feitos).issubset(publicados):
        raise ValueError("A rodada base contém imóveis fora da avaliação publicada.")
    restantes = {i: h for i, h in publicados.items() if i not in feitos}
    print(f"{len(publicados)} publicados, {len(feitos)} já avaliados, {len(restantes)} restantes.")
    return restantes


def repetir(viagem, origem, destino, executar, formato=None, restantes=False, ate_lote=None, comparar_modelo=None):
    caminho = (origem if restantes or comparar_modelo else viagem) / "prompt-avaliacao-api.md"
    prompt, modelo = carregar_prompt(caminho)
    anterior, base = carregar_base(origem, modelo)
    if restantes or comparar_modelo:
        if sha256(prompt.encode()).hexdigest() != anterior["prompt_sha256"]:
            raise ValueError("A cópia do prompt não corresponde à rodada base.")
        original = anterior.get("formato_galeria", "captura")
        if formato and formato != original:
            raise ValueError("Use o mesmo formato de galeria da rodada base.")
        formato = original
    if restantes:
        base = selecionar_restantes(viagem, base, ate_lote)
        if not base:
            return
    parametros = ler(viagem / "viagem.json")
    formato = formato or parametros.get("galeriaPremium", "captura")
    if formato not in FORMATOS:
        raise ValueError("galeriaPremium inválida no viagem.json.")
    pares = descobrir_pares(viagem / "pacotes", {"amostra": dict.fromkeys(base, "prontos")},
                            None, None, parametros)
    chave = os.environ.get("OPENROUTER_API_KEY", "").strip()
    cliente = AvaliadorOpenRouter(chave, prompt, modelo_de_avaliacao(modelo), 900, modelo=comparar_modelo or anterior["model"])
    arquivo = destino / "manifesto.json"
    estado = ler(arquivo) if arquivo.exists() else {}
    if estado and estado.get("formato_galeria", "captura") != formato:
        raise ValueError("O formato da galeria mudou. Use outro nome de rodada.")
    galerias = Galerias(viagem, formato) if formato != "captura" else None
    if galerias:
        ausentes = [i for i in base if not galerias.indice.get(i)]
        if ausentes:
            raise ValueError(f"Sem fotos no índice para {ausentes}.")
    config = dict(base=origem.name, model=cliente.modelo, selected_ids=list(base),
                  requested_count=len(base), prompt=caminho.name,
                  prompt_sha256=sha256(prompt.encode()).hexdigest())
    if cliente.modelo == MODELO_SOL:
        config["reasoning_effort"] = cliente.opcoes["reasoning"]["effort"]
    if galerias:
        config["formato_galeria"] = formato
        print(f"{sum(len(galerias.indice[i]) for i in base)} fotos no índice. Formato: {formato}.")
    entradas = estado.get("entradas", {})
    if restantes:
        # Fixe a seleção e os dados locais sem baixar todas as galerias antes da primeira chamada.
        assinatura = sha256(json.dumps(base, sort_keys=True).encode())
        for par in pares:
            assinatura.update(par.dados_json.read_bytes())
            if galerias:
                assinatura.update(json.dumps(galerias.indice[par.airbnb_id], sort_keys=True).encode())
            else:
                assinatura.update(par.imagem_galeria.read_bytes())
        config.update(restantes=True, ate_lote=ate_lote, referencia_sha256=assinatura.hexdigest())
    elif not executar and galerias:
        print("Prévia local. Use --executar para baixar as fotos e avaliar.")
        return
    else:
        entradas = {}
        referencia = (AvaliadorOpenRouter("", prompt, modelo_de_avaliacao(modelo), 900, modelo=anterior["model"])
                      if comparar_modelo and anterior.get("entradas") else None)
        for numero, par in enumerate(pares, 1):
            if galerias:
                print(f"Preparando fotos {numero}/{len(pares)}: {par.airbnb_id}", flush=True)
            entrada = entrada_par_api(par, galerias)
            if referencia and referencia.identificar_entrada(*entrada) != anterior["entradas"].get(par.airbnb_id):
                raise ValueError(f"Entrada divergente da rodada base para {par.airbnb_id}.")
            entradas[par.airbnb_id] = cliente.identificar_entrada(*entrada)
        config["entradas"] = entradas
    if estado and any(estado.get(k) != v for k, v in config.items()):
        raise ValueError("A configuração ou a amostra mudou. Use outro nome de rodada.")
    print(f"{len(base)} imóveis de {origem.name} para {destino.name} com {cliente.modelo}", flush=True)
    if not estado and destino.exists() and any(destino.iterdir()):
        raise ValueError("Destino ocupado sem manifesto compatível.")
    if estado.get("status") == "completed":
        comparar(destino, base, carregar_base(destino, modelo)[1])
        return
    if not executar:
        print("Prévia local. Acrescente --executar para chamar o OpenRouter.")
        return
    if not chave:
        raise RuntimeError("Configure OPENROUTER_API_KEY.")
    estado = estado or dict(config, started_at=datetime.now(timezone.utc).isoformat())
    estado["entradas"] = entradas
    estado["status"] = "running"
    salvar_checkpoint(str(arquivo), estado)
    (destino / caminho.name).write_bytes(prompt.encode())
    cache = destino / ".openrouter"
    def em_cache(ident):
        return ident in entradas and (cache / f"{ident}-{entradas[ident]}.json").is_file()

    cliente.total_avaliacoes = sum(not em_cache(i) for i in base)
    try:
        def avaliar(par):
            ident = par.airbnb_id
            if restantes and em_cache(ident):
                texto = (cache / f"{ident}-{entradas[ident]}.json").read_text(encoding="utf-8-sig")
                return ler_avaliacao(texto, modelo, {ident})["avaliacoes"][0]
            entrada = None
            if restantes:
                try:
                    entrada = entrada_par_api(par, galerias)
                except (OSError, ValueError) as exc:
                    print(f"Falha ao preparar {ident}: {exc}", flush=True)
                    return None
                entradas.setdefault(ident, cliente.identificar_entrada(*entrada))
            return avaliar_par_api(par, cache, cliente, modelo, entradas[ident], galerias,
                                   entrada=entrada)["avaliacoes"][0]

        with ThreadPoolExecutor(max_workers=4) as executor:
            # Na retomada, valide a primeira chamada nova antes de abrir o restante da fila.
            primeiro = next((p for p in pares if not em_cache(p.airbnb_id)), pares[0])
            avaliados = {}
            fila = [primeiro] + [p for p in pares if p != primeiro]
            while fila:
                tamanho = 1 if not avaliados else (16 if restantes else len(fila))
                for item in executor.map(avaliar, fila[:tamanho]):
                    if item:
                        avaliados[item["airbnb_id"]] = item
                fila = fila[tamanho:]
                if restantes:
                    estado["result_count"] = len(avaliados)
                    salvar_checkpoint(str(arquivo), estado)
            if len(avaliados) != len(base):
                raise RuntimeError(f"Imóveis com falha no preparo: {len(base) - len(avaliados)}. "
                                   "Repita o comando para retomar os pendentes.")
            resultados = [avaliados[i] for i in base]
        salvar_checkpoint(str(destino / "avaliacao_amostra.json"), dict(modelo, avaliacoes=resultados))
        comparar(destino, base, {x["airbnb_id"]: x for x in resultados})
        estado.update(status="completed", completed_at=datetime.now(timezone.utc).isoformat())
    finally:
        if estado["status"] == "running":
            estado["status"] = "interrupted"
        uso = estado.setdefault("api_usage", {})
        for campo, valor in dict(calls=cliente.chamadas_concluidas, input_tokens=cliente.tokens_entrada,
                                 output_tokens=cliente.tokens_saida, cost_usd=cliente.custo_usd,
                                 calls_with_cost=cliente.chamadas_com_custo).items():
            uso[campo] = uso.get(campo, 0) + valor
        estado["result_count"] = sum((cache / f"{i}-{h}.json").is_file() for i, h in entradas.items())
        salvar_checkpoint(str(arquivo), estado)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("viagem", type=Path)
    parser.add_argument("--base", required=True)
    parser.add_argument("--rodada", required=True)
    parser.add_argument("--galeria", choices=FORMATOS)
    parser.add_argument("--comparar-modelo", choices=["openai/gpt-6.1-terra", "openai/gpt-6-luna", MODELO_SOL],
                        help="Usa o prompt arquivado e o formato da base com o modelo escolhido.")
    parser.add_argument("--restantes", action="store_true",
                        help="Avalia apenas os publicados fora da rodada base, com o prompt e formato dela.")
    parser.add_argument("--ate-lote", type=int, help="Último lote da fila original a incluir em --restantes.")
    parser.add_argument("--executar", action="store_true")
    args = parser.parse_args()
    if args.comparar_modelo and args.restantes:
        parser.error("--comparar-modelo exige a mesma amostra da base.")
    if args.ate_lote is not None and not args.restantes:
        parser.error("--ate-lote exige --restantes.")
    if args.base == args.rodada or not all(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", nome)
                                            for nome in (args.base, args.rodada)):
        parser.error("Use nomes diferentes com letras minúsculas, números e hífens.")
    pasta = args.viagem / "avaliacoes" / "rodadas"
    with bloquear_execucao(pasta / args.rodada):
        repetir(args.viagem, pasta / args.base, pasta / args.rodada, args.executar,
                args.galeria, args.restantes, args.ate_lote, args.comparar_modelo)
