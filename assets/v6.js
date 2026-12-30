(function () {
  "use strict";

  document.querySelectorAll(".btn-copy").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const code = btn.parentElement.querySelector("code");
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code.textContent);
        btn.textContent = "Copied";
        setTimeout(() => { btn.textContent = "Copy"; }, 1200);
      } catch (e) {
        const range = document.createRange();
        range.selectNodeContents(code);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        btn.textContent = "Press Ctrl+C";
      }
    });
  });

  function bindCloze(root) {
    const cloze = root.querySelector(".cloze");
    if (!cloze || cloze.dataset.bound) return;
    cloze.dataset.bound = "1";
    const chips = Array.from(cloze.querySelectorAll(".chip"));
    const blanks = Array.from(cloze.querySelectorAll(".blank"));
    const status = cloze.querySelector(".cloze-status");
    let selected = null;

    chips.forEach((chip) => {
      chip.addEventListener("click", () => {
        if (chip.classList.contains("used")) return;
        chips.forEach((c) => c.classList.remove("picked"));
        chip.classList.add("picked");
        selected = chip;
      });
    });

    blanks.forEach((blank) => {
      blank.addEventListener("click", () => {
        if (blank.dataset.filled) {
          const word = blank.dataset.filled;
          const chip = chips.find((c) => c.dataset.word === word && c.classList.contains("used"));
          if (chip) chip.classList.remove("used");
          blank.textContent = "";
          blank.dataset.filled = "";
          blank.classList.remove("filled", "ok", "bad");
          if (status) status.textContent = "";
          checkCloze();
          sync();
          return;
        }
        if (!selected) return;
        blank.textContent = selected.textContent;
        blank.dataset.filled = selected.dataset.word;
        blank.classList.add("filled");
        selected.classList.add("used");
        selected.classList.remove("picked");
        selected = null;
        checkCloze();
        sync();
      });
    });

    function checkCloze() {
      const filled = blanks.every((blank) => blank.dataset.filled);
      if (!filled) {
        blanks.forEach((blank) => blank.classList.remove("ok", "bad"));
        if (status) status.textContent = "";
        cloze.dataset.done = "";
        return;
      }
      let allOk = true;
      blanks.forEach((blank) => {
        const ok = blank.dataset.filled === blank.dataset.answer;
        blank.classList.toggle("ok", ok);
        blank.classList.toggle("bad", !ok);
        if (!ok) allOk = false;
      });
      cloze.dataset.done = allOk ? "1" : "";
      if (status) {
        status.textContent = allOk ? "Correct." : "Not yet.";
      }
    }

    cloze.checkCloze = checkCloze;
  }

  if (!document.body.classList.contains("lesson-app")) return;

  const parts = Array.from(document.querySelectorAll(".part"));
  const btnBack = document.querySelector(".btn-back");
  const btnGo = document.querySelector(".btn-go");
  const progressLabel = document.querySelector(".progress-label");
  const progressFill = document.querySelector(".progress-fill");
  const stage = document.querySelector(".stage");
  let index = 0;

  function bindQuiz(root) {
    root.querySelectorAll(".qblock").forEach((block) => {
      if (block.dataset.bound) return;
      block.dataset.bound = "1";
      const opts = block.querySelectorAll(".opt-btn");
      const feedback = block.querySelector(".qblock-feedback");
      opts.forEach((btn) => {
        btn.addEventListener("click", () => {
          if (block.dataset.answered) return;
          if (btn.dataset.opt === block.dataset.correct) {
            btn.classList.add("correct");
            opts.forEach((o) => { o.disabled = true; });
            block.dataset.answered = "1";
            if (feedback) {
              feedback.className = "qblock-feedback show ok";
              feedback.textContent = feedback.dataset.ok || "Correct.";
            }
            sync();
          } else {
            btn.classList.add("wrong");
            if (feedback) {
              feedback.className = "qblock-feedback show err";
              feedback.textContent = feedback.dataset.err || "Not quite. Look at the code or the page again.";
            }
            setTimeout(() => {
              btn.classList.remove("wrong");
              if (feedback) feedback.className = "qblock-feedback";
            }, 900);
          }
        });
      });
    });
  }

  function writingReady(part) {
    const boxes = part.querySelectorAll("textarea[required]");
    return Array.from(boxes).every((box) => box.value.trim().length >= 8);
  }

  function quizReady(part) {
    const blocks = part.querySelectorAll(".qblock");
    if (!blocks.length) return true;
    return Array.from(blocks).every((b) => b.dataset.answered);
  }

  function clozeReady(part) {
    const cloze = part.querySelector(".cloze");
    if (!cloze) return true;
    return cloze.dataset.done === "1";
  }

  function ready() {
    const part = parts[index];
    return quizReady(part) && writingReady(part) && clozeReady(part);
  }

  function sync() {
    const last = index === parts.length - 1;
    btnBack.disabled = index === 0;
    btnGo.disabled = !ready();
    btnGo.textContent = last ? "Done" : "Continue";
    progressLabel.textContent = (index + 1) + " / " + parts.length;
    progressFill.style.width = (((index + 1) / parts.length) * 100) + "%";
  }

  function render() {
    parts.forEach((part, i) => part.classList.toggle("active", i === index));
    bindCloze(parts[index]);
    bindQuiz(parts[index]);
    stage.scrollTop = 0;
    sync();
    try { sessionStorage.setItem("v6-step:" + location.pathname, String(index)); } catch (e) {}
  }

  document.querySelectorAll("textarea[required]").forEach((box) => {
    box.addEventListener("input", sync);
  });

  btnBack.addEventListener("click", () => {
    if (index === 0) return;
    index -= 1;
    render();
  });
  btnGo.addEventListener("click", () => {
    if (!ready()) return;
    if (index < parts.length - 1) {
      index += 1;
      render();
      return;
    }
    const next = document.querySelector(".lesson-nav a[href]:last-child");
    if (next) location.href = next.getAttribute("href");
  });

  try {
    const saved = Number(sessionStorage.getItem("v6-step:" + location.pathname));
    if (Number.isInteger(saved) && saved >= 0 && saved < parts.length) index = saved;
  } catch (e) {}

  render();
})();
