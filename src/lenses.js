// Lens groups shown in the bottom bar.
export const GROUPS = [
  { id: "people", name: { pt: "População", en: "People" } },
  { id: "econ", name: { pt: "Economia", en: "Economy" } },
  { id: "edu", name: { pt: "Educação", en: "Education" } },
  { id: "health", name: { pt: "Saúde", en: "Health" } },
  { id: "tour", name: { pt: "Turismo", en: "Tourism" } },
  { id: "pol", name: { pt: "Política", en: "Politics" } },
];

// Party blocs: colours by convention, and how the map names them.
export const PARTY = {
  AD: { color: "#f08a24", name: "PSD/AD" },
  PS: { color: "#e5487a", name: "PS" },
  CH: { color: "#3f66d8", name: "Chega" },
  IL: { color: "#36b4e5", name: "IL" },
  L: { color: "#78c04b", name: "Livre" },
  CDU: { color: "#d13a3a", name: "CDU" },
  BE: { color: "#a8417e", name: "BE" },
  PAN: { color: "#2aa198", name: "PAN" },
  JPP: { color: "#b8d23c", name: "JPP" },
};

// Lens definitions. `ind` is the indicator in stats.json; `gap` is how many
// years a value may be carried forward (census data lasts until the next one).
// `perYear`: colour classes are set per year (euro values grow with inflation).
// `regionOnly`: the value exists (or is meaningful) only per NUTS III region.
// `school`: years are school years, labelled by the year they end (2025 = 2024/25).
// `fmt`: how values are written: "int", "d1", "d2", "pct", "eur".
export const LENSES = [
  // --- people
  {
    id: "pop", group: "people", ind: "pop", gap: 10, scale: "log", hue: "blue",
    tab: { pt: "Densidade", en: "Density" },
    name: { pt: "Densidade populacional", en: "Population density" },
    unit: { pt: "hab./km²", en: "people/km²" },
    desc: {
      pt: "Habitantes por km². Antes de 2011: Censos. De 2011 em diante: estimativas anuais do INE.",
      en: "Residents per km². Before 2011: census. From 2011 onward: INE annual estimates.",
    },
  },
  {
    id: "ageing", group: "people", ind: "ageing", gap: 10, scale: "log", hue: "orange", fmt: "int",
    tab: { pt: "Envelhecimento", en: "Ageing" },
    name: { pt: "Índice de envelhecimento", en: "Ageing index" },
    unit: { pt: "idosos por 100 jovens", en: "older people per 100 young" },
    desc: {
      pt: "Pessoas com 65 ou mais anos por cada 100 jovens até aos 14 anos.",
      en: "People aged 65 and over per 100 young people aged 0 to 14.",
    },
  },
  // --- economy
  {
    id: "gdppc", group: "econ", ind: "gdppc", perYear: true, gap: 1, scale: "lin", hue: "gold", regionOnly: true, mult: 1000, fmt: "eur",
    tab: { pt: "PIB/hab.", en: "GDP/capita" },
    name: { pt: "PIB por habitante", en: "GDP per capita" },
    unit: { pt: "€", en: "€" },
    desc: {
      pt: "Produto interno bruto por habitante, em euros a preços correntes (base 2021). Só existe por região NUTS III.",
      en: "Gross domestic product per resident, in euros at current prices (base 2021). Only available per NUTS III region.",
    },
  },
  {
    id: "earn", group: "econ", ind: "earn", perYear: true, gap: 1, scale: "lin", hue: "green", fmt: "eur",
    tab: { pt: "Salários", en: "Earnings" },
    name: { pt: "Ganho médio mensal", en: "Average monthly earnings" },
    unit: { pt: "€/mês", en: "€/month" },
    desc: {
      pt: "Ganho médio mensal dos trabalhadores por conta de outrem, em euros (Quadros de Pessoal, MTSSS/GEP).",
      en: "Average monthly earnings of employees, in euros (Quadros de Pessoal, MTSSS/GEP).",
    },
  },
  {
    id: "ppc", group: "econ", ind: "ppc", gap: 2, scale: "div", mid: 100, hue: "div", fmt: "d1",
    tab: { pt: "Poder de compra", en: "Purchasing power" },
    name: { pt: "Poder de compra per capita", en: "Purchasing power per capita" },
    unit: { pt: "Portugal = 100", en: "Portugal = 100" },
    desc: {
      pt: "Poder de compra per capita, em índice (Portugal = 100). Estudo bienal do INE.",
      en: "Purchasing power per capita, as an index (Portugal = 100). Biennial INE study.",
    },
  },
  {
    id: "house", group: "econ", ind: "house", perYear: true, gap: 0, scale: "log", hue: "red", fmt: "eur",
    tab: { pt: "Habitação", en: "Housing" },
    name: { pt: "Preço da habitação", en: "House prices" },
    unit: { pt: "€/m²", en: "€/m²" },
    desc: {
      pt: "Valor mediano das vendas de alojamentos familiares nos últimos 12 meses, em €/m² (fim de cada ano).",
      en: "Median sale price of dwellings over the last 12 months, in €/m² (end of each year).",
    },
  },
  {
    id: "unemp", group: "econ", ind: "unemp", gap: 10, scale: "lin", hue: "orange", fmt: "pct",
    tab: { pt: "Desemprego", en: "Unemployment" },
    name: { pt: "Taxa de desemprego (Censos)", en: "Unemployment rate (census)" },
    unit: { pt: "% da população ativa", en: "% of the labour force" },
    desc: {
      pt: "Desempregados em percentagem da população ativa, nos Censos de 2011 e 2021 (definição oficial do INE).",
      en: "Unemployed people as a share of the labour force, in the 2011 and 2021 censuses (INE's official definition).",
    },
  },
  {
    id: "benefits", group: "econ", ind: "benefits", gap: 0, scale: "lin", hue: "orange", fmt: "d1",
    tab: { pt: "Subsídio desemp.", en: "Jobless benefit" },
    name: { pt: "Beneficiários de subsídio de desemprego", en: "Unemployment-benefit recipients" },
    unit: { pt: "por 100 hab. dos 15 aos 64", en: "per 100 aged 15–64" },
    desc: {
      pt: "Pessoas com subsídio de desemprego da Segurança Social por cada 100 residentes com 15 a 64 anos, todos os anos desde 2014. Não é a taxa de desemprego: deixa de fora quem não tem direito ao subsídio.",
      en: "People receiving Social Security unemployment benefit per 100 residents aged 15 to 64, every year since 2014. This is not the unemployment rate: it leaves out people without a right to the benefit.",
    },
  },
  // --- education
  {
    id: "higher", group: "edu", ind: "higher", gap: 10, scale: "lin", hue: "violet", fmt: "pct",
    tab: { pt: "Ensino superior", en: "Higher ed." },
    name: { pt: "Ensino superior completo", en: "Higher education" },
    unit: { pt: "% da população", en: "% of residents" },
    desc: {
      pt: "Percentagem da população residente com ensino superior completo (Censos).",
      en: "Share of residents with a completed higher-education degree (census).",
    },
  },
  {
    id: "secplus", group: "edu", ind: "secplus", gap: 10, scale: "lin", hue: "violet", fmt: "pct",
    tab: { pt: "Secundário+", en: "Secondary+" },
    name: { pt: "Secundário ou superior completo", en: "Secondary or higher education" },
    unit: { pt: "% da população", en: "% of residents" },
    desc: {
      pt: "Percentagem da população residente com, pelo menos, o ensino secundário completo (Censos).",
      en: "Share of residents who completed at least secondary education (census).",
    },
  },
  {
    id: "illit", group: "edu", ind: "illit", gap: 10, scale: "lin", hue: "orange", fmt: "pct",
    tab: { pt: "Analfabetismo", en: "Illiteracy" },
    name: { pt: "Taxa de analfabetismo", en: "Illiteracy rate" },
    unit: { pt: "%", en: "%" },
    desc: {
      pt: "Taxa de analfabetismo, em % (Censos, desde 1878).",
      en: "Illiteracy rate, in % (census, since 1878).",
    },
  },
  {
    id: "preschool", group: "edu", ind: "preschool", gap: 0, scale: "lin", hue: "violet", fmt: "pct", school: true,
    tab: { pt: "Pré-escolar", en: "Pre-school" },
    name: { pt: "Taxa bruta de pré-escolarização", en: "Pre-school enrolment" },
    unit: { pt: "%", en: "%" },
    desc: {
      pt: "Crianças inscritas no pré-escolar por cada 100 crianças residentes com 3 a 5 anos. Pode passar de 100 onde há crianças de municípios vizinhos.",
      en: "Children enrolled in pre-school per 100 resident children aged 3 to 5. It can exceed 100 where children come from neighbouring municipalities.",
    },
  },
  {
    id: "retention", group: "edu", ind: "retention", gap: 0, scale: "log", hue: "orange", fmt: "pct", school: true,
    tab: { pt: "Retenção", en: "Retention" },
    name: { pt: "Retenção e desistência no ensino básico", en: "Grade retention and dropout" },
    unit: { pt: "% dos alunos", en: "% of pupils" },
    desc: {
      pt: "Percentagem de alunos do ensino básico que ficam retidos ou desistem no ano letivo (DGEEC).",
      en: "Share of basic-education pupils who repeat the school year or drop out (DGEEC).",
    },
  },
  {
    id: "seccompl", group: "edu", ind: "seccompl", gap: 0, scale: "lin", hue: "violet", fmt: "pct", school: true,
    tab: { pt: "Sucesso secundário", en: "Secondary success" },
    name: { pt: "Transição e conclusão no secundário", en: "Secondary pass rate" },
    unit: { pt: "% dos alunos", en: "% of pupils" },
    desc: {
      pt: "Percentagem de alunos do ensino secundário que transitam de ano ou concluem o curso (DGEEC).",
      en: "Share of secondary pupils who move up a year or finish their course (DGEEC).",
    },
  },
  // --- health
  {
    id: "doctors", group: "health", ind: "doctors", gap: 1, scale: "log", hue: "red", fmt: "d1",
    tab: { pt: "Médicos", en: "Doctors" },
    name: { pt: "Médicos por 1000 habitantes", en: "Doctors per 1,000 residents" },
    unit: { pt: "por 1000 hab.", en: "per 1,000" },
    desc: {
      pt: "Médicos por 1000 habitantes, segundo o município de residência do médico.",
      en: "Doctors per 1,000 residents, by the doctor's municipality of residence.",
    },
  },
  {
    id: "nurses", group: "health", ind: "nurses", gap: 1, scale: "log", hue: "red", fmt: "d1",
    tab: { pt: "Enfermeiros", en: "Nurses" },
    name: { pt: "Enfermeiros por 1000 habitantes", en: "Nurses per 1,000 residents" },
    unit: { pt: "por 1000 hab.", en: "per 1,000" },
    desc: {
      pt: "Enfermeiros por 1000 habitantes, segundo o município onde trabalham.",
      en: "Nurses per 1,000 residents, by the municipality where they work.",
    },
  },
  {
    id: "pharm", group: "health", ind: "pharm", gap: 1, scale: "lin", hue: "green", fmt: "d2",
    tab: { pt: "Farmácias", en: "Pharmacies" },
    name: { pt: "Farmácias por 1000 habitantes", en: "Pharmacies per 1,000 residents" },
    unit: { pt: "por 1000 hab.", en: "per 1,000" },
    desc: {
      pt: "Farmácias e postos farmacêuticos móveis por 1000 habitantes.",
      en: "Pharmacies and mobile pharmacy posts per 1,000 residents.",
    },
  },
  {
    id: "beds", group: "health", ind: "beds", gap: 1, scale: "lin", hue: "blue", fmt: "d1", regionOnly: true,
    tab: { pt: "Camas hosp.", en: "Hospital beds" },
    name: { pt: "Camas de hospital por 1000 habitantes", en: "Hospital beds per 1,000 residents" },
    unit: { pt: "por 1000 hab.", en: "per 1,000" },
    desc: {
      pt: "Camas (lotação praticada) nos hospitais por 1000 habitantes. Mostrado por região, porque um hospital serve vários municípios.",
      en: "Hospital beds in use per 1,000 residents. Shown per region, because a hospital serves several municipalities.",
    },
  },
  // --- tourism
  {
    id: "guestspc", group: "tour", ind: "guestspc", gap: 0, scale: "log", hue: "aqua", fmt: "d1",
    tab: { pt: "Hóspedes", en: "Guests" },
    name: { pt: "Hóspedes por habitante", en: "Guests per resident" },
    unit: { pt: "hóspedes por habitante", en: "guests per resident" },
    desc: {
      pt: "Hóspedes nos estabelecimentos de alojamento turístico, por habitante, por ano.",
      en: "Guests in tourist accommodation per resident, per year.",
    },
  },
  {
    id: "nightspc", group: "tour", ind: "nightspc", gap: 0, scale: "log", hue: "aqua", fmt: "d1",
    tab: { pt: "Dormidas", en: "Nights" },
    name: { pt: "Dormidas por habitante", en: "Nights per resident" },
    unit: { pt: "dormidas por habitante", en: "nights per resident" },
    desc: {
      pt: "Dormidas em alojamento turístico por habitante, por ano.",
      en: "Nights spent in tourist accommodation per resident, per year.",
    },
  },
  {
    id: "foreign", group: "tour", ind: "foreign", gap: 0, scale: "lin", hue: "gold", fmt: "pct",
    tab: { pt: "Estrangeiros", en: "From abroad" },
    name: { pt: "Hóspedes residentes no estrangeiro", en: "Guests from abroad" },
    unit: { pt: "% dos hóspedes", en: "% of guests" },
    desc: {
      pt: "Percentagem dos hóspedes que residem fora de Portugal.",
      en: "Share of guests who live outside Portugal.",
    },
  },
  {
    id: "stay", group: "tour", ind: "stay", gap: 0, scale: "lin", hue: "aqua", fmt: "d1",
    tab: { pt: "Estada média", en: "Average stay" },
    name: { pt: "Estada média", en: "Average stay" },
    unit: { pt: "noites por hóspede", en: "nights per guest" },
    desc: {
      pt: "Número médio de noites por hóspede.",
      en: "Average number of nights per guest.",
    },
  },
  {
    id: "occupancy", group: "tour", ind: "occupancy", gap: 0, scale: "lin", hue: "green", fmt: "pct",
    tab: { pt: "Ocupação", en: "Occupancy" },
    name: { pt: "Taxa de ocupação-cama", en: "Bed occupancy" },
    unit: { pt: "%", en: "%" },
    desc: {
      pt: "Taxa líquida de ocupação-cama nos estabelecimentos de alojamento turístico.",
      en: "Net bed occupancy rate in tourist accommodation.",
    },
  },
  // --- politics
  {
    id: "winner", group: "pol", ind: "vote_AD", party: true, gap: 0, fmt: "pct",
    tab: { pt: "Mais votado", en: "Winner" },
    name: { pt: "Partido mais votado (legislativas)", en: "Winning party (parliamentary)" },
    unit: { pt: "eleições legislativas", en: "parliamentary elections" },
    desc: {
      pt: "O partido ou coligação com mais votos em cada lugar. Cor mais intensa = vitória mais folgada sobre o segundo. Resultados oficiais do MAI; o PSD concorreu sozinho em 2019 e 2022 e na coligação AD em 2024 e 2025.",
      en: "The party or coalition with the most votes in each place. Stronger colour = a wider lead over the runner-up. Official MAI results; PSD ran alone in 2019 and 2022 and in the AD coalition in 2024 and 2025.",
    },
  },
  {
    id: "abst", group: "pol", ind: "abst", gap: 0, scale: "lin", hue: "violet", fmt: "pct",
    tab: { pt: "Abstenção", en: "Abstention" },
    name: { pt: "Abstenção nas legislativas", en: "Abstention, parliamentary elections" },
    unit: { pt: "% dos inscritos", en: "% of registered voters" },
    desc: {
      pt: "Inscritos que não votaram nas eleições legislativas, desde 2002 (INE, a partir dos dados do MAI).",
      en: "Registered voters who did not vote in parliamentary elections, since 2002 (INE, from MAI data).",
    },
  },
  {
    id: "vote_AD", group: "pol", ind: "vote_AD", gap: 0, scale: "lin", hue: "orange", fmt: "pct",
    tab: { pt: "PSD/AD", en: "PSD/AD" },
    name: { pt: "Votos no PSD/AD (legislativas)", en: "PSD/AD vote (parliamentary)" },
    unit: { pt: "% dos votantes", en: "% of votes cast" },
    desc: {
      pt: "Percentagem dos votos no PSD/AD nas eleições legislativas, por município (resultados do MAI).",
      en: "Share of votes for PSD/AD in parliamentary elections, per municipality (official MAI results).",
    },
  },
  {
    id: "vote_PS", group: "pol", ind: "vote_PS", gap: 0, scale: "lin", hue: "red", fmt: "pct",
    tab: { pt: "PS", en: "PS" },
    name: { pt: "Votos no PS (legislativas)", en: "PS vote (parliamentary)" },
    unit: { pt: "% dos votantes", en: "% of votes cast" },
    desc: {
      pt: "Percentagem dos votos no PS nas eleições legislativas, por município (resultados do MAI).",
      en: "Share of votes for PS in parliamentary elections, per municipality (official MAI results).",
    },
  },
  {
    id: "vote_CH", group: "pol", ind: "vote_CH", gap: 0, scale: "lin", hue: "blue", fmt: "pct",
    tab: { pt: "Chega", en: "Chega" },
    name: { pt: "Votos no Chega (legislativas)", en: "Chega vote (parliamentary)" },
    unit: { pt: "% dos votantes", en: "% of votes cast" },
    desc: {
      pt: "Percentagem dos votos no Chega nas eleições legislativas, por município (resultados do MAI).",
      en: "Share of votes for Chega in parliamentary elections, per municipality (official MAI results).",
    },
  },
  {
    id: "vote_IL", group: "pol", ind: "vote_IL", gap: 0, scale: "lin", hue: "aqua", fmt: "pct",
    tab: { pt: "IL", en: "IL" },
    name: { pt: "Votos na IL (legislativas)", en: "IL vote (parliamentary)" },
    unit: { pt: "% dos votantes", en: "% of votes cast" },
    desc: {
      pt: "Percentagem dos votos na IL nas eleições legislativas, por município (resultados do MAI).",
      en: "Share of votes for IL in parliamentary elections, per municipality (official MAI results).",
    },
  },
  {
    id: "vote_L", group: "pol", ind: "vote_L", gap: 0, scale: "lin", hue: "green", fmt: "pct",
    tab: { pt: "Livre", en: "Livre" },
    name: { pt: "Votos no Livre (legislativas)", en: "Livre vote (parliamentary)" },
    unit: { pt: "% dos votantes", en: "% of votes cast" },
    desc: {
      pt: "Percentagem dos votos no Livre nas eleições legislativas, por município (resultados do MAI).",
      en: "Share of votes for Livre in parliamentary elections, per municipality (official MAI results).",
    },
  },
  {
    id: "vote_CDU", group: "pol", ind: "vote_CDU", gap: 0, scale: "lin", hue: "red", fmt: "pct",
    tab: { pt: "CDU", en: "CDU" },
    name: { pt: "Votos na CDU (legislativas)", en: "CDU vote (parliamentary)" },
    unit: { pt: "% dos votantes", en: "% of votes cast" },
    desc: {
      pt: "Percentagem dos votos na CDU nas eleições legislativas, por município (resultados do MAI).",
      en: "Share of votes for CDU in parliamentary elections, per municipality (official MAI results).",
    },
  },
  {
    id: "vote_BE", group: "pol", ind: "vote_BE", gap: 0, scale: "lin", hue: "violet", fmt: "pct",
    tab: { pt: "BE", en: "BE" },
    name: { pt: "Votos no BE (legislativas)", en: "BE vote (parliamentary)" },
    unit: { pt: "% dos votantes", en: "% of votes cast" },
    desc: {
      pt: "Percentagem dos votos no BE nas eleições legislativas, por município (resultados do MAI).",
      en: "Share of votes for BE in parliamentary elections, per municipality (official MAI results).",
    },
  },
];
