# Rogério BNB

Catálogo de hospedagens por viagem. A página inicial lista as viagens públicas. A busca filtra por nome ou localidade e libera viagens privadas na sessão ao receber o código exato, sem login.

## Estrutura

```text
viagens/
  publicas/<id>/
  privadas/<id>/
    viagem.json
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

## Coleta e avaliação

Rode os comandos na raiz. Substitua `aniversario-mateus` pelo identificador da viagem que deseja processar.

```powershell
npm run viagem -- atualizar aniversario-mateus
npm run viagem -- capturar aniversario-mateus --limite 5
npm run viagem -- preparar aniversario-mateus
npm run viagem -- planejar aniversario-mateus
npm run viagem -- avaliar aniversario-mateus --lote lote_01
npm run viagem -- atualizar aniversario-mateus
```

`capturar` sem `--limite` processa a coleta toda. Use `capturar <viagem> --sem-galeria` para repetir só as capturas cuja galeria ainda não foi validada. Acrescente `--listar` para conferir a seleção. `planejar` lista a fila local. `avaliar` abre o fluxo de avaliação no ChatGPT. Use `ROGERIO_PYTHON` se precisar apontar para outro executável Python.

O scraper 2 conta até oito lotes enviados por ciclo, aguarda 3h15 e retoma enquanto houver pendências. A contagem e o horário de retomada são preservados ao fechar o script. Use `--sem-pausa` para seguir sem a pausa local naquela execução quando o ChatGPT aceitar novos lotes. `--limite-lotes` define o máximo total da execução. No modo GUI, mantenha a janela do Edge ativa na hora da retomada. Use `Ctrl+C` para encerrar durante a pausa.

```powershell
npm run viagem -- avaliar aniversario-mateus
npm run viagem -- avaliar aniversario-mateus --rodada dados-atualizados
```

O primeiro comando retoma os lotes pendentes. O segundo cria uma rodada de comparação em `avaliacoes/rodadas/dados-atualizados/`, com checkpoint próprio. Repita com o mesmo nome para continuar a rodada. Acrescente `--lote lote_01` para restringir a um lote. Os dois comandos compartilham o intervalo da viagem.

O scraper abre **Mostrar todas as comodidades** quando o botão está disponível. `preparar` também lê a lista completa quando ela já está nos dados da página salva. O catálogo diferencia os itens anunciados, os que o Airbnb marca como indisponíveis e os que ficam sem confirmação.

Na captura padrão, o scraper também expande a descrição e lê até 10 comentários. Ele seleciona **Mais recentes** quando essa ordenação está disponível e registra a ordem usada. Para atualizar essas partes separadamente, os comandos abaixo gravam apenas os JSONs extras e o manifesto da execução. `preparar` incorpora os dados à próxima geração dos lotes.

```powershell
npm run viagem -- capturar aniversario-mateus --so-descricao --limite 1
npm run viagem -- capturar aniversario-mateus --so-avaliacoes --limite 1
npm run viagem -- capturar aniversario-mateus --so-comodidades --limite 1
npm run viagem -- capturar aniversario-mateus --so-descricao --so-avaliacoes --so-comodidades --limite 1
```

Troque `--limite 1` por `--airbnb-id <id>` para escolher um imóvel. Use `--limite-avaliacoes <n>` para ajustar a amostra por anúncio, entre 1 e 25.

No Windows, `atualizar` gera as fotos e capturas novas ou alteradas antes de montar o catálogo, usando PowerShell. A primeira atualização também funciona antes da coleta. Use `npm run viagem -- fotos <viagem>` para refazer as imagens manualmente.

## Site e Vercel

Com Node.js 22.13 ou posterior, rode `npm ci` e `npm run dev`. Cada viagem tem URL própria sob `/viagens/<id>`. Após adicionar ou atualizar uma viagem pública, reinicie o servidor de desenvolvimento ou rode `npm run build` para atualizar a seleção pública.

O build copia apenas os arquivos de `site/` das viagens públicas para `dist`. A função `api/viagem-privada.js` serve os arquivos de `site/` das viagens privadas para as sessões que desbloquearam cada uma delas. Inclua os arquivos gerados de `site/` na publicação.

Para cada viagem privada, configure `CODIGO_VIAGEM_<ID>` com o identificador em maiúsculas e hífens trocados por `_`. Exemplos: `CODIGO_VIAGEM_ANIVERSARIO_MATEUS` e `CODIGO_VIAGEM_FERIADO_GRUPO`. Use códigos distintos. Cada código libera sua viagem, e uma sessão pode acessar várias viagens desbloqueadas. `SEGREDO_SESSAO_VIAGEM` é compartilhado e deve ter pelo menos 32 caracteres. Use `.env.local` localmente e as variáveis do projeto na Vercel. [Variáveis de ambiente da Vercel](https://vercel.com/docs/environment-variables)
