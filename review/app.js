/* Review console: one ghazal + its فال, a verdict, and the next. Decisions go to
   /api/decide, which appends to data/review-decisions.json — nothing here writes data/. */

const $ = (id) => document.getElementById(id);
const GAP = "[نامعلوم]";
const FA = "۰۱۲۳۴۵۶۷۸۹";

const state = {
  records: [],
  order: null,
  filter: "pending",
  counts: {},
  indexByFilter: {},
};

const fa = (n) => String(n).replace(/[0-9]/g, (d) => FA[+d]);
const en = (s) => String(s).replace(/[۰-۹]/g, (d) => String(FA.indexOf(d)));

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.dataset.show = "1";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    el.dataset.show = "0";
  }, 1900);
}

function flagsOf(r) {
  const out = [];
  if (r.doubt) out.push(["flag--warn", "آغاز مردد"]);
  if (r.gap) out.push(["flag--bad", "جای ناخوانا"]);
  if (!r.complete) out.push(["flag--warn", "بی‌نقطه پایان"]);
  if (r.legacyReviewed && !r.verdict) out.push(["flag--bad", "تاریخ بازبینی کهنه"]);
  if (r.read && r.read !== "vision") out.push(["", "خوانده‌شده با " + r.read]);
  if (r.verdict === "approve") out.push(["flag--ok", "تأییدشده"]);
  if (r.verdict === "edit") out.push(["flag--ok", "اصلاح‌شده"]);
  if (r.verdict === "skip") out.push(["", "بعداً"]);
  return out;
}

function pending(r) {
  return r.verdict !== "approve" && r.verdict !== "edit";
}

function flagged(r) {
  return pending(r) && (r.doubt || r.gap || !r.complete || r.legacyReviewed);
}

function sequence() {
  const all = state.records;
  if (state.filter === "all") return all;
  if (state.filter === "flagged") return all.filter(flagged);
  const fresh = all.filter((r) => pending(r) && !r.verdict);
  const skipped = all.filter((r) => r.verdict === "skip");
  return [...fresh, ...skipped];
}

function current() {
  return state.records.find((r) => r.order === state.order) || null;
}

function nextAfter(order) {
  const seq = sequence();
  if (!seq.length) return null;
  const i = seq.findIndex((r) => r.order === order);
  if (i === -1) return seq[0];
  return seq[(i + 1) % seq.length];
}

function prevBefore(order) {
  const seq = sequence();
  if (!seq.length) return null;
  const i = seq.findIndex((r) => r.order === order);
  if (i === -1) return seq[seq.length - 1];
  return seq[(i - 1 + seq.length) % seq.length];
}

function renderPoem(r) {
  const box = $("poem");
  box.textContent = "";
  if (!r.couplets || !r.couplets.length) {
    box.textContent = "مطلع این غزل در داده نیست.";
    return;
  }
  for (const [a, b] of r.couplets) {
    const p = document.createElement("p");
    p.className = "bayt";
    const l = document.createElement("span");
    l.textContent = a || "";
    const m = document.createElement("span");
    m.textContent = b || "";
    p.append(l, m);
    box.append(p);
  }
}

function renderConflicts(r) {
  const details = $("conflicts");
  const list = $("conflictsList");
  const sites = r.conflicts || [];
  list.textContent = "";
  details.hidden = sites.length === 0;
  details.open = false;
  if (!sites.length) return;
  $("conflictsSummary").textContent = `${fa(sites.length)} واژه با خواندن OCR اختلاف دارد`;
  for (const site of sites) {
    const li = document.createElement("li");
    const ours = document.createElement("span");
    ours.className = "ours";
    ours.textContent = site.vision || "—";
    const theirs = document.createElement("span");
    theirs.className = "theirs";
    theirs.textContent = site.ocr ? `OCR: ${site.ocr}` : "OCR: —";
    li.append(ours, theirs);
    list.append(li);
  }
}

function renderFal(r) {
  const box = $("falText");
  box.textContent = "";
  const tokens = String(r.text).split(/\s+/).filter(Boolean);
  const byWord = new Map((r.conflicts || []).map((c) => [c.word, c]));
  tokens.forEach((tok, i) => {
    if (i) box.append(document.createTextNode(" "));
    if (tok === GAP) {
      const mark = document.createElement("mark");
      mark.textContent = "نامعلوم";
      mark.title = "جای ناخوانا";
      mark.setAttribute("aria-label", "جای ناخوانا");
      box.append(mark);
      return;
    }
    const site = byWord.get(i);
    if (site) {
      const edge = tok.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u);
      const lead = edge ? edge[1] : "";
      const core = edge ? edge[2] : tok;
      const tail = edge ? edge[3] : "";
      if (lead) box.append(document.createTextNode(lead));
      const mark = document.createElement("mark");
      mark.className = "conflict";
      mark.textContent = core;
      mark.title = site.ocr ? `OCR: ${site.ocr}` : "OCR واژه را ندارد";
      box.append(mark);
      if (tail) box.append(document.createTextNode(tail));
      return;
    }
    box.append(document.createTextNode(tok));
  });
  renderConflicts(r);
  $("scan").hidden = true;
  $("image").setAttribute("aria-pressed", "false");
}

function renderFlags(r) {
  const box = $("flags");
  box.textContent = "";
  for (const [cls, label] of flagsOf(r)) {
    const s = document.createElement("span");
    s.className = "flag " + cls;
    s.textContent = label;
    box.append(s);
  }
}

function renderCounts() {
  const total = state.records.length;
  const done = state.records.filter((r) => r.verdict === "approve" || r.verdict === "edit").length;
  const skipped = state.records.filter((r) => r.verdict === "skip").length;
  const edited = state.records.filter((r) => r.verdict === "edit").length;
  $("tally").innerHTML =
    `<span><b>${fa(done)}</b> از ${fa(total)}</span>` +
    `<span>اصلاح ${fa(edited)}</span>` +
    `<span>بعداً ${fa(skipped)}</span>`;
  const pct = total ? Math.round((done / total) * 100) : 0;
  $("meterFill").style.width = pct + "%";
  $("meter").setAttribute("aria-valuenow", String(pct));
  document.title = `${fa(done)}/${fa(total)} — بازبینی فال‌ها`;
}

function render() {
  const r = current();
  renderCounts();
  if (!r) {
    $("counter").textContent = "مدخلی در این صافی نیست";
    $("ghazalNo").textContent = "—";
    $("ghazalMeta").textContent = "";
    $("falMeta").textContent = "";
    $("poem").textContent = "—";
    $("falText").textContent = "—";
    $("flags").textContent = "";
    $("verdict").textContent = "";
    $("undo").hidden = true;
    return;
  }
  const seq = sequence();
  const pos = seq.findIndex((x) => x.order === r.order);
  $("counter").innerHTML =
    `غزل <bdi>${fa(r.order)}</bdi> · <bdi>${fa(pos + 1)}</bdi> از <bdi>${fa(seq.length)}</bdi> در این صافی`;
  $("verdict").textContent =
    r.verdict === "approve" ? "· تأییدشده" : r.verdict === "edit" ? "· اصلاح‌شده" : r.verdict === "skip" ? "· بعداً" : "";

  $("ghazalNo").textContent = fa(r.order);
  const bayts = (r.couplets || []).length;
  $("ghazalMeta").innerHTML = [
    bayts ? `<bdi>${fa(bayts)}</bdi> بیت` : "",
    r.metre || "",
  ]
    .filter(Boolean)
    .join(" · ");

  $("falMeta").innerHTML = [
    r.page ? `صفحهٔ چاپی <bdi>${fa(r.editedPage)}</bdi>` : "بدون صفحه",
    `<bdi>${fa(String(r.text).length)}</bdi> نویسه`,
  ].join(" · ");

  renderPoem(r);
  renderFal(r);
  renderFlags(r);

  $("undo").hidden = !r.verdict;
  $("jump").value = fa(r.order);
  $("scanPage").textContent = fa(r.editedPage || 0);
  $("sheet").scrollTop = 0;
  try {
    localStorage.setItem("faal.review.order", String(r.order));
  } catch (_) {}
}

function go(order) {
  if (order == null) return;
  state.order = order;
  render();
}

async function decide(verdict, text) {
  const r = current();
  if (!r) return;
  try {
    const res = await fetch("/api/decide", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order: r.order, verdict, text }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "خطا");
    if (body.folded === false) {
      console.warn("decision saved, faal.json not updated:", body.warning);
      toast("تصمیم ذخیره شد، ولی faal.json به‌روز نشد");
    }
  } catch (err) {
    toast("ذخیره نشد: " + err.message);
    return;
  }
  if (verdict === "clear") {
    if (r.verdict === "edit" && r.originalText != null) r.text = r.originalText;
    r.verdict = null;
    r.saved = null;
  } else {
    r.verdict = verdict;
    r.saved = verdict === "edit" ? text : null;
    if (verdict === "edit") r.text = text;
  }
  renderCounts();
  const messages = {
    approve: "تأیید شد",
    edit: "اصلاح ذخیره شد",
    skip: "برای بعد گذاشته شد",
    clear: "تصمیم برداشته شد",
  };
  toast(messages[verdict] || "ذخیره شد");
  const nxt = nextAfter(r.order);
  if (nxt) go(nxt.order);
  else render();
}

function toggleImage() {
  const r = current();
  if (!r || !r.page) {
    toast("برای این مدخل تصویر صفحه نداریم");
    return;
  }
  const fig = $("scan");
  const img = $("scanImg");
  const show = fig.hidden;
  fig.hidden = !show;
  $("image").setAttribute("aria-pressed", String(show));
  if (show) {
    img.alt = `تصویر صفحهٔ چاپی ${fa(r.editedPage)}، بخش تعبیر`;
    img.src = `/api/page/${r.order}`;
    fig.scrollIntoView({ block: "nearest", behavior: "smooth" });
    img.addEventListener(
      "error",
      () => toast("تصویر صفحه نیامد"),
      { once: true },
    );
  } else {
    img.removeAttribute("src");
  }
}

function openEditor() {
  const r = current();
  if (!r) return;
  $("editorNo").textContent = fa(r.order);
  $("editorText").value = r.saved || r.text;
  const fig = $("editorScan");
  if (r.page) {
    fig.hidden = false;
    $("editorScanImg").alt = `تصویر صفحهٔ چاپی ${fa(r.editedPage)}، بخش تعبیر`;
    $("editorScanImg").src = `/api/page/${r.order}`;
  } else {
    fig.hidden = true;
  }
  $("editorImage").hidden = !r.page;
  $("editorImage").setAttribute("aria-pressed", String(!fig.hidden));
  $("editor").showModal();
  $("editorText").focus();
  $("editorText").setSelectionRange(0, 0);
}

function saveEditor() {
  const r = current();
  if (!r) return;
  const text = $("editorText").value.trim();
  $("editor").close();
  if (text.length < 20) {
    toast("متن کوتاه‌تر از آن است که فال باشد");
    return;
  }
  if (text === r.text) {
    decide("approve");
    return;
  }
  decide("edit", text);
}

function setFilter(name) {
  state.filter = name;
  for (const chip of document.querySelectorAll(".chip[data-filter]")) {
    chip.setAttribute("aria-pressed", String(chip.dataset.filter === name));
  }
  const seq = sequence();
  if (!seq.some((r) => r.order === state.order)) go(seq.length ? seq[0].order : null);
  else render();
}

function jumpTo(raw) {
  const n = parseInt(en(raw).replace(/[^\d]/g, ""), 10);
  if (!Number.isFinite(n)) return;
  const r = state.records.find((x) => x.order === n);
  if (!r) {
    toast("غزل " + fa(n) + " در داده نیست");
    return;
  }
  if (!sequence().some((x) => x.order === n)) setFilter("all");
  go(n);
  $("jump").blur();
}

function bind() {
  $("approve").addEventListener("click", () => decide("approve"));
  $("skip").addEventListener("click", () => decide("skip"));
  $("edit").addEventListener("click", openEditor);
  $("image").addEventListener("click", toggleImage);
  $("undo").addEventListener("click", () => decide("clear"));
  $("prev").addEventListener("click", () => {
    const r = current();
    const p = r ? prevBefore(r.order) : sequence()[0];
    if (p) go(p.order);
  });
  $("next").addEventListener("click", () => {
    const r = current();
    const n = r ? nextAfter(r.order) : sequence()[0];
    if (n) go(n.order);
  });
  $("jumpForm").addEventListener("submit", (e) => {
    e.preventDefault();
    jumpTo($("jump").value);
  });
  for (const chip of document.querySelectorAll(".chip[data-filter]")) {
    chip.addEventListener("click", () => setFilter(chip.dataset.filter));
  }

  $("editorForm").addEventListener("submit", (e) => {
    e.preventDefault();
    saveEditor();
  });
  $("cancel").addEventListener("click", () => $("editor").close());
  $("editorImage").addEventListener("click", () => {
    const fig = $("editorScan");
    fig.hidden = !fig.hidden;
    $("editorImage").setAttribute("aria-pressed", String(!fig.hidden));
  });

  document.addEventListener("keydown", (e) => {
    const typing = ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName);
    if ($("editor").open) {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        saveEditor();
      }
      return;
    }
    if (typing) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter") {
      e.preventDefault();
      decide("approve");
    } else if (e.key === "e" || e.key === "E" || e.key === "ی") {
      e.preventDefault();
      openEditor();
    } else if (e.key === "s" || e.key === "S" || e.key === "س") {
      e.preventDefault();
      decide("skip");
    } else if (e.key === "i" || e.key === "I" || e.key === "ه") {
      e.preventDefault();
      toggleImage();
    } else if (e.key === "u" || e.key === "U" || e.key === "ع") {
      e.preventDefault();
      if (current()?.verdict) decide("clear");
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      $("next").click();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      $("prev").click();
    }
  });
}

async function main() {
  bind();
  try {
    const res = await fetch("/api/session");
    const data = await res.json();
    state.records = data.records;
    for (const r of state.records) {
      r.originalText = r.text;
      if (r.verdict === "edit" && r.saved) r.text = r.saved;
    }
  } catch (err) {
    $("counter").textContent = "نشست نیامد: " + err.message;
    return;
  }
  const seq = sequence();
  let saved = null;
  try {
    saved = parseInt(localStorage.getItem("faal.review.order"), 10);
  } catch (_) {}
  const start = seq.find((r) => r.order === saved) || seq[0] || state.records[0];
  go(start ? start.order : null);
}

main();
