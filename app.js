// iNaturalist Cladogram – Weekly
// - Leaves = Genus
// - Node size = number of distinct species under that genus (observed in selected week)
// - Edge thickness = number of immediate children at each node

const RANKS = ["kingdom","phylum","class","order","family","genus","species"];
const GENUS_LEAF_RANK = "genus";

const els = {
  weekStart: document.getElementById("weekStart"),
  user: document.getElementById("user"),
  placeId: document.getElementById("placeId"),
  taxonId: document.getElementById("taxonId"),
  loadBtn: document.getElementById("loadBtn"),
  demoBtn: document.getElementById("demoBtn"),
  chart: document.getElementById("chart"),
  status: document.getElementById("status"),
};

// Helpers ---------------------------------------------------------------
function fmtDate(d){ return d.toISOString().slice(0,10); }
function addDays(d, days){ const x=new Date(d); x.setDate(x.getDate()+days); return x; }
function setStatus(msg){ els.status.textContent = msg; }

function weekRangeFromDateStr(isoDateStr){
  // Use provided date as week start; end = +6 days
  const d1 = new Date(isoDateStr+"T00:00:00");
  const d2 = addDays(d1, 6);
  return { d1: fmtDate(d1), d2: fmtDate(d2) };
}

// iNat fetch ------------------------------------------------------------
async function fetchObservations({ d1, d2, user, place_id, taxon_id }) {
  // We'll page through results; cap pages to keep demo snappy
  const per_page = 200;
  const max_pages = 5; // up to ~1000 obs; adjust as desired
  let page = 1, all = [];

  setStatus(`Fetching observations ${d1} → ${d2}…`);
  while (page <= max_pages) {
    const params = new URLSearchParams({
      d1, d2,
      verifiable: "true",
      order: "desc",
      order_by: "created_at",
      per_page: String(per_page),
      page: String(page),
      // Focus on taxa with ranks <= species (we'll summarize to genus)
      // No strict filter here; we handle ranks in code
      locale: "en",
      preferred_place_id: place_id || "",
    });

    if (user) params.set("user_login", user);
    if (place_id) params.set("place_id", String(place_id));
    if (taxon_id) params.set("taxon_id", String(taxon_id));

    const url = `https://api.inaturalist.org/v1/observations?${params.toString()}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`iNat error: ${res.status}`);
    const json = await res.json();

    all = all.concat(json.results || []);
    if (!json.results || json.results.length < per_page) break;
    page += 1;
    setStatus(`Fetched ${all.length}…`);
  }

  setStatus(`Fetched ${all.length} observations (${d1} → ${d2}). Building tree…`);
  return all;
}

// Hierarchy building ----------------------------------------------------
function lineageFromTaxon(taxon){
  // Build a map rank->name up to species; prefer scientific names
  // iNat taxon has preferred_common_name, name (scientific), rank, ancestry arrays, etc.
  // We'll use provided fields: taxon.rank, taxon.name, taxon.ancestors (sometimes present)
  const out = {};
  // Best-effort: walk "ancestors" if present; else skip
  if (taxon && Array.isArray(taxon.ancestors)) {
    taxon.ancestors.forEach(a => {
      if (RANKS.includes(a.rank)) out[a.rank] = a.name;
    });
  }
  if (taxon && taxon.rank && RANKS.includes(taxon.rank)) {
    out[taxon.rank] = taxon.name;
  }
  // Ensure ranks are strings (fallbacks)
  RANKS.forEach(r => { if (!out[r]) out[r] = undefined; });
  return out;
}

// Build a tree (rooted at "Life") where leaves stop at GENUS,
// and store on genus nodes a Set of species encountered for sizing.
function buildTree(observations){
  const root = { name: "Life", rank: "root", children: [], _childIndex: new Map() };

  function getOrCreateChild(parent, keyName, rank){
    const key = `${rank}:${keyName}`;
    if (!parent._childIndex.has(key)) {
      const node = { name: keyName, rank, children: [], _childIndex: new Map(), _speciesSet: new Set() };
      parent._childIndex.set(key, node);
      parent.children.push(node);
    }
    return parent._childIndex.get(key);
  }

  for (const obs of observations) {
    const t = obs.taxon;
    if (!t) continue;
    // Some API payloads include "ancestors" filled only on /taxa endpoints.
    // Many observations include "taxon.ancestor_ids"/"ancestors" too; if absent,
    // fall back to using the given rank/name only.
    const lin = lineageFromTaxon(t);
    // Skip if no genus info; we need genus as leaf
    if (!lin[GENUS_LEAF_RANK]) continue;

    // Walk down ranks until genus
    let cur = root;
    for (const rank of RANKS) {
      const nm = lin[rank];
      if (!nm) break; // stop chain if missing
      if (rank === "species") {
        // we don't create species nodes; we count species under genus
        continue;
      }
      cur = getOrCreateChild(cur, nm, rank);
      if (rank === GENUS_LEAF_RANK) {
        // Track species under this genus
        const speciesName = lin.species || (t.rank === "species" ? t.name : undefined);
        if (speciesName) cur._speciesSet.add(speciesName);
        break;
      }
    }
  }

  // Clean temp maps and compute child counts / sizes
  function finalize(node){
    node.children.forEach(finalize);
    node.childCount = node.children.length;
    if (node.rank === GENUS_LEAF_RANK) {
      node.speciesCount = node._speciesSet.size;
    } else {
      node.speciesCount = node.children.reduce((acc,n)=>acc+n.speciesCount,0);
    }
    delete node._childIndex;
    delete node._speciesSet;
  }
  finalize(root);
  return root;
}

// Visualization (D3) ----------------------------------------------------
function renderCladogram(rootData, { width=1600, rowGap=18, margin={top:30,right:250,bottom:30,left:180} } = {}){
  // Clear
  els.chart.innerHTML = "";

  // Make a d3.hierarchy from our object
  const root = d3.hierarchy(rootData, d => d.children);

  // Use cluster (cladogram style)
  const dx = rowGap;
  const dy = 180; // horizontal separation between ranks
  const tree = d3.cluster().nodeSize([dx, dy]);
  tree(root);

  // Compute extents to size the SVG nicely
  let x0 = Infinity, x1 = -Infinity;
  root.each(d => { if (d.x<x0) x0=d.x; if (d.x>x1) x1=d.x; });

  const height = (x1 - x0 + margin.top + margin.bottom);
  const svg = d3.select("#chart").append("svg")
    .attr("width", width)
    .attr("height", height);

  const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top - x0})`);

  // Scales
  const maxSpecies = d3.max(root.descendants().filter(d=>d.data.rank===GENUS_LEAF_RANK), d => d.data.speciesCount) || 1;
  const radius = d3.scaleSqrt().domain([1, maxSpecies]).range([3, 18]);

  const maxChild = d3.max(root.descendants(), d => d.data.childCount || 0) || 1;
  const edgeW = d3.scaleLinear().domain([1, maxChild]).range([0.6, 6]);

  // Links (edges): classic elbow connector
  const link = g.append("g")
    .attr("fill","none")
    .attr("stroke-linecap","round")
    .selectAll("path")
    .data(root.links())
    .join("path")
      .attr("class","link")
      .attr("stroke-width", d => edgeW((d.source.data.childCount || 0) || 1))
      .attr("d", d => `M${d.source.y},${d.source.x}
                       C${(d.source.y + d.target.y)/2},${d.source.x}
                        ${(d.source.y + d.target.y)/2},${d.target.x}
                        ${d.target.y},${d.target.x}`);

  // Nodes
  const node = g.append("g")
    .selectAll("g")
    .data(root.descendants())
    .join("g")
      .attr("class","node")
      .attr("transform", d => `translate(${d.y},${d.x})`);

  node.append("circle")
      .attr("r", d => d.data.rank === GENUS_LEAF_RANK
        ? Math.max(2.5, radius(Math.max(1, d.data.speciesCount || 1)))
        : 3.5);

  node.append("text")
      .attr("dx", d => d.children ? -8 : 8)
      .attr("text-anchor", d => d.children ? "end" : "start")
      .text(d => {
        const nm = d.data.name || d.data.rank || "•";
        return nm;
      });

  // Badges for genus nodes
  node.filter(d => d.data.rank === GENUS_LEAF_RANK)
    .append("text")
      .attr("class","badge")
      .attr("dx", 10)
      .attr("dy", 0)
      .text(d => `${d.data.speciesCount} spp`);

  // Fit width if content is narrower
  const gBox = g.node().getBBox();
  const finalWidth = Math.max(width, gBox.width + margin.left + margin.right);
  svg.attr("width", finalWidth);
}

// Orchestration ---------------------------------------------------------
async function loadWeek(){
  const dateStr = els.weekStart.value;
  if (!dateStr) {
    setStatus("Pick a week start date.");
    return;
  }
  const { d1, d2 } = weekRangeFromDateStr(dateStr);
  const user = els.user.value.trim();
  const place_id = els.placeId.value ? Number(els.placeId.value) : undefined;
  const taxon_id = els.taxonId.value ? Number(els.taxonId.value) : undefined;

  try {
    setStatus("Loading…");
    const observations = await fetchObservations({ d1, d2, user, place_id, taxon_id });
    const tree = buildTree(observations);
    if ((tree.children || []).length === 0) {
      setStatus("No data to display (no genera found). Try a different week or filters.");
      els.chart.innerHTML = "";
      return;
    }
    renderCladogram(tree);
    setStatus(`Done. Ranks rendered: ${RANKS.join(" → ")}. Genera: ${(tree.children||[]).reduce((a,n)=>a + countGenera(n),0)}.`);
  } catch (e) {
    console.error(e);
    setStatus(`Error: ${e.message}`);
  }
}

function countGenera(node){
  if (!node) return 0;
  if (node.rank === GENUS_LEAF_RANK) return 1;
  return (node.children||[]).reduce((acc,n)=>acc+countGenera(n),0);
}

// Default: prefill with last Monday for convenience
(function init(){
  const today = new Date();
  const lastMonday = new Date(today);
  const day = today.getDay(); // 0=Sun…6=Sat
  const offset = (day === 0 ? -6 : 1 - day);
  lastMonday.setDate(today.getDate() + offset);
  els.weekStart.value = fmtDate(lastMonday);

  els.loadBtn.addEventListener("click", loadWeek);
  els.demoBtn.addEventListener("click", async () => {
    // A broad demo week: insects in DC (place=47), taxon=Insecta (47126)
    els.placeId.value = 47;
    els.taxonId.value = 47126;
    await loadWeek();
  });
})();