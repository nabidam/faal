/* Review console: one editable فال beside its page image, a verdict, and the next.
   Decisions go to /api/decide, which appends to data/review-decisions.json — nothing here
   writes data/. */

const $ = (id) => document.getElementById(id);
const FA = "۰۱۲۳۴۵۶۷۸۹";

const state = {
  records: [],
  order: null,
  filter: "pending",
  counts: {},
  imageOrder: null,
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

const textOf = (r) => (r.draft != null ? r.draft : r.text);

const FIELD_SIZING = CSS.supports("field-sizing", "content");

function autosize() {
  if (FIELD_SIZING) return; // the browser sizes the box to its content
  const box = $("falEdit");
  box.style.height = "auto";
  box.style.height = box.scrollHeight + "px";
}

function dirty() {
  const r = current();
  if (!r) return false;
  return textOf(r).trim() !== r.text;
}

function renderDirty() {
  const el = $("editState");
  if (!current()) {
    el.textContent = "";
    return;
  }
  el.textContent = dirty() ? "تغییرِ ذخیره‌نشده — «ثبت و بعدی» آن را می‌نویسد" : "";
}

function renderConflicts(r) {
  const details = $("conflicts");
  const list = $("conflictsList");
  const sites = r.conflicts || [];
  list.textContent = "";
  details.hidden = sites.length === 0;
  details.open = false;
  if (!sites.length) {
    $("conflictsSummary").textContent = "";
    return;
  }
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

function renderImage(r) {
  const button = $("scanButton");
  const img = $("scanImg");
  if (!r.page) {
    button.hidden = true;
    $("scanEmpty").hidden = false;
    $("scanMeta").textContent = "";
    return;
  }
  button.hidden = false;
  $("scanEmpty").hidden = true;
  $("scanMeta").textContent = `صفحهٔ چاپی ${fa(r.editedPage)}`;
  if (state.imageOrder !== r.order) {
    state.imageOrder = r.order;
    img.alt = `تصویر صفحهٔ چاپی ${fa(r.editedPage)}، بخش تعبیر`;
    img.src = `/api/page/${r.order}`;
  }
}

function openViewer() {
  const r = current();
  if (!r || !r.page) {
    toast("برای این مدخل تصویر صفحه نداریم");
    return;
  }
  const img = $("viewerImg");
  $("viewerMeta").textContent = `صفحهٔ چاپی ${fa(r.editedPage)}`;
  img.alt = `تصویر صفحهٔ چاپی ${fa(r.editedPage)}، بخش تعبیر`;
  img.src = `/api/page/${r.order}`;
  $("viewer").showModal();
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
    $("verdict").textContent = "";
    $("falMeta").textContent = "";
    $("falEdit").value = "";
    $("falEdit").disabled = true;
    $("flags").textContent = "";
    $("editState").textContent = "";
    $("undo").hidden = true;
    return;
  }
  const seq = sequence();
  const pos = seq.findIndex((x) => x.order === r.order);
  $("counter").innerHTML =
    `غزل <bdi>${fa(r.order)}</bdi> · <bdi>${fa(pos + 1)}</bdi> از <bdi>${fa(seq.length)}</bdi> در این صافی`;
  $("verdict").textContent =
    r.verdict === "approve" ? "· تأییدشده" : r.verdict === "edit" ? "· اصلاح‌شده" : r.verdict === "skip" ? "· بعداً" : "";

  $("falMeta").innerHTML = `<bdi>${fa(String(r.text).length)}</bdi> نویسه`;

  renderFlags(r);
  renderConflicts(r);
  renderImage(r);

  $("falEdit").disabled = false;
  $("falEdit").value = textOf(r);
  autosize();
  renderDirty();

  $("undo").hidden = !r.verdict;
  $("jump").value = fa(r.order);
  $("sheet").scrollTop = 0;

  try {
    localStorage.setItem("faal.review.order", String(r.order));
  } catch (_) {}

  const nxt = nextAfter(r.order);
  if (nxt && nxt.page && nxt.order !== r.order) {
    const preload = new Image();
    preload.src = `/api/page/${nxt.order}`;
  }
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
    r.text = r.draftText ?? r.baseText;
    r.verdict = null;
    r.saved = null;
    r.draft = null;
    renderCounts();
    render();
    toast("تصمیم برداشته شد");
    return;
  }
  r.verdict = verdict;
  r.saved = verdict === "edit" ? text : null;
  if (verdict === "edit") r.text = text;
  r.draft = null;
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

/* Saving is one action: if the text still says what the dataset says, it is an approval;
   if it differs, it is an edit. An entry already carrying an edit keeps that edit even when
   the text is untouched, because `approve` would republish the draft. */
function save() {
  const r = current();
  if (!r) return;
  const text = $("falEdit").value.replace(/\s+/g, " ").trim();
  if (text.length < 20) {
    toast("متن کوتاه‌تر از آن است که فال باشد");
    return;
  }
  if (text === r.text && r.verdict === "edit") return decide("edit", text);
  if (text === r.text) return decide("approve");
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
  $("save").addEventListener("click", save);
  $("skip").addEventListener("click", () => decide("skip"));
  $("undo").addEventListener("click", () => decide("clear"));
  $("scanButton").addEventListener("click", openViewer);
  $("falImage").addEventListener("click", openViewer);
  $("viewerClose").addEventListener("click", () => $("viewer").close());
  $("viewer").addEventListener("click", (e) => {
    if (e.target === $("viewer")) $("viewer").close();
  });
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

  const box = $("falEdit");
  const keep = () => {
    const r = current();
    if (!r) return;
    r.draft = box.value;
    renderDirty();
  };
  box.addEventListener("input", () => {
    keep();
    autosize();
  });
  box.addEventListener("change", keep);

  document.addEventListener("keydown", (e) => {
    const el = document.activeElement;
    const tag = el ? el.tagName : "";
    const typing = tag === "TEXTAREA" || tag === "INPUT";
    if ($("viewer").open) return;
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      save();
      return;
    }
    if (typing || tag === "BUTTON" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    } else if (e.key === "s" || e.key === "S" || e.key === "س") {
      e.preventDefault();
      decide("skip");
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

  // a phone keyboard covers the lower half; keep the caret's line in view
  box.addEventListener("focus", () => {
    setTimeout(() => box.scrollIntoView({ block: "nearest" }), 250);
  });
}

async function main() {
  bind();
  try {
    const res = await fetch("/api/session");
    const data = await res.json();
    state.records = data.records;
    for (const r of state.records) {
      r.baseText = r.text;
      if (r.verdict === "edit" && r.saved) r.text = r.saved;
      r.draft = null;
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
