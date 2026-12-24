# Rogério BNB

Catálogo de hospedagens separado por grupos. Todos os grupos usam um código de acesso e, depois, uma seleção de perfil sem senha. As viagens atuais pertencem a `rogeriozona` e `mateus`; `familia` e `amigos-do-joao` já estão preparados para receber viagens.

## Estrutura

```text
viagens/
  <grupo>/<id>/
    viagem.json
    busca.json
    links.txt ou coleta.json
    prompt-avaliacao.md
    capturas/
    pacotes/
    avaliacoes/
    site/
```

`<grupo>` pode ser `rogeriozona`, `familia`, `amigos-do-joao` ou `mateus`.

Cada viagem usa os mesmos arquivos. `viagem.json` define nome, local, datas, hóspedes, teto e, quando houver, pesos da classificação. `site/` contém o catálogo e os arquivos que o site usa. `banco/imoveis.sqlite` e `public/fotos/` guardam dados e fotos compartilháveis dos anúncios. Preços, capturas completas e pareceres de cada viagem ficam na sua própria pasta.

## Adicionar uma viagem

```powershell
npm run viagem -- nova fim-de-semana rogeriozona "Fim de semana"
npm run viagem -- nova feriado-grupo familia "Feriado do grupo"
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

### Fluxos de avaliação pelo OpenRouter

Copie `scrapper_inicial/.env.example` para `scrapper_inicial/.env.openrouter.local` e preencha `OPENROUTER_API_KEY` com sua [chave do OpenRouter](https://openrouter.ai/settings/keys). O fluxo seleciona o modelo. A antiga variável global `OPENROUTER_MODEL` é ignorada para impedir que uma configuração antiga envie o premium ao Luna.

| Fluxo | Modelo | Destino normal |
|---|---|---|
| `provisorio` | `openai/gpt-6-luna` | `avaliacoes/provisorias/` |
| `premium` ou `openrouter` | `openai/gpt-6.1-terra` | `avaliacoes/` |

Use `--fluxo` para escolher uma execução ou `fluxoAvaliacao` no `viagem.json` para definir o padrão. Sem configuração, o padrão continua manual. Os dois fluxos de API usam `prompt-avaliacao-api.md` quando disponível e recorrem a `prompt-avaliacao.md` nas demais viagens. O Carnaval 2027 usa a V4. O pós-parser limpa avisos de detectores e câmeras, textos de interface e sugestões de destinos apenas na cópia enviada.

A prévia local não consome créditos. Os comandos abaixo mostram como avaliar um lote pelo Luna, importar a prévia e substituí-la pelo Terra.

```powershell
npm.cmd run viagem -- planejar carnaval-2027 --fluxo provisorio --limite-lotes 1
npm.cmd run viagem -- avaliar carnaval-2027 --fluxo provisorio --limite-lotes 1
npm.cmd run viagem -- atualizar carnaval-2027
npm.cmd run viagem -- avaliar carnaval-2027 --fluxo premium --limite-lotes 1
npm.cmd run viagem -- atualizar carnaval-2027
```

O provisório pula pareceres definitivos já disponíveis. Cada pasta tem seu próprio checkpoint e cache. Ao atualizar, um parecer definitivo, inclusive manual, tem prioridade sobre o provisório do mesmo imóvel. O site identifica as avaliações do Luna com a etiqueta **BETA** até a importação do parecer definitivo. Passe o mouse, use o teclado ou toque na etiqueta para ler a explicação. Selecionar `--rodada nome` isola o teste em `rodadas/nome` dentro da pasta do fluxo e o exclui da importação. Repetir uma execução interrompida reutiliza as respostas válidas.

### Galerias dos fluxos de API

Os fluxos premium e provisório e o comando `repetir-premium` usam `galeriaPremium` do `viagem.json`. Carnaval 2027 usa `separadas`. Viagens sem essa configuração usam `captura`. A opção `--galeria` substitui a preferência para uma execução. Escolha uma rodada nova ao trocar o formato.

| Opção | Imagens enviadas na mesma chamada |
|---|---|
| `--galeria captura` | Até três trechos da captura de tela do tour |
| `--galeria separadas` | Uma imagem por foto mantida |
| `--galeria mosaico` | Grades de até 1360 × 1360 pixels, em ordem de leitura |

Os dois formatos de fotos individuais usam Pillow, NumPy e OpenCV (`python -m pip install Pillow numpy opencv-python`). O índice `site/galerias.json` é gerado por `preparar` ou `fotos-individuais`. As fotos são baixadas do CDN do Airbnb e guardadas em `pacotes/.fotos-premium/`. O filtro compara enquadramentos com pequenos deslocamentos e mudanças de escala, e preserva ambientes numerados distintos. Cada foto mantém as proporções, com até 448 pixels no lado maior. As legendas acompanham a ordem dos anexos. A captura e o JSON originais permanecem intactos.

Para comparar os três formatos sem chamar o modelo, execute

```powershell
npm.cmd run viagem -- medir-galerias carnaval-2027 --airbnb-id 1384268513891924710 --airbnb-id 758287420390571761
```

Acrescente `--medir-api` para medir tokens e custo no OpenRouter. O teste envia apenas imagens e uma instrução curta idêntica em até três chamadas pagas por imóvel ao Luna. Não produz notas nem envia o JSON do anúncio. Há reuso por conteúdo para medições concluídas. O consumo varia com o número de fotos e o formato. Uma galeria longa pode sair mais cara mesmo depois da filtragem.

Em `avaliacoes/testes-galeria/<id>/`, veja os mosaicos e `local.json` ou `medicao.json`. Cada descarte registra o número da foto descartada, o da mantida e a similaridade. O arquivo da medição paga inclui descrições e o uso retornado pela API. Os tokens de entrada incluem a instrução comum.

### Repetir uma amostra premium

O comando usa os IDs na ordem do manifesto original, o modelo da rodada de referência, os pacotes atuais e o prompt de API da viagem. A base precisa ter um manifesto completo e um resultado por ID em `.openrouter`. Nenhum ranking é recalculado e a rodada original permanece intacta.

Para conferir a seleção localmente, execute

```powershell
npm.cmd run viagem -- repetir-premium carnaval-2027 --base luna-final-top100 --rodada luna-top100-v2
```

Para enviar os textos e galerias ao OpenRouter e consumir créditos, execute

```powershell
npm.cmd run viagem -- repetir-premium carnaval-2027 --base luna-final-top100 --rodada luna-top100-v2 --executar
```

Repita o mesmo comando após uma interrupção. Os resultados válidos são reaproveitados. Se o prompt, as entradas ou o modelo mudarem, escolha outro nome de rodada. Uma rodada concluída apenas regenera a comparação.

Em `avaliacoes/rodadas/luna-top100-v2/`, consulte `manifesto.json` para custos informados e progresso, `avaliacao_amostra.json` para os pareceres, `comparacao.json` para médias pareadas e `comparacao.csv` para variações e pontos negativos por imóvel e critério. As variações são calculadas pela nota nova menos a anterior. Notas ausentes ficam fora das médias pareadas. Importe `airbnb_id` como texto para preservar todos os dígitos na planilha.

### Avaliar os demais imóveis da primeira publicação

`--restantes` usa os imóveis publicados em `site/avaliacoes`, retira os IDs de uma rodada concluída e compara os resultados com as notas publicadas de cada imóvel. O modelo, o prompt salvo e o formato de galeria vêm da rodada indicada em `--base`. O pós-parser é o do código local. Os resultados ficam na pasta da nova rodada, sem atualizar o site.

Para o Carnaval 2027, o corte inclusivo em `--ate-lote 305` usa a numeração de `pacotes/fila-avaliacao.json`. A publicação de 15/12 tinha 753 imóveis, dos quais 100 já passaram pela V4. O corte deixa de fora os 40 imóveis dos lotes 306 a 313 acrescentados em 17/12. A identificação é por lote, pois os pareceres publicados não registram o modelo.

```powershell
npm.cmd run viagem -- repetir-premium carnaval-2027 --base luna-top100-v4 --rodada luna-restante-v4 --restantes --ate-lote 305
```

Acrescente `--executar` para iniciar as chamadas pagas dos 653 restantes. Repita o comando completo para retomar resultados interrompidos. Se uma galeria falhar, a execução continua com os demais imóveis e indica as pendências ao final. Omitir `--ate-lote` inclui todos os publicados fora da base. Use uma pasta de rodada diferente ao alterar a seleção.

## Site e Vercel

Com Node.js 22.13 ou posterior, rode `npm ci`, copie `.env.example` para `.env.local` e preencha a URL e a chave de servidor do Supabase, além da chave pública de sessão. Para desenvolvimento local, configure também `supabase/functions/.env` com os códigos e a chave privada. Depois rode `npm run dev`. Cada viagem tem URL própria sob `/viagens/<id>`, mas a API só entrega seus dados e arquivos após validar uma sessão de grupo.

As pessoas globais e as associações por grupo ficam nas tabelas `people` e `group_memberships`. A migração inicial cadastra os 14 perfis de Rogeriozona e reutiliza Pato, Gustavo, Mateus Carioca e Luis Henrique em Mateus, junto com José Lemos. As fotos opcionais ficam em `public/perfis/pessoas/<person_id>.jpg`; sem foto, a tela mostra as iniciais.

Todos os grupos (`Rogeriozona`, `Família`, `Amigos do João` e `Mateus`) exigem um código antes da seleção de perfil. Os códigos são secrets da Edge Function `grupo-login` no Supabase. Configure `CODIGO_GRUPO_ROGERIOZONA`, `CODIGO_GRUPO_FAMILIA`, `CODIGO_GRUPO_AMIGOS_DO_JOAO` e `CODIGO_GRUPO_MATEUS` em `supabase/functions/.env` e envie-os com `supabase secrets set --env-file supabase/functions/.env`.

Gere as chaves RSA com `npm run chaves:sessao`. Guarde `GROUP_SESSION_PRIVATE_KEY_B64` somente nas secrets do Supabase e configure `GROUP_SESSION_PUBLIC_KEY_B64` no ambiente local e na Vercel. A Vercel também precisa de `SUPABASE_URL` e `SUPABASE_SECRET_KEY` (`sb_secret_...`) para consultar os perfis e a tabela de interações. Mantenha essa chave apenas em ambientes de servidor, nunca no front-end. A Edge Function assina sessões de 30 dias. A Vercel valida a assinatura com a chave pública e limita a validade do cookie à expiração do token.

Cada grupo pode ter `viagens/<grupo>/easter-egg.jpg`, exibida depois que o código é aceito. Mateus usa a imagem existente em `viagens/mateus/aniversario-mateus/site/revelacao.jpg`. Os outros três grupos estão prontos para receber imagens nesse caminho padrão.

No Supabase, execute `banco/supabase/001_listing_interactions.sql` e depois `banco/supabase/002_person_interactions.sql` para criar pessoas e associações e migrar interações anteriores. Publique a Edge Function com `supabase functions deploy grupo-login`. O modelo para os valores de Vercel está em `.env.example`; o modelo local das secrets da função está em `supabase/functions/.env.example`. `SUPABASE_SECRET_KEY` é exclusiva do servidor e não deve usar o prefixo `VITE_`. Likes e favoritos são separados por grupo, pessoa e imóvel.

`npm run backup:interacoes` exporta os registros do Supabase para um JSON com data em `banco/backups/` (pasta ignorada pelo Git). Rode o comando em um ambiente com as variáveis do Supabase configuradas e copie os arquivos de backup para armazenamento protegido. O projeto não agenda backups por conta própria.

[Variáveis de ambiente da Vercel](https://vercel.com/docs/environment-variables)
