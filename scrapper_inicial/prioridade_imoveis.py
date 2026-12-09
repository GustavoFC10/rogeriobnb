"""Prioridade determinística de avaliação a partir de dados.json preparados."""

from __future__ import annotations

from dataclasses import dataclass
from math import isfinite


ALGORITMO_PROVISORIO = "triagem"


@dataclass(frozen=True)
class Prioridade:
    imovel: float
    lote: float
    alertas: tuple[str, ...]


def numero(valor, minimo=0):
    return valor if type(valor) in (float, int) and isfinite(valor) and valor >= minimo else None


def proporcao(valor, alvo):
    return min(1.0, valor / alvo) if valor is not None and alvo else 0.5


def presenca(valor):
    return {True: 1.0, False: 0.0}.get(valor, 0.5)


def alguma(*valores):
    if True in valores:
        return True
    if all(valor is False for valor in valores):
        return False
    return None


def sinais(dados, viagem):
    reserva = dados.get("reserva") or {}
    capacidade = dados.get("capacidade") or {}
    comodidades = (dados.get("comodidades") or {}).get("destaques_normalizados") or {}
    avaliacoes = dados.get("avaliacoes") or {}
    original = dados.get("coleta_original") or {}

    hospedes = numero(reserva.get("hospedes_consulta"), 1) or numero(viagem.get("hospedes"), 1)
    teto = numero(reserva.get("teto_total_brl"), 1) or numero(viagem.get("teto_total_brl"), 1)
    confirmado = reserva.get("parametros_confirmados_na_pagina") is True
    preco = numero(reserva.get("preco_total_brl"), 0.01) if confirmado else None
    preco_indicativo = preco
    if preco_indicativo is None and original.get("datas_exatas") is True:
        preco_indicativo = numero(original.get("preco_total_brl"), 0.01)

    nota = numero(avaliacoes.get("nota_geral"), 1) or numero(original.get("nota"), 1)
    nota = nota if nota is not None and nota <= 5 else None
    volume = numero(avaliacoes.get("total_anunciado"))
    if volume is None:
        volume = numero(original.get("numero_avaliacoes"))
    amostra = volume or 0
    estrelas = (amostra * (nota or 4.6) + 8 * 4.6) / (amostra + 8)
    reputacao = max(0.0, min(1.0, (estrelas - 4.0)))
    historico = proporcao(amostra, 12) if volume is not None else 0.5

    quartos = numero(capacidade.get("quartos"))
    camas = numero(capacidade.get("camas_total"))
    banheiros = numero(capacidade.get("banheiros_total"))
    capacidade_maxima = numero(capacidade.get("hospedes_max"), 1)
    estrutura = (
        0.30 * proporcao(quartos, hospedes / 2 if hospedes else None)
        + 0.40 * proporcao(camas, hospedes / 1.5 if hospedes else None)
        + 0.30 * proporcao(banheiros, hospedes / 4 if hospedes else None)
    )
    basicas = (
        comodidades.get("cozinha"),
        comodidades.get("wifi"),
        alguma(comodidades.get("ar_condicionado"), comodidades.get("ventilador")),
        alguma(comodidades.get("garagem"), comodidades.get("estacionamento_gratuito")),
    )
    conforto = sum(map(presenca, basicas)) / len(basicas)
    requisitos = viagem.get("requisitosPorFaixa") or {}
    exigir_churrasqueira = any(
        requisito.get("qualquerDe") == ["churrasqueira"]
        for faixa in ("bronze", "prata")
        for requisito in requisitos.get(faixa, ())
    )
    if exigir_churrasqueira or comodidades.get("churrasqueira") is True:
        conforto = 0.8 * conforto + 0.2 * presenca(comodidades.get("churrasqueira"))
    custo = max(0.0, 1 - preco_indicativo / teto / 2) if preco_indicativo and teto else 0.5

    alertas = []
    if confirmado and reserva.get("disponibilidade") in {"indisponivel", "restricao_reserva"}:
        alertas.append("reserva restrita ou indisponível")
    if preco is not None and teto and preco > teto:
        alertas.append("preço confirmado acima do teto")
    if capacidade_maxima is not None and hospedes and capacidade_maxima < hospedes:
        alertas.append("capacidade anunciada inferior ao grupo")
    if comodidades.get("cozinha") is False:
        alertas.append("cozinha indisponível")
    return nota, reputacao, historico, estrutura, conforto, custo, alertas


def comparar_algoritmos(dados, viagem):
    nota, reputacao, historico, estrutura, conforto, custo, alertas = sinais(dados, viagem)
    equilibrado = 0.40 * estrutura + 0.25 * reputacao + 0.10 * historico + 0.20 * conforto + 0.05 * custo
    return ({
        "nota_airbnb": nota if nota is not None else 4.6,
        "reputacao_ajustada": 0.75 * reputacao + 0.25 * historico,
        "estrutura": 0.75 * estrutura + 0.25 * conforto,
        "equilibrado": equilibrado,
        "triagem": equilibrado - (1 if alertas else 0),
    }, alertas)


def calcular_prioridade(dados, viagem):
    notas, alertas = comparar_algoritmos(dados, viagem)
    # Em lotes antigos e mistos, a estrutura compensa a diluição do sinal individual.
    return Prioridade(notas[ALGORITMO_PROVISORIO], (notas[ALGORITMO_PROVISORIO] + notas["estrutura"]) / 2, tuple(alertas))
