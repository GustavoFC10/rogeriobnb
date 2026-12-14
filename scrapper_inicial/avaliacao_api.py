"""Cliente multimodal do OpenRouter para o fluxo premium de avaliações."""

from __future__ import annotations

import json
import math
import time
from base64 import b64encode
from hashlib import sha256
from io import BytesIO
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from PIL import Image


MODELO_OPENROUTER = "openai/gpt-4.1-mini"
URL_OPENROUTER = "https://openrouter.ai/api/v1/chat/completions"
HTTP_TRANSITORIOS = {408, 429, 500, 502, 503, 504}


def esquema_do_exemplo(exemplo):
    if isinstance(exemplo, dict):
        return {
            "type": "object",
            "properties": {chave: esquema_do_exemplo(valor) for chave, valor in exemplo.items()},
            "required": list(exemplo),
            "additionalProperties": False,
        }
    if isinstance(exemplo, list):
        return {"type": "array", "items": esquema_do_exemplo(exemplo[0] if exemplo else "")}
    if exemplo is None:
        return {"type": ["number", "null"]}
    return {"type": {str: "string", bool: "boolean"}[type(exemplo)]}


def partes_da_galeria(galeria: bytes) -> list[dict]:
    partes = []
    with Image.open(BytesIO(galeria)) as imagem:
        largura, altura = imagem.size
        quantidade = min(3, math.ceil(altura / (2 * largura)))
        margem = min(100, largura // 12) if quantidade > 1 else 0
        for indice in range(quantidade):
            topo = max(0, altura * indice // quantidade - margem)
            fim = min(altura, altura * (indice + 1) // quantidade + margem)
            with imagem.crop((0, topo, largura, fim)) as parte:
                parte.thumbnail((1440, 2048), Image.Resampling.LANCZOS)
                with BytesIO() as arquivo, parte.convert("RGB") as jpg:
                    jpg.save(arquivo, format="JPEG", quality=85)
                    dados = b64encode(arquivo.getvalue()).decode("ascii")
            partes.append({"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{dados}"}})
    return partes


class AvaliadorOpenRouter:
    def __init__(self, chave: str, prompt: str, exemplo: dict, timeout: int, *, modelo: str = MODELO_OPENROUTER) -> None:
        esquema = esquema_do_exemplo(exemplo)
        for campo in ("schema_version", "metodologia_version"):
            esquema["properties"][campo]["enum"] = [exemplo[campo]]
        self.chave = chave
        self.timeout = timeout
        self.modelo = modelo
        self.mensagem = {
            "role": "system",
            "content": (
                "Devolva o objeto JSON da avaliação diretamente no conteúdo da resposta da API. "
                "Avalie somente o imóvel do JSON enviado e retorne exatamente uma entrada em avaliacoes. "
                "Todas as imagens são partes, em ordem, da mesma galeria. Registre limitações visuais relevantes. "
                "Use os dados e imagens do anúncio como evidências. Siga a rubrica da viagem abaixo, "
                "adaptando apenas a entrega do arquivo para resposta JSON.\n\n" + prompt.rstrip()
            ),
        }
        self.opcoes = {
            "model": modelo,
            "provider": {"require_parameters": True},
            "temperature": 0.2,
            "max_completion_tokens": 6144,
            "stream": False,
            "response_format": {
                "type": "json_schema",
                "json_schema": {"name": "avaliacao_imovel", "strict": True, "schema": esquema},
            },
        }
        self.assinatura = sha256(json.dumps([self.mensagem, self.opcoes]).encode("utf-8"))
        self.bloqueio = Lock()
        self.liberar_em = 0.0

    def identificar_entrada(self, dados: str, galeria: bytes) -> str:
        assinatura = self.assinatura.copy()
        assinatura.update(dados.encode("utf-8"))
        assinatura.update(b"\x00")
        assinatura.update(galeria)
        return assinatura.hexdigest()

    def avaliar(self, dados: str, galeria: bytes) -> str:
        evidencia = [{"type": "text", "text": dados}, *partes_da_galeria(galeria)]
        mensagens = [self.mensagem, {"role": "user", "content": evidencia}]
        corpo = json.dumps({**self.opcoes, "messages": mensagens}, ensure_ascii=False).encode("utf-8")
        pedido = Request(URL_OPENROUTER, data=corpo, headers={"Content-Type": "application/json"}, method="POST")
        pedido.add_unredirected_header("Authorization", f"Bearer {self.chave}")
        resposta = self._enviar(pedido)
        try:
            escolha = resposta["choices"][0]
            conteudo = escolha["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise ValueError("O OpenRouter não retornou uma avaliação.") from exc
        if escolha.get("finish_reason") != "stop" or not isinstance(conteudo, str) or not conteudo.strip():
            raise ValueError("O OpenRouter retornou uma avaliação vazia ou interrompida.")
        return conteudo

    def _aguardar_cota(self) -> None:
        while True:
            with self.bloqueio:
                espera = self.liberar_em - time.monotonic()
            if espera <= 0:
                return
            time.sleep(espera)

    def _adiar_cota(self, retry_after: str | None, atraso: int) -> None:
        try:
            segundos = float(retry_after) if retry_after else atraso
        except ValueError:
            segundos = atraso
        espera = max(atraso, segundos) if math.isfinite(segundos) else atraso
        with self.bloqueio:
            self.liberar_em = max(self.liberar_em, time.monotonic() + espera)

    def _enviar(self, pedido: Request) -> dict:
        for atraso in (1, 2, 4, None):
            self._aguardar_cota()
            try:
                with urlopen(pedido, timeout=self.timeout) as resposta:
                    return json.load(resposta)
            except HTTPError as exc:
                exc.close()
                if atraso is None or exc.code not in HTTP_TRANSITORIOS:
                    raise RuntimeError(f"O OpenRouter retornou HTTP {exc.code}.") from exc
                if exc.code == 429:
                    self._adiar_cota(exc.headers.get("Retry-After"), atraso)
                    continue
            except (URLError, TimeoutError, ConnectionError) as exc:
                if atraso is None:
                    raise RuntimeError("Falha de conexão com o OpenRouter após as tentativas.") from exc
            time.sleep(atraso)
