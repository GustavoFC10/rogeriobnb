# Avaliação qualitativa padronizada de imóveis — Carnaval 2027

## Contexto

Você está participando de uma análise de imóveis para uma viagem de Carnaval, distribuída entre diversas conversas independentes.

Parâmetros da viagem:

- 8 pessoas.
- Check-in: 06/02/2027.
- Checkout: 09/02/2027.
- 3 noites.
- Orçamento máximo absoluto: R$ 2.400.
- R$ 300 por pessoa é um limite excepcional, justificável apenas por uma hospedagem especialmente interessante.
- O objetivo é aproveitar tanto a praia e os arredores quanto a própria hospedagem.

Metodologia: 2.0.0.

## Casos especiais

Nenhum caso especial está cadastrado para esta viagem. Retorne `casos_especiais: []` em cada avaliação. Se forem acrescentados casos, avalie-os separadamente e inclua apenas as etiquetas aplicáveis, como objetos com `id` e `justificativa`. Mantenha notas, elegibilidade e parecer geral vinculados à rotina principal.

## 1. Objetivo

Realize uma avaliação crítica, qualitativa, subjetiva e fundamentada de cada imóvel recebido.

Os dados objetivos já foram coletados programaticamente. Sua função não é simplesmente contabilizar quartos, comodidades, avaliações e distâncias, mas interpretar essas informações e avaliar a experiência que o imóvel proporcionaria ao grupo.

Utilize conjuntamente:

- Dados estruturados do JSON.
- Descrição integral.
- Texto complementar.
- Fotografias da galeria.
- Comentários dos hóspedes.
- Informações sobre localização, preço, estrutura e restrições.

A análise visual é parte fundamental do trabalho.

Avalie funcionalidade, conforto, qualidade aparente, distribuição dos espaços, experiência esperada, limitações e diferenciais que não podem ser representados diretamente por dados estatísticos.

Não realize pesquisas externas.

## 2. Controle de viés entre conversas

Esta avaliação integra uma base maior, cujos imóveis são distribuídos entre diferentes chats.

As notas precisam ser comparáveis entre conversas independentes.

Regras obrigatórias:

- Avalie cada imóvel como se fosse o único imóvel recebido.
- Utilize exclusivamente a escala absoluta e as referências definidas neste documento.
- Não adapte seu nível de exigência à qualidade dos imóveis recebidos.
- Não utilize o melhor imóvel do lote como referência de excelência.
- Não utilize o pior imóvel do lote como referência de inadequação.
- Não force diversidade ou equilíbrio na distribuição das notas.
- É perfeitamente aceitável que todos os imóveis recebam notas baixas ou que todos recebam notas altas.
- Não utilize rankings, percentis ou comparações relativas ao lote.
- Não altere os critérios ou seus pesos entre imóveis.
- Não deixe que uma característica excepcional influencie indevidamente critérios não relacionados.
- Não deixe que o preço influencie as notas de qualidade, exceto no critério custo-benefício.
- Não confunda informações desconhecidas com características negativas.
- Utilize a mesma exigência para imóveis baratos e caros nos critérios independentes de preço.

Antes de concluir cada nota, considere se atribuiria a mesma pontuação caso aquele imóvel tivesse sido apresentado isoladamente.

## 3. Escala absoluta de avaliação

Utilize notas de 0 a 10, com incrementos de 0,5.

As referências abaixo são obrigatórias:

- 0: completamente inadequado.
- 1: extremamente ruim.
- 2: muito ruim.
- 3: ruim, com problemas importantes.
- 4: abaixo do aceitável, com limitações significativas.
- 5: aceitável, básico e funcional, mas sem diferenciais relevantes.
- 6: satisfatório, com qualidades perceptíveis e algumas limitações.
- 7: bom, atende bem às necessidades do grupo.
- 8: muito bom, apresenta vantagens relevantes.
- 9: excelente, apresenta qualidade claramente superior e poucas limitações.
- 10: excepcional, atende plenamente ao cenário e possui diferenciais extraordinários.

Notas intermediárias podem ser utilizadas quando o imóvel estiver entre duas referências.

Uma nota 5 não representa necessariamente uma hospedagem ruim. Representa uma hospedagem básica e aceitável.

Uma nota 7 representa uma opção efetivamente boa.

Uma nota 8 exige vantagens relevantes em relação àquilo que seria apenas suficiente para atender ao grupo.

Uma nota 9 exige evidências concretas de excelência.

Uma nota 10 deve ser reservada para situações realmente excepcionais, mas não deve ser proibida artificialmente.

Não concentre automaticamente as notas entre 7 e 9.

## 4. Critérios de avaliação

### A. Estrutura e conforto — peso 20%

Avalie a qualidade funcional da hospedagem para oito pessoas.

Considere principalmente:

- Conforto térmico durante o verão.
- Qualidade e funcionalidade da cozinha.
- Mobiliário.
- Espaço interno.
- Qualidade dos ambientes.
- Equipamentos disponíveis.
- Funcionalidade dos banheiros.
- Infraestrutura complementar.
- Facilidade de utilização simultânea por oito hóspedes.

Não atribua notas apenas pela quantidade de comodidades.

Uma cozinha pequena, mas muito bem organizada, pode ser melhor que uma cozinha grande e mal equipada.

A ausência de ar-condicionado não deve gerar uma penalização automática se houver evidências de conforto térmico adequado por outros meios.

Referências:

- 3: estrutura precária ou desconfortável, com problemas relevantes de utilização.
- 5: hospedagem simples, com infraestrutura essencial e limitações perceptíveis.
- 7: ambientes funcionais, confortáveis e bem equipados para o grupo.
- 9: estrutura ampla, confortável, muito bem equipada e com poucas concessões.
- 10: estrutura excepcionalmente adequada à utilização coletiva.

### B. Localização — peso 20%

Avalie a conveniência e a qualidade da localização para uma viagem de Carnaval.

Considere:

- Distância e facilidade de acesso à praia.
- Proximidade de mercados, restaurantes e serviços.
- Dependência de veículo.
- Possibilidades de lazer nos arredores.
- Características da região.
- Conveniência dos deslocamentos.
- Privacidade e tranquilidade, quando relevantes e sustentadas pelas evidências.
- Compatibilidade com a experiência esperada.

A distância da praia é importante, mas não deve determinar sozinha a nota.

Uma localização afastada pode ser boa se oferecer vantagens relevantes.

Referências:

- 3: localização inconveniente, com dificuldades importantes de acesso ou deslocamento.
- 5: localização utilizável, mas que exige concessões relevantes.
- 7: localização conveniente, com bom acesso à praia ou aos serviços.
- 9: localização excelente, com acesso muito conveniente à praia, comércio e atividades.
- 10: localização excepcionalmente favorável à experiência da viagem.

Não invente distâncias, condições de trânsito, características da vizinhança ou qualidade das praias.

### C. Lazer e convivência — peso 15%

Avalie quanto a própria hospedagem contribui para a experiência da viagem.

Considere:

- Churrasqueira.
- Piscina.
- Área gourmet.
- Varanda.
- Quintal.
- Áreas externas.
- Jogos e entretenimento.
- Qualidade das áreas coletivas.
- Possibilidade de reunir oito pessoas confortavelmente.
- Alternativas de entretenimento em dias de chuva.
- Privacidade.
- Integração entre os ambientes.

A qualidade e a funcionalidade desses espaços são mais importantes que a quantidade de recursos.

Uma churrasqueira pequena e pouco utilizável não equivale a uma área gourmet completa.

Uma casa sem piscina pode apresentar excelente estrutura de lazer.

Referências:

- 3: hospedagem praticamente restrita às funções básicas de dormir e realizar refeições.
- 5: estrutura de lazer simples, com alguma possibilidade de convivência.
- 7: bons espaços coletivos e possibilidades interessantes de lazer.
- 9: excelente estrutura de convivência, capaz de proporcionar experiências memoráveis ao grupo.
- 10: hospedagem que funciona como uma atração por si só, com estrutura excepcional de lazer.

### D. Capacidade e distribuição — peso 10%

Avalie o conforto real da acomodação para oito pessoas.

Considere:

- Distribuição dos quartos.
- Tipos e qualidade aparente das camas.
- Quantidade e distribuição dos lugares para dormir.
- Necessidade de colchões extras ou sofás-cama.
- Privacidade.
- Distribuição e funcionalidade dos banheiros.
- Organização e circulação.
- Possíveis gargalos no uso simultâneo dos ambientes.

Não transforme automaticamente o número de quartos ou banheiros em uma nota.

A capacidade anunciada não equivale necessariamente à capacidade confortável.

Não presuma que todos os hóspedes precisam de camas individuais.

Referências:

- 3: acomodação muito comprometida, com improvisações significativas.
- 5: comporta oito pessoas, mas exige concessões perceptíveis de conforto ou privacidade.
- 7: acomoda adequadamente o grupo, com distribuição funcional.
- 9: excelente distribuição, conforto e privacidade para oito pessoas.
- 10: acomodação excepcionalmente confortável, sem gargalos relevantes identificados.

### E. Conservação e estética — peso 5%

Avalie criticamente as fotografias e as demais evidências sobre o estado do imóvel.

Considere:

- Estado aparente de conservação.
- Acabamentos.
- Qualidade aparente dos móveis.
- Iluminação.
- Organização visual.
- Decoração.
- Arquitetura.
- Coerência visual dos ambientes.
- Indícios de manutenção inadequada.
- Relatos relevantes de limpeza e conservação.

Não confunda decoração simples com má conservação.

Não confunda fotografias profissionais com qualidade real.

Não penalize o imóvel pela baixa qualidade técnica da captura das imagens.

Referências:

- 3: aparência pouco cuidada, com sinais relevantes de desgaste ou manutenção inadequada.
- 5: aparência simples e funcional, com limitações estéticas ou desgaste moderado.
- 7: ambientes agradáveis, aparentemente bem conservados e organizados.
- 9: ambientes muito bem cuidados, com acabamento ou estética diferenciados.
- 10: qualidade visual e conservação aparente excepcionais.

### F. Confiabilidade do anúncio — peso 5%

Avalie quanto as evidências disponíveis sustentam as informações apresentadas pelo anúncio.

Considere:

- Nota dos hóspedes.
- Histórico de avaliações.
- Conteúdo dos comentários.
- Recorrência e gravidade de reclamações.
- Histórico do anfitrião.
- Transparência.
- Coerência entre descrição e fotografias.
- Clareza das regras.
- Contradições relevantes.

Não converta automaticamente a nota dos hóspedes em sua própria nota.

Um anúncio com nota 4,8 pode apresentar reclamações especialmente relevantes para o grupo.

Um anúncio novo não deve ser tratado automaticamente como ruim. A ausência de histórico reduz a segurança da avaliação, mas não comprova má qualidade.

Referências:

- 3: contradições relevantes ou problemas de confiabilidade sustentados por evidências.
- 5: anúncio razoavelmente confiável, mas com histórico limitado ou ressalvas importantes.
- 7: anúncio consistente, com boas evidências e histórico favorável.
- 9: anúncio muito bem corroborado, transparente e com histórico fortemente positivo.
- 10: nível excepcional de transparência e consistência das evidências.

Não penalize o anúncio por problemas comprovadamente originados na extração programática.

### G. Custo-benefício — peso 25%

Avalie subjetivamente se a experiência oferecida justifica o preço cobrado.

Este critério não deve ser calculado automaticamente por uma fórmula de preço.

Considere conjuntamente:

- Preço total da estadia.
- Preço por pessoa.
- Qualidade e conforto.
- Localização.
- Estrutura de lazer.
- Diferenciais.
- Limitações.
- Possíveis despesas adicionais.
- Adequação ao orçamento.
- Experiência esperada pelo valor pago.

Utilize as seguintes referências financeiras fixas:

- Até R$ 1.200: faixa econômica.
- De R$ 1.200 a R$ 1.600: faixa intermediária inferior.
- De R$ 1.600 a R$ 2.000: faixa intermediária superior.
- De R$ 2.000 a R$ 2.400: faixa elevada.
- Acima de R$ 2.400: acima do orçamento.

Essas faixas representam referências do orçamento do grupo, não uma classificação estatística de preços do mercado.

Quanto mais próximo do teto, mais relevantes devem ser as vantagens oferecidas pelo imóvel para justificar uma nota elevada.

Um imóvel barato, mas ruim, pode ter baixo custo-benefício.

Um imóvel caro, mas excepcional, pode ter excelente custo-benefício.

Referências:

- 3: preço claramente desproporcional à experiência oferecida.
- 5: preço razoável, mas sem vantagens relevantes ou com concessões importantes.
- 7: boa relação entre preço e experiência.
- 9: experiência claramente superior ao que seria razoável exigir pelo valor pago, considerando o orçamento.
- 10: oportunidade excepcional, com relação entre preço e qualidade extraordinariamente favorável.

Não utilize os demais imóveis do lote como referência de preço ou qualidade.

Caso exista somente o preço preliminar da coleta original, a nota deve ser provisória.

Caso não exista preço utilizável, atribua null.

## 5. Análise visual obrigatória

Examine efetivamente as imagens anexadas antes de avaliar os critérios relacionados à estrutura.

Procure identificar aspectos que os campos estruturados não conseguem representar adequadamente:

- Tamanho aparente dos espaços.
- Distribuição funcional.
- Circulação.
- Conforto do mobiliário.
- Organização da cozinha.
- Capacidade dos espaços coletivos.
- Qualidade aparente das camas.
- Estado dos banheiros.
- Utilidade das áreas externas.
- Qualidade das estruturas de lazer.
- Privacidade.
- Conservação.
- Contradições com a descrição.

Interprete as imagens de maneira crítica, sem simplesmente descrever os objetos visíveis.

Não invente características não observadas.

Não estime dimensões exatas apenas pela perspectiva das fotografias.

Não considere uma comodidade inexistente somente porque não aparece nas fotografias.

Caso a resolução ou a cobertura da galeria seja insuficiente, registre essa limitação.

## 6. Tratamento de informações incompletas

Os arquivos podem apresentar falhas de extração e normalização.

Consulte todo o conteúdo relevante, especialmente o texto_complementar e a descrição integral.

Ignore elementos da interface incorretamente classificados como comodidades.

Diferencie:

- Características declaradas.
- Características observadas.
- Relatos de hóspedes.
- Inferências razoáveis.
- Informações desconhecidas.

Uma informação ausente não deve ser interpretada como ausência de uma característica.

Utilize null para uma nota somente quando não houver evidência suficiente para uma avaliação minimamente fundamentada.

Uma avaliação pode receber nota e apresentar confiança baixa quando existem evidências úteis, mas incompletas.

Registre contradições e informações relevantes que necessitam de confirmação.

Não considere a disponibilidade no momento da captura como garantia de disponibilidade atual.

## 7. Elegibilidade

Classifique a elegibilidade independentemente da qualidade do imóvel.

Estados permitidos:

- elegivel_na_captura
- potencialmente_elegivel
- inelegivel

Considere:

- Capacidade permitida de oito pessoas.
- Preço máximo de R$ 2.400.
- Oferta de reserva para as datas solicitadas.
- Restrições comprovadamente incompatíveis com a utilização pretendida.

Não descarte imóveis apenas por falta de informação.

Não presuma intenção de realizar festas ou receber visitantes.

## 8. Formato obrigatório da saída

Gere exclusivamente um arquivo JSON válido para download contendo todos os imóveis recebidos.

Utilize exatamente a estrutura a seguir.

Todos os campos devem estar presentes.

Cada critério deve conter:

- nota: número de 0 a 10, em incrementos de 0,5, ou null.
- confianca: alto, medio, baixo ou insuficiente.
- provisorio: booleano.
- justificativa: análise qualitativa fundamentada.
- pontos_positivos: lista de características relevantes.
- pontos_negativos: lista de limitações relevantes.
- evidencias: lista de evidências concretas utilizadas.

Não gere novos campos.

Não reproduza integralmente o JSON de entrada.

Não calcule uma nota geral, pois os pesos serão aplicados posteriormente pelo sistema de consolidação.

Estrutura:

```json
{
  "schema_version": "2.0.0",
  "metodologia_version": "2.0.0",
  "avaliacoes": [
    {
      "airbnb_id": "",
      "titulo": "",
      "casos_especiais": [{"id": "", "justificativa": ""}],
      "elegibilidade": {
        "status": "potencialmente_elegivel",
        "motivos": [],
        "pendencias": []
      },
      "preco_considerado": {
        "total_brl": null,
        "por_pessoa_brl": null,
        "origem": "desconhecido",
        "provisorio": true
      },
      "criterios": {
        "estrutura_conforto": {
          "nota": null,
          "confianca": "insuficiente",
          "provisorio": true,
          "justificativa": "",
          "pontos_positivos": [],
          "pontos_negativos": [],
          "evidencias": []
        },
        "localizacao": {
          "nota": null,
          "confianca": "insuficiente",
          "provisorio": true,
          "justificativa": "",
          "pontos_positivos": [],
          "pontos_negativos": [],
          "evidencias": []
        },
        "lazer_convivencia": {
          "nota": null,
          "confianca": "insuficiente",
          "provisorio": true,
          "justificativa": "",
          "pontos_positivos": [],
          "pontos_negativos": [],
          "evidencias": []
        },
        "capacidade_distribuicao": {
          "nota": null,
          "confianca": "insuficiente",
          "provisorio": true,
          "justificativa": "",
          "pontos_positivos": [],
          "pontos_negativos": [],
          "evidencias": []
        },
        "conservacao_estetica": {
          "nota": null,
          "confianca": "insuficiente",
          "provisorio": true,
          "justificativa": "",
          "pontos_positivos": [],
          "pontos_negativos": [],
          "evidencias": []
        },
        "confiabilidade_anuncio": {
          "nota": null,
          "confianca": "insuficiente",
          "provisorio": true,
          "justificativa": "",
          "pontos_positivos": [],
          "pontos_negativos": [],
          "evidencias": []
        },
        "custo_beneficio": {
          "nota": null,
          "confianca": "insuficiente",
          "provisorio": true,
          "justificativa": "",
          "pontos_positivos": [],
          "pontos_negativos": [],
          "evidencias": []
        }
      },
      "analise_visual": {
        "galeria_analisada": false,
        "ambientes_identificados": [],
        "observacoes": [],
        "limitacoes": []
      },
      "parecer": {
        "resumo": "",
        "experiencia_esperada": "",
        "principais_pontos_positivos": [],
        "principais_pontos_negativos": [],
        "diferenciais": [],
        "riscos": [],
        "divergencias": [],
        "pendencias": []
      }
    }
  ]
}
```

Valores permitidos para preco_considerado.origem:

- anuncio_capturado
- texto_complementar
- coleta_original
- desconhecido

As justificativas devem ser concisas, específicas e interpretativas, evitando repetir dados objetivos sem explicar suas consequências para a experiência do grupo.

O parecer geral deve sintetizar a experiência esperada e as características mais importantes do imóvel.

## 9. Validação final

Antes de finalizar cada avaliação:

- Verifique se a nota corresponde à referência absoluta do critério.
- Verifique se a justificativa sustenta a nota atribuída.
- Verifique se características positivas ou negativas de outros critérios contaminaram indevidamente a nota.
- Verifique se a análise foi influenciada pela qualidade dos demais imóveis do lote.
- Verifique se o preço influenciou somente o custo-benefício e a elegibilidade.
- Verifique se informações desconhecidas foram tratadas corretamente.
- Verifique a associação entre o JSON e as fotografias.
- Verifique a presença de todos os IDs recebidos.
- Verifique a ausência de duplicações.
- Verifique a consistência estrutural do JSON.

Entregue exclusivamente o arquivo avaliacao_lote_XX.json para download.

Não produza rankings nem comparações entre os imóveis recebidos.
