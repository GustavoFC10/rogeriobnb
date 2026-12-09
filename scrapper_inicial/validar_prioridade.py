"""Compara a ordem determinística com as classificações já publicadas por viagem."""

from collections import Counter
from dataclasses import dataclass
import json
from math import ceil
from pathlib import Path
from statistics import mean

from prioridade_imoveis import ALGORITMO_PROVISORIO, calcular_prioridade, comparar_algoritmos
from organizar_lotes import ler_fila, lotes_legados, pacotes_individuais


@dataclass
class Imovel:
    id: str
    lote: str
    cidade: str | None
    rank: str | None
    notas: dict
    prioridade_lote: float


def ler_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def ler_viagens(raiz):
    viagens = {}
    for config in sorted((raiz / "viagens").glob("*/*/viagem.json")):
        catalogo = config.parent / "site/catalogo.json"
        if not catalogo.is_file():
            continue
        ranks = {
            imovel["id"]: ((imovel.get("evaluation") or {}).get("classification") or {}).get("rank")
            for imovel in ler_json(catalogo)["listings"]
        }
        viagem = ler_json(config)
        registros = []
        pacotes = config.parent / "pacotes"
        origens = pacotes_individuais(pacotes, lotes_legados(pacotes))
        fila = ler_fila(pacotes)
        for ident, origem in origens.items():
            arquivo = pacotes / origem / ident / "dados.json"
            dados = ler_json(arquivo)
            airbnb_id = str(dados["airbnb_id"])
            notas, _ = comparar_algoritmos(dados, viagem)
            prioridade = calcular_prioridade(dados, viagem)
            registros.append(Imovel(
                airbnb_id, arquivo.parent.parent.name,
                (dados.get("localizacao") or {}).get("cidade"),
                ranks.get(airbnb_id), notas, prioridade.lote,
            ))
        if any(item.rank for item in registros):
            viagens[config.parent.name] = registros, fila[1] if fila else None
    return viagens


def ordenar_lotes(imoveis, fila):
    if fila is not None:
        por_id = {item.id: item for item in imoveis}
        return [por_id[ident] for itens in fila.values() for ident in itens]
    lotes = {}
    for imovel in imoveis:
        lotes.setdefault(imovel.lote, []).append(imovel)
    lotes = sorted(lotes.values(), key=lambda lote: -mean(item.prioridade_lote for item in lote))
    return [item for lote in lotes for item in sorted(lote, key=lambda item: (-item.notas[ALGORITMO_PROVISORIO], item.id))]


def metrica(imoveis, excluir_ids=frozenset()):
    vermelhos = [item.rank == "vermelho" for item in imoveis if item.rank and item.id not in excluir_ids]
    tamanho = len(vermelhos)
    negativos = sum(vermelhos)
    pares_favoraveis = anteriores = 0
    for vermelho in vermelhos:
        if vermelho:
            pares_favoraveis += anteriores
        else:
            anteriores += 1
    if negativos == 0 or anteriores == 0:
        return None
    terco = ceil(tamanho / 3)
    return pares_favoraveis / (negativos * anteriores), sum(vermelhos[:terco]), sum(vermelhos[-terco:]), negativos, tamanho


def exibir(nome, resultado):
    if resultado is None:
        return
    concordancia, inicio, fim, total, avaliados = resultado
    print(f"{nome:25} {concordancia:7.1%} {inicio:7d} {fim:7d} {total:7d} {avaliados:9d}")


def main():
    viagens = ler_viagens(Path(__file__).resolve().parents[1])
    if not viagens:
        raise SystemExit("Nenhuma viagem com pacotes preparados e classificação publicada.")
    contagem = Counter(item.id for registros, _ in viagens.values() for item in registros if item.rank)
    compartilhados = {ident for ident, n in contagem.items() if n > 1}
    print(f"Algoritmo provisório: {ALGORITMO_PROVISORIO}. {len(contagem)} IDs com rótulo em {len(viagens)} viagens.")
    for nome, (registros, lotes) in viagens.items():
        print(f"\n{nome} · {len(registros)} imóveis preparados")
        print("Regra                      Pares†  Início     Fim     Verm.  Avaliados")
        exibir("Ordem original dos lotes", metrica(registros))
        for algoritmo in registros[0].notas:
            fila = sorted(registros, key=lambda item: (-item.notas[algoritmo], item.id))
            exibir(algoritmo, metrica(fila))
        fila_lotes = ordenar_lotes(registros, lotes)
        exibir("Fila de lotes provisória", metrica(fila_lotes))
        fila = sorted(registros, key=lambda item: (-item.notas[ALGORITMO_PROVISORIO], item.id))
        if compartilhados:
            exibir("Triagem sem IDs comuns", metrica(fila, compartilhados))
        for cidade in sorted({item.cidade for item in fila if item.cidade}):
            exibir(cidade, metrica(item for item in fila if item.cidade == cidade))
    print("\n† Fração dos pares vermelho/outro em que o vermelho ficou atrás.")
    print("Início e Fim contam vermelhos no primeiro e no último terço dos imóveis já avaliados.")


if __name__ == "__main__":
    main()
