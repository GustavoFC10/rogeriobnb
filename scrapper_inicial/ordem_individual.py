"""Reconstrói a prioridade v0.1 sem usar lotes ou pareceres na ordenação."""
import json
import sys
from functools import reduce
from operator import add
from pathlib import Path

from organizar_lotes import ler_json, lotes_legados, pacotes_individuais
from prioridade_imoveis import calcular_prioridade, sinais

COMPONENTES = ("Estrutura", "Reputação", "Histórico", "Conforto", "Custo", "Alertas")
CAPACIDADE = {"Quartos": "quartos", "Camas": "camas_total", "Banheiros": "banheiros_total"}
CONFORTO = {
    "Cozinha": ("cozinha",), "Wi-Fi": ("wifi",),
    "Climatização": ("ar_condicionado", "ventilador"),
    "Estacionamento": ("garagem", "estacionamento_gratuito"),
    "Churrasqueira": ("churrasqueira",),
}
ALERTAS = ("reserva restrita ou indisponível", "preço confirmado acima do teto",
           "capacidade anunciada inferior ao grupo", "cozinha indisponível")


def somar(valores):
    # Mantém a ordem dos operadores + do ordenador, inclusive nos empates.
    return reduce(add, valores)


def componentes(dados, viagem):
    nota, reputacao, historico, estrutura, conforto, custo, alertas = sinais(dados, viagem)
    parcelas = [0.40 * estrutura, 0.25 * reputacao, 0.10 * historico,
                0.20 * conforto, 0.05 * custo, -int(bool(alertas))]
    prioridade = calcular_prioridade(dados, viagem).imovel
    if prioridade != somar(parcelas):
        raise ValueError("O ordenador em uso diverge da simulação v0.1.")

    # Reutiliza o tratamento de ausências e limites da produção. Cada teste
    # zera só a parcela indicada, sem redistribuir pesos ou alterar o pacote.
    variantes = {}
    for nome, campo in CAPACIDADE.items():
        capacidade = {**(dados.get("capacidade") or {}), campo: 0}
        valor = sinais({**dados, "capacidade": capacidade}, viagem)[3]
        variantes[nome] = somar([.4 * valor, *parcelas[1:]])
    comodidades = dados.get("comodidades") or {}
    for nome, campos in CONFORTO.items():
        destaques = {**(comodidades.get("destaques_normalizados") or {}), **dict.fromkeys(campos, False)}
        copia = {**dados, "comodidades": {**comodidades, "destaques_normalizados": destaques}}
        valor = sinais(copia, viagem)[4]
        variantes[nome] = somar([*parcelas[:3], .2 * valor, *parcelas[4:]])
    for alerta in ALERTAS:
        variantes[alerta] = somar(parcelas[:5]) - int(bool(set(alertas) - {alerta}))
    estrelas = .25 * max(0, min(1, (nota or 4.6) - 4))
    variantes["Sem reputação nem histórico"] = sum([parcelas[0], *parcelas[3:]])
    variantes["Estrelas sem suavização"] = sum([parcelas[0], estrelas, *parcelas[2:]])
    variantes["Sem volume nas duas parcelas"] = sum([parcelas[0], estrelas, *parcelas[3:]])
    variantes["Sem custo nem alerta de preço"] = sum(parcelas[:4]) - int(bool(set(alertas) - {ALERTAS[1]}))
    variantes["Sem cozinha nas duas parcelas"] = variantes["Cozinha"] + int(set(alertas) == {ALERTAS[3]})
    return prioridade, parcelas, variantes


def simular(pasta, catalogo):
    viagem = ler_json(pasta / "viagem.json")
    pacotes = pasta / "pacotes"
    origens = pacotes_individuais(pacotes, lotes_legados(pacotes))
    notas = {}
    for ident in sorted(origens.keys() & catalogo.keys()):
        dados = ler_json(pacotes / origens[ident] / ident / "dados.json")
        if str(dados.get("airbnb_id")) != ident:
            raise ValueError(f"ID divergente no pacote {ident}")
        notas[ident] = componentes(dados, viagem)
    fila = sorted(notas, key=lambda i: (-notas[i][0], i))
    resultado = {"individualOrder": fila, "orderSimulation": None}
    ids = [i for i in notas if catalogo[i] is not None]
    if ids:
        from simulacoes_ordenador import analisar
        resultado["orderSimulation"] = analisar(
            [catalogo[i] for i in ids], [notas[i] for i in ids], COMPONENTES, viagem["pesos"])
    return resultado


if __name__ == "__main__":
    print(json.dumps(simular(Path(sys.argv[1]), json.load(sys.stdin.buffer)), allow_nan=False))
