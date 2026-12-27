// y789v5 builder — tabbed lessons, English-only, locked-tab quiz flow
// Run from y789v5/: node _build_v5.mjs
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { y7 } from "../y789v4/_ict_src/y7.mjs";
import { y8 } from "../y789v4/_ict_src/y8.mjs";
import { y9 } from "../y789v4/_ict_src/y9.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const YEARS = [y7, y8, y9];

// ── helpers ──────────────────────────────────────────────────────────────────

function esc(s) { return String(s).replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

// strip v4 HTML helpers output back to plain content where possible (passthrough)
function safeHtml(raw) {
  if (typeof raw !== "string") return "";
  // remove bilingual zh blocks (keep only en content in .bi divs)
  return raw.replace(/<div class="bi">[\s\S]*?<p class="en"><span class="lang-tag en">EN<\/span>([\s\S]*?)<\/p>[\s\S]*?<\/div>/g,
    (_, en) => `<p>${en}</p>`);
}

// ── Y9 pre-rendered quiz parser ───────────────────────────────────────────────
// Y9 quizzes are pre-rendered v4 HTML strings with radio buttons.
// This converts them into v5 qblock objects so renderMcBlock/renderTfBlock can use them.

function parseY9QuizHtml(html) {
  if (!html || typeof html !== "string") return null;

  if (html.includes("mc-exercise")) {
    // Extract question (strip Chinese after " · ")
    const qMatch = html.match(/class="check-title">([^<]+)/);
    const rawQ = qMatch ? qMatch[1].trim() : "";
    const question = rawQ.split(" · ")[0].trim();

    // Extract options (mc-text spans)
    const options = [];
    const optRe = /class="mc-text">([^<]+)</g;
    let m;
    while ((m = optRe.exec(html)) !== null) {
      options.push(m[1].trim());
    }

    // Extract correct index from onclick="checkMCAnswer('...', N)"
    const correctMatch = html.match(/checkMCAnswer\([^,]+,\s*(\d+)\)/);
    const correct = correctMatch ? parseInt(correctMatch[1], 10) : 1;

    // Extract explain from quiz-explain paragraph
    const explainMatch = html.match(/class="quiz-explain"><strong>Why:<\/strong>\s*([\s\S]*?)<\/p>/);
    const explain = explainMatch ? explainMatch[1].replace(/<[^>]+>/g, "").trim() : "";

    return { type: "mc", question, options, correct, explain };

  } else if (html.includes("tf-exercise")) {
    // Extract statement (strip Chinese after " · ")
    const stMatch = html.match(/class="tf-statement">([^<]+)/);
    const rawS = stMatch ? stMatch[1].trim() : "";
    const statement = rawS.split(" · ")[0].trim();

    // Extract correct from onclick="checkTFAnswer('...', true/false)"
    const tfMatch = html.match(/checkTFAnswer\([^,]+,\s*(true|false)\)/);
    const answer = tfMatch ? tfMatch[1] === "true" : true;

    const explainMatch = html.match(/class="quiz-explain"><strong>Why:<\/strong>\s*([\s\S]*?)<\/p>/);
    const explain = explainMatch ? explainMatch[1].replace(/<[^>]+>/g, "").trim() : "";

    return { type: "tf", statement, answer, explain };
  }
  return null;
}

// ── Quiz renderers ────────────────────────────────────────────────────────────

const LETTERS = ["a","b","c","d","e","f"];

function renderMcBlock(mc, qNum, panelIndex, blockIndex) {
  if (!mc || !mc.options) return "";
  const name = mc.name || `panel${panelIndex}-q${blockIndex}`;
  const correctLetter = LETTERS[(mc.correct - 1)] || "a";
  const opts = mc.options.map((opt, i) => {
    const letter = LETTERS[i];
    return `<button class="opt-btn" data-opt="${letter}" type="button">${opt}</button>`;
  }).join("\n");
  return `<div class="qblock" data-correct="${correctLetter}" id="${name}">
  <p class="qblock-question"><span class="qnum">Q${qNum}.</span> ${mc.question}</p>
  <div class="options">${opts}</div>
  <div class="qblock-feedback" data-ok="✓ Correct! ${esc(mc.explain||"")}" data-err="Not quite — try another option."></div>
</div>`;
}

function renderTfBlock(tf, qNum, panelIndex, blockIndex) {
  if (!tf) return "";
  const name = tf.name || `panel${panelIndex}-tf${blockIndex}`;
  const correctLetter = tf.answer === true ? "a" : "b";
  return `<div class="qblock" data-correct="${correctLetter}" id="${name}">
  <p class="qblock-question"><span class="qnum">Q${qNum}.</span> True or False? — ${tf.statement}</p>
  <div class="options">
    <button class="opt-btn" data-opt="a" type="button">True</button>
    <button class="opt-btn" data-opt="b" type="button">False</button>
  </div>
  <div class="qblock-feedback" data-ok="✓ Correct! ${esc(tf.explain||"")}" data-err="Not quite — try the other option."></div>
</div>`;
}

// ── Build one lesson HTML ─────────────────────────────────────────────────────

function buildLesson(lesson, year, lessonIdx, totalLessons, prevSlug, nextSlug) {

  // Rename "capstone" in titles
  function decap(s) {
    if (!s) return s;
    return s
      .replace(/\bcapstone\b/gi, "project")
      .replace(/\bCapstone\b/g, "Project");
  }

  const title  = decap(lesson.title  || "");
  const sub    = decap(lesson.sub    || "");
  const yearLabel = year.yearLabel || "";
  const role      = year.role || "";

  // ── Tabs definition ────────────────────────────────────────────────────────
  // Tab 0: Overview (big idea + objectives) + 1 check Q
  // Tab 1..N-2: Content sections (1 per section) + 1-2 check Qs each
  // Tab N-1: Activity  + quiz (mc + tf from lesson.quizzes)
  // Final tab (N): Lesson quiz — mc + tf — this was the old "Quick Check"

  // We'll produce these panels:
  // Panel 0: "Overview"
  // Panel 1..s: one per section
  // Panel s+1: "Activity"
  // Panel s+2: "Check" (the full mc+tf quiz)

  const panels = [];

  // ── Panel 0: Overview ─────────────────────────────────────────────────────
  const objHtml = (lesson.objectives||[]).map(o => `<li>${o.en}</li>`).join("");
  const bigIdea = lesson.ictFocus?.bigIdea || "";
  const tool    = lesson.ictFocus?.tool || "";
  const toolUrl = lesson.ictFocus?.toolUrl || "";
  const strand  = decap(lesson.ictFocus?.strand || "");

  // Overview check: use the full first sentence of bigIdea as the correct answer option.
  const bigIdeaFirstSentence = bigIdea.split(/(?<=[.!?])\s+/)[0].trim() || bigIdea.trim();
  const overviewQ = `<div class="qblock" data-correct="a" id="ov-${lesson.slug}">
  <p class="qblock-question"><span class="qnum">Q1.</span> Which statement best describes the main focus of this lesson?</p>
  <div class="options">
    <button class="opt-btn" data-opt="a" type="button">${esc(bigIdeaFirstSentence)}</button>
    <button class="opt-btn" data-opt="b" type="button">Training a new neural network model from scratch using thousands of labelled images.</button>
    <button class="opt-btn" data-opt="c" type="button">Installing a desktop application and running it offline without a browser.</button>
  </div>
  <div class="qblock-feedback" data-ok="✓ Correct — that is exactly what this lesson is about." data-err="Not quite — re-read the Big Idea above, then try again."></div>
</div>`;

  const toolPill = tool ? `<span class="tool-pill">🛠 ${esc(tool)}</span>` : "";
  const urlNote  = (toolUrl && toolUrl !== "Built-in" && toolUrl !== "Combined") ?
    `<p><a href="${toolUrl}" target="_blank" rel="noopener">CDN / Tool link ↗</a></p>` : "";

  panels.push({
    id: "tab-overview",
    icon: "🎯",
    label: "Overview",
    html: `<h2>${esc(title)}</h2>
<p class="lesson-sub">${esc(sub)}</p>
${toolPill}
${urlNote}
<h3>Big Idea</h3>
<p>${esc(bigIdea)}</p>
${strand ? `<p><strong>EDB Strand:</strong> ${esc(strand)}</p>` : ""}
<h3>What you will be able to do</h3>
<ul class="objectives-list">
${objHtml}
</ul>
<div class="quiz-section">
<p class="quiz-section-title">Check your understanding before we start</p>
${overviewQ}
</div>`
  });

  // ── Resolve quiz data (handles both Y7/Y8 objects and Y9 pre-rendered strings) ──
  function resolveQuiz(raw) {
    if (!raw) return null;
    if (typeof raw === "object") return raw;          // Y7/Y8: already a plain object
    if (typeof raw === "string") return parseY9QuizHtml(raw); // Y9: parse HTML → object
    return null;
  }
  const mcQ = resolveQuiz(lesson.quizzes?.mc);  // may be null
  const tfQ = resolveQuiz(lesson.quizzes?.tf);  // may be null

  // Fallback read-confirmation block (used when no mc/tf available for a section check)
  function fallbackConfirm(id) {
    return `<div class="qblock" data-correct="a" id="${id}">
  <p class="qblock-question"><span class="qnum">Q1.</span> I have read and understood this section.</p>
  <div class="options">
    <button class="opt-btn" data-opt="a" type="button">Yes — I am ready to continue.</button>
    <button class="opt-btn" data-opt="b" type="button">Not yet — I need to re-read.</button>
  </div>
  <div class="qblock-feedback" data-ok="✓ Great — carry on!" data-err="Take your time — go back and read the section."></div>
</div>`;
  }

  // ── Panels 1..s: Content sections ─────────────────────────────────────────
  (lesson.sections || []).forEach((sec, si) => {
    const secHtml = safeHtml(sec.html || "");
    let secQ = "";

    if (si === 0 && mcQ && mcQ.type !== "tf") {
      // First section: use the MC question as a check
      secQ = renderMcBlock(mcQ, 1, si+1, 0);
    } else if (tfQ) {
      // Later sections: use the TF question
      secQ = renderTfBlock(tfQ, 1, si+1, 0);
    } else if (mcQ) {
      secQ = renderMcBlock(mcQ, 1, si+1, 0);
    } else {
      secQ = fallbackConfirm(`sec-${lesson.slug}-${si}`);
    }

    panels.push({
      id: `tab-sec-${si}`,
      icon: "📖",
      label: sec.title ? sec.title.substring(0,22) : `Part ${si+1}`,
      html: `<h2>${esc(sec.title || "")}</h2>
${secHtml}
<div class="quiz-section">
<p class="quiz-section-title">Quick check</p>
${secQ}
</div>`
    });
  });

  // ── Panel: Activity ────────────────────────────────────────────────────────
  const act = lesson.activity || {};
  const actTitle = decap(act.title || "Activity");
  const actHtml  = safeHtml(act.html || "");
  const actTool  = act.tool || "";

  let actQ = "", actQ2 = "";
  if (mcQ && mcQ.type !== "tf") {
    actQ = renderMcBlock(mcQ, 1, panels.length, 0);
    if (tfQ) actQ2 = renderTfBlock(tfQ, 2, panels.length, 1);
  } else if (tfQ) {
    actQ = renderTfBlock(tfQ, 1, panels.length, 0);
  } else {
    actQ = fallbackConfirm(`act-${lesson.slug}`);
  }

  panels.push({
    id: "tab-activity",
    icon: "⚡",
    label: "Activity",
    html: `<h2>${esc(actTitle)}</h2>
${actTool ? `<span class="tool-pill">🛠 ${esc(actTool)}</span>` : ""}
${actHtml}
<div class="quiz-section">
<p class="quiz-section-title">Before moving on — check what you learned</p>
${actQ}
${actQ2}
</div>`
  });

  // ── Panel: Lesson Quiz ─────────────────────────────────────────────────────
  let finalQ1 = "", finalQ2 = "";
  if (mcQ && mcQ.type !== "tf") {
    finalQ1 = renderMcBlock(mcQ, 1, panels.length, 0);
  }
  if (tfQ) {
    finalQ2 = renderTfBlock(tfQ, 2, panels.length, 1);
  } else if (!finalQ1 && mcQ) {
    finalQ1 = renderMcBlock(mcQ, 1, panels.length, 0);
  }

  panels.push({
    id: "tab-quiz",
    icon: "✅",
    label: "Quiz",
    isLast: true,
    html: `<h2>Lesson Quiz</h2>
<p>Answer both questions correctly to complete this lesson.</p>
<div class="quiz-section">
${finalQ1}
${finalQ2}
</div>`
  });

  // ── Assemble HTML ──────────────────────────────────────────────────────────
  const tabBtns = panels.map((p, i) => {
    const disAttr = i === 0 ? "" : " disabled";
    return `<button class="tab-btn" id="btn-${p.id}"${disAttr} data-panel="${i}">
  <span class="tab-icon">${p.icon}</span>
  <span class="tab-label">${esc(p.label)}</span>
  <span class="tab-check">✓</span>
</button>`;
  }).join("\n");

  const tabPanels = panels.map((p, i) => {
    const isLast = i === panels.length - 1;
    const nextLabel = isLast ? "🎉 Complete" : "Next →";
    const doneClass = isLast ? " done-btn" : "";
    const nextWrap = `<div class="next-wrap"><button class="btn-next${doneClass}" disabled>${nextLabel}</button></div>`;
    return `<div class="tab-panel${i===0?" active":""}" id="${p.id}">
${p.html}
${nextWrap}
</div>`;
  }).join("\n\n");

  const prevLink = prevSlug ? `<a class="prev" href="${prevSlug}.html">Previous</a>` : "";
  const nextLink = nextSlug ? `<a class="next" href="${nextSlug}.html">Next Lesson</a>` : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — ${esc(yearLabel)}</title>
<link rel="stylesheet" href="../../assets/v5.css">
</head>
<body>

<header id="lesson-header">
  <span class="year-badge">${esc(yearLabel)} · ${esc(role)}</span>
  <span class="lesson-title">${esc(title)}</span>
  <span class="lesson-num">Lesson ${lessonIdx+1} / ${totalLessons}</span>
  <a id="home-link" href="../../index.html">⌂ Home</a>
</header>

<nav id="tab-bar" aria-label="Lesson sections">
${tabBtns}
</nav>

<main id="content-area" role="main">
${tabPanels}

<div class="tab-panel" id="tab-nav-hidden" style="display:none">
  <nav class="lesson-nav">
    ${prevLink}
    ${nextLink}
  </nav>
</div>
</main>

<script src="../../assets/v5.js"></script>
<script>
// attach lesson nav after last panel completes
document.querySelectorAll('.btn-next.done-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const nav = document.querySelector('.lesson-nav');
    if (nav) {
      nav.closest('div').style.display = '';
      nav.scrollIntoView({ behavior: 'smooth' });
    }
  }, { once: true });
});
</script>
</body>
</html>`;
}

// ── Index page ────────────────────────────────────────────────────────────────

function buildYearIndex(year) {
  const rows = year.lessons.map((l, i) => {
    const title = (l.title||"").replace(/capstone/gi,"project");
    return `<a class="lesson-card" href="${l.slug}.html">
  <span class="card-num">L${i+1}</span>
  <span class="card-title">${esc(title)}</span>
  <span class="card-tool">${esc(l.ictFocus?.tool||"")}</span>
</a>`;
  }).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(year.yearLabel)} — Aerospace ICT/AI</title>
<link rel="stylesheet" href="../assets/v5.css">
</head>
<body style="overflow:auto;height:auto">
<div class="year-index">
  <a class="back" href="../index.html">← All Years</a>
  <h1>${esc(year.yearLabel)} — ${esc(year.unitLabel)}</h1>
  <p class="role">Role: ${esc(year.role)}</p>
  <div class="lesson-grid">
${rows}
  </div>
</div>
</body>
</html>`;
}

function buildRootIndex() {
  const cards = YEARS.map(y => `<a class="year-card" href="${y.year}/index.html">
  <span class="yr-label">${esc(y.yearLabel)}</span>
  <span class="yr-unit">${esc(y.unitLabel)}</span>
  <span class="yr-role">${esc(y.role)}</span>
  <span class="yr-count">${y.lessons.length} lessons</span>
</a>`).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Aerospace ICT / AI — Y7–Y9</title>
<link rel="stylesheet" href="assets/v5.css">
</head>
<body style="overflow:auto;height:auto">
<div class="root-wrap">
  <h1>🚀 Aerospace ICT / AI</h1>
  <p class="sub">Year 7–9 · 36 Lessons · Browser-based, no install</p>
  <div class="year-grid">
${cards}
  </div>
</div>
</body>
</html>`;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  let lessonCount = 0;

  for (const year of YEARS) {
    const yearDir = path.join(ROOT, year.year);
    await mkdir(yearDir, { recursive: true });

    // year index
    await writeFile(path.join(yearDir, "index.html"), buildYearIndex(year), "utf8");

    const lessons = year.lessons;
    for (let i = 0; i < lessons.length; i++) {
      const lesson = lessons[i];
      const prev = i > 0 ? lessons[i-1].slug : null;
      const next = i < lessons.length-1 ? lessons[i+1].slug : null;
      const html = buildLesson(lesson, year, i, lessons.length, prev, next);
      await writeFile(path.join(yearDir, `${lesson.slug}.html`), html, "utf8");
      lessonCount++;
    }
  }

  // root index
  await writeFile(path.join(ROOT, "index.html"), buildRootIndex(), "utf8");

  console.log(`✅ v5 built: ${lessonCount} lesson pages + 3 year indexes + root index`);
}

main().catch(err => { console.error(err); process.exit(1); });
