"""Prepara fotos do índice da viagem para a API, sem modificar os pacotes originais."""
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
from threading import BoundedSemaphore
from urllib.request import HTTPRedirectHandler, build_opener
from uuid import uuid4

from PIL import Image, ImageOps


FORMATOS = ("captura", "mosaico", "separadas")
LADO_FOTO = 448
LADO_MOSAICO = 1360
LIMITE_DOWNLOAD = 8 * 1024 * 1024
CONEXOES = BoundedSemaphore(4)


class SemRedirecionamento(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def baixar_foto(url: str, cache: Path) -> Path:
    # O índice é gerado de HTML externo. Só acessamos o CDN de fotos, sem credenciais.
    if not re.fullmatch(r"https://a[0-9]+\.muscache\.com/im/pictures/[^?#\s]+\?im_w=720", url):
        raise ValueError("Endereço fora do índice permitido de fotos do Airbnb.")
    arquivo = cache / (sha256(url.encode()).hexdigest() + ".img")
    if arquivo.is_file():
        return arquivo
    with CONEXOES, build_opener(SemRedirecionamento()).open(url, timeout=25) as resposta:
        conteudo = resposta.read(LIMITE_DOWNLOAD + 1)
    if len(conteudo) > LIMITE_DOWNLOAD:
        raise ValueError("Foto excede o limite de download.")
    with Image.open(BytesIO(conteudo)) as imagem:
        if imagem.width * imagem.height > 12_000_000:
            raise ValueError("Dimensões inesperadas para uma foto do índice.")
        imagem.load()
    temporario = arquivo.with_suffix(f".{uuid4().hex}.tmp")
    try:
        temporario.write_bytes(conteudo)
        temporario.replace(arquivo)
    finally:
        temporario.unlink(missing_ok=True)
    return arquivo


def jpeg(imagem: Image.Image) -> bytes:
    with BytesIO() as buf:
        imagem.save(buf, "JPEG", quality=85)
        return buf.getvalue()


@dataclass
class Foto:
    numero: int
    legenda: str
    imagem: Image.Image


def abrir_foto(numero, legenda, arquivo):
    with Image.open(arquivo) as original:
        imagem = ImageOps.exif_transpose(original).convert("RGB")
    imagem.thumbnail((LADO_FOTO, LADO_FOTO), Image.Resampling.LANCZOS)
    return Foto(numero, legenda or "", imagem)


def filtrar_semelhantes(fotos):
    """Compara a composição, admitindo pequeno deslocamento e mudança de escala."""
    import cv2
    import numpy as np

    mantidas, descartes, assinaturas = [], [], []
    for foto in fotos:
        cor = np.asarray(foto.imagem.resize((72, 72), Image.Resampling.BILINEAR))
        cinza = cv2.cvtColor(cor, cv2.COLOR_RGB2GRAY)
        media = cor.mean(axis=(0, 1))
        proporcao = foto.imagem.width / foto.imagem.height
        for anterior, (ref, tons, razao) in zip(mantidas, assinaturas):
            if abs(proporcao / razao - 1) > 0.08 or np.max(np.abs(media - tons)) > 22:
                continue
            # Ambientes numerados distintos podem ter móveis idênticos.
            if (anterior.legenda != foto.legenda and
                    all(re.search(r"\d+$", s) for s in (anterior.legenda, foto.legenda))):
                continue
            if np.array_equal(ref, cinza):
                similaridade = 1.0
            else:
                centro = cinza[5:-5, 5:-5]
                if centro.std() < 14:
                    continue
                similaridade = max(float(cv2.matchTemplate(
                    ref, cv2.resize(centro, (lado, lado)), cv2.TM_CCOEFF_NORMED
                ).max()) for lado in (58, 60, 62, 64, 66))
            if similaridade >= 0.90:
                descartes.append((foto.numero, anterior.numero, round(similaridade, 4)))
                break
        else:
            mantidas.append(foto)
            assinaturas.append((cinza, media, proporcao))
    # Junte fotos horizontais e verticais em linhas de altura parecida, mantendo
    # a mesma sequência para o teste de mosaicos e o de fotos separadas.
    mantidas.sort(key=lambda f: f.imagem.height > f.imagem.width)
    return mantidas, descartes


def mosaicos(fotos):
    """Monta linhas de fotos inteiras, preservando proporção e ordem de leitura."""
    x = y = direita = altura = base = 0
    folha = Image.new("RGB", (LADO_MOSAICO, LADO_MOSAICO), "white")
    for foto in fotos:
        imagem = foto.imagem
        if x + imagem.width > LADO_MOSAICO:
            x, y, altura = 0, y + altura + 3, 0
        if y + max(altura, imagem.height) > LADO_MOSAICO:
            yield jpeg(folha.crop((0, 0, direita, base)))
            folha = Image.new("RGB", (LADO_MOSAICO, LADO_MOSAICO), "white")
            x = y = direita = altura = 0
        folha.paste(imagem, (x, y))
        x += imagem.width
        direita = max(direita, x)
        x += 3
        altura = max(altura, imagem.height)
        base = y + altura
    if direita:
        yield jpeg(folha.crop((0, 0, direita, base)))


def codificar(fotos, formato):
    if formato == "mosaico":
        return tuple(mosaicos(fotos))
    if formato == "separadas":
        return tuple(jpeg(f.imagem) for f in fotos)
    raise ValueError(f"Formato de fotos inválido: {formato}")


class Galerias:
    def __init__(self, viagem, formato="separadas"):
        self.formato = formato
        self.indice = json.loads((viagem / "site/galerias.json").read_text(encoding="utf-8-sig"))
        self.cache = viagem / "pacotes/.fotos-premium"
        self.cache.mkdir(parents=True, exist_ok=True)

    def fotos(self, ident):
        itens = self.indice.get(ident)
        if not itens:
            raise ValueError(f"Imóvel {ident} sem fotos no índice. Execute fotos-individuais.")
        with ThreadPoolExecutor(max_workers=4) as pool:
            arquivos = pool.map(lambda item: baixar_foto(item["url"], self.cache), itens)
            return [abrir_foto(i, item.get("legenda"), arquivo)
                    for i, (item, arquivo) in enumerate(zip(itens, arquivos), 1)]

    def preparar(self, ident):
        fotos, _ = filtrar_semelhantes(self.fotos(ident))
        # Os números e tamanhos do tour capturado não correspondem a estes anexos.
        info = {
            "formato": self.formato,
            "total_fotos_enviadas": len(fotos),
            "legendas_na_ordem_das_fotos": [f.legenda for f in fotos],
        }
        return info, codificar(fotos, self.formato)
