(() => {
  "use strict";

  const LETTERS = ["B", "I", "N", "G", "O"];
  const STORAGE_KEY = "bingo-caller-state-v1";

  // ---------- Patterns (5x5 masks, index = row * 5 + col) ----------
  const idx = (r, c) => r * 5 + c;
  const range5 = [0, 1, 2, 3, 4];
  const rows = range5.map((r) => range5.map((c) => idx(r, c)));
  const cols = range5.map((c) => range5.map((r) => idx(r, c)));
  const diag1 = range5.map((i) => idx(i, i));
  const diag2 = range5.map((i) => idx(i, 4 - i));
  const stamp = (r, c) => [idx(r, c), idx(r, c + 1), idx(r + 1, c), idx(r + 1, c + 1)];

  // Each pattern is a list of masks. Patterns with several masks cycle in the preview.
  const PATTERNS = {
    regular: { name: "Regular Bingo", masks: [...rows, ...cols, diag1, diag2] },
    corners: { name: "Four Corners", masks: [[0, 4, 20, 24]] },
    stamp: { name: "Postage Stamp", masks: [stamp(0, 0), stamp(0, 3), stamp(3, 0), stamp(3, 3)] },
    x: { name: "Letter X", masks: [[...diag1, ...diag2]] },
    plus: { name: "Plus Sign", masks: [[...rows[2], ...cols[2]]] },
    t: { name: "Letter T", masks: [[...rows[0], ...cols[2]]] },
    l: { name: "Letter L", masks: [[...cols[0], ...rows[4]]] },
    frame: { name: "Picture Frame", masks: [[...rows[0], ...rows[4], ...cols[0], ...cols[4]]] },
    blackout: { name: "Blackout", masks: [Array.from({ length: 25 }, (_, i) => i)] },
  };

  // ---------- State ----------
  const defaults = {
    called: [],
    hall: "Family Bingo Night",
    sub: "Let's play!",
    prize: "",
    gameNum: 1,
    gameTotal: 5,
    pattern: "regular",
    interval: 10,
    voice: true,
  };

  let state = load();
  let auto = false;
  let countdown = 0;
  let tickTimer = null;
  let patternTimer = null;
  let patternStep = 0;

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return { ...defaults, ...saved };
    } catch {
      return { ...defaults };
    }
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  const letterFor = (n) => LETTERS[Math.floor((n - 1) / 15)];

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const el = {
    hallName: $("hallName"),
    hallSub: $("hallSub"),
    gameNum: $("gameNum"),
    gameTotal: $("gameTotal"),
    currentBall: $("currentBall"),
    prevBalls: $("prevBalls"),
    patternTitle: $("patternTitle"),
    patternGrid: $("patternGrid"),
    patternSelect: $("patternSelect"),
    statCalls: $("statCalls"),
    statLeft: $("statLeft"),
    statNext: $("statNext"),
    statPrize: $("statPrize"),
    board: $("board"),
    callBtn: $("callBtn"),
    autoBtn: $("autoBtn"),
    undoBtn: $("undoBtn"),
    voiceBtn: $("voiceBtn"),
    fullscreenBtn: $("fullscreenBtn"),
    newGameBtn: $("newGameBtn"),
    historyBtn: $("historyBtn"),
    historyDialog: $("historyDialog"),
    historyList: $("historyList"),
    settingsBtn: $("settingsBtn"),
    settingsDialog: $("settingsDialog"),
    settingsForm: $("settingsForm"),
  };

  function ballHTML(n, extraClass = "") {
    if (n == null) {
      return `<div class="ball empty ${extraClass}"><div class="face"><span class="num">—</span></div></div>`;
    }
    const L = letterFor(n);
    return `<div class="ball ${L} ${extraClass}"><div class="face"><span class="letter">${L}</span><span class="num">${n}</span></div></div>`;
  }

  // ---------- Build static UI ----------
  const cells = {};
  function buildBoard() {
    const frag = document.createDocumentFragment();
    LETTERS.forEach((L, r) => {
      const label = document.createElement("div");
      label.className = "label";
      label.textContent = L;
      frag.appendChild(label);
      for (let i = 1; i <= 15; i++) {
        const n = r * 15 + i;
        const btn = document.createElement("button");
        btn.className = "cell";
        btn.textContent = n;
        btn.setAttribute("aria-label", `${L} ${n}`);
        btn.addEventListener("click", () => toggleNumber(n));
        cells[n] = btn;
        frag.appendChild(btn);
      }
    });
    el.board.appendChild(frag);
  }

  const dots = [];
  function buildPattern() {
    for (let i = 0; i < 25; i++) {
      const d = document.createElement("div");
      d.className = "dot";
      if (i === 12) d.textContent = "FREE";
      dots.push(d);
      el.patternGrid.appendChild(d);
    }
  }

  function buildPatternSelect() {
    for (const [key, p] of Object.entries(PATTERNS)) {
      const opt = document.createElement("option");
      opt.value = key;
      opt.textContent = p.name;
      el.patternSelect.appendChild(opt);
    }
  }

  // ---------- Render ----------
  let lastRenderedCurrent = "init";

  function render() {
    const called = state.called;
    const current = called.length ? called[called.length - 1] : null;
    const calledSet = new Set(called);

    el.hallName.textContent = state.hall;
    el.hallSub.textContent = state.sub;
    el.gameNum.textContent = state.gameNum;
    el.gameTotal.textContent = state.gameTotal;
    el.statCalls.textContent = called.length;
    el.statLeft.textContent = 75 - called.length;
    el.statPrize.textContent = state.prize || "—";
    el.statNext.textContent = auto ? countdown : "—";

    if (current !== lastRenderedCurrent) {
      const wrap = el.currentBall.parentElement;
      wrap.innerHTML = ballHTML(current, "big" + (current != null ? " pop" : ""));
      el.currentBall = wrap.firstElementChild;
      el.currentBall.id = "currentBall";
      lastRenderedCurrent = current;
    }

    const prev = called.slice(-4, -1).reverse();
    el.prevBalls.innerHTML = prev.length
      ? prev.map((n) => ballHTML(n)).join("")
      : `<span class="placeholder">No calls yet</span>`;

    for (let n = 1; n <= 75; n++) {
      cells[n].classList.toggle("called", calledSet.has(n) && n !== current);
      cells[n].classList.toggle("latest", n === current);
    }

    el.patternSelect.value = state.pattern;
    el.patternTitle.textContent = PATTERNS[state.pattern].name;

    const done = called.length >= 75;
    el.callBtn.disabled = done;
    el.callBtn.textContent = done ? "All Balls Called" : "Call Next Ball";
    el.undoBtn.disabled = called.length === 0;
    el.autoBtn.textContent = auto ? "⏸ Pause Auto" : "▶ Auto Call";
    el.autoBtn.classList.toggle("active", auto);
    el.voiceBtn.textContent = state.voice ? "🔊 Voice On" : "🔇 Voice Off";
  }

  function renderPatternFrame() {
    const masks = PATTERNS[state.pattern].masks;
    const mask = new Set(masks[patternStep % masks.length]);
    dots.forEach((d, i) => d.classList.toggle("on", mask.has(i)));
  }

  function startPatternAnimation() {
    clearInterval(patternTimer);
    patternStep = 0;
    renderPatternFrame();
    if (PATTERNS[state.pattern].masks.length > 1) {
      patternTimer = setInterval(() => {
        patternStep++;
        renderPatternFrame();
      }, 900);
    }
  }

  // ---------- Voice ----------
  function speak(n) {
    if (!state.voice || !("speechSynthesis" in window)) return;
    const L = letterFor(n);
    const digits = String(n).split("").join(" ");
    const text = n > 9 ? `${L} ${n}. ${L} ${digits}.` : `${L} ${n}.`;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.9;
    speechSynthesis.speak(u);
  }

  // ---------- Actions ----------
  function randomInt(max) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % max;
  }

  function callNext() {
    const calledSet = new Set(state.called);
    const remaining = [];
    for (let n = 1; n <= 75; n++) if (!calledSet.has(n)) remaining.push(n);
    if (!remaining.length) {
      stopAuto();
      return;
    }
    const n = remaining[randomInt(remaining.length)];
    state.called.push(n);
    save();
    speak(n);
    if (auto) countdown = state.interval;
    if (state.called.length >= 75) stopAuto();
    render();
  }

  function undo() {
    if (!state.called.length) return;
    state.called.pop();
    save();
    render();
  }

  // Clicking the board lets you mark balls drawn from a physical cage, or fix mistakes.
  function toggleNumber(n) {
    const i = state.called.indexOf(n);
    if (i >= 0) {
      state.called.splice(i, 1);
    } else {
      state.called.push(n);
      speak(n);
    }
    save();
    render();
  }

  function newGame() {
    if (state.called.length && !confirm("Clear the board and start a new game?")) return;
    stopAuto();
    state.called = [];
    state.gameNum = state.gameNum >= state.gameTotal ? 1 : state.gameNum + 1;
    save();
    render();
  }

  function tick() {
    countdown--;
    if (countdown <= 0) {
      callNext();
      countdown = state.interval;
    }
    render();
  }

  function startAuto() {
    if (state.called.length >= 75) return;
    auto = true;
    countdown = state.interval;
    clearInterval(tickTimer);
    tickTimer = setInterval(tick, 1000);
    render();
  }

  function stopAuto() {
    auto = false;
    clearInterval(tickTimer);
    tickTimer = null;
    render();
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.();
  }

  function openHistory() {
    el.historyList.innerHTML = state.called.length
      ? state.called.map((n) => ballHTML(n)).join("")
      : `<span class="empty-text">No balls called yet.</span>`;
    el.historyDialog.showModal();
  }

  function openSettings() {
    const f = el.settingsForm.elements;
    f.hall.value = state.hall;
    f.sub.value = state.sub;
    f.prize.value = state.prize;
    f.gameNum.value = state.gameNum;
    f.gameTotal.value = state.gameTotal;
    f.interval.value = state.interval;
    el.settingsDialog.returnValue = "";
    el.settingsDialog.showModal();
  }

  const clampInt = (v, min, max, fallback) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };

  el.settingsDialog.addEventListener("close", () => {
    if (el.settingsDialog.returnValue !== "save") return;
    const f = el.settingsForm.elements;
    state.hall = f.hall.value.trim() || defaults.hall;
    state.sub = f.sub.value.trim();
    state.prize = f.prize.value.trim();
    state.gameTotal = clampInt(f.gameTotal.value, 1, 99, state.gameTotal);
    state.gameNum = Math.min(clampInt(f.gameNum.value, 1, 99, state.gameNum), state.gameTotal);
    state.interval = clampInt(f.interval.value, 3, 120, state.interval);
    if (auto) countdown = Math.min(countdown, state.interval);
    save();
    render();
  });

  // ---------- Wire up ----------
  el.callBtn.addEventListener("click", callNext);
  el.autoBtn.addEventListener("click", () => (auto ? stopAuto() : startAuto()));
  el.undoBtn.addEventListener("click", undo);
  el.voiceBtn.addEventListener("click", () => {
    state.voice = !state.voice;
    if (!state.voice && "speechSynthesis" in window) speechSynthesis.cancel();
    save();
    render();
  });
  el.fullscreenBtn.addEventListener("click", toggleFullscreen);
  el.newGameBtn.addEventListener("click", newGame);
  el.historyBtn.addEventListener("click", openHistory);
  el.settingsBtn.addEventListener("click", openSettings);
  el.patternSelect.addEventListener("change", () => {
    state.pattern = el.patternSelect.value;
    save();
    render();
    startPatternAnimation();
    el.patternSelect.blur();
  });

  document.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]")) return;
    if (e.target.matches("input, select, textarea")) return;
    if (e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      el.callBtn.click();
    } else if (e.key === "a" || e.key === "A") {
      auto ? stopAuto() : startAuto();
    } else if (e.key === "u" || e.key === "U") {
      undo();
    } else if (e.key === "f" || e.key === "F") {
      toggleFullscreen();
    }
  });

  buildBoard();
  buildPattern();
  buildPatternSelect();
  render();
  startPatternAnimation();
})();
