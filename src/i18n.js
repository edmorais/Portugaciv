// UI strings. Portuguese follows pt-PT usage and INE/PORDATA terminology.
export const STR = {
  pt: {
    title: "Portugaciv — Portugal como jogo de estratégia",
    country: "Portugal",
    loading: "A explorar o território…",
    search: "Procurar município ou região",
    lenses: "Lentes",
    terrain: "Terreno",
    pickTheme: "Escolha um tema para colorir o mapa com dados",
    legendMore: "Detalhes da legenda",
    values: "Valores",
    winner: "Mais votado",
    table: "Tabela",
    saveImage: "Guardar imagem do mapa",
    imageSaved: "Imagem guardada",
    imgTerrain: "Terreno: ocupação do solo COS 2023 (DGT) · vilas e cidades pela população do ano",
    srcINE: "Dados: INE (também publicados pela PORDATA)",
    srcMAI: "Dados: resultados eleitorais do MAI",
    srcTerrain: "DGT (COS 2023) · INE · © OpenStreetMap contributors",
    compare: "Comparar",
    regionsWord: "Regiões",
    name: "Nome",
    filter: "Filtrar…",
    tableNote: "Clique numa linha para abrir o lugar no mapa. Os valores seguem a lente, o ano e o modo (valores ou variação) escolhidos.",
    compareNote: "Valores de cada lente no ano escolhido ou no último ano disponível antes dele. Em destaque, o maior dos dois lugares. Ano:",
    resources: "Recursos",
    res_vine: "Vinha", res_olive: "Olival", res_fruit: "Pomares", res_citrus: "Citrinos", res_nuts: "Frutos secos",
    res_cattle: "Bovinos", res_sheep: "Ovinos", res_pigs: "Suínos", res_industry: "Indústria",
    res_tourism: "Turismo", res_fishing: "Pesca",
    resNote: "Recursos: atividades muito acima da média do país em cada município (Recenseamento Agrícola 2019, emprego na indústria, dormidas, pescadores por porto).",
    nominal: "Euros correntes",
    real: "Euros de 2025",
    prices2025: "preços de 2025",
    realNote: "Valores corrigidos da inflação com o índice de preços no consumidor do INE (2025 = 100).",
    change: "Variação",
    pp: "pontos percentuais",
    changeNote: "Variação entre os dois anos: em pontos percentuais para taxas, em % para o resto. Laranja = desceu, azul = subiu.",
    details: "Ver detalhes",
    install: "Instalar",
    installTitle: "Instalar o Portugaciv neste dispositivo",
    installed: "O Portugaciv está no seu ecrã inicial",
    updated: "Há uma versão nova do Portugaciv",
    reload: "Recarregar",
    urbanNote: "Vilas e cidades crescem com a população de cada ano (estimativa a partir da distribuição atual dentro de cada município).",
    roads: "Autoestradas e IP",
    rail: "Ferrovia",
    osmCredit: "© OpenStreetMap contributors.",
    netNote: "Traçado atual: estradas a partir de 2001, ferrovia a partir de 1890.",
    year: "Ano",
    play: "Reproduzir",
    pause: "Pausa",
    census: "Censos",
    estimate: "Estimativas anuais",
    noData: "Sem dados",
    dataFrom: "dados de",
    region: "Região NUTS III",
    muni: "Município",
    capital: "Capital",
    nationalCapital: "Capital do país",
    municipalities: "municípios",
    population: "População",
    since: "desde",
    break: "quebra de série",
    breakTip: "A partir de 2021, as estimativas do INE usam fontes administrativas e contam mais residentes, sobretudo imigrantes. Parte da subida vem desta mudança de método.",
    rankOf: "de",
    trend: "Evolução",
    portugal: "Portugal",
    generations: "Gerações",
    origins: "De onde vêm os hóspedes",
    originsNote: "Hóspedes em alojamento turístico, por país de residência",
    districts: "Municípios",
    regionValue: "valor da região",
    about: "Sobre",
    close: "Fechar",
    lang: "EN",
    langTitle: "Switch to English",
    zoomIn: "Aproximar",
    zoomOut: "Afastar",
    reset: "Ver o país inteiro",
    hint: "Arraste para mover · roda do rato para ampliar · clique numa região",
    azores: "Açores",
    madeira: "Madeira",
    spain: "Espanha",
    perKm2: "hab./km²",
    ages: ["0–14", "15–29", "30–44", "45–64", "65–74", "75+"],
    aboutHtml: `
      <h2>Portugaciv</h2>
      <p>Portugal desenhado como um mapa de jogo de estratégia. Cada hexágono tem cerca de 18 km².
      As 26 sub-regiões NUTS III (versão 2024) são as «cidades» do mapa e os 308 municípios são os seus «bairros».
      Escolha uma lente para colorir o mapa e use a barra de tempo para recuar até 1864.</p>
      <h3>Dados</h3>
      <ul>
        <li>Estatísticas: <b>INE — Instituto Nacional de Estatística</b>, através da API de dados abertos.
        São as mesmas séries que a <b>PORDATA</b> (Fundação Francisco Manuel dos Santos) publica.</li>
        <li>Antes de 2011, a população, o envelhecimento, o ensino superior e o analfabetismo vêm dos Censos (de 10 em 10 anos).
        De 2011 em diante, a população vem das estimativas anuais.</li>
        <li>O PIB por habitante só existe por região NUTS III. Os municípios mostram o valor da sua região.</li>
        <li>Quando o INE não publica o valor de uma região, o valor é calculado a partir dos municípios:
        somas para contagens, rácio de somas para taxas e média ponderada pela população para o analfabetismo.</li>
        <li>Eleições: resultados oficiais das legislativas de 2019 a 2025 por município, do site de resultados do Ministério da Administração Interna. A abstenção desde 2002 vem do INE.</li>
        <li>Limites administrativos: Eurostat GISCO (NUTS 2024 e LAU 2023). Relevo: Terrain Tiles (AWS, a partir de SRTM e outras fontes).</li>
      </ul>
      <h3>Notas</h3>
      <ul>
        <li>Vilas, cidades e metrópoles: a população de cada município em cada ano é repartida pelos hexágonos segundo a distribuição das freguesias em 2023. A densidade resultante decide o tipo de povoação. Para anos antigos, é uma aproximação: não reconstitui a forma das cidades nessa época.</li>
        <li>Autoestradas, IP/IC e linhas ferroviárias principais: OpenStreetMap (© OpenStreetMap contributors, ODbL), traçado atual.</li>
        <li>Analfabetismo: a série histórica do INE tem valores impossíveis em alguns municípios (sobretudo em 1920, por exemplo Lisboa com 640 %). Esses valores, e os que se afastam mais de 40 pontos da média dos Censos anterior e seguinte, não são mostrados.</li>
        <li>Ocupação do solo no continente: Carta de Ocupação do Solo (COS) 2023 da Direção-Geral do Território, por amostragem em cada hexágono (classe dominante, sem as áreas construídas). Nos Açores e na Madeira, o terreno é estilizado a partir da altitude.</li>
        <li>Os Açores e a Madeira mantêm a forma e a escala das ilhas, mas as distâncias entre ilhas foram encurtadas para caberem junto ao continente.</li>
        <li>As estimativas anuais de população a partir de 2021 usam fontes administrativas (o INE assinala uma quebra de série entre 2020 e 2021) e somam mais residentes do que os Censos 2021.</li>
        <li>Educação: as taxas escolares são da DGEEC e referem-se ao ano letivo que termina no ano indicado. Saúde: médicos por município de residência; enfermeiros por município onde trabalham.</li>
        <li>Valores em euros a preços correntes (sem correção da inflação). Nas lentes em euros, as cores comparam as regiões dentro de cada ano.</li>
        <li>A Grande Lisboa e a Península de Setúbal só são regiões NUTS III desde 2024. Para elas, o ganho médio mensal e o poder de compra regionais só existem a partir de 2021 e 2023 (os municípios têm a série completa).</li>
        <li>Desemprego: a taxa oficial por município só existe nos Censos (2011 e 2021). Para os anos intermédios, a lente «Subsídio de desemprego» mostra os beneficiários da Segurança Social por 100 residentes dos 15 aos 64 anos.</li>
      </ul>
      <p class="muted">Inspirado no USACiv de Andrej Karpathy.</p>`,
  },
  en: {
    title: "Portugaciv — Portugal as a strategy game",
    country: "Portugal",
    loading: "Surveying the land…",
    search: "Search municipality or region",
    lenses: "Lenses",
    terrain: "Terrain",
    pickTheme: "Pick a theme to colour the map with data",
    legendMore: "Legend details",
    values: "Values",
    winner: "Winner",
    table: "Table",
    saveImage: "Save the map as an image",
    imageSaved: "Image saved",
    imgTerrain: "Terrain: COS 2023 land cover (DGT) · towns and cities from that year's population",
    srcINE: "Data: INE (also published by PORDATA)",
    srcMAI: "Data: Ministry of Internal Affairs election results",
    srcTerrain: "DGT (COS 2023) · INE · © OpenStreetMap contributors",
    compare: "Compare",
    regionsWord: "Regions",
    name: "Name",
    filter: "Filter…",
    tableNote: "Click a row to open the place on the map. Values follow the chosen lens, year and mode (values or change).",
    compareNote: "Each lens's value in the chosen year, or the latest year available before it. The higher of the two places is highlighted. Year:",
    resources: "Resources",
    res_vine: "Vineyards", res_olive: "Olive groves", res_fruit: "Orchards", res_citrus: "Citrus", res_nuts: "Nut trees",
    res_cattle: "Cattle", res_sheep: "Sheep", res_pigs: "Pigs", res_industry: "Industry",
    res_tourism: "Tourism", res_fishing: "Fishing",
    resNote: "Resources: activities far above the national average in each municipality (2019 agricultural census, manufacturing jobs, tourist nights, fishers per port).",
    nominal: "Current euros",
    real: "2025 euros",
    prices2025: "2025 prices",
    realNote: "Adjusted for inflation with INE's consumer price index (2025 = 100).",
    change: "Change",
    pp: "percentage points",
    changeNote: "Change between the two years: in percentage points for rates, in % for everything else. Orange = went down, blue = went up.",
    details: "Details",
    install: "Install",
    installTitle: "Install Portugaciv on this device",
    installed: "Portugaciv is on your home screen",
    updated: "A new version of Portugaciv is ready",
    reload: "Reload",
    urbanNote: "Towns and cities grow with each year's population (estimated from today's spread within each municipality).",
    roads: "Motorways and main roads",
    rail: "Railways",
    osmCredit: "© OpenStreetMap contributors.",
    netNote: "Today's network: roads shown from 2001, railways from 1890.",
    year: "Year",
    play: "Play",
    pause: "Pause",
    census: "Census",
    estimate: "Annual estimates",
    noData: "No data",
    dataFrom: "data from",
    region: "NUTS III region",
    muni: "Municipality",
    capital: "Capital",
    nationalCapital: "National capital",
    municipalities: "municipalities",
    population: "Population",
    since: "since",
    break: "series break",
    breakTip: "From 2021, INE's estimates use administrative sources and count more residents, mainly immigrants. Part of the rise comes from this change of method.",
    rankOf: "of",
    trend: "Trend",
    portugal: "Portugal",
    generations: "Generations",
    origins: "Where guests come from",
    originsNote: "Guests in tourist accommodation, by country of residence",
    districts: "Municipalities",
    regionValue: "region value",
    about: "About",
    close: "Close",
    lang: "PT",
    langTitle: "Mudar para português",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    reset: "Show the whole country",
    hint: "Drag to pan · scroll to zoom · click a region",
    azores: "Azores",
    madeira: "Madeira",
    spain: "Spain",
    perKm2: "people/km²",
    ages: ["0–14", "15–29", "30–44", "45–64", "65–74", "75+"],
    aboutHtml: `
      <h2>Portugaciv</h2>
      <p>Portugal drawn as a strategy-game map. Each hex covers about 18 km².
      The 26 NUTS III sub-regions (2024 version) are the map's "cities", and the 308 municipalities are their "districts".
      Pick a lens to colour the map, and use the timeline to go back as far as 1864.</p>
      <h3>Data</h3>
      <ul>
        <li>Statistics: <b>INE — Statistics Portugal</b>, through its open data API.
        These are the same series that <b>PORDATA</b> (Francisco Manuel dos Santos Foundation) publishes.</li>
        <li>Before 2011, population, ageing, higher education and illiteracy come from the census (every 10 years).
        From 2011 onward, population comes from the annual estimates.</li>
        <li>GDP per capita only exists for NUTS III regions. Municipalities show their region's value.</li>
        <li>Where INE publishes no value for a region, it is computed from its municipalities:
        sums for counts, ratio of sums for rates, and a population-weighted mean for illiteracy.</li>
        <li>Elections: official parliamentary results from 2019 to 2025 by municipality, from the Ministry of Internal Affairs results site. Abstention since 2002 comes from INE.</li>
        <li>Boundaries: Eurostat GISCO (NUTS 2024 and LAU 2023). Relief: Terrain Tiles (AWS, from SRTM and other sources).</li>
      </ul>
      <h3>Notes</h3>
      <ul>
        <li>Towns, cities and metropolises: each municipality's population in each year is spread over its hexes using the 2023 parish distribution. The resulting density sets the settlement type. For early years this is an approximation, not a reconstruction of how cities looked then.</li>
        <li>Motorways, main roads and main railway lines: OpenStreetMap (© OpenStreetMap contributors, ODbL), current network.</li>
        <li>Illiteracy: INE's historical series has impossible values for some municipalities (mostly in 1920, such as Lisboa at 640 %). Those values, and any more than 40 points away from the average of the censuses before and after, are not shown.</li>
        <li>Land cover on the mainland: the 2023 Land Use and Land Cover Map (COS) of Direção-Geral do Território, sampled in each hex (dominant class, built-up areas left out). In the Azores and Madeira the terrain is stylised from elevation.</li>
        <li>The Azores and Madeira keep their true island shapes and scale, but the distances between islands are shortened so they fit beside the mainland.</li>
        <li>Annual population estimates from 2021 use administrative sources (INE flags a series break between 2020 and 2021) and count more residents than the 2021 census.</li>
        <li>Education: school rates come from DGEEC and refer to the school year ending in the year shown. Health: doctors by municipality of residence; nurses by municipality of work.</li>
        <li>Euro values are in current prices (not adjusted for inflation). In the euro lenses, colours compare regions within each year.</li>
        <li>Grande Lisboa and Península de Setúbal have only been NUTS III regions since 2024. For them, regional earnings and purchasing power start in 2021 and 2023 (their municipalities have the full series).</li>
        <li>Unemployment: the official rate per municipality only exists in the census (2011 and 2021). For the years in between, the "Jobless benefit" lens shows Social Security recipients per 100 residents aged 15 to 64.</li>
      </ul>
      <p class="muted">Inspired by Andrej Karpathy's USACiv.</p>`,
  },
};
