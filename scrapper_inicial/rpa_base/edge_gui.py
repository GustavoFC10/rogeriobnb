"""Controles nativos do Edge já aberto no Windows."""

from __future__ import annotations

import ctypes
import json
import os
import re
import subprocess
import time
from ctypes import wintypes
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

import pyautogui as pag
import pyperclip

from .espera import aguardar, aguardar_inicio_processo
from .teclado import colar_texto


_LER_CONTROLES = r"""
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$janela = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr][long]$env:ROGERIO_UIA_HWND)
$escopo = [System.Windows.Automation.TreeScope]::Descendants
if ($env:ROGERIO_UIA_DOCUMENTO -eq 'arquivo') {
    $edicao = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
        [System.Windows.Automation.ControlType]::Edit)
    $nomeArquivo = '^(File name|Nome(?: d[oae] arquivo)?)\s*:?\s*$'
    foreach ($item in $janela.FindAll($escopo, $edicao)) {
        try {
            $atual = $item.Current
            if ($atual.IsOffscreen -or !$atual.IsEnabled -or !$atual.IsKeyboardFocusable) { continue }
            $campoArquivo = ($atual.AutomationId -eq '1148' -or $atual.Name -match $nomeArquivo)
            $pai = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($item)
            for ($i = 0; !$campoArquivo -and $pai -and $i -lt 3; $i++) {
                $campoArquivo = ($pai.Current.AutomationId -eq '1148' -or
                    $pai.Current.ClassName -eq 'FileNameControlHost' -or $pai.Current.Name -match $nomeArquivo)
                $pai = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($pai)
            }
            if (!$campoArquivo) { continue }
            $padrao = $null
            if (!$item.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$padrao) -or
                $padrao.Current.IsReadOnly) { continue }
            if (!$atual.HasKeyboardFocus) { $item.SetFocus() }
            if (!$item.Current.HasKeyboardFocus) { continue }
            $padrao.SetValue($env:ROGERIO_UIA_CAMINHO)
            if ($item.Current.HasKeyboardFocus -and $padrao.Current.Value -eq $env:ROGERIO_UIA_CAMINHO) {
                'true'; exit
            }
        } catch [System.Windows.Automation.ElementNotAvailableException], [System.InvalidOperationException] {}
    }
    'false'; exit
}
if ($env:ROGERIO_UIA_DOCUMENTO -eq 'endereco') {
    $edicao = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
        [System.Windows.Automation.ControlType]::Edit)
    foreach ($item in $janela.FindAll($escopo, $edicao)) {
        try {
            $atual = $item.Current
            if ($atual.IsOffscreen -or ($atual.ClassName -ne 'OmniboxViewViews' -and
                $atual.Name -notmatch '^(Address (and search )?bar|Barra de endereços?( e (pesquisa|busca))?)$')) { continue }
            $padrao = $null
            if ($item.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$padrao)) {
                $valor = $padrao.Current.Value
                if ($valor) { ConvertTo-Json -InputObject $valor -Compress; exit }
            }
        } catch [System.Windows.Automation.ElementNotAvailableException] {}
    }
    'null'; exit
}
if ($env:ROGERIO_UIA_DOCUMENTO -eq '1') {
    $condicao = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
        [System.Windows.Automation.ControlType]::Document)
    $documento = $janela.FindAll($escopo, $condicao) | Where-Object { !$_.Current.IsOffscreen } |
        Sort-Object { $_.Current.BoundingRectangle.Width * $_.Current.BoundingRectangle.Height } -Descending |
        Select-Object -First 1
    if (!$documento) { '[]'; exit }
    $janela = $documento
}
$condicoes = [System.Windows.Automation.Condition[]]@(
    foreach ($tipo in 'Button', 'SplitButton', 'Hyperlink', 'MenuItem', 'Edit', 'Image', 'Text', 'Group') {
        [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
            [System.Windows.Automation.ControlType]::$tipo)
    }
)
$itens = @(
    foreach ($item in $janela.FindAll($escopo, [System.Windows.Automation.OrCondition]::new($condicoes))) {
        try {
            $atual = $item.Current
            $nome = if ($atual.Name) { $atual.Name } else { $atual.HelpText }
            $tipo = $atual.ControlType.ProgrammaticName -replace '^ControlType\.', ''
            if ($tipo -in 'Text', 'Image' -and $nome -notmatch '(\.json|\.png|\.webp)\b|^(Code|C[oó]digo|Open file|Abrir arquivo)$') { continue }
            if ($tipo -eq 'Group' -and $atual.AutomationId -ne 'prompt-textarea' -and !$atual.IsKeyboardFocusable -and $nome -notmatch '\.json\b') { continue }
            $limites = $atual.BoundingRectangle
            if ($limites.IsEmpty) { continue }
            [PSCustomObject]@{
                nome = $nome; tipo = $tipo; id = $atual.AutomationId; habilitado = $atual.IsEnabled
                visivel = !$atual.IsOffscreen; x = [int]($limites.X + $limites.Width / 2)
                y = [int]($limites.Y + $limites.Height / 2)
                largura = [int]$limites.Width; altura = [int]$limites.Height
            }
        } catch [System.Windows.Automation.ElementNotAvailableException] {}
    }
)
ConvertTo-Json -InputObject $itens -Compress
"""

ENVIAR = re.compile(r"^(?:send(?: prompt| message)?|enviar(?: prompt| mensagem)?)$", re.I)
PARAR = re.compile(r"^(?:stop\b|parar\b|interromper\b)", re.I)
ENTRAR = re.compile(r"^(?:log\s*in|sign in|entrar|fazer login|iniciar sessão)$", re.I)
ACOES_RESPOSTA = re.compile(r"^(?:copy(?: response)?|copiar(?: resposta)?|good response|bad response|boa resposta|resposta ruim)$", re.I)
TURNO_EXISTENTE = re.compile(r"^(?:edit message|editar mensagem|regenerate(?: response)?|gerar novamente)$", re.I)
CAMPO_MENSAGEM = re.compile(r"^(?:ask anything|message ChatGPT|pergunte qualquer coisa|enviar mensagem ao ChatGPT|mensagem para (?:o )?ChatGPT)$", re.I)
ROTA_CHAT = re.compile(r"/(?:[a-z]{2}(?:-[a-z]{2})?(?:/|$))?(?:(?:c|g)/[^/]+(?:/c/[^/]+)?/?)?", re.I)
HOSTS_CHATGPT = {"chatgpt.com", "www.chatgpt.com"}


@dataclass(frozen=True)
class Controle:
    nome: str
    tipo: str
    id: str
    habilitado: bool
    visivel: bool
    x: int
    y: int
    largura: int = 0
    altura: int = 0


def escolher_controle(controles: list[Controle], padrao: re.Pattern, *tipos: str) -> Controle | None:
    candidatos = [c for c in controles if c.visivel and c.habilitado and c.tipo in tipos and padrao.search(c.nome or "")]
    return candidatos[-1] if candidatos else None


def localizar_compositor(controles: list[Controle], *, aceitar_editor_unico: bool = True) -> Controle | None:
    editor = next((c for c in controles if c.id == "prompt-textarea" and c.visivel and c.habilitado), None)
    if editor is None:
        editor = escolher_controle(controles, CAMPO_MENSAGEM, "Edit", "Group")
    if editor is None and aceitar_editor_unico:
        editores = [c for c in controles if c.tipo == "Edit" and c.visivel and c.habilitado]
        if len(editores) == 1:
            editor = editores[0]
    return editor


def blocos_de_colagem(mensagem: str, limite: int = 1_800):
    while len(mensagem) > limite:
        limite_linha = mensagem.rfind("\n", 0, limite) + 1
        corte = limite_linha if limite_linha >= limite // 2 else limite
        yield mensagem[:corte]
        mensagem = mensagem[corte:]
    if mensagem:
        yield mensagem


def endereco_normalizado(texto: str) -> str:
    texto = texto.strip(" \t\r\n\u200b\u200e\u200f\ufeff")
    if re.match(r"^(?:www\.)?chatgpt\.com(?=$|[/:?#])", texto, re.I):
        return f"https://{texto}"
    return texto


def rota_chatgpt(texto: str) -> str | None:
    try:
        url = urlsplit(endereco_normalizado(texto))
        if url.scheme == "https" and url.hostname in HOSTS_CHATGPT and url.username is None and url.port in (None, 443):
            return url.path or "/"
    except ValueError:
        pass
    return None


class EdgeAberto:
    def __init__(self, *, aguardar_atalho: bool = True):
        if not hasattr(ctypes, "windll"):
            raise RuntimeError("O modo GUI do Edge requer Windows.")
        self._user32 = ctypes.windll.user32
        self._user32.GetForegroundWindow.restype = wintypes.HWND
        self._user32.GetAncestor.argtypes = (wintypes.HWND, wintypes.UINT)
        self._user32.GetAncestor.restype = wintypes.HWND
        self._user32.GetClassNameW.argtypes = (wintypes.HWND, wintypes.LPWSTR, ctypes.c_int)
        self._user32.GetWindowThreadProcessId.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.DWORD))
        self._user32.GetWindowRect.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.RECT))
        self._user32.GetWindowRect.restype = wintypes.BOOL
        self.ultimo_endereco = ""
        if aguardar_atalho:
            print("Abra o ChatGPT no Edge. Com o Edge em primeiro plano, pressione Shift+J.", flush=True)
            aguardar_inicio_processo()
        self.janela = self._user32.GetForegroundWindow()
        classe = ctypes.create_unicode_buffer(100)
        self._user32.GetClassNameW(self.janela, classe, len(classe))
        if classe.value != "Chrome_WidgetWin_1" or not self._janela_do_edge():
            raise RuntimeError("Coloque uma janela do Microsoft Edge em primeiro plano ao pressionar Shift+J.")

    def _janela_do_edge(self) -> bool:
        pid = wintypes.DWORD()
        self._user32.GetWindowThreadProcessId(self.janela, ctypes.byref(pid))
        kernel = ctypes.windll.kernel32
        kernel.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
        kernel.OpenProcess.restype = wintypes.HANDLE
        kernel.CloseHandle.argtypes = (wintypes.HANDLE,)
        kernel.QueryFullProcessImageNameW.argtypes = (
            wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD),
        )
        processo = kernel.OpenProcess(0x1000, False, pid.value)
        if not processo:
            return False
        try:
            buffer = ctypes.create_unicode_buffer(2048)
            tamanho = wintypes.DWORD(len(buffer))
            return bool(kernel.QueryFullProcessImageNameW(processo, 0, buffer, ctypes.byref(tamanho))) and (
                Path(buffer.value).name.casefold() == "msedge.exe"
            )
        finally:
            kernel.CloseHandle(processo)

    def verificar_foco(self, dialogo: int | None = None) -> None:
        esperado = dialogo or self.janela
        if self._user32.GetForegroundWindow() != esperado:
            raise RuntimeError("A janela ativa mudou durante a execução. Retome com o Edge em primeiro plano.")

    def _consultar_uia(self, consulta: str, dialogo: int | None = None, *, caminho: str = ""):
        self.verificar_foco(dialogo)
        resultado = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", _LER_CONTROLES],
            env={**os.environ, "ROGERIO_UIA_HWND": str(dialogo or self.janela),
                 "ROGERIO_UIA_DOCUMENTO": consulta, "ROGERIO_UIA_CAMINHO": caminho},
            capture_output=True, timeout=15, creationflags=subprocess.CREATE_NO_WINDOW, check=False,
        )
        if resultado.returncode:
            detalhe = resultado.stderr.decode("utf-8", errors="replace").strip()
            raise RuntimeError(f"Falha ao ler os controles nativos do Edge. {detalhe}")
        return json.loads(resultado.stdout.decode("utf-8-sig"))

    def controles(self, *, documento: bool = True, dialogo: int | None = None) -> list[Controle]:
        return [Controle(**item) for item in self._consultar_uia(str(int(documento)), dialogo)]

    def clicar(self, controle: Controle, dialogo: int | None = None) -> None:
        self.verificar_foco(dialogo)
        pag.click(controle.x, controle.y)

    def passar_mouse(self, controle: Controle) -> None:
        self.verificar_foco()
        pag.moveTo(controle.x, controle.y)

    def rolar_para_baixo(self) -> None:
        self.verificar_foco()
        limites = wintypes.RECT()
        if not self._user32.GetWindowRect(self.janela, ctypes.byref(limites)):
            raise RuntimeError("Não foi possível localizar a janela do Edge para rolar a conversa.")
        x = limites.left + (limites.right - limites.left) * 2 // 3
        y = limites.top + (limites.bottom - limites.top) * 2 // 3
        pag.scroll(-60, x=x, y=y)

    def _copiar(self, *atalhos: tuple[str, ...]) -> str:
        self.verificar_foco()
        marcador = uuid4().hex
        pyperclip.copy(marcador)
        for teclas in atalhos:
            self.verificar_foco()
            pag.hotkey(*teclas)
        for _ in range(6):
            self.verificar_foco()
            texto = pyperclip.paste()
            if texto != marcador:
                return texto
            pag.sleep(0.1)
        return ""

    def endereco(self) -> str:
        texto = self._consultar_uia("endereco")
        if not texto:
            texto = self._copiar(("ctrl", "l"), ("ctrl", "a"), ("ctrl", "c"))
            self.verificar_foco()
            pag.press("esc")
        self.ultimo_endereco = endereco_normalizado(texto)
        return self.ultimo_endereco

    def verificar_chatgpt(self, *, novo: bool = False) -> bool:
        rota = rota_chatgpt(self.endereco())
        if rota is None:
            return False
        if not novo:
            return True
        controles = self.controles()
        if not localizar_compositor(controles, aceitar_editor_unico=bool(ROTA_CHAT.fullmatch(rota))):
            return False
        return not any(
            c.tipo == "Button" and any(padrao.fullmatch(c.nome or "") for padrao in (ACOES_RESPOSTA, TURNO_EXISTENTE))
            for c in controles
        ) and not escolher_controle(controles, PARAR, "Button")

    def erro_chat_novo(self, acao: str) -> RuntimeError:
        try:
            url = urlsplit(self.ultimo_endereco)
            encontrado = f"{url.hostname}{url.path}" if url.hostname else "endereço indisponível"
        except ValueError:
            encontrado = "endereço inválido"
        return RuntimeError(f"Não consegui confirmar um chat novo do ChatGPT para {acao}. Edge mostrou {encontrado}.")

    def esperar_controle(self, padrao: re.Pattern, tipos: tuple[str, ...], *, documento: bool = True, timeout: int = 25) -> Controle:
        prazo = time.monotonic() + timeout
        while time.monotonic() < prazo:
            controles = self.controles(documento=documento)
            if documento and escolher_controle(controles, ENTRAR, "Button", "Hyperlink"):
                raise RuntimeError("Entre no ChatGPT no Edge antes de iniciar o scraper.")
            if controle := escolher_controle(controles, padrao, *tipos):
                return controle
            aguardar(0.7)
        raise TimeoutError(f"O Edge não mostrou o controle esperado ({padrao.pattern}).")

    def iniciar_chat(self) -> None:
        if not self.verificar_chatgpt():
            raise self.erro_chat_novo("usar Ctrl+Shift+O")
        self.verificar_foco()
        pag.hotkey("ctrl", "f6")
        pag.hotkey("ctrl", "shift", "o")
        aguardar(0.6)
        prazo = time.monotonic() + 10
        while time.monotonic() < prazo:
            if self.verificar_chatgpt(novo=True):
                return
            aguardar(0.6)
        raise self.erro_chat_novo("iniciar a avaliação")

    def dialogo_arquivo(self) -> int | None:
        janela = self._user32.GetForegroundWindow()
        if janela == self.janela:
            return None
        classe = ctypes.create_unicode_buffer(100)
        self._user32.GetClassNameW(janela, classe, len(classe))
        if classe.value == "#32770" and self._user32.GetAncestor(janela, 3) == self.janela:
            return janela
        return None

    def preencher_dialogo(self, janela: int, caminho: str) -> None:
        prazo = time.monotonic() + 10
        while time.monotonic() < prazo:
            if self._consultar_uia("arquivo", janela, caminho=caminho):
                self.verificar_foco(janela)
                pag.press("enter")
                return
            aguardar(0.4)
        raise TimeoutError(f"O campo Nome do arquivo do seletor não ficou pronto para {Path(caminho).name}.")

    def abrir_seletor_local(self) -> None:
        if not self.verificar_chatgpt(novo=True):
            raise self.erro_chat_novo("anexar o lote")
        self.verificar_foco()
        pag.hotkey("ctrl", "f6")
        pag.hotkey("ctrl", "u")
        pag.sleep(2)

    def anexar(self, caminhos: list[Path]) -> None:
        for caminho in caminhos:
            absoluto = caminho.resolve(strict=True)
            self.abrir_seletor_local()
            janela = self._user32.GetForegroundWindow()
            if janela == self.janela or self._user32.GetAncestor(janela, 3) != self.janela:
                raise RuntimeError(f"O seletor não assumiu o foco após Ctrl+U para {caminho.name}.")
            colar_texto(str(absoluto))
            self.verificar_foco(janela)
            pag.press("enter")
            prazo = time.monotonic() + 10
            while self._user32.GetForegroundWindow() != self.janela:
                if time.monotonic() >= prazo:
                    raise TimeoutError(f"O seletor de arquivos não aceitou o caminho de {caminho.name}.")
                aguardar(0.5)

    def _colar_prompt(self, mensagem: str) -> None:
        blocos = list(blocos_de_colagem(mensagem))
        acumulado = ""
        for indice, bloco in enumerate(blocos, start=1):
            anterior = acumulado.split()
            acumulado += bloco
            esperado = acumulado.split()
            for espera in (4, 10, None):
                self.verificar_foco()
                colar_texto(bloco)
                pag.sleep(1)
                recebido = self._copiar(("ctrl", "a"), ("ctrl", "c")).split()
                if recebido == esperado:
                    self.verificar_foco()
                    pag.hotkey("ctrl", "end")
                    break
                if espera is None:
                    raise RuntimeError(f"O texto do bloco {indice}/{len(blocos)} continuou incompleto após as novas tentativas.")
                self.verificar_foco()
                if recebido != anterior:
                    pag.hotkey("ctrl", "z")
                print(f"Falha na conferência do bloco {indice}/{len(blocos)}. Tentando novamente em {espera} s.", flush=True)
                pag.sleep(espera)
                restaurado = self._copiar(("ctrl", "a"), ("ctrl", "c")).split()
                if restaurado != anterior:
                    raise RuntimeError(f"Não foi possível restaurar o texto anterior ao bloco {indice}/{len(blocos)}.")
                self.verificar_foco()
                pag.hotkey("ctrl", "end")

    def enviar(self, mensagem: str, *, novo: bool = False) -> None:
        if not self.verificar_chatgpt(novo=novo):
            raise RuntimeError("A aba ativa não corresponde ao chat esperado.")
        editor = localizar_compositor(self.controles())
        if editor is None:
            raise RuntimeError("Não encontrei um campo de mensagem único no ChatGPT.")
        self.clicar(editor)
        self._colar_prompt(mensagem)
        print("Prompt colado. Aguardando o ChatGPT habilitar Enviar.", flush=True)
        self.clicar(self.esperar_controle(ENVIAR, ("Button",), timeout=120))

    def copiar_pagina(self) -> str:
        return self._copiar(("ctrl", "f6"), ("ctrl", "a"), ("ctrl", "c"))
