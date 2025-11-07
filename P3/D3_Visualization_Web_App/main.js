import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm';

// ---------------------------
// 1. Loading data
// ---------------------------
async function loadEmissionData() {
  try {
    const response = await fetch('./Data/quarterly_greenhouse_long.json');
    const emissionData = await response.json();
    return emissionData;
  } catch (error) {
    console.error('Error loading data:', error);
    return [];
  }
}

const emissionData = await loadEmissionData();

// ---------------------------
// 2. Selectors
// ---------------------------
function getUniqueValues(data, key) {
  return Array.from(new Set(data.map(d => d[key])));
}

const countries = getUniqueValues(emissionData, "Country");
const gasTypes = getUniqueValues(emissionData, "Gas Type");
const industries = getUniqueValues(emissionData, "Industry");

// --- Country checkboxes (multi-select) ---
const countryContainer = d3.select('#Regions_Selector');
countryContainer.selectAll('label')
  .data(countries)
  .join('label')
  .html(d => `<input type="checkbox" value="${d}"> ${d}`);

// --- Gas Type dropdown (single-select) ---
const gasContainer = d3.select('#Gas_Selector');
gasContainer.append('select')
  .attr('id', 'gas_select')
  .selectAll('option')
  .data(gasTypes)
  .join('option')
  .attr('value', d => d)
  .text(d => d);

// --- Industry dropdown (single-select) ---
const industryContainer = d3.select('#Industry_Selector');
industryContainer.append('select')
  .attr('id', 'industry_select')
  .selectAll('option')
  .data(industries)
  .join('option')
  .attr('value', d => d)
  .text(d => d);

// Helper functions to get selected values
function getSelectedCountries() {
  return Array.from(countryContainer.selectAll('input:checked').nodes()).map(el => el.value);
}

function getSelectedGas() {
  return d3.select('#gas_select').property('value');
}

function getSelectedIndustry() {
  return d3.select('#industry_select').property('value');
}

// ---------------------------
// 3. SVG
// ---------------------------
const svg = d3.select("#gas_plot")
  .attr("width", 928)
  .attr("height", 500);

const width = 928;
const height = 500;
const margin = { top: 20, right: 30, bottom: 30, left: 60 };
const color = d3.scaleOrdinal(d3.schemeTableau10).domain(countries);

// ---------------------------
// 4. Visualization function
// ---------------------------
function updateVisualization() {
  const parseDate = d3.utcParse("%Y-%m-%dT%H:%M:%S.%L");

  const selectedCountries = getSelectedCountries();
  const selectedGas = getSelectedGas();
  const selectedIndustry = getSelectedIndustry();

  // Filter for selected countries, gas, industry, and seasonally adjusted
  const filtered = emissionData
    .filter(d =>
      selectedCountries.includes(d.Country) &&
      d["Gas Type"] === selectedGas &&
      d.Industry === selectedIndustry &&
      d["Seasonal Adjustment"] === "Seasonally Adjusted"
    )
    .map(d => ({
      country: d.Country,
      date: parseDate(d.date),
      emissions: +d.emissions
    }));

  // Deduplicate by country + date
  // This was from before when I was only filtering by region (graph would look weird with only vertical lines and  
  // I think it may have displayed incorrect info too without filtering by gas/industry)
  // now that we filter gas and industry it shouldn't be needed, but it still works I think so I'm leaving it for now
  const filteredUnique = Array.from(
    d3.rollup(
      filtered,
      v => v[0],
      d => d.country,
      d => d.date.getTime()
    ),
    ([country, dateMap]) => [country, Array.from(dateMap.values())]
  );

  svg.selectAll("*").remove();
  if (filteredUnique.length === 0) return;

  const allPoints = filteredUnique.flatMap(([, values]) => values);

  // Scales
  const x = d3.scaleTime()
    .domain(d3.extent(allPoints, d => d.date))
    .range([margin.left, width - margin.right]);

  const y = d3.scaleLinear()
    .domain([0, d3.max(allPoints, d => d.emissions)]).nice()
    .range([height - margin.bottom, margin.top]);

  // Axes
  svg.append("g")
    .attr("transform", `translate(0,${height - margin.bottom})`)
    .call(d3.axisBottom(x).ticks(width / 80).tickSizeOuter(0));

  svg.append("g")
    .attr("transform", `translate(${margin.left},0)`)
    .call(d3.axisLeft(y))
    .call(g => g.select(".domain").remove())
    .call(g => g.selectAll(".tick line")
      .clone()
      .attr("x2", width - margin.left - margin.right)
      .attr("stroke-opacity", 0.1))
    .call(g => g.append("text")
      .attr("x", -margin.left + 10)
      .attr("y", margin.top - 10)
      .attr("fill", "currentColor")
      .attr("text-anchor", "start")
      .text("↑ Emissions (Million metric tons CO₂ eq.)"));

  // Line generator
  const line = d3.line()
    .x(d => x(d.date))
    .y(d => y(d.emissions));

  // Draw lines
  svg.append("g")
    .selectAll("path")
    .data(filteredUnique)
    .join("path")
      .attr("fill", "none")
      .attr("stroke", ([c]) => color(c))
      .attr("stroke-width", 2)
      .attr("d", ([, values]) => line(values.sort((a,b) => a.date - b.date)))
      .append("title")
      .text(([c]) => c);
}

// ---------------------------
// 5. Interactivity
// ---------------------------
countryContainer.selectAll('input').on('change', updateVisualization);
d3.select('#gas_select').on('change', updateVisualization);
d3.select('#industry_select').on('change', updateVisualization);

// Initialize
countryContainer.select("input").property("checked", true);
updateVisualization();

// Major things I think still needs to be done: 
//  Decide whether to keep the gas type/industry selectors or force them into one fixed choice
//  Legend for the plot (easier to tell which region is which color)
//  Better styling in general