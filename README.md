# Rogério BNB

Catálogo de hospedagens por viagem. A página inicial lista as viagens públicas. A busca filtra por nome ou localidade e libera viagens privadas na sessão ao receber o código exato, sem login.

## Estrutura

```text
viagens/
  publicas/<id>/
  privadas/<id>/
    viagem.json
    busca.json
    links.txt ou coleta.json
    prompt-avaliacao.md
    capturas/
    pacotes/
    avaliacoes/
    site/
```

Cada viagem usa os mesmos arquivos. `viagem.json` define nome, local, datas, hóspedes, teto e, quando houver, pesos da classificação. `site/` contém o catálogo e os arquivos que o site usa. `banco/imoveis.sqlite` e `public/fotos/` guardam dados e fotos compartilháveis dos anúncios. Preços, capturas completas e pareceres de cada viagem ficam na sua própria pasta.

## Adicionar uma viagem

```powershell
npm run viagem -- nova fim-de-semana publica "Fim de semana"
npm run viagem -- nova feriado-grupo privada "Feriado do grupo"
```

Preencha `viagem.json` e cole os links em `links.txt`, um por linha. Se você já tem um JSON com os anúncios e preços da busca, use-o como `coleta.json` e deixe o arquivo de links em branco. Ajuste o prompt ao perfil do grupo antes de pedir avaliações. A classificação pode ser ativada em `viagem.json` com `classificador: true`, hóspedes e teto preenchidos e pesos próprios, como nos exemplos existentes.

Use a seção **Casos especiais** do prompt para descrever roteiros alternativos. Cadastre o mesmo ID e o texto da etiqueta em `casosEspeciais` no `viagem.json`. Cada avaliação pode retornar `casos_especiais` com pares de `id` e `justificativa`. O catálogo exibe essas etiquetas nos cards, com a justificativa na página do imóvel. A nota geral usa os critérios da rotina principal.

Use `requisitosPorFaixa` no `viagem.json` para declarar necessidades próprias da viagem. Cada faixa, de `bronze` a `estrelado`, recebe uma lista de requisitos. Cada requisito tem um `rotulo` e uma lista `qualquerDe` com os campos que podem atendê-lo. Use um único campo para exigir uma comodidade específica e requisitos separados quando todos precisam ser atendidos. `motivo` pode personalizar a mensagem exibida.

```json
{
  "requisitosPorFaixa": {
    "prata": [
      { "rotulo": "Churrasqueira", "qualquerDe": ["churrasqueira"] }
    ],
    "ouro": [
      { "rotulo": "Ventilador ou ar-condicionado", "qualquerDe": ["ventilador", "ar_condicionado"] }
    ]
  },
  "confirmarRequisitosParaFaixa": "diamante"
}
```

Nas faixas de bronze a diamante, uma ausência confirmada limita o imóvel à faixa anterior à do requisito. `confirmarRequisitosParaFaixa` exige que os requisitos daquela faixa e das anteriores estejam confirmados para avançar. Um imóvel Diamante sobe para Estrelado quando atende à regra de oferta extraordinária e aos requisitos de `estrelado` da viagem. Uma viagem sem `requisitosPorFaixa` segue os critérios gerais. Rode `npm run viagem -- atualizar <viagem>` para recalcular o catálogo após editar a configuração.

## Busca de imóveis no Airbnb (scraper 0)

Copie [busca-modelo.json](scrapper_inicial/busca-modelo.json) para `busca.json` na pasta da viagem. Preencha `cidades` com os destinos, incluindo estado e país quando necessário, e ajuste os filtros.

| Campo em `filtros` | Valor |
| --- | --- |
| `checkin`, `checkout`, `hospedes` | Datas `AAAA-MM-DD` e quantidade de adultos. Quando omitidos, vêm de `viagem.json`. |
| `tipos_espaco` | Lista com `inteiro`, `privativo`, `compartilhado` ou `hotel`. |
| `quartos_min`, `camas_min`, `banheiros_min` | Quantidades mínimas. |
| `preco_min_brl`, `preco_max_brl` | Faixa usada no filtro do Airbnb. O teto de `viagem.json` continua sendo o orçamento da viagem. |
| `comodidades_ids` | Lista opcional dos IDs numéricos presentes em `amenities[]` na URL de uma busca filtrada no Airbnb. |

Para filtros extras, copie os parâmetros da URL de uma busca já filtrada no Airbnb para o objeto `parametros_airbnb`, ao lado de `filtros`. Use uma lista quando um parâmetro tiver vários valores.

```powershell
npm run viagem -- coletar aniversario-mateus --listar
npm run viagem -- coletar aniversario-mateus
npm run viagem -- capturar aniversario-mateus --listar
```

`coletar` usa o mesmo Playwright e Chromium de `capturar`. Use `--visivel` para acompanhar o navegador e `--limite-paginas 1` para uma primeira amostra de cada cidade. Ao concluir cada destino, o scraper atualiza `coleta.json` com os links e IDs únicos em `imoveis` e os parâmetros da viagem em `metadados`. Se a execução parar, ficam salvos os destinos concluídos e o arquivo indica `status: "parcial"`. O Airbnb pode mostrar imóveis de cidades vizinhas. A etapa `capturar` confere os detalhes do anúncio.

Para comparar com uma coleta existente, use `--saida caminho/alternativo.json` em `coletar` e `--entrada caminho/alternativo.json` em `capturar`. Use `--substituir` para trocar explicitamente o arquivo anterior ao salvar o primeiro destino. Deixe `links.txt` sem links ativos se for usar o JSON como fonte do catálogo.

## Captura e avaliação

Rode os comandos na raiz. Substitua `aniversario-mateus` pelo identificador da viagem que deseja processar.

```powershell
npm run viagem -- atualizar aniversario-mateus
npm run viagem -- capturar aniversario-mateus --limite 5
npm run viagem -- preparar aniversario-mateus
npm run viagem -- organizar aniversario-mateus
npm run viagem -- planejar aniversario-mateus
npm run viagem -- avaliar aniversario-mateus --lote lote_01
npm run viagem -- atualizar aniversario-mateus
```

`capturar` sem filtros processa a coleta toda. Para retomar, use `--pendentes` para buscar os imóveis sem `captura.json`, inclusive lacunas no meio da fila. Combine com `--sem-galeria` para revisar depois os imóveis que já estavam sem galeria validada no início da execução. Usado sozinho, `--sem-galeria` faz apenas a revisão. O limite vale para a fila combinada. Acrescente `--listar` para conferir a seleção sem abrir o navegador.

```powershell
npm run viagem -- capturar carnaval-2027 --pendentes
npm run viagem -- capturar carnaval-2027 --pendentes --sem-galeria
```

`planejar` lista a fila local. `avaliar` usa o ChatGPT por padrão. Use `ROGERIO_PYTHON` se precisar apontar para outro executável Python.

Depois do parser, a triagem provisória usa os dados de `dados.json` para dar prioridade a imóveis com estrutura para o grupo, bom histórico e itens básicos. Disponibilidade, preço confirmado, capacidade e ausência explícita de cozinha ajudam a adiar casos com impedimentos. A triagem define a ordem de envio para avaliação. O catálogo recebe a classificação a partir dos pareceres.

```powershell
npm run viagem -- organizar carnaval-2027 --por-lote 5
npm run viagem -- planejar carnaval-2027 --limite-lotes 5
npm run viagem -- avaliar carnaval-2027
npm run viagem -- validar-prioridade
```

`preparar` gera pacotes individuais em `pacotes/prontos/`. Em seguida, `organizar` agrupa os imóveis por prioridade na fila de avaliação. Use `organizar <viagem> --por-lote 5` para definir o tamanho dos lotes novos. O organizador também aproveita os pacotes de lotes antigos e preserva os identificadores e a composição dos lotes com pareceres. A fila fica em `pacotes/fila-avaliacao.json` e é usada por `planejar` e `avaliar`. Use `--ordem-lotes` para seguir a ordem numérica. A validação compara as regras com os rótulos do catálogo para cada viagem com pacotes e pareceres.

O fluxo padrão do ChatGPT conta até oito lotes enviados por ciclo, aguarda 3h15 e retoma enquanto houver pendências. A contagem e o horário de retomada são preservados ao fechar o script. Use `--sem-pausa` para seguir sem a pausa local naquela execução quando o ChatGPT aceitar novos lotes. `--limite-lotes` define o máximo total da execução. No modo GUI, mantenha a janela do Edge ativa na hora da retomada. Use `Ctrl+C` para encerrar durante a pausa.

### Fluxo freestyle

```powershell
npm run viagem -- avaliar carnaval-2027 --fluxo freestyle
```

No Windows, abra o ChatGPT no Edge e pressione `Shift+J` com a janela em primeiro plano. O avaliador abre um chat novo, anexa os dados e as imagens de um lote e envia o prompt. Baixe o JSON manualmente assim que o ChatGPT responder. O avaliador valida o arquivo em Downloads e o salva na pasta da viagem. Use `--downloads <pasta>` se o Edge salvar em outro local.

Depois que o terminal confirmar o arquivo, pressione `Shift+J` quando quiser enviar o próximo lote. O ritmo do freestyle é manual. Para encerrar, use `Ctrl+C` no terminal. Ao retomar, o script aguarda o download de um lote já enviado. Para repetir um envio que ficou sem resposta, use `--reenviar-pendente` com `--fluxo freestyle`.

### Rodadas de comparação

```powershell
npm run viagem -- avaliar aniversario-mateus
npm run viagem -- avaliar aniversario-mateus --rodada dados-atualizados
```

O primeiro comando retoma os lotes pendentes. O segundo cria uma rodada de comparação em `avaliacoes/rodadas/dados-atualizados/`, com checkpoint próprio. Repita com o mesmo nome para continuar a rodada. Acrescente `--lote lote_01` para restringir a um lote. As rodadas do ChatGPT compartilham o intervalo da viagem.

O scraper abre **Mostrar todas as comodidades** quando o botão está disponível. `preparar` também lê a lista completa quando ela já está nos dados da página salva. O catálogo diferencia os itens anunciados, os que o Airbnb marca como indisponíveis e os que ficam sem confirmação.

Na captura padrão, o scraper também expande a descrição e lê até 10 comentários. Ele seleciona **Mais recentes** quando essa ordenação está disponível e registra a ordem usada. Para atualizar essas partes separadamente, os comandos abaixo gravam apenas os JSONs extras e o manifesto da execução. `preparar` incorpora os dados à próxima geração dos pacotes individuais.

```powershell
npm run viagem -- capturar aniversario-mateus --so-descricao --limite 1
npm run viagem -- capturar aniversario-mateus --so-avaliacoes --limite 1
npm run viagem -- capturar aniversario-mateus --so-comodidades --limite 1
npm run viagem -- capturar aniversario-mateus --so-descricao --so-avaliacoes --so-comodidades --limite 1
```

Troque `--limite 1` por `--airbnb-id <id>` para escolher um imóvel. Use `--limite-avaliacoes <n>` para ajustar a amostra por anúncio, entre 1 e 25.

`atualizar` importa os pareceres e completa o índice de galerias a partir das capturas locais. As galerias já registradas são preservadas. No Windows, o comando também gera as capas e imagens das capturas novas ou alteradas antes de montar o catálogo, usando PowerShell. A primeira atualização funciona antes da coleta. Use `npm run viagem -- fotos <viagem>` para refazer as capas e imagens manualmente.

Para o Carnaval 2027, `npm run viagem -- atualizar carnaval-2027` também reconstrói a fila individual v0.1 e atualiza as simulações no catálogo. O Python usado na importação precisa do NumPy (`python -m pip install numpy`). Para atualizar somente essa análise com os pareceres publicados, rode `node scripts/ordem-individual.mjs`. Os dois comandos usam as mesmas funções e preservam os lotes enviados.

A fila considera os pacotes prontos e desempata por ID. Os testes de retirada de componentes comparam somente imóveis com parecer. O acerto da Nota Final exclui inelegíveis, preços acima do teto e notas ausentes. O teste de contraste usa as notas brutas de infraestrutura em lotes originais completos. As sementes são fixas para permitir a reprodução dos resultados.

### Fluxo premium com OpenRouter

Copie `scrapper_inicial/.env.example` para `scrapper_inicial/.env.openrouter.local` e cole sua chave após `OPENROUTER_API_KEY=`. O arquivo local é ignorado pelo Git. `OPENROUTER_MODEL` é opcional e usa `openai/gpt-4.1-mini` por padrão. Se escolher outro modelo, use um que aceite imagens e saída estruturada em JSON. [Chaves do OpenRouter](https://openrouter.ai/settings/keys) · [Modelo padrão](https://openrouter.ai/openai/gpt-4.1-mini)

Use `--fluxo premium` para uma execução ou defina `"fluxoAvaliacao": "premium"` no `viagem.json` para tornar esse fluxo o padrão da viagem. `openrouter` também é aceito como alias de `premium`.

`planejar` é uma prévia local e dispensa a chave. `avaliar` envia o JSON do imóvel e até três imagens da galeria por chamada e consome créditos da conta. O avaliador faz até quatro chamadas simultâneas e guarda os pareceres validados para retomar a execução. Use uma rodada própria para comparar um lote. As avaliações da rodada ficam em `avaliacoes/rodadas/piloto-openrouter/`.

```powershell
npm run viagem -- planejar carnaval-2027 --fluxo premium --rodada piloto-openrouter --lote lote_01
npm run viagem -- avaliar carnaval-2027 --fluxo premium --rodada piloto-openrouter --lote lote_01
```

## Site e Vercel

Com Node.js 22.13 ou posterior, rode `npm ci` e `npm run dev`. Cada viagem tem URL própria sob `/viagens/<id>`. Após adicionar ou atualizar uma viagem pública, reinicie o servidor de desenvolvimento ou rode `npm run build` para atualizar a seleção pública.

O build copia apenas os arquivos de `site/` das viagens públicas para `dist`. A função `api/viagem-privada.js` serve os arquivos de `site/` das viagens privadas para as sessões que desbloquearam cada uma delas. Inclua os arquivos gerados de `site/` na publicação.

Para cada viagem privada, configure `CODIGO_VIAGEM_<ID>` com o identificador em maiúsculas e hífens trocados por `_`. Exemplos: `CODIGO_VIAGEM_ANIVERSARIO_MATEUS` e `CODIGO_VIAGEM_FERIADO_GRUPO`. Use códigos distintos. Cada código libera sua viagem, e uma sessão pode acessar várias viagens desbloqueadas. `SEGREDO_SESSAO_VIAGEM` é compartilhado e deve ter pelo menos 32 caracteres. Use `.env.local` localmente e as variáveis do projeto na Vercel. [Variáveis de ambiente da Vercel](https://vercel.com/docs/environment-variables)
