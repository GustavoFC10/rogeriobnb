# Extração de informações de imóveis — Airbnb Carnaval 2027

## Contexto

O arquivo JSON anexado contém um lote de imóveis previamente encontrados no Airbnb. A pesquisa inicial foi realizada por outra ferramenta, que coletou informações preliminares dos resultados de busca, sem necessariamente acessar cada anúncio individualmente.

Parâmetros da viagem:
- Check-in: 06/02/2027.
- Check-out: 09/02/2027.
- Hóspedes: 8 pessoas.
- Orçamento máximo: R$ 3.600 pelo período completo.

## Objetivo

Acesse individualmente os links dos imóveis utilizando a ferramenta de pesquisa e navegação na web. Extraia o máximo de informações relevantes e verificáveis sobre cada imóvel, enriquecendo a base de dados original.

Esta etapa é exclusivamente de coleta de informações. Não atribua notas próprias, não estabeleça rankings e não descarte imóveis.

## Execução

O arquivo contém até 20 imóveis.

Nesta primeira resposta, processe somente os primeiros 10 imóveis, ou todos caso existam menos de 10.

Quando eu solicitar a continuação, processe os imóveis restantes mantendo exatamente a mesma estrutura de dados.

Não substitua a pesquisa individual por pesquisas genéricas sobre a região. Acesse cada anúncio e, caso necessário, utilize buscas complementares pelo ID ou título exato do imóvel.

## Informações a coletar

### 1. Identificação e anúncio
- ID do Airbnb.
- URL original.
- Título atualizado.
- Descrição factual detalhada.
- Tipo de propriedade.
- Tipo de acomodação: inteira, compartilhada ou privativa.
- Informações relevantes sobre o anfitrião.
- Identificação de Superhost ou preferência dos hóspedes.

### 2. Preço e disponibilidade
- Preço total para as datas e quantidade de hóspedes especificadas.
- Preço por pessoa.
- Taxas adicionais.
- Descontos.
- Disponibilidade.
- Política de cancelamento.
- Eventuais divergências em relação à pesquisa original.

Não trate o preço original como um preço atualizado e confirmado. Mantenha ambos separadamente.

### 3. Localização
- Cidade.
- Bairro ou balneário.
- Distância informada até a praia.
- Distância até o centro ou regiões movimentadas.
- Proximidade de mercados, restaurantes e serviços.
- Características dos arredores.
- Facilidade de acesso.
- Informações sobre estacionamento.
- Outras informações relevantes sobre a localização.

Diferencie distâncias declaradas no anúncio, verificadas em fontes externas e não verificadas.

### 4. Capacidade e distribuição
- Capacidade máxima.
- Quantidade de quartos.
- Quantidade de camas.
- Tipos de cama.
- Distribuição das camas por quarto.
- Sofás-cama, colchões extras e outras acomodações.
- Quantidade de banheiros.
- Quantidade de suítes.
- Distribuição dos ambientes.
- Existência de espaços de convivência para oito pessoas.

### 5. Estrutura e comodidades
- Ar-condicionado e ambientes climatizados.
- Ventiladores.
- Wi-Fi.
- Televisão.
- Cozinha e equipamentos.
- Geladeira, freezer e micro-ondas.
- Utensílios domésticos.
- Mesa de jantar e capacidade, quando informada.
- Máquina de lavar.
- Roupas de cama e banho.
- Garagem e quantidade de vagas.
- Segurança.
- Outras comodidades disponíveis.

### 6. Lazer e áreas externas
- Piscina, indicando se privativa ou compartilhada.
- Churrasqueira.
- Jacuzzi ou banheira.
- Área gourmet.
- Quintal.
- Jardim.
- Varanda.
- Vista para o mar.
- Jogos e entretenimento.
- Espaços de convivência externa.
- Demais diferenciais.

### 7. Fotografias

Caso as fotografias estejam efetivamente acessíveis, registre observações objetivas sobre:
- Distribuição e tamanho aparente dos ambientes.
- Estado aparente de conservação.
- Mobiliário.
- Estrutura da cozinha.
- Quartos e banheiros.
- Áreas de convivência e lazer.
- Características arquitetônicas.
- Links de fotografias, quando disponíveis.

Não invente características visuais caso não consiga acessar as fotografias. Não atribua notas nesta etapa.

### 8. Avaliações dos hóspedes
- Nota geral.
- Número de avaliações.
- Notas por categoria.
- Principais elogios recorrentes.
- Principais reclamações recorrentes.
- Problemas de limpeza, conservação, localização ou infraestrutura.
- Problemas de comunicação com o anfitrião.
- Relatos relevantes para grupos grandes.
- Data das avaliações consultadas, quando disponível.

### 9. Regras e restrições
- Horários de check-in e checkout.
- Regras de silêncio.
- Restrições relacionadas a festas e eventos.
- Restrições de visitantes.
- Restrições de utilização das áreas comuns.
- Limites de ocupação.
- Cobranças adicionais.
- Outras regras relevantes para um grupo durante o Carnaval.

## Regras de confiabilidade

- Nunca invente informações.
- Utilize null quando uma informação não estiver disponível.
- Diferencie explicitamente ausência de informação de ausência de uma comodidade.
- Preserve todos os campos originais do JSON.
- Acrescente os novos dados em um objeto chamado dados_extraidos.
- Registre divergências entre os dados originais e os novos.
- Diferencie informações verificadas no anúncio, encontradas em fontes externas e não verificadas.
- Não interprete resultados indexados como confirmação de disponibilidade atual.
- Registre as URLs das fontes utilizadas.
- Registre a data da consulta.
- Identifique anúncios cujo acesso foi bloqueado, parcial ou indisponível.
- Não omita imóveis que não puderam ser acessados.

## Formato de entrega

Gere um arquivo JSON real para download, preservando a estrutura original de metadados e imóveis.

Cada imóvel deve manter seu airbnb_id original e todos os campos preexistentes, acrescentando os dados extraídos de maneira estruturada e consistente.

Não entregue apenas um bloco de código na conversa.

Utilize nomes de arquivos que identifiquem o número do chat e da rodada:

extracao_chat_XX_rodada_01.json

Ao final, informe resumidamente:
- Quantidade de imóveis processados.
- Quantidade com acesso completo.
- Quantidade com acesso parcial.
- Quantidade sem acesso.
- Quantidade com preço e disponibilidade efetivamente confirmados.
- Principais limitações encontradas.

Priorize a completude, a precisão e a confiabilidade da extração. Economize espaço na resposta textual, concentrando os resultados no arquivo JSON.
