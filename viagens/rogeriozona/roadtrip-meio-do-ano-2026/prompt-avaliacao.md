# Avaliação de hospedagens

Use as datas, o tamanho do grupo e o orçamento da viagem que constam nos dados anexados. Dê notas de 0 a 10 nos sete critérios do modelo, com evidências das fotos e do anúncio. Use null quando faltarem evidências para uma nota. Indique incertezas de preço, disponibilidade e regras. Retorne um registro por ID recebido e preserve as chaves e versões do modelo.

## Casos especiais

Liste aqui, para cada cenário, um ID, o roteiro e as evidências necessárias para aplicar a etiqueta. Avalie os casos à parte da rotina principal. Registre apenas as etiquetas aplicáveis em `casos_especiais`, com `id` e `justificativa`. Use `[]` se nenhum caso for cadastrado ou aplicável. Preserve as notas, a elegibilidade, o preço considerado e o parecer geral da rotina principal.

```json
{
    "schema_version":  "2.0.0",
    "metodologia_version":  "1.0.0",
    "avaliacoes":  [
                       {
                           "airbnb_id":  "",
                           "titulo":  "",
                           "casos_especiais":  [{"id": "", "justificativa": ""}],
                           "elegibilidade":  {
                                                 "status":  "potencialmente_elegivel",
                                                 "motivos":  [

                                                             ],
                                                 "pendencias":  [

                                                                ]
                                             },
                           "preco_considerado":  {
                                                     "total_brl":  null,
                                                     "por_pessoa_brl":  null,
                                                     "origem":  "desconhecido",
                                                     "provisorio":  true
                                                 },
                           "criterios":  {
                                             "estrutura_conforto":  {
                                                                        "nota":  null,
                                                                        "confianca":  "insuficiente",
                                                                        "provisorio":  true,
                                                                        "justificativa":  "",
                                                                        "pontos_positivos":  [

                                                                                             ],
                                                                        "pontos_negativos":  [

                                                                                             ],
                                                                        "evidencias":  [

                                                                                       ]
                                                                    },
                                             "localizacao":  {
                                                                 "nota":  null,
                                                                 "confianca":  "insuficiente",
                                                                 "provisorio":  true,
                                                                 "justificativa":  "",
                                                                 "pontos_positivos":  [

                                                                                      ],
                                                                 "pontos_negativos":  [

                                                                                      ],
                                                                 "evidencias":  [

                                                                                ]
                                                             },
                                             "lazer_convivencia":  {
                                                                       "nota":  null,
                                                                       "confianca":  "insuficiente",
                                                                       "provisorio":  true,
                                                                       "justificativa":  "",
                                                                       "pontos_positivos":  [

                                                                                            ],
                                                                       "pontos_negativos":  [

                                                                                            ],
                                                                       "evidencias":  [

                                                                                      ]
                                                                   },
                                             "capacidade_distribuicao":  {
                                                                             "nota":  null,
                                                                             "confianca":  "insuficiente",
                                                                             "provisorio":  true,
                                                                             "justificativa":  "",
                                                                             "pontos_positivos":  [

                                                                                                  ],
                                                                             "pontos_negativos":  [

                                                                                                  ],
                                                                             "evidencias":  [

                                                                                            ]
                                                                         },
                                             "conservacao_estetica":  {
                                                                          "nota":  null,
                                                                          "confianca":  "insuficiente",
                                                                          "provisorio":  true,
                                                                          "justificativa":  "",
                                                                          "pontos_positivos":  [

                                                                                               ],
                                                                          "pontos_negativos":  [

                                                                                               ],
                                                                          "evidencias":  [

                                                                                         ]
                                                                      },
                                             "confiabilidade_anuncio":  {
                                                                            "nota":  null,
                                                                            "confianca":  "insuficiente",
                                                                            "provisorio":  true,
                                                                            "justificativa":  "",
                                                                            "pontos_positivos":  [

                                                                                                 ],
                                                                            "pontos_negativos":  [

                                                                                                 ],
                                                                            "evidencias":  [

                                                                                           ]
                                                                        },
                                             "custo_beneficio":  {
                                                                     "nota":  null,
                                                                     "confianca":  "insuficiente",
                                                                     "provisorio":  true,
                                                                     "justificativa":  "",
                                                                     "pontos_positivos":  [

                                                                                          ],
                                                                     "pontos_negativos":  [

                                                                                          ],
                                                                     "evidencias":  [

                                                                                    ]
                                                                 }
                                         },
                           "analise_visual":  {
                                                  "galeria_analisada":  false,
                                                  "ambientes_identificados":  [

                                                                              ],
                                                  "observacoes":  [

                                                                  ],
                                                  "limitacoes":  [

                                                                 ]
                                              },
                           "parecer":  {
                                           "resumo":  "",
                                           "experiencia_esperada":  "",
                                           "principais_pontos_positivos":  [

                                                                           ],
                                           "principais_pontos_negativos":  [

                                                                           ],
                                           "diferenciais":  [

                                                            ],
                                           "riscos":  [

                                                      ],
                                           "divergencias":  [

                                                            ],
                                           "pendencias":  [

                                                          ]
                                       }
                       }
                   ]
}
```
