const MEAN = 639.2640973010601;
const SCALE = 30.649748669752107;
const COEF = -5.278270897833233;
const INTERCEPT = 27.44733719995966;

const SUGGESTIONS = [
  ["HV10 = 520 — brittle?", "This hardened steel axle has Mean HV10 = 520. Is it a brittle fracture risk, and which ISO hardness standard applies?"],
  ["Hot motor + axle risk", "Use motor profile 29. Copper windings at 141 °C, torque peaks at 261 Nm. How does that shaft load relate to brittle risk?"],
  ["Sample prep in the lab", "How do I prepare a metallographic sample in the lab according to the textbooks?"],
  ["Classify SEM image", "Classify my uploaded SEM image and describe the fracture mode."],
];

const ICONS = {
  predict_axle_fracture: "bar_chart",
  classify_sem_image: "microscope",
  search_iso_standards: "menu_book",
  assess_motor_session: "electric_bolt",
  query_knowledge_graph: "hub",
  detect_conflict: "gavel",
  estimate_hv10_from_sem: "straighten",
};

const $ = (id) => document.getElementById(id);
const messages = [];
let semFile = null;

(function greeting() {
  const h = new Date().getHours();
  let g = "Good night";
  let e = "🌙";
  if (h >= 5 && h < 12) { g = "Good morning"; e = "☀️"; }
  else if (h >= 12 && h < 17) { g = "Good afternoon"; e = "☀️"; }
  else if (h >= 17 && h < 21) { g = "Good evening"; e = "🌆"; }
  $("dyn-greeting").textContent = g + " " + e;
})();

const profile = $("profile");
profile.innerHTML = '<option value="">(none)</option>' + MOTOR.map((row) => `<option value="${row.profile_id}">${row.profile_id}</option>`).join("");
$("chips").innerHTML = SUGGESTIONS.map(([label, text]) => `<button type="button" data-q="${text.replaceAll('"', "&quot;")}">${label}</button>`).join("");

function selectedProfile() {
  const id = Number(profile.value);
  return MOTOR.find((row) => row.profile_id === id) || null;
}

function extractHv(text) {
  let m = text.match(/(?:hv10|hv)\s*[:=]\s*(\d{2,4}(?:\.\d+)?)/i);
  if (m) return Number(m[1]);
  m = text.match(/(\d{3,4}(?:\.\d+)?)\s*(?:hv10|hv)\b/i);
  if (m) return Number(m[1]);
  m = text.match(/hardness\s*[:=]\s*(\d{2,4}(?:\.\d+)?)/i);
  return m ? Number(m[1]) : null;
}

function extractProfile(text) {
  const m = text.match(/(?:profile|session|cycle)\s*(?:id|#)?\s*[:=]?\s*(\d{1,3})/i);
  return m ? Number(m[1]) : null;
}

function isConceptual(text) {
  const t = text.toLowerCase();
  return ["what is", "what's", "what are", "what does", "explain", "how does", "how do", "how will", "how can", "how to", "definition", "meaning", "textbook", "theory", "principle", "difference between", "sample prep", "prepare a", "why is", "why does"].some((p) => t.includes(p));
}

function wantsPrediction(text) {
  if (isConceptual(text)) return false;
  const t = text.toLowerCase();
  return ["brittle", "ductile", "fracture", "will it fail", "axle", "crack", "classify", "predict", "risk"].some((k) => t.includes(k));
}

function route(question, hasImage, profileId) {
  const agents = ["standards", "knowledge"];
  const hv = extractHv(question);
  const prof = profileId != null ? profileId : extractProfile(question);
  if (hv != null || wantsPrediction(question)) agents.push("fracture");
  if (hasImage) agents.push("vision");
  const q = question.toLowerCase();
  if (prof != null || q.includes("motor") || q.includes("winding")) agents.push("twin");
  if (agents.includes("fracture") || agents.includes("vision")) agents.push("critic");
  return { agents, hv, prof };
}

function hardnessOnly(hv) {
  let ductile = INTERCEPT + COEF * ((hv - MEAN) / SCALE);
  ductile = Math.max(0, Math.min(100, ductile));
  const brittle = 100 - ductile;
  const d = Math.round(ductile * 10) / 10;
  const b = Math.round(brittle * 10) / 10;
  return {
    ok: true,
    model: "hardness-only desk model",
    notebook_model: "not run — the notebook model needs bending force as an input",
    mean_hv10: hv,
    ductile_pct: d,
    brittle_pct: b,
    label: b >= d ? "Brittle-dominant" : "Ductile-dominant",
    coefficients: { mean: MEAN, scale: SCALE, coef: COEF, intercept: INTERCEPT },
    note: "Brittleness is 100 minus ductility. This is not the 90% notebook model.",
  };
}

function motorInterp(row) {
  const bits = [];
  if (row.winding_max_c >= 120) bits.push("Copper windings are very hot (>120 °C) — insulation and thermal stress risk.");
  else if (row.winding_max_c >= 90) bits.push("Winding temperature is elevated.");
  else bits.push("Winding temperature is moderate.");
  if (row.shaft_load_risk >= 80) bits.push("Peak torque is near the session maximum — high mechanical load on the shaft / axle carrier.");
  else if (row.shaft_load_risk >= 50) bits.push("Medium shaft torque load.");
  else bits.push("Shaft torque load is relatively low.");
  return bits.join(" ");
}

function words(text) {
  return String(text).toLowerCase().match(/[a-z0-9]{3,}/g) || [];
}

function searchStandards(query) {
  const passages = window.PASSAGES || [];
  if (!passages.length) return { ok: false, message: "Textbook passages are not loaded on this page." };
  const queryWords = new Set(words(query));
  const scored = passages.map((row, index) => {
    let score = 0;
    for (const word of words(row.source + " " + row.text)) if (queryWords.has(word)) score += 1;
    return { row, score, index };
  }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 4);
  return {
    ok: scored.length > 0,
    query,
    passages: scored.map((item) => ({
      source: item.row.source,
      page: item.row.page,
      score: item.score,
      text: String(item.row.text).slice(0, 700),
    })),
    message: scored.length ? undefined : "No matching textbook page was found in this desk.",
  };
}

function queryGraph(query) {
  const q = query.toLowerCase();
  const aliases = Object.entries(GRAPH.aliases).sort((a, b) => b[0].length - a[0].length);
  const entities = [];
  for (const [alias, node] of aliases) if (q.includes(alias) && !entities.includes(node)) entities.push(node);
  const nodes = new Set();
  for (const [src, , dst] of GRAPH.triples) { nodes.add(src); nodes.add(dst); }
  for (const node of nodes) {
    const token = node.replaceAll("_", " ").toLowerCase();
    if (q.includes(token) && !entities.includes(node)) entities.push(node);
  }
  if (!entities.length) entities.push("4Cr13_axle");
  if (["procedure", "ductile material", "heat treatment", "process", "make", "produce"].some((kw) => q.includes(kw))) {
    for (const hub of ["heat_treatment", "sample_prep"]) if (!entities.includes(hub)) entities.push(hub);
  }
  if (["sample prep", "metallograph", "grind", "polish", "etch"].some((kw) => q.includes(kw))) {
    if (!entities.includes("sample_prep")) entities.push("sample_prep");
  }
  const mentioned = new Set(entities);
  const workflow = new Set(["followed_by", "first_step"]);
  const optional = new Set(["carries", "has_part", "instance_of", "loads"]);
  const vision = new Set(["shows", "indicates"]);
  const semAsked = ["SEM_image", "dimples", "cleavages", "sample_prep"].some((node) => mentioned.has(node));
  const seen = new Set();
  const primary = [];
  const wf = [];
  const secondary = [];
  const extra = [];
  for (const entity of entities) {
    for (const [src, rel, dst, note] of GRAPH.triples) {
      if (src !== entity && dst !== entity && rel !== entity) continue;
      const key = `${src}|${rel}|${dst}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const edge = { from: src, relation: rel, to: dst, note };
      if (mentioned.has(src) && mentioned.has(dst)) primary.push(edge);
      else if (workflow.has(rel)) wf.push(edge);
      else if (optional.has(rel) || (vision.has(rel) && !semAsked)) extra.push(edge);
      else secondary.push(edge);
    }
  }
  return {
    ok: true,
    query,
    entities,
    edges: primary.concat(wf, secondary, extra).slice(0, 12),
    note: "Local semantic digital-twin graph (axle, motor, ISO). Not a live plant historian.",
  };
}

function labelNode(node) {
  return String(node).replaceAll("_", " ");
}

async function classifySem(file, onStatus) {
  if (!file) return { ok: false, message: "No SEM image is attached." };
  try {
    const record = await SEM.classifyFile(file, onStatus);
    return {
      ok: true,
      label: record.label,
      ductile_pct: record.ductile_pct,
      brittle_pct: record.brittle_pct,
      confidence_pct: record.confidence_pct,
      file: file.name,
      model: record.model,
      architecture: record.architecture,
      device: record.device,
      image_size: record.image_size,
      previewUrl: record.previewUrl,
      originalUrl: record.originalUrl,
      overlayUrl: record.overlayUrl,
    };
  } catch (error) {
    return { ok: false, message: "Could not process image: " + (error && error.message ? error.message : error) };
  }
}

function critic(question, axle, sem) {
  const notes = [];
  const q = question.toLowerCase();
  let conflict = false;
  if (/6508/.test(q) && /vickers|hv10|\bhv\b/.test(q)) {
    conflict = true;
    notes.push("ISO 6508 is Rockwell. This question uses it for a Vickers reading. HV10 is ISO 6507. ISO 6506 is Brinell. The critic does not accept ISO 6508 as the Vickers method.");
  }
  if (axle && axle.ok && sem && sem.ok) {
    const delta = Math.abs(axle.brittle_pct - sem.brittle_pct);
    if (delta < 20) notes.push("Axle model and SEM surface agree on the dominant fracture mode.");
    else {
      conflict = true;
      notes.push(`CONFLICT: axle model ${axle.brittle_pct}% brittle vs SEM ${sem.brittle_pct}% brittle (Δ=${delta.toFixed(1)} pp). Do not sign off — re-check heat treatment vs surface vs core.`);
    }
  }
  if (/wi-ht|wiht/.test(q)) {
    notes.push("WI-HT-4CR13 §5 limits (30% ductility, 600 HV10, under 5% low-ductility share) are demo limits, not an ISO clause.");
  }
  if (!notes.length) {
    return { conflict: false, message: "No conflict. ISO 6508 was not cited for this Vickers reading, and there is no axle-versus-microscope pair that disagrees." };
  }
  return { conflict, message: notes.join(" ") };
}

function compose(question, trace, axle, sem, motor, conflict) {
  const parts = [];
  parts.push("The specialists below already ran. Each number is from that specialist. Nothing here is a notebook score.");
  if (axle && axle.ok) {
    parts.push(`The fracture specialist used the hardness-only desk model on Mean HV10 ${axle.mean_hv10}. Ductile percent is ${axle.ductile_pct.toFixed(1)}. Brittle percent is ${axle.brittle_pct.toFixed(1)}. Brittleness is 100 minus ductility. The reading is ${axle.label.toLowerCase()}.`);
    parts.push("This is not the notebook model. The notebook model also needs bending force as an input, and that score is not reported. The desk line is ductile = 27.44733719995966 + (−5.278270897833233) × ((HV10 − 639.2640973010601) / 30.649748669752107), clipped to 0–100.");
    parts.push("HV10 is Vickers hardness at a 10 kgf load. The method is ISO 6507. ISO 6506 is Brinell. ISO 6508 is Rockwell.");
  } else if (trace.some((step) => step.name === "predict_axle_fracture")) {
    parts.push("The fracture specialist was planned, and no Mean HV10 was in the question, so the hardness-only model did not run. Give a Mean HV10, for example 520, to place the axle.");
  }
  if (sem && sem.ok) {
    parts.push(`The vision specialist ran U-Net + ResNet50 on ${sem.file}. The surface is ${sem.label}. Ductile pixels ${sem.ductile_pct.toFixed(1)}%. Brittle pixels ${sem.brittle_pct.toFixed(1)}%. Confidence ${sem.confidence_pct.toFixed(1)}%. Device ${sem.device}.`);
  } else if (trace.some((step) => step.name === "classify_sem_image")) {
    const miss = trace.find((step) => step.name === "classify_sem_image");
    parts.push(`The vision specialist did not return a percentage. ${miss.result.message || ""}`.trim());
  }
  if (motor && motor.ok && motor.profile_id != null) {
    parts.push(`The twin specialist read plant motor profile ${motor.profile_id}. Windings peak at ${motor.winding_max_c.toFixed(2)} °C and shaft torque at ${motor.torque_max_nm.toFixed(2)} Nm. ${motor.interpretation} The shaft load is what the hardened axle sees. These are this plant's session measurements.`);
  }
  const standards = trace.find((step) => step.name === "search_iso_standards");
  if (standards && standards.result.ok && standards.result.passages.length) {
    const cites = standards.result.passages.slice(0, 2).map((p) => `${p.source}, page ${p.page}`).join("; ");
    parts.push(`The standards specialist searched the textbook pages on this desk. The closest pages are ${cites}. The excerpt stays inside those pages. No ISO clause number is added beyond the method names already stated.`);
  }
  if (/sample|prep|metallograph|grind|polish|etch/.test(question.toLowerCase())) {
    parts.push("The knowledge graph states the lab path: section a block, mount it, grind 240 to 1200 grit, polish with diamond to 0.25 µm, then etch in 2% nital. Grain size is read to ISO 643.");
  }
  if (conflict && conflict.message) parts.push(`The critic says: ${conflict.message}`);
  else if (trace.some((step) => step.agent === "critic")) parts.push("The critic ran. It found no ISO 6508-for-Vickers claim and no axle-versus-microscope conflict to flag.");
  return parts.map((p) => `<p>${p}</p>`).join("");
}

function esc(text) {
  return String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

async function run(question) {
  const chosen = selectedProfile();
  const plan = route(question, Boolean(semFile), chosen ? chosen.profile_id : null);
  const trace = [];
  let axle = null;
  let sem = null;
  let motor = null;
  messages.push({ role: "user", content: question });
  const pending = { role: "assistant", pending: true, content: "<p>Searching textbooks…</p>", trace: [] };
  messages.push(pending);
  render();

  const stdQuery = plan.hv != null ? `${question} Vickers hardness HV10 ISO 6507` : question;
  trace.push({ agent: "standards", name: "search_iso_standards", result: searchStandards(stdQuery) });
  const graph = queryGraph(question);
  trace.push({ agent: "knowledge", name: "query_knowledge_graph", result: { ok: true, entities: graph.entities, edges: graph.edges, note: graph.note } });

  if (plan.agents.includes("fracture") && plan.hv != null) {
    axle = hardnessOnly(plan.hv);
    trace.push({ agent: "fracture", name: "predict_axle_fracture", result: axle });
  }
  if (plan.agents.includes("vision")) {
    sem = await classifySem(semFile, (message) => {
      pending.content = `<p>${esc(message)}</p>`;
      render();
    });
    const traced = { ...sem };
    delete traced.previewUrl;
    delete traced.originalUrl;
    delete traced.overlayUrl;
    trace.push({ agent: "vision", name: "classify_sem_image", result: traced });
  }
  if (plan.agents.includes("twin")) {
    const row = MOTOR.find((item) => item.profile_id === plan.prof) || null;
    motor = row ? { ok: true, source: "plant motor session", ...row, interpretation: motorInterp(row) } : { ok: false, message: plan.prof == null ? "No profile id was given." : `Unknown profile_id ${plan.prof}.` };
    trace.push({ agent: "twin", name: "assess_motor_session", result: motor });
  }
  const conflict = plan.agents.includes("critic") ? critic(question, axle, sem && sem.ok ? sem : null) : null;
  if (plan.agents.includes("critic") && conflict) trace.push({ agent: "critic", name: "detect_conflict", result: conflict });

  const answer = compose(question, trace, axle, sem, motor, conflict);
  messages.pop();
  messages.push({
    role: "assistant",
    content: answer,
    trace,
    conflict,
    edges: graph.edges,
    axle,
    sem: sem && sem.ok ? sem : null,
    motor: motor && motor.ok && motor.profile_id != null ? motor : null,
  });
  render();
}

function num(value) {
  return Number(value).toFixed(2);
}

function fractureCard(axle) {
  if (!axle || !axle.ok) return "";
  return `<div class="fracture-card"><h3>Axle fracture · hardness-only desk model</h3>` +
    `<p>Mean HV10 ${esc(axle.mean_hv10)}. Ductile ${axle.ductile_pct.toFixed(1)}%. Brittle ${axle.brittle_pct.toFixed(1)}%. ${esc(axle.label)}. Brittleness is 100 minus ductility. The notebook model needs bending force and is not this score.</p>` +
    `<div class="bar"><div>Ductile ${axle.ductile_pct.toFixed(1)}%</div><div class="track"><span style="width:${axle.ductile_pct}%"></span></div></div>` +
    `<div class="bar"><div>Brittle ${axle.brittle_pct.toFixed(1)}%</div><div class="track"><span style="width:${axle.brittle_pct}%"></span></div></div></div>`;
}

function motorCard(motor) {
  if (!motor || motor.profile_id == null) return "";
  return `<div class="twin-card"><h3>Digital twin · motor session ${esc(motor.profile_id)}</h3>` +
    `<p>${esc(motor.interpretation)}</p>` +
    `<div class="metrics">` +
    `<div><b>Winding mean / max</b>${num(motor.winding_mean_c)} / ${num(motor.winding_max_c)} °C</div>` +
    `<div><b>Torque mean / max</b>${num(motor.torque_mean_nm)} / ${num(motor.torque_max_nm)} Nm</div>` +
    `<div><b>Thermal risk</b>${num(motor.thermal_risk)}</div>` +
    `<div><b>Shaft load risk</b>${num(motor.shaft_load_risk)}</div>` +
    `<div><b>Coolant</b>${num(motor.coolant_mean_c)} °C</div>` +
    `<div><b>Ambient</b>${num(motor.ambient_mean_c)} °C</div>` +
    `</div></div>`;
}

function visionCard(sem) {
  if (!sem || !sem.ok || !sem.overlayUrl) return "";
  const ductile = sem.label.indexOf("Ductile") === 0;
  return `<div class="vision-cols">` +
    `<div><h3>Original</h3><img alt="${esc(sem.file)}" src="${sem.originalUrl}"><p class="caption">${esc(sem.file)}</p></div>` +
    `<div><h3>Segmentation</h3><img alt="U-Net segmentation overlay" src="${sem.overlayUrl}"><p class="caption">Ductile · Brittle</p></div>` +
    `<div><h3>MICROSCOPE</h3><div class="${ductile ? "result-ductile" : "result-brittle"}">` +
    `<h3>${ductile ? "Ductile (Dimples)" : "Brittle (Cleavages)"}</h3>` +
    `<p><b>Confidence:</b> ${Number(sem.confidence_pct).toFixed(1)}%</p></div>` +
    `<div class="bar"><div>Ductile ${Number(sem.ductile_pct).toFixed(1)}%</div><div class="track"><span style="width:${sem.ductile_pct}%"></span></div></div>` +
    `<div class="bar"><div>Brittle ${Number(sem.brittle_pct).toFixed(1)}%</div><div class="track"><span style="width:${sem.brittle_pct}%"></span></div></div>` +
    `</div></div>`;
}

function render() {
  $("hero").hidden = messages.length > 0;
  const html = [];
  for (const msg of messages) {
    if (msg.role === "user") {
      html.push(`<div class="msg"><div class="avatar"><span class="material-symbols-outlined">person</span></div><div class="bubble">${esc(msg.content)}</div></div>`);
      continue;
    }
    if (msg.pending) {
      html.push(`<div class="msg"><div class="avatar">⚗️</div><div class="bubble"><div class="answer-card">${msg.content}</div></div></div>`);
      continue;
    }
    const n = msg.trace.length;
    const steps = msg.trace.map((step) => {
      const icon = ICONS[step.name] || "build";
      const slim = { ...step.result };
      delete slim.edges;
      const who = step.name === "classify_sem_image" ? "MICROSCOPE vision" : step.agent;
      const iconHtml = step.name === "classify_sem_image"
        ? `<span class="tool-emoji" aria-hidden="true">🔬</span>`
        : `<span class="material-symbols-outlined">${icon}</span>`;
      return `<details class="step"><summary>${iconHtml} ${esc(who)} · ${esc(step.name)}</summary><pre class="json">${esc(JSON.stringify(slim, null, 2))}</pre></details>`;
    }).join("");
    const draw = window.KGDraw;
    const edges = msg.edges || [];
    const mermaid = draw ? draw.edgesToMermaid(edges) : "";
    const svg = draw ? draw.edgesToSvg(edges) : "";
    const graph = edges.length
      ? `<div class="kg"><p class="cap"><span class="material-symbols-outlined">hub</span> Knowledge graph</p><pre class="mermaid kg-chart">${mermaid.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</pre><p class="cap"><span class="material-symbols-outlined">device_hub</span> Digital twin map</p>${svg}</div>`
      : "";
    const conflict = msg.conflict && msg.conflict.conflict ? `<div class="conflict-box">⚠️ CONFLICT — ${esc(msg.conflict.message)}</div>` : "";
    html.push(
      `<div class="msg"><div class="avatar">⚗️</div><div class="bubble">` +
      `<details class="status"><summary><span class="material-symbols-outlined">check</span> Done · ${n} tool call${n === 1 ? "" : "s"}</summary>${steps}</details>` +
      graph +
      fractureCard(msg.axle) +
      motorCard(msg.motor) +
      visionCard(msg.sem) +
      conflict +
      `<div class="answer-card">${msg.content}</div>` +
      `</div></div>`
    );
  }
  $("out").innerHTML = html.join("");
  if (window.mermaid) {
    const nodes = document.querySelectorAll("#out .mermaid");
    if (nodes.length) {
      mermaid.initialize({ startOnLoad: false, securityLevel: "loose", theme: "base" });
      mermaid.run({ nodes }).catch(() => {});
    }
  }
  const hist = messages.map((msg) => {
    const role = msg.role === "user" ? '<span class="hist-role-u">You</span>' : '<span class="hist-role-a">Agent</span>';
    const preview = esc(String(msg.role === "user" ? msg.content : "Answer").slice(0, 110));
    const badges = (msg.trace || []).map((step) => `<span class="tool-badge">${esc(step.name.replaceAll("_", " "))}</span>`).join("");
    return `<div class="hist-item">${role} ${preview}${badges ? "<br>" + badges : ""}</div>`;
  }).join("");
  $("history").innerHTML = hist || '<p class="caption">No messages yet.</p>';
  $("nchats").textContent = String(Math.floor(messages.length / 2));
  $("clear").hidden = messages.length === 0;
  $("recent").open = messages.length > 0;
  const card = document.querySelector("#out .answer-card:last-of-type");
  if (card) card.scrollIntoView({ block: "center" });
}

$("chips").addEventListener("click", (event) => {
  const q = event.target.dataset.q;
  if (!q) return;
  event.target.setAttribute("aria-pressed", "true");
  run(q);
});

$("ask").addEventListener("submit", (event) => {
  event.preventDefault();
  const question = $("question").value.trim();
  if (!question && !semFile) return;
  const prompt = question || `[Attached SEM: ${semFile.name}] Classify this SEM image and describe the fracture mode.`;
  $("question").value = "";
  $("send").disabled = true;
  run(prompt);
});

$("question").addEventListener("input", () => {
  $("send").disabled = !$("question").value.trim() && !semFile;
});

async function attach(file) {
  semFile = file || null;
  const img = $("sempreview");
  const ready = $("semready");
  if (!file) {
    img.hidden = true;
    img.removeAttribute("src");
    ready.hidden = true;
    ready.textContent = "Ready to classify";
    return;
  }
  ready.hidden = false;
  ready.textContent = "Reading image…";
  try {
    img.src = await SEM.previewFile(file);
    img.alt = file.name;
    img.hidden = false;
    ready.textContent = "Ready to classify";
  } catch (error) {
    img.hidden = true;
    ready.textContent = "Could not read this image";
  }
  $("send").disabled = !$("question").value.trim() && !semFile;
}

$("browse").addEventListener("click", () => $("semfile").click());
$("attach").addEventListener("click", () => $("semfile").click());
$("semfile").addEventListener("change", (event) => attach(event.target.files && event.target.files[0]));

$("clear").addEventListener("click", () => {
  messages.splice(0, messages.length);
  semFile = null;
  attach(null);
  render();
});

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const mic = $("mic");
if (!SpeechRecognition) {
  mic.disabled = true;
  mic.title = "Voice not supported in this browser";
} else {
  const recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.continuous = false;
  recognition.interimResults = true;
  let listening = false;
  mic.addEventListener("click", () => {
    if (listening) { recognition.stop(); return; }
    listening = true;
    mic.classList.add("active");
    recognition.start();
  });
  recognition.onresult = (event) => {
    let text = "";
    for (let i = 0; i < event.results.length; i += 1) text += event.results[i][0].transcript;
    $("question").value = text.trim();
    $("send").disabled = !text.trim();
  };
  recognition.onend = () => { listening = false; mic.classList.remove("active"); };
  recognition.onerror = () => { listening = false; mic.classList.remove("active"); };
}
