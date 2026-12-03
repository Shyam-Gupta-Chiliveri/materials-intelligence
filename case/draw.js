/* Port of agent/knowledge_graph.py edges_to_mermaid and edges_to_svg.
   Light theme, the same cards the Streamlit desk drew. */
(function () {
  const LABELS = {
    "4Cr13_axle": "4Cr13 axle",
    "4Cr13_steel": "4Cr13 steel",
    HV10: "HV10 hardness",
    ISO_6507: "ISO 6507",
    ISO_643: "ISO 643",
    ISO_6892: "ISO 6892",
    ISO_standard: "ISO standard",
    ductile_fracture: "Ductile fracture",
    brittle_fracture: "Brittle fracture",
    SEM_image: "SEM image",
    PMSM_motor: "PMSM motor",
    PMSM_session: "Motor session",
    copper_windings: "Copper windings",
    motor_shaft: "Motor shaft",
    grain_size: "Grain size",
    sample_prep: "Sample prep",
    metallography_textbooks: "Textbooks",
    thermal_ageing: "Thermal ageing",
    sectioning: "Sectioning",
    mounting: "Mounting",
    grinding: "Grinding",
    polishing: "Polishing",
    etching: "Etching",
    heat_treatment: "Heat treatment",
    solution_anneal: "Solution anneal",
    quench: "Quench",
    temper: "Temper",
    tensile_test: "Tensile test",
    dimples: "Dimples",
    cleavages: "Cleavages",
  };
  const LAYER = {
    "4Cr13_steel": 0, "4Cr13_axle": 0, sample_prep: 0, PMSM_session: 0,
    heat_treatment: 0, sectioning: 0, mounting: 0,
    HV10: 1, SEM_image: 1, grain_size: 1, PMSM_motor: 1,
    copper_windings: 1, motor_shaft: 1, dimples: 1, cleavages: 1,
    grinding: 1, polishing: 1, etching: 1,
    solution_anneal: 1, quench: 1, temper: 1,
    ISO_6507: 2, ISO_643: 2, ISO_6892: 2, ISO_standard: 2,
    metallography_textbooks: 2, ductile_fracture: 2,
    brittle_fracture: 2, thermal_ageing: 2, tensile_test: 2,
  };
  const STYLE = {
    "4Cr13_axle": ["steel", "#fff4ef", "#d97757"],
    "4Cr13_steel": ["steel", "#fff4ef", "#d97757"],
    HV10: ["measure", "#fff8e8", "#d4a017"],
    ISO_6507: ["iso", "#eef3ff", "#4c6ad9"],
    ISO_643: ["iso", "#eef3ff", "#4c6ad9"],
    ISO_6892: ["iso", "#eef3ff", "#4c6ad9"],
    ISO_standard: ["iso", "#eef3ff", "#4c6ad9"],
    ductile_fracture: ["ok", "#eefaf3", "#2f9e63"],
    dimples: ["ok", "#eefaf3", "#2f9e63"],
    brittle_fracture: ["risk", "#fff1f0", "#c45c3a"],
    cleavages: ["risk", "#fff1f0", "#c45c3a"],
    PMSM_motor: ["motor", "#f4f0ff", "#6d5bd0"],
    PMSM_session: ["motor", "#f4f0ff", "#6d5bd0"],
    copper_windings: ["motor", "#f4f0ff", "#6d5bd0"],
    motor_shaft: ["motor", "#f4f0ff", "#6d5bd0"],
    SEM_image: ["sem", "#eaf7f8", "#2a9d8f"],
    sample_prep: ["sem", "#eaf7f8", "#2a9d8f"],
    grain_size: ["measure", "#fff8e8", "#d4a017"],
    thermal_ageing: ["risk", "#fff1f0", "#c45c3a"],
    metallography_textbooks: ["iso", "#eef3ff", "#4c6ad9"],
    sectioning: ["process", "#edf7ef", "#3a9e5f"],
    mounting: ["process", "#edf7ef", "#3a9e5f"],
    grinding: ["process", "#edf7ef", "#3a9e5f"],
    polishing: ["process", "#edf7ef", "#3a9e5f"],
    etching: ["process", "#edf7ef", "#3a9e5f"],
    heat_treatment: ["process", "#edf7ef", "#3a9e5f"],
    solution_anneal: ["process", "#edf7ef", "#3a9e5f"],
    quench: ["process", "#edf7ef", "#3a9e5f"],
    temper: ["process", "#edf7ef", "#3a9e5f"],
    tensile_test: ["process", "#edf7ef", "#3a9e5f"],
  };
  const KIND = {
    steel: ["Axle", "#d97757"],
    measure: ["Measure", "#d4a017"],
    iso: ["ISO", "#4c6ad9"],
    ok: ["Ductile", "#2f9e63"],
    risk: ["Brittle", "#c45c3a"],
    motor: ["Motor", "#6d5bd0"],
    sem: ["SEM", "#2a9d8f"],
    process: ["Process", "#3a9e5f"],
  };
  const REL = {
    made_of: "made of",
    measured_by: "measured by",
    carries: "carries",
    fails_as: "fails as",
    governed_by: "governed by",
    inversely_related_to: "inversely related",
    positively_related_to: "positively related",
    shows: "shows",
    indicates: "indicates",
    has_part: "has part",
    risk: "risk",
    loads: "loads",
    instance_of: "instance of",
    type: "type",
    used_for: "used for",
    described_in: "described in",
    first_step: "first step",
    followed_by: "then",
    reveals: "reveals",
    prepares_for: "prepares for",
    requires: "requires",
    reduces: "reduces",
    promotes: "promotes",
    verifies: "verifies",
    guides: "guides",
  };

  function label(node) {
    return LABELS[node] || String(node).replaceAll("_", " ");
  }

  function colors(node) {
    return STYLE[node] || ["iso", "#eef3ff", "#4c6ad9"];
  }

  function relText(name) {
    return REL[name] || String(name).replaceAll("_", " ");
  }

  function esc(text) {
    return String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  }

  function words(text) {
    const parts = String(text).split(" ").filter(Boolean);
    if (!parts.length) return "";
    let out = "<tspan>" + esc(parts[0]) + "</tspan>";
    for (let i = 1; i < parts.length; i++) out += '<tspan dx="6">' + esc(parts[i]) + "</tspan>";
    return out;
  }

  function layout(nodes, edges, nw) {
    const buckets = { 0: [], 1: [], 2: [] };
    nodes.forEach((n) => buckets[LAYER[n] == null ? 1 : LAYER[n]].push(n));
    const used = [0, 1, 2].filter((i) => buckets[i].length);
    const adj = {};
    nodes.forEach((n) => { adj[n] = []; });
    edges.forEach((e) => {
      if (adj[e.from]) adj[e.from].push(e.to);
      if (adj[e.to]) adj[e.to].push(e.from);
    });
    const rank = {};
    nodes.forEach((n, i) => { rank[n] = i; });
    for (let pass = 0; pass < 4; pass++) {
      used.forEach((layer) => {
        buckets[layer].sort((a, b) => {
          const bary = (n) => {
            const neigh = adj[n].filter((m) => rank[m] != null);
            if (!neigh.length) return 0;
            return neigh.reduce((s, m) => s + rank[m], 0) / neigh.length;
          };
          return bary(a) - bary(b) || rank[a] - rank[b];
        });
        buckets[layer].forEach((n, i) => { rank[n] = layer * 20 + i; });
      });
    }
    const padX = 44;
    const padTop = 118;
    const padBot = 68;
    const gapX = 420;
    const gapY = 108;
    const colX = {};
    used.forEach((layer, i) => { colX[layer] = padX + i * gapX; });
    const maxRows = Math.max(...used.map((i) => buckets[i].length));
    const pos = {};
    const layerOf = {};
    used.forEach((layer) => {
      const group = buckets[layer];
      const extra = ((maxRows - group.length) * gapY) / 2;
      group.forEach((n, i) => {
        pos[n] = [colX[layer], padTop + extra + i * gapY];
        layerOf[n] = layer;
      });
    });
    const width = padX + (used.length - 1) * gapX + nw + padX;
    const height = padTop + maxRows * gapY + padBot;
    return { pos, width, height, layerOf };
  }

  function edgesToMermaid(edges) {
    if (!edges.length) return "";
    const lines = [
      "%%{init: {'theme':'base','themeVariables':{'darkMode':false,'primaryColor':'#fff4ef','primaryTextColor':'#1a1a1a','primaryBorderColor':'#d97757','lineColor':'#8a847a','secondaryColor':'#eef3ff','tertiaryColor':'#eefaf3','edgeLabelBackground':'#ffffff','textColor':'#1a1a1a','tertiaryTextColor':'#1a1a1a','fontSize':'16px','fontFamily':'Arial'},'flowchart':{'nodeSpacing':60,'rankSpacing':80,'padding':18,'htmlLabels':false}}}%%",
      "flowchart LR",
    ];
    const seen = new Set();
    edges.forEach((e) => {
      if (!seen.has(e.from)) {
        lines.push("  " + e.from + '["' + label(e.from) + '"]');
        seen.add(e.from);
      }
      if (!seen.has(e.to)) {
        lines.push("  " + e.to + '["' + label(e.to) + '"]');
        seen.add(e.to);
      }
      lines.push("  " + e.from + " -->|" + relText(e.relation) + "| " + e.to);
    });
    seen.forEach((n) => {
      const style = colors(n);
      lines.push("  style " + n + " fill:" + style[1] + ",stroke:" + style[2] + ",color:#1a1a1a");
    });
    return lines.join("\n");
  }

  function edgesToSvg(edges) {
    const nodes = [];
    edges.forEach((e) => {
      if (!nodes.includes(e.from)) nodes.push(e.from);
      if (!nodes.includes(e.to)) nodes.push(e.to);
    });
    if (!nodes.length) return "";
    const nw = 210;
    const nh = 58;
    const laid = layout(nodes, edges, nw);
    const pos = laid.pos;
    const width = laid.width;
    const height = laid.height;
    const layerOf = laid.layerOf;
    const uid = Math.abs(edges.reduce((s, e) => s + e.from.length * 13 + e.to.length * 7, 17)) % 100000;
    const kinds = [];
    nodes.forEach((n) => {
      const kind = colors(n)[0];
      if (!kinds.includes(kind)) kinds.push(kind);
    });
    const parts = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + Math.round(width) + " " + Math.round(height) + '" width="100%" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Knowledge graph">',
      "<defs>",
      '<linearGradient id="kg-bg-' + uid + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fbf8f3"/><stop offset="100%" stop-color="#f3efe8"/></linearGradient>',
    ];
    Object.keys(KIND).forEach((kind) => {
      parts.push(
        '<marker id="kg-arrow-' + uid + "-" + kind + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M 0 1.2 L 10 5 L 0 8.8 z" fill="' + KIND[kind][1] + '"/></marker>'
      );
    });
    parts.push("</defs>");
    parts.push('<rect width="' + Math.round(width) + '" height="' + Math.round(height) + '" rx="20" fill="url(#kg-bg-' + uid + ')"/>');
    parts.push('<text x="22" y="30" fill="#2c2824" font-size="15" font-weight="700" font-family="Arial,Helvetica,sans-serif">' + words("Digital twin graph") + "</text>");
    parts.push('<text x="22" y="46" fill="#8a847a" font-size="11" font-family="Arial,Helvetica,sans-serif">' + words("Axle · motor · ISO · fracture") + "</text>");

    const colXs = {};
    nodes.forEach((n) => {
      const layer = layerOf[n];
      if (!colXs[layer]) colXs[layer] = [];
      colXs[layer].push(pos[n][0]);
    });
    const layersSorted = Object.keys(colXs).map(Number).sort((a, b) => a - b);
    const gutterX = {};
    for (let i = 0; i < layersSorted.length - 1; i++) {
      const a = layersSorted[i];
      const b = layersSorted[i + 1];
      const right = Math.max(...colXs[a]) + nw;
      const left = Math.min(...colXs[b]);
      gutterX[a + ":" + b] = (right + left) / 2;
    }
    const slots = {};
    const labels = [];
    const maxLayer = Math.max(...Object.values(layerOf));
    edges.forEach((e) => {
      const x1 = pos[e.from][0];
      const y1 = pos[e.from][1];
      const x2 = pos[e.to][0];
      const y2 = pos[e.to][1];
      const style = colors(e.to);
      const kind = style[0];
      const accent = style[2];
      const l1 = layerOf[e.from];
      const l2 = layerOf[e.to];
      const rel = relText(e.relation);
      let path;
      let lx;
      let ly;
      if (l1 === l2) {
        const right = l1 < maxLayer;
        const sx = x1 + (right ? nw : 0);
        const ex = x2 + (right ? nw : 0);
        const sy = y1 + nh / 2;
        const ey = y2 + nh / 2;
        const bump = right ? x1 + nw + 26 : x1 - 26;
        path = "M " + sx + " " + sy + " C " + bump + " " + sy + ", " + bump + " " + ey + ", " + ex + " " + ey;
        lx = bump;
        ly = (sy + ey) / 2;
      } else if (Math.abs(l2 - l1) === 1) {
        const key = Math.min(l1, l2) + ":" + Math.max(l1, l2);
        const slot = slots[key] || 0;
        slots[key] = slot + 1;
        const gx = gutterX[key] != null ? gutterX[key] : (x1 + nw + x2) / 2;
        const forward = l2 > l1;
        const sx = forward ? x1 + nw : x1;
        const sy = y1 + nh / 2;
        const ex = forward ? x2 : x2 + nw;
        const ey = y2 + nh / 2;
        const mx = (sx + ex) / 2;
        path = "M " + sx + " " + sy + " C " + mx + " " + sy + ", " + mx + " " + ey + ", " + ex + " " + ey;
        lx = gx;
        ly = sy + slot * 26 + (ey - sy) * 0.15;
      } else {
        const key = Math.min(l1, l2) + ":" + Math.max(l1, l2);
        const skip = slots[key] || 0;
        slots[key] = skip + 1;
        const sx = x1 + nw / 2;
        const sy = y1 + nh;
        const ex = x2 + nw / 2;
        const ey = y2 + nh;
        const lane = height - 44 - skip * 26;
        path = "M " + sx + " " + sy + " C " + sx + " " + lane + ", " + ex + " " + lane + ", " + ex + " " + ey;
        lx = (sx + ex) / 2;
        ly = lane;
      }
      ly = Math.min(Math.max(ly, 72), height - 28);
      parts.push('<path d="' + path + '" fill="none" stroke="' + accent + '" stroke-width="1.8" stroke-opacity="0.75" marker-end="url(#kg-arrow-' + uid + "-" + kind + ')"/>');
      labels.push([lx, ly, rel, accent]);
    });

    nodes.forEach((n) => {
      const x = pos[n][0];
      const y = pos[n][1];
      const style = colors(n);
      parts.push('<rect x="' + x + '" y="' + y + '" width="' + nw + '" height="' + nh + '" rx="14" fill="' + style[1] + '" stroke="' + style[2] + '" stroke-width="1.5"/>');
      parts.push('<circle cx="' + (x + 18) + '" cy="' + (y + nh / 2) + '" r="5" fill="' + style[2] + '"/>');
      parts.push('<text x="' + (x + nw / 2 + 8) + '" y="' + (y + nh / 2 + 5) + '" text-anchor="middle" fill="' + style[2] + '" font-size="14.5" font-weight="700" font-family="Arial,Helvetica,sans-serif">' + words(label(n)) + "</text>");
    });
    labels.forEach(([lx, ly, rel, accent]) => {
      const tw = Math.max(72, Math.min(180, 8.6 * rel.length + 24));
      parts.push(
        '<g transform="translate(' + lx + "," + ly + ')">' +
        '<rect x="' + (-tw / 2) + '" y="-12" width="' + tw + '" height="20" rx="10" fill="#ffffff" stroke="' + accent + '" stroke-width="1.3"/>' +
        '<text x="0" y="5" text-anchor="middle" fill="' + accent + '" font-size="12.5" font-weight="700" font-family="Arial,Helvetica,sans-serif">' + words(rel) + "</text></g>"
      );
    });
    let lx = 22;
    const ly = height - 14;
    kinds.forEach((kind) => {
      const meta = KIND[kind];
      parts.push('<circle cx="' + lx + '" cy="' + (ly - 3) + '" r="3.6" fill="' + meta[1] + '"/>');
      parts.push('<text x="' + (lx + 9) + '" y="' + ly + '" fill="#8a847a" font-size="10" font-family="Arial,Helvetica,sans-serif">' + words(meta[0]) + "</text>");
      lx += 11 + 7.4 * meta[0].length + 16;
    });
    parts.push("</svg>");
    return parts.join("");
  }

  window.KGDraw = { label, edgesToMermaid, edgesToSvg, relText };
})();
