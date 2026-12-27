/* y789v5 — Tab navigation + quiz logic */

(function () {
  "use strict";

  // ── TAB STATE ─────────────────────────────────────────────
  const tabs = Array.from(document.querySelectorAll(".tab-btn"));
  const panels = Array.from(document.querySelectorAll(".tab-panel"));

  // A tab is "unlocked" when the previous tab is "done"
  // Tab 0 (intro) is always unlocked.
  const done = new Array(tabs.length).fill(false);

  function isUnlocked(i) {
    if (i === 0) return true;
    return done[i - 1];
  }

  function activateTab(i) {
    if (!isUnlocked(i)) return;
    tabs.forEach((t, j) => {
      t.classList.toggle("active", j === i);
      t.disabled = !isUnlocked(j);
    });
    panels.forEach((p, j) => p.classList.toggle("active", j === i));
    // scroll content to top on tab change
    document.getElementById("content-area").scrollTop = 0;
  }

  function markDone(i) {
    done[i] = true;
    tabs[i].classList.add("done");
    // unlock next tab
    if (i + 1 < tabs.length) {
      tabs[i + 1].disabled = false;
    }
  }

  tabs.forEach((btn, i) => {
    btn.addEventListener("click", () => activateTab(i));
  });

  // start on tab 0
  activateTab(0);

  // ── QUIZ LOGIC ────────────────────────────────────────────
  // Each .qblock has data-correct="A|B|C…" (letter index a/b/c/d)
  // .opt-btn has data-opt="a"/"b"/"c"/"d"
  // All qblocks inside a .tab-panel must be answered correctly before
  // the "Next →" button is shown.

  document.querySelectorAll(".qblock").forEach((block) => {
    const opts = block.querySelectorAll(".opt-btn");
    const feedback = block.querySelector(".qblock-feedback");
    const correct = block.dataset.correct; // e.g. "b"

    opts.forEach((btn) => {
      btn.addEventListener("click", () => {
        // ignore if already answered
        if (block.dataset.answered) return;
        const chosen = btn.dataset.opt;
        if (chosen === correct) {
          btn.classList.add("correct");
          opts.forEach((o) => { o.disabled = true; });
          block.dataset.answered = "1";
          if (feedback) {
            feedback.className = "qblock-feedback show ok";
            feedback.textContent = feedback.dataset.ok || "✓ Correct!";
          }
          checkPanelComplete(block.closest(".tab-panel"));
        } else {
          btn.classList.add("wrong");
          if (feedback) {
            feedback.className = "qblock-feedback show err";
            feedback.textContent = feedback.dataset.err || "Not quite — try another option.";
          }
          setTimeout(() => {
            btn.classList.remove("wrong");
            if (feedback) feedback.className = "qblock-feedback";
          }, 900);
        }
      });
    });
  });

  function checkPanelComplete(panel) {
    if (!panel) return;
    const blocks = panel.querySelectorAll(".qblock");
    const allDone = Array.from(blocks).every((b) => b.dataset.answered);
    if (allDone) {
      const nextBtn = panel.querySelector(".btn-next");
      if (nextBtn) nextBtn.disabled = false;
    }
  }

  // wire up Next buttons
  document.querySelectorAll(".btn-next").forEach((btn) => {
    btn.addEventListener("click", () => {
      const panel = btn.closest(".tab-panel");
      const idx = panels.indexOf(panel);
      markDone(idx);
      if (idx + 1 < tabs.length) {
        activateTab(idx + 1);
      } else {
        // last panel — replace button with completion message
        btn.textContent = "🎉 Lesson complete!";
        btn.classList.add("done-btn");
        btn.disabled = true;
      }
    });
  });

  // If a panel has no qblocks, enable its Next button immediately
  panels.forEach((panel) => {
    const blocks = panel.querySelectorAll(".qblock");
    if (blocks.length === 0) {
      const nextBtn = panel.querySelector(".btn-next");
      if (nextBtn) nextBtn.disabled = false;
    }
  });

})();
