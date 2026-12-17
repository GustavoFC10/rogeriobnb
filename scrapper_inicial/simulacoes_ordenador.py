"""Métricas retrospectivas do Carnaval. Os pareceres entram só depois da triagem."""
from collections import defaultdict
from math import ceil, comb

import numpy as np


def arredondar(x):
    return round(float(x), 5) if np.isfinite(x) else None


def pares(valores):
    i, j = np.triu_indices(len(valores), 1)
    validos = np.isfinite(valores[i]) & np.isfinite(valores[j]) & (valores[i] != valores[j])
    i, j = i[validos], j[validos]
    melhor = valores[i] > valores[j]
    return np.where(melhor, i, j), np.where(melhor, j, i)


def acerto(prioridades, indices, desempatar=True):
    a, b = indices
    if not len(a):
        return None
    # IDs estão em ordem lexicográfica. No Shapley cada empate vale meio acerto.
    empates = prioridades[a] == prioridades[b]
    pontos = np.count_nonzero(prioridades[a] > prioridades[b])
    pontos += np.count_nonzero(empates & (a < b)) if desempatar else .5 * empates.sum()
    return 100 * pontos / len(a)


def contribuicoes(parcelas, nomes, indices):
    if not len(indices[0]):
        return []
    n = len(nomes)
    valores = {}
    for mascara in range(1 << n):
        prioridade = sum((p for i, p in enumerate(parcelas) if mascara & (1 << i)),
                         np.zeros_like(parcelas[0]))
        valores[mascara] = acerto(prioridade, indices, False)
    return [{
        "name": nome, "alone": arredondar(valores[1 << i]),
        "gain": arredondar(sum(
            (valores[m | (1 << i)] - v) / (n * comb(n - 1, m.bit_count()))
            for m, v in valores.items() if not m & (1 << i)))
    } for i, nome in enumerate(nomes)]


def intervalo_por_lote(lotes, indices, base):
    """Reamostra lotes inteiros e compara as mesmas amostras nas duas filas."""
    a, b = indices
    n = len(lotes)
    grupos = np.empty(len(base), dtype=int)
    for j, grupo in enumerate(lotes):
        grupos[grupo] = j
    chaves = grupos[a] * n + grupos[b]
    pesos = np.random.default_rng(271828).multinomial(n, np.ones(n) / n, size=4000).astype(float)

    def totais(valores):
        matriz = np.bincount(chaves, weights=valores, minlength=n*n).reshape(n, n)
        return np.einsum("ij,ij->i", pesos @ matriz, pesos)

    denom = totais(np.ones(len(a)))
    ok = denom > 0
    original = (base[a] < base[b]).astype(float)

    def intervalo(posicoes):
        if not ok.any():
            return [None, None]
        delta = totais(original - (posicoes[a] < posicoes[b]))
        return list(map(arredondar, np.percentile(100 * delta[ok] / denom[ok], [2.5, 97.5])))
    return intervalo


def contraste(lotes, infraestrutura, posicoes):
    # Diagnóstico do parecer bruto, anterior às regras de preço da Nota Final.
    completos = np.array([g for g in lotes if len(g) == 5 and np.isfinite(infraestrutura[g]).all()])
    if not len(completos):
        return None
    slots = completos.ravel()
    slots = slots[posicoes[slots].argsort()]
    blocos = posicoes[slots] // 20
    local = np.zeros(len(posicoes), dtype=int)
    local[slots] = np.arange(len(slots))

    def distancias(grupos):
        notas = infraestrutura[grupos]
        topo, base = notas.max(2), notas.min(2)
        meio = (notas.sum(2) - topo - base) / 3
        return np.stack([topo - base, topo - meio, meio - base], axis=2).mean(1)

    observado = distancias(completos[None, :, :])[0]
    rng = np.random.default_rng(314159)
    resultados = []
    for inicio in range(0, 4999, 150):
        sorteio = rng.random((min(150, 4999 - inicio), len(slots)))
        permutacao = (sorteio + blocos).argsort(axis=1)
        resultados.append(distancias(slots[permutacao[:, local[completos]]]))
    sims = np.concatenate(resultados)
    return {"lots": len(completos), "observed": arredondar(observado[0]),
            "difference": list(map(arredondar, observado - sims.mean(0))),
            "p": list(map(arredondar, (1 + (sims >= observado - 1e-10).sum(0)) / 5000))}


def analisar(registros, prioridades, nomes, pesos):
    n = len(registros)
    base = np.array([p[0] for p in prioridades])
    parcelas = np.array([p[1] for p in prioridades]).T
    notas = np.array([r["score"] for r in registros], float)
    elegiveis = np.array([r["status"] != "inelegivel" for r in registros])
    criterios = np.array([[r["scores"].get(k) for k in pesos] for r in registros], float)
    ponderacao = np.array(list(pesos.values()))
    divisor = np.isfinite(criterios) @ ponderacao
    qualidade = np.divide(np.nansum(criterios * ponderacao, axis=1), divisor,
                           out=np.full(n, np.nan), where=divisor > 0).round(9)
    infra = criterios[:, list(pesos).index("infraestrutura_praticidade")]
    lotes = defaultdict(list)
    for j, r in enumerate(registros):
        lotes[r.get("lot") or r["id"]].append(j)
    grupos = list(lotes.values())
    faixas = np.array([r["tier"] for r in registros])
    final = pares(notas)
    bruto = pares(qualidade)
    situacao = pares(elegiveis)
    corte = ceil(n / 10)
    referencia = (-base).argsort(kind="stable").argsort()
    intervalo = intervalo_por_lote(grupos, final, referencia)
    cenarios = {"Completo": base}
    for i, nome in enumerate(nomes):
        cenarios[nome] = sum(p for j, p in enumerate(parcelas) if j != i)
    for nome in prioridades[0][2]:
        cenarios[nome] = np.array([p[2][nome] for p in prioridades])

    resultados = []
    for nome, valores in cenarios.items():
        fila = (-valores).argsort(kind="stable")
        posicoes = fila.argsort()
        topo = fila[:corte]
        validas = notas[topo][np.isfinite(notas[topo])]
        resultados.append({
            "name": nome, "accuracy": arredondar(acerto(valores, final)) if len(final[0]) else None,
            "quality": arredondar(acerto(valores, bruto)) if len(bruto[0]) else None,
            "eligibility": arredondar(acerto(valores, situacao)) if len(situacao[0]) else None,
            "gold": int((faixas[topo] == "ouro").sum()),
            "silverPlus": int(np.isin(faixas[topo], ["prata", "ouro", "diamante", "estrelado"]).sum()),
            "ineligible": int((~elegiveis[topo]).sum()),
            "mean": arredondar(validas.mean()) if len(validas) else None,
            "shift": arredondar(abs(posicoes - referencia).mean()),
            "interval": intervalo(posicoes),
            "contrast": contraste(grupos, infra, posicoes),
        })
    return {"count": n, "top": corte, "pairs": len(final[0]), "results": resultados,
            "contributions": contribuicoes(parcelas, nomes, final)}
