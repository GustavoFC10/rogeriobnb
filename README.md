# Rogério BNB

Dashboard de hospedagens para o Carnaval de 2027 no litoral do Paraná. A busca cobre Guaratuba, Matinhos e Pontal do Paraná para oito pessoas, de 6 a 9 de fevereiro, com teto de R$ 2.400.

## Desenvolvimento

Use Node.js 22.12 ou posterior.

```sh
npm ci
npm run dev
```

`npm run build` gera a versão estática em `dist`. As rotas são `/`, `/dados`, `/imoveis` e `/imoveis/:id`. Os filtros do catálogo ficam na URL e podem ser compartilhados.

## Atualização dos dados

O catálogo usa o JSON da coleta em `scrapper_inicial/` e os lotes de `avaliacoes_gpt/`, vinculados pelo identificador do anúncio. O preço exibido nos gráficos e cards é o valor da busca. A classificação usa o preço considerado no parecer GPT. A versão atual tem 149 imóveis e 65 avaliações.

Para atualizar os dados depois de adicionar lotes:

```sh
npm run dados:atualizar
```

O comando recalcula `src/data/imoveis.json` e os pareceres servidos em `public/avaliacoes/`. Se um lote estiver bloqueado por permissões de leitura, o comando lista os arquivos afetados e preserva os pareceres já importados. A fórmula está em `src/data/classificacao.mjs` e aceita um objeto opcional `extras` em cada avaliação. Quando esses campos não estão preenchidos, a interface mostra as pendências e o caráter provisório da classe.

Para atualizar as imagens após novas capturas, rode no Windows:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/preparar-fotos.ps1
npm run dados:atualizar
```

O processamento usa `capturas_airbnb/<id>/tela_inicial.png`. As fotos recortadas vão para `public/fotos/` e as telas completas para `public/capturas/`, ambas em JPEG. Inclua essas pastas e o catálogo gerado nas atualizações do repositório para que a Vercel tenha os arquivos.

## Vercel

Importe o repositório com a raiz do projeto na pasta base. `vercel.json` define o build Vite e as reescritas de rota para acesso direto às páginas. Depois de conectar o projeto, habilite **Analytics** no painel da Vercel. O componente de acompanhamento já está integrado ao React. [Documentação do Vercel Web Analytics](https://vercel.com/docs/analytics/quickstart)
