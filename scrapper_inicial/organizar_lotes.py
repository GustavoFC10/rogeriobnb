"""Forma a fila de avaliação com os pacotes individuais preparados pelo parser."""

from __future__ import annotations

import argparse
import json
import os
import re
from contextlib import contextmanager
from pathlib import Path
from statistics import mean
from uuid import uuid4

if __package__:
    from .prioridade_imoveis import calcular_prioridade
else:
    from prioridade_imoveis import calcular_prioridade


ARQUIVO_FILA = "fila-avaliacao.json"
LOTE = re.compile(r"lote_(\d+)")
ID_IMOVEL = re.compile(r"[A-Za-z0-9_-]+")
SAIDA_AVALIACAO = re.compile(r"avaliacao_(lote_\d+)(?:_[A-Za-z0-9_-]+)?\.json")


def ler_json(caminho: Path):
    return json.loads(caminho.read_text(encoding="utf-8-sig"))


def lotes_legados(pacotes: Path) -> dict[str, dict[str, str]]:
    lotes = {}
    for pasta in sorted(pacotes.glob("lote_*")):
        if LOTE.fullmatch(pasta.name) and pasta.is_dir():
            lotes[pasta.name] = {item.parent.name: pasta.name for item in sorted(pasta.glob("*/dados.json"))}
    return lotes


def pacotes_individuais(pacotes: Path, legados: dict[str, dict[str, str]]) -> dict[str, str]:
    origens = {}
    for lote in legados.values():
        for ident, origem in lote.items():
            if ident in origens:
                raise ValueError(f"O imóvel {ident} aparece em mais de um lote legado.")
            origens[ident] = origem
    origens.update({item.parent.name: "prontos" for item in sorted((pacotes / "prontos").glob("*/dados.json"))})
    return origens


def ler_fila(pacotes: Path) -> tuple[int, dict[str, dict[str, str]]] | None:
    arquivo = pacotes / ARQUIVO_FILA
    if not arquivo.is_file():
        return None
    fila = ler_json(arquivo)
    if fila["versao"] != 1:
        raise ValueError(f"Versão desconhecida da fila em {arquivo}.")
    lotes = fila["lotes"]
    vistos = set()
    for lote, itens in lotes.items():
        if not LOTE.fullmatch(lote) or not itens:
            raise ValueError(f"Lote inválido na fila: {lote}.")
        for ident, origem in itens.items():
            if not ID_IMOVEL.fullmatch(ident) or (origem != "prontos" and not LOTE.fullmatch(origem)):
                raise ValueError(f"Pacote inválido na fila: {ident}.")
            if ident in vistos:
                raise ValueError(f"O imóvel {ident} aparece em mais de um lote da fila.")
            vistos.add(ident)
    return fila["ultimo_numero"], lotes


@contextmanager
def bloquear_fila(ritmo: Path, erro: str):
    ritmo.parent.mkdir(parents=True, exist_ok=True)
    with ritmo.with_suffix(".lock").open("a+b") as arquivo:
        arquivo.seek(0)
        try:
            if os.name == "nt":
                import msvcrt

                msvcrt.locking(arquivo.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(arquivo.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise RuntimeError(erro) from exc
        yield


def organizar(pacotes: Path, avaliacoes: Path, publicados: Path | None, viagem: dict, por_lote: int):
    legados = lotes_legados(pacotes)
    fila_anterior = ler_fila(pacotes)
    ultimo, anteriores = fila_anterior or (0, {})
    origens = pacotes_individuais(pacotes, legados)
    if not origens:
        raise ValueError("Nenhum pacote pronto. Execute preparar primeiro.")

    protegidos = {
        nome[1] for arquivo in avaliacoes.rglob("avaliacao_lote_*.json")
        if (nome := SAIDA_AVALIACAO.fullmatch(arquivo.name))
    }
    publicados_ids = {item.stem for item in publicados.glob("*.json")} if publicados else set()
    lotes = {}
    for lote, itens in (anteriores if fila_anterior else legados).items():
        if itens and (lote in protegidos or publicados_ids.intersection(itens)):
            lotes[lote] = {ident: origens[ident] for ident in itens}
    protegidos_ids = {ident for itens in lotes.values() for ident in itens}
    notas = {}
    for ident, origem in origens.items():
        caminho = pacotes / origem / ident / "dados.json"
        dados = ler_json(caminho)
        if not ID_IMOVEL.fullmatch(ident) or str(dados.get("airbnb_id")) != ident:
            raise ValueError(f"ID inválido ou divergente em {caminho}.")
        notas[ident] = calcular_prioridade(dados, viagem).imovel

    reaproveitaveis = {
        frozenset(itens): lote for lote, itens in anteriores.items()
        if lote not in lotes
    }
    ultimo = max([ultimo, *(int(lote.split("_")[1]) for lote in legados.keys() | anteriores.keys() | protegidos)])
    ids = sorted(origens.keys() - protegidos_ids, key=lambda ident: (-notas[ident], ident))
    for inicio in range(0, len(ids), por_lote):
        grupo = ids[inicio:inicio + por_lote]
        lote = reaproveitaveis.get(frozenset(grupo))
        if lote is None:
            ultimo += 1
            lote = f"lote_{ultimo:02d}"
        lotes[lote] = {ident: origens[ident] for ident in grupo}

    # Manter a composição dos lotes protegidos permite reutilizar o JSON de avaliação correspondente.
    lotes = dict(sorted(lotes.items(), key=lambda grupo: (-mean(notas[i] for i in grupo[1]), int(grupo[0].split("_")[1]))))
    return {"versao": 1, "ultimo_numero": ultimo, "lotes": lotes}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pacotes", type=Path, required=True)
    parser.add_argument("--avaliacoes", type=Path, required=True)
    parser.add_argument("--publicados", type=Path)
    parser.add_argument("--viagem", type=Path, required=True)
    parser.add_argument("--por-lote", type=int, default=5, help="Imóveis por lote novo (padrão: 5).")
    args = parser.parse_args()
    if args.por_lote < 1:
        parser.error("--por-lote precisa ser pelo menos 1.")
    with bloquear_fila(args.avaliacoes / "ritmo-lotes.json", "A fila está em uso. Encerre a outra organização ou avaliação."):
        fila = organizar(args.pacotes, args.avaliacoes, args.publicados, ler_json(args.viagem), args.por_lote)
        saida = args.pacotes / ARQUIVO_FILA
        temporario = saida.with_name(f"{saida.name}.{uuid4().hex}.tmp")
        try:
            temporario.write_text(json.dumps(fila, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            temporario.replace(saida)
        finally:
            temporario.unlink(missing_ok=True)
        print(f"{sum(map(len, fila['lotes'].values()))} imóveis em {len(fila['lotes'])} lotes na fila {saida}.")


if __name__ == "__main__":
    main()
