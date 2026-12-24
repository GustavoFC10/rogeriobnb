# Mudanças no Prompt de Avaliação — Planejamento

> **Status:** Planejamento e registro de decisões. **Nenhuma alteração foi aplicada** aos prompts ativos, scripts ou frontend ainda.

## 1. Objetivo

Readaptar o fluxo de avaliação do Rogério BNB para sair de prompts editados manualmente por viagem (como [prompt-avaliacao-api.md](file:///c:/Users/gusta/OneDrive/Documentos/GitHub/rogeriobnb/viagens/rogeriozona/carnaval-2027/prompt-avaliacao-api.md)) e caminhar para um modelo estruturado, gerável via formulário (campos predefinidos + campos livres), com economia de tokens e calibração adequada para **GPT-6 Luna**, **GPT-6.1 Terra** e **GPT-6.2 Sol**.

---

## 2. Decisões já definidas

### 2.1. Repetições de regra no Luna (cuidado crítico)
- **Contexto real:** o prompt atual foi refinado empiricamente usando **GPT-6 Luna** como base. As repetições da regra de *"não descontar nota por falta de confirmação (ex.: estacionamento)"* foram o que finalmente fez o Luna parar de penalizar imóveis indevidamente.
- **Diretriz:** **não remover** o reforço de forma cega. Em vez de simplesmente cortar repetições, vamos:
  1. Testar a substituição de parágrafos repetidos por **regras afirmativas compactas + tabela de decisão / microexemplos** (onde o comportamento correto fica inequívoco: *"não confirmou → registrar em `pendencias`, manter nota baseada nas demais evidências, não incluir em `pontos_negativos`"*).
  2. Manter a possibilidade de um **bloco de reforço específico apenas para o tier `Luna`**, caso o teste A/B mostre que ele volta a penalizar lacunas sem repetição estratégica.
  3. Para **Terra** e **Sol**, priorizar texto DRY (cada regra escrita uma única vez), especialmente porque o `Sol` já roda com `reasoning.effort: "high"` em [avaliacao_api.py](file:///c:/Users/gusta/OneDrive/Documentos/GitHub/rogeriobnb/scrapper_inicial/avaliacao_api.py) e repetições longas geram excesso de tokens de raciocínio.

### 2.2. Remoção completa de elegibilidade e verificação de preço
- Retirar do prompt toda a lógica de **elegibilidade** (`elegibilidade`) e **verificação/registro de preço** (`preco_considerado`).
- Manter uma **regra explícita e inequívoca** de que o **preço NÃO deve ser considerado** no cálculo da qualidade geral nem das notas de categoria (sem termos como "barato", "caro", "custo-benefício", "oportunidade", etc.).
- **Motivo:** elegibilidade e preço são verificações factuais/programáticas (feitas pelos dados coletados e pelo sistema de consolidação), não julgamentos qualitativos do LLM.
- **Consequência técnica (para a fase de implementação):** atualizar o schema de saída e validar impacto nos arquivos que hoje referenciam `elegibilidade` ou `preco_considerado`.

### 2.3. Remoção do bloco JSON literal do prompt
- Como [avaliacao_api.py](file:///c:/Users/gusta/OneDrive/Documentos/GitHub/rogeriobnb/scrapper_inicial/avaliacao_api.py) já utiliza `response_format: { type: "json_schema", strict: true }`, o bloco JSON inteiro dentro do markdown é redundante.
- Remover o exemplo JSON do texto do prompt para **economizar tokens/créditos** e eliminar fonte duplicada de verdade.
- Manter no prompt apenas instruções semânticas curtas sobre o significado dos campos (ex.: diferença entre `evidencias`, `pontos_negativos`, `justificativa`, `nota`, `confianca` e `provisorio`).

### 2.4. Parâmetros de viagem que permanecem no prompt
- Manter parâmetros que **alteram diretamente a avaliação qualitativa** da experiência, mesmo que também existam em `viagem.json`:
  - Duração / datas (noites, estação/período).
  - Número de hóspedes.
  - Perfil/composição relevante do grupo (ex.: amigos, família).
  - Transporte (ex.: 2 carros) e rotina esperada (ex.: cozinhar, permanecer no imóvel, ir à praia).
- **Fora de escopo por enquanto (visão futura):**
  - Geração do próprio `viagem.json` via formulário (no mesmo formulário ou em um complementar).
  - Derivação amigável de `r0` e `k` (`ajustePreco`) a partir de perguntas simples (ex.: *"quanto pretende gastar nessa viagem?"*, *"qual a importância da economia de dinheiro: A - apenas para empates, B - para casos de diferenças extremas..."*).

---

## 3. Arquitetura proposta (3 camadas)

| Camada | Conteúdo | Variabilidade | Cacheabilidade |
|---|---|---|---|
| **1. Núcleo Invariante** | Contrato multimodal, escala 0–10 (incrementos de 0,5), regras anti-viés, regra explícita de ignorar preço, fronteiras das 6 categorias, protocolo de análise visual, semântica dos campos do schema | Fixo entre viagens | Alta (prefixo estático) |
| **2. Perfil da Viagem** | Dados que afetam qualidade (duração, datas, hóspedes, região, transporte, clima, rotina), modificadores leves por critério, anti-premissas, casos especiais, campos livres guiados | Gerado pelo formulário por viagem | Média (fixo dentro da mesma viagem) |
| **3. Adaptador por Tier** | Ajuste de estilo/reforço para `luna`, `terra` e `sol` (ex.: checklist/tabela de decisão curta para Luna; núcleo completo para Terra; versão enxuta e densa sem repetições para Sol) | Fixo por modelo | Alta |

---

## 4. O que sai vs. o que fica no novo prompt

### Sai
- Seção de elegibilidade (`elegivel_na_captura`, `potencialmente_elegivel`, `inelegivel`).
- Seção de verificação/registro factual de preço (`preco_considerado`, teto R$, soma de taxas, valor por pessoa).
- Bloco literal completo do JSON de saída.
- Repetições textuais dispersas (mantendo validação específica para o Luna no bloco de teste A/B).

### Fica
- Contrato da chamada multimodal (sem internet, analisar apenas o conteúdo recebido).
- Parâmetros de viagem relevantes para qualidade (datas/noites, hóspedes, local, transporte, clima, rotina).
- Regra explícita: **não considerar preço** na qualidade geral nem nas seis categorias.
- Escala absoluta 0–10 (incrementos de 0,5).
- Fronteiras entre as 6 categorias (`localizacao_entorno`, `acomodacao_descanso`, `infraestrutura_praticidade`, `convivencia_lazer`, `conservacao_limpeza`, `confiabilidade_hospedagem`).
- Análise visual obrigatória antes das notas.
- Diferenciação entre fato declarado, observado em foto, relato de hóspede, inferência e lacuna.
- Semântica de `confianca`, `provisorio` e `nota: null`.
- `casos_especiais` (quando cadastrados na viagem).

---

## 5. Impacto preliminar mapeado no repositório

Referências encontradas atualmente a `elegibilidade` ou `preco_considerado` (para revisar apenas **quando** formos implementar):

- **Scripts / Python:**
  - [importar-dados.mjs](file:///c:/Users/gusta/OneDrive/Documentos/GitHub/rogeriobnb/scripts/importar-dados.mjs) (1 ocorrência)
  - [test_galeria_premium.py](file:///c:/Users/gusta/OneDrive/Documentos/GitHub/rogeriobnb/scrapper_inicial/test_galeria_premium.py) (1 ocorrência)
  - [test_preparar_lotes_gpt.py](file:///c:/Users/gusta/OneDrive/Documentos/GitHub/rogeriobnb/scrapper_inicial/test_preparar_lotes_gpt.py) (3 ocorrências)
- **Frontend:**
  - [Listing.jsx](file:///c:/Users/gusta/OneDrive/Documentos/GitHub/rogeriobnb/src/Listing.jsx) (5 ocorrências)
  - [OrderAnalysis.jsx](file:///c:/Users/gusta/OneDrive/Documentos/GitHub/rogeriobnb/src/OrderAnalysis.jsx) (4 ocorrências)
  - [OrderScores.jsx](file:///c:/Users/gusta/OneDrive/Documentos/GitHub/rogeriobnb/src/OrderScores.jsx) (4 ocorrências)
  - [OrderSimulations.jsx](file:///c:/Users/gusta/OneDrive/Documentos/GitHub/rogeriobnb/src/OrderSimulations.jsx) (3 ocorrências)

> **Atenção na implementação:** decidir se os pareceres antigos (que já têm `elegibilidade` e `preco_considerado`) continuarão suportados por compatibilidade retroativa no importador/frontend, ou se vamos manter uma versão de schema nova (ex.: `4.0.0`) convivendo com a `3.0.0`.

---

## 6. Estratégia de teste antes de substituir o prompt atual

1. **Selecionar uma amostra de controle** do Carnaval 2027 (incluindo imóveis que historicamente deram trabalho no Luna — ex.: estacionamento não confirmado, poucos comentários, poucos assentos visíveis, ausência de ar-condicionado em parte dos quartos).
2. **Rodar em rodada isolada** (`--rodada ...`, sem sobrescrever o catálogo publicado) comparando:
   - **Baseline:** prompt atual (505 linhas, Luna).
   - **Variante A (limpa + tabela de decisão):** sem JSON literal, sem elegibilidade/preço, DRY + tabela curta *"falta de confirmação → `pendencias` (não reduzir nota)"*.
   - **Variante B (limpa + reforço compacto Luna):** igual à A, mas com um checklist final curto de 5 linhas no final do prompt focado apenas em evitar penalização de lacunas.
3. **Métricas de comparação:**
   - Redução de tokens de entrada e custo por imóvel.
   - Taxa de falsos negativos em `pontos_negativos` (ex.: citar *"não foi possível confirmar vaga/estacionamento/assentos"* como ponto negativo).
   - Diferença média pareada nas 6 notas (evitar queda sistemática ou inflação artificial).
   - Presença de menções indevidas a preço nas justificativas/parecer.
4. **Depois de validado no Luna:** testar o adaptador enxuto em **Terra** e **Sol** na mesma amostra para confirmar estabilidade.

---

## 7. Pontos em aberto para fechar antes da implementação

- **Compatibilidade de schema:** `schema_version` sobe para `4.0.0` (sem `elegibilidade` e sem `preco_considerado`), mantendo leitura retroativa da `3.0.0` no importador e no site?
- **Onde o formulário vai viver inicialmente:** rota local no app React ou gerador standalone simples?
- **Formato de persistência do formulário:** arquivo separado `briefing-prompt.json` dentro da pasta da viagem ou uma seção nova dentro do `viagem.json`?
- **Reforço para preço:** além de remover `preco_considerado`, vale também **não enviar** os campos de preço do anúncio no JSON de entrada para o LLM (eliminação total de viés de preço na raiz)?
- **Tratamento de `evidencias` / `pendencias`:** remover `elegibilidade.pendencias` e centralizar todas as lacunas materiais em `parecer.pendencias` (já existente)?
