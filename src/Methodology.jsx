import { ExternalLink } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { PageTitle, SectionTitle } from './components';
import { searchMunicipalities } from './data/analise';
import { brl, number } from './data/catalogo';
import { useTrip } from './data/viagens';

const stages = [
  {
    title: 'Coleta',
    description: 'Parte das localidades e dos filtros da pesquisa ou de uma seleção de anúncios. Registra as condições consultadas e reúne os resultados pelo identificador estável de cada anúncio. Um imóvel encontrado em mais de uma busca entra uma vez no catálogo da viagem.',
    result: 'Lista de imóveis candidatos e registro do alcance da busca.',
  },
  {
    title: 'Captura',
    description: 'Consulta a página individual nas condições da viagem. Guarda o conteúdo disponível, os dados estruturados, a galeria e uma amostra dos comentários. Registra o momento da consulta e a situação do acesso para distinguir evidência disponível de lacunas na captura.',
    result: 'Evidências que podem ser inspecionadas e reprocessadas.',
  },
  {
    title: 'Extração e preparo',
    description: 'O extrator transforma a captura em dados normalizados de reserva, localização, capacidade, comodidades, reputação e regras. Preserva a origem dos dados e diferencia ausência declarada, informação desconhecida e divergência entre fontes. Reúne o registro e as evidências visuais em um pacote por imóvel.',
    result: 'Pacotes no mesmo formato, prontos para comparação e envio.',
  },
  {
    title: 'Ordenador e montagem da fila',
    order: true,
    description: 'O ordenador combina sinais disponíveis, como capacidade, comodidades, histórico e preço, para avaliar primeiro os candidatos mais promissores. Restrições observadas influenciam a ordem. A fila agrupa imóveis em lotes, pode reorganizar os pendentes e preserva a associação com os pareceres já produzidos.',
    result: 'Fila de trabalho para controlar ordem, tamanho dos lotes e retomada.',
  },
  {
    title: 'Avaliação contextual',
    description: 'Na rota por API, o avaliador envia o registro de cada imóvel, imagens de apoio e os critérios da viagem a um modelo multimodal. O modelo devolve um parecer estruturado com notas, confiança, justificativas, evidências e pendências. A execução respeita a capacidade do serviço, guarda o progresso e valida formato, versões e identificadores antes de aceitar a resposta.',
    result: 'Parecer por imóvel vinculado às evidências e à metodologia da viagem.',
  },
  {
    title: 'Atualização e publicação',
    update: true,
    description: 'Combina os anúncios, os dados extraídos e os pareceres validados. Nas viagens com classificação, calcula Qualidade, Nota Final e faixa com as regras configuradas. Atualiza o catálogo, as capas, as galerias, as capturas e os dados de análise à medida que novas evidências ficam disponíveis.',
    result: 'Catálogo da viagem consultável, com estágios de pesquisa e avaliação visíveis.',
  },
];

export default function Methodology() {
  const trip = useTrip();
  const { search } = useLocation();
  const { metadata, listings } = trip;
  const hasOrder = trip.id === 'carnaval-2027' && metadata.individualOrder?.length > 0;
  const orderLink = { pathname: trip.path('/metodologia/ordenador'), search };
  const searches = metadata.buscas ?? [];
  const consulted = searchMunicipalities(searches);
  const capture = [trip.byId.get(trip.heroListingId), ...listings].find((listing) => listing?.hasScreenshot);
  const context = [
    ['Região', trip.region],
    ['Estadia', trip.dates],
    ['Hóspedes', metadata.hospedes && number(metadata.hospedes)],
    ['Teto da estadia', metadata.teto_total_brl && brl(metadata.teto_total_brl)],
  ].filter(([, value]) => value);

  return <div className="method-page">
    <PageTitle title="Escopo e metodologia"
      description="Como o Rogério BNB transforma resultados de busca em avaliações comparáveis para uma viagem.">
      {hasOrder && <Link className="button button-primary" to={orderLink}>Análise do ordenador v0.1</Link>}
    </PageTitle>
    <nav className="method-index" aria-label="Nesta página">
      <a href="#escopo-da-pesquisa">Escopo e insumos</a>
      <a href="#etapas-da-pesquisa">Etapas da pesquisa</a>
      <a href="#consolidacao-das-notas">Cálculo das notas</a>
      <a href="#leitura-dos-dados">Leitura dos dados</a>
    </nav>

    <section id="escopo-da-pesquisa" className="surface method-panel">
      <SectionTitle title="Escopo e insumos" />
      <p>A configuração da viagem define destino, datas, hóspedes, orçamento e filtros. Os critérios de avaliação definem o que observar, o peso de cada aspecto e as condições essenciais para o grupo. Esses parâmetros acompanham as etapas da busca à nota publicada.</p>
      {context.length > 0 && <dl className="method-context">{context.map(([label, value]) => <div key={label}>
        <dt>{label}</dt><dd>{value}</dd>
      </div>)}</dl>}
      {searches.length > 0 && <details className="method-searches">
        <summary>{number(searches.length)} consultas em {number(consulted.length)} municípios</summary>
        <p>As consultas incluem bairros e balneários. Uma busca pode retornar anúncios de municípios vizinhos, e um mesmo anúncio pode aparecer em vários resultados.</p>
        <ul>{searches.map(({ cidade }, index) => <li key={`${index}-${cidade}`}>{cidade}</li>)}</ul>
      </details>}
      <h3>O que o sistema precisa</h3>
      <p>O fluxo depende de acesso à fonte de anúncios, um ambiente de navegação para coleta e captura, armazenamento de dados e imagens, uma fila persistida, um serviço de inferência multimodal e um meio de publicar o catálogo. A configuração, as versões e os identificadores ligam os registros da mesma viagem e permitem retomar o processamento.</p>
    </section>

    <section id="etapas-da-pesquisa" className="method-section">
      <SectionTitle title="Etapas da pesquisa" />
      <div className="method-flow">
        <ol className="method-steps">
          {stages.map(({ title, description, result, order, update }) => <li key={title} className="surface">
            <h3>{title}</h3><p>{description}</p>
            {update && hasOrder && <p>O comando <code>atualizar</code> também reconstrói a fila individual e refaz as simulações com os pacotes e pareceres disponíveis. Os lotes enviados são preservados.</p>}
            {order && hasOrder && <Link className="text-link" to={orderLink}>Abrir análise do ordenador v0.1 →</Link>}
            <p className="method-result"><strong>Entrega</strong> {result}</p>
          </li>)}
        </ol>
        <aside className="surface method-panel method-evidence" aria-labelledby="method-evidence-title">
          <h3 id="method-evidence-title">Evidência de captura</h3>
          <p>A imagem mostra a página individual no momento da consulta. A captura também guarda o conteúdo e os dados estruturados que alimentam a extração.</p>
          {capture ? <figure>
            <a href={trip.screenshotUrl(capture.id)} target="_blank" rel="noreferrer" aria-label={`Abrir captura de ${capture.title} em nova aba`}>
              <img src={trip.screenshotUrl(capture.id)} alt={`Captura da página do anúncio ${capture.title}`} loading="lazy" />
            </a>
            <figcaption>{capture.title} <ExternalLink size={14} aria-hidden="true" /></figcaption>
          </figure> : <p className="method-placeholder">A imagem de exemplo aparecerá quando houver uma captura publicada nesta viagem.</p>}
        </aside>
      </div>
    </section>

    <section id="consolidacao-das-notas" className="surface method-panel">
      <SectionTitle title="Como as notas são consolidadas" />
      <dl className="method-definitions">
        <div><dt>Prioridade</dt><dd>Indica a ordem da fila antes da avaliação. Usa os sinais que a extração já conseguiu confirmar ou levantar.</dd></div>
        <div><dt>Qualidade</dt><dd>É a média ponderada das notas de critérios disponíveis. Um critério sem nota fica fora da média e reduz a cobertura ponderada. A confiança descreve quanto da nota se apoia na evidência disponível.</dd></div>
        <div><dt>Nota Final</dt><dd>Combina a Qualidade com a contribuição do preço. A configuração da viagem determina o preço de referência em relação ao teto e a sensibilidade da nota. O resultado fica na escala de 0 a 10 e depende de um preço utilizável.</dd></div>
        <div><dt>LUXO</dt><dd>A Qualidade deve atingir o percentil 95 da viagem, incluindo empates. O imóvel precisa ter piscina e ar-condicionado. Infraestrutura, convivência, acomodação e conservação devem ter nota 8 ou maior, com pelo menos uma delas a partir de 9.</dd></div>
        <div><dt>ECONOMICO</dt><dd>Identifica estadias pelo menos 25% abaixo do preço de referência do grupo, inclusive antes da avaliação. Um imóvel pode receber as duas etiquetas. Os filtros mantêm os mesmos limites e as etiquetas não alteram a Nota Final.</dd></div>
        <div><dt>Faixa</dt><dd>Resume o resultado para comparação visual. Sua atribuição considera a pontuação, a cobertura e os requisitos da viagem. Evidência insuficiente em um critério essencial pode limitar a faixa ou deixar o imóvel sem classificação.</dd></div>
      </dl>
    </section>

    <section id="leitura-dos-dados" className="surface method-panel">
      <SectionTitle title="Como interpretar os gráficos" />
      <ul className="method-reading">
        <li><strong>Cidades.</strong> A contagem usa o município declarado no anúncio ou presente no registro de origem. Cidades consultadas podem aparecer com zero imóveis identificados. O total sem município inclui os anúncios cuja localização ainda não chegou ao catálogo.</li>
        <li><strong>Orçamento.</strong> Os valores são do recorte pesquisado e podem ter sido registrados em momentos diferentes. A faixa de orçamento usa o preço disponível para a estadia.</li>
        <li><strong>Cobertura.</strong> Captura publicada, parecer e Nota Final são indicadores do catálogo. Todos usam a mesma base de imóveis, e a comparação mostra em quais etapas ainda faltam dados.</li>
        <li><strong>Notas e faixas.</strong> A fila prioriza candidatos promissores. Enquanto a avaliação está em andamento, a distribuição descreve a parcela processada. As barras usam o total de imóveis classificados como base. As comparações excluem inelegíveis e valores acima do teto, inclusive provisórios. O gráfico de preço e Qualidade exige também Nota Final.</li>
      </ul>
      {(metadata.cobertura || metadata.disponibilidade || metadata.precos) &&
        <p className="method-note">{[metadata.cobertura, metadata.disponibilidade, metadata.precos].filter(Boolean).join(' ')}</p>}
    </section>
  </div>;
}
