// Predictor page: talks to the FastAPI backend (/stats, /predict, /upload).
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };

  var STATES = "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" ");
  var INT_FIELDS = ["account_length", "number_vmail_messages", "total_day_calls", "total_eve_calls", "total_night_calls", "total_intl_calls", "number_customer_service_calls"];
  var TEXT_FIELDS = ["state", "area_code", "international_plan", "voice_mail_plan"];
  var COLUMNS = ["state", "account_length", "area_code", "international_plan", "voice_mail_plan", "number_vmail_messages",
    "total_day_minutes", "total_day_calls", "total_day_charge", "total_eve_minutes", "total_eve_calls", "total_eve_charge",
    "total_night_minutes", "total_night_calls", "total_night_charge", "total_intl_minutes", "total_intl_calls", "total_intl_charge",
    "number_customer_service_calls"];
  var RATES = { day: 0.17, eve: 0.085, night: 0.045, intl: 0.27 }; // price per minute seen in the dataset

  // Used only if /stats is unavailable.
  var FALLBACK = {
    defaults: { state: "WV", account_length: 101, area_code: "area_code_415", international_plan: "no", voice_mail_plan: "no", number_vmail_messages: 8,
      total_day_minutes: 179.8, total_day_calls: 100, total_day_charge: 30.56, total_eve_minutes: 201, total_eve_calls: 100, total_eve_charge: 17.08,
      total_night_minutes: 200.9, total_night_calls: 100, total_night_charge: 9.04, total_intl_minutes: 10.2, total_intl_calls: 4, total_intl_charge: 2.75,
      number_customer_service_calls: 1 },
    averages: { service_calls: 1.56, day_minutes: 179.8, account_length: 101, intl_plan_rate: 0.097 }, rows: null
  };
  var EX = {
    low: { state: "NJ", area_code: "area_code_415", account_length: 137, international_plan: "no", voice_mail_plan: "yes", number_vmail_messages: 29,
      total_day_minutes: 143.4, total_day_calls: 114, total_day_charge: 24.38, total_eve_minutes: 120.3, total_eve_calls: 110, total_eve_charge: 10.23,
      total_night_minutes: 162.6, total_night_calls: 104, total_night_charge: 7.32, total_intl_minutes: 12.2, total_intl_calls: 5, total_intl_charge: 3.29, number_customer_service_calls: 0 },
    high: { state: "OH", area_code: "area_code_408", account_length: 103, international_plan: "yes", voice_mail_plan: "no", number_vmail_messages: 0,
      total_day_minutes: 294.7, total_day_calls: 95, total_day_charge: 50.1, total_eve_minutes: 200.1, total_eve_calls: 105, total_eve_charge: 17.01,
      total_night_minutes: 200.3, total_night_calls: 127, total_night_charge: 9.01, total_intl_minutes: 13.7, total_intl_calls: 2, total_intl_charge: 3.7, number_customer_service_calls: 4 }
  };

  var stats = FALLBACK;
  var form = $("form");
  var touchedCharge = {};

  /* ---------- helpers ---------- */
  function show(id, on) { $(id).hidden = !on; }
  function el(name) { return form.elements[name]; }
  function fmt(n, d) { return Number(n).toLocaleString(undefined, { maximumFractionDigits: d === undefined ? 1 : d }); }

  function fill(values) {
    Object.keys(values).forEach(function (k) { if (el(k)) el(k).value = values[k]; });
    var mirror = document.querySelector("[data-mirror]");
    if (mirror) mirror.value = el("total_day_minutes").value;
    touchedCharge = {};
  }

  function readRecord() {
    var rec = {};
    COLUMNS.forEach(function (k) {
      var v = el(k).value;
      rec[k] = TEXT_FIELDS.indexOf(k) >= 0 ? v : (INT_FIELDS.indexOf(k) >= 0 ? parseInt(v, 10) : parseFloat(v));
    });
    return rec;
  }

  function validate(rec) {
    for (var i = 0; i < COLUMNS.length; i++) {
      var k = COLUMNS[i];
      if (TEXT_FIELDS.indexOf(k) < 0 && (isNaN(rec[k]) || rec[k] < 0)) {
        el(k).focus();
        return "Enter a number of 0 or more for " + k.replace(/_/g, " ") + ".";
      }
    }
    return null;
  }

  /* ---------- tabs ---------- */
  function selectTab(which) {
    var single = which === "single";
    $("tab-single").setAttribute("aria-selected", String(single));
    $("tab-batch").setAttribute("aria-selected", String(!single));
    show("panel-single", single);
    show("panel-batch", !single);
  }
  $("tab-single").addEventListener("click", function () { selectTab("single"); });
  $("tab-batch").addEventListener("click", function () { selectTab("batch"); });
  if (location.hash === "#batch") selectTab("batch");

  /* ---------- form setup ---------- */
  $("state").innerHTML = STATES.map(function (s) { return "<option>" + s + "</option>"; }).join("");

  $("adv-toggle").addEventListener("click", function () {
    var open = $("adv").hidden;
    show("adv", open);
    this.setAttribute("aria-expanded", String(open));
    this.textContent = open ? "Hide advanced fields" : "Show advanced fields (14 more)";
  });

  // Keep the advanced "Day minutes" mirror and the key field in sync, and auto-fill charges from minutes.
  document.querySelector("[data-mirror]").addEventListener("input", function () {
    el("total_day_minutes").value = this.value; autoCharge("day");
  });
  ["day", "eve", "night", "intl"].forEach(function (g) {
    var m = el("total_" + g + "_minutes");
    m.addEventListener("input", function () {
      if (g === "day") document.querySelector("[data-mirror]").value = m.value;
      autoCharge(g);
    });
    el("total_" + g + "_charge").addEventListener("input", function () { touchedCharge[g] = true; });
  });
  function autoCharge(g) {
    if (touchedCharge[g]) return;
    var mins = parseFloat(el("total_" + g + "_minutes").value);
    if (!isNaN(mins)) el("total_" + g + "_charge").value = (mins * RATES[g]).toFixed(2);
  }

  $("ex-low").addEventListener("click", function () { fill(EX.low); reset(); });
  $("ex-high").addEventListener("click", function () { fill(EX.high); reset(); });

  function setHints() {
    var a = stats.averages;
    $("hint-day").textContent = "Average is " + fmt(a.day_minutes);
    $("hint-acct").textContent = "Average is " + fmt(a.account_length, 0);
    $("compare-note").textContent = "Averages come from the " + (stats.rows ? fmt(stats.rows, 0) + " " : "") + "training customers.";
  }

  /* ---------- result panel ---------- */
  function phase(name) {
    ["idle", "ready", "loading", "error"].forEach(function (p) { show("r-" + p, p === name); });
    var done = name === "ready";
    show("compare-card", done); show("advice-card", done);
  }
  function reset() { phase("idle"); }

  function comparison(rec) {
    var a = stats.averages, rows = [];
    function rel(v, avg, hi, lo) { var r = v / avg; return r > 1.25 ? [hi, true] : (r < 0.8 ? [lo, false] : ["Typical", false]); }
    var s = rel(rec.number_customer_service_calls, a.service_calls, "Higher", "Lower");
    rows.push(["Service calls", String(rec.number_customer_service_calls), fmt(a.service_calls), s[0], s[1]]);
    var d = rel(rec.total_day_minutes, a.day_minutes, "Higher", "Lower");
    rows.push(["Day minutes", fmt(rec.total_day_minutes), fmt(a.day_minutes), d[0], d[1]]);
    var l = rel(rec.account_length, a.account_length, "Longer", "Shorter");
    rows.push(["Account length", fmt(rec.account_length, 0), fmt(a.account_length, 0), l[0], false]);
    var yes = rec.international_plan === "yes";
    rows.push(["International plan", yes ? "Yes" : "No", Math.round(a.intl_plan_rate * 100) + "% have one", yes ? "Rarer" : "Typical", yes]);
    return rows;
  }

  function render(rec, p) {
    var pct = p * 100, risky = p >= 0.5;
    $("pct").textContent = pct.toFixed(1) + "%";
    $("pct").className = "pct " + (risky ? "tone-risk" : "tone-safe");
    $("meter").style.width = pct + "%";
    $("meter").style.background = risky ? "var(--risk)" : "var(--safe)";
    $("badge").textContent = risky ? "Likely to churn" : "Unlikely to churn";
    $("badge").className = "badge " + (risky ? "bg-risk" : "bg-safe");
    $("compare").innerHTML = comparison(rec).map(function (r) {
      return '<div class="cmp"><span>' + r[0] + '</span><span class="r"><b class="mono">' + r[1] + '</b> <span class="muted">vs ' + r[2] +
        '</span> <b class="' + (r[4] ? "tone-risk" : "muted") + '">' + r[3] + "</b></span></div>";
    }).join("");
    $("advice").textContent = risky
      ? "Add this customer to the retention call list and review their support history first."
      : "No action needed. Keep the account in the normal service cycle.";
    phase("ready");
  }

  var wakeTimer = null;
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var rec = readRecord(), problem = validate(rec);
    if (problem) { $("r-error-msg").textContent = problem; phase("error"); $("retry").hidden = true; return; }
    $("retry").hidden = false;
    $("r-error-msg").textContent = "Your details were not lost. Check your connection and try again. If it keeps failing, the server may still be starting.";
    var btn = $("predict-btn");
    btn.disabled = true; btn.textContent = "Predicting...";
    $("r-loading-msg").textContent = "Calculating...";
    phase("loading");
    wakeTimer = setTimeout(function () {
      $("r-loading-msg").innerHTML = "<b>Waking the prediction server.</b> The free host sleeps when idle, so the first request can take up to a minute. Later ones are instant.";
    }, 3000);
    fetch("/predict", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ records: [rec] }) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : "The server rejected these values."); return d; }); })
      .then(function (d) { render(rec, d.results[0].churn_probability); })
      .catch(function (err) {
        $("r-error-msg").textContent = err instanceof TypeError ? $("r-error-msg").textContent : err.message;
        phase("error");
      })
      .then(function () { clearTimeout(wakeTimer); btn.disabled = false; btn.textContent = "Predict churn"; });
  });
  $("retry").addEventListener("click", function () { form.requestSubmit(); });

  /* ---------- batch ---------- */
  var batchRows = [], batchResults = [];

  function batchState(name) { ["empty", "bad", "loading", "ok"].forEach(function (n) { show("b-" + n, n === name); }); }
  function badFile(msg, cols) {
    $("b-bad-msg").textContent = msg;
    $("b-bad-cols").textContent = cols ? cols.join(", ") : ""; show("b-bad-cols", !!cols);
    batchState("bad");
  }
  function parseCSV(text) {
    var lines = text.replace(/\r/g, "").split("\n").filter(function (l) { return l.trim() !== ""; });
    if (lines.length < 2) return null;
    var head = lines[0].split(",").map(function (h) { return h.trim().toLowerCase(); });
    var rows = lines.slice(1).map(function (l) { var c = l.split(","), o = {}; head.forEach(function (h, i) { o[h] = (c[i] || "").trim(); }); return o; });
    return { head: head, rows: rows };
  }

  function handleFile(file) {
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) { badFile("Only .csv files are supported. This file is named " + file.name + ".", null); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var parsed = parseCSV(String(reader.result));
      if (!parsed) { badFile("The file has no data rows. It needs a header row and at least one customer.", null); return; }
      var missing = COLUMNS.filter(function (c) { return parsed.head.indexOf(c) < 0; });
      if (missing.length) { badFile(missing.length + " required column" + (missing.length > 1 ? "s are" : " is") + " missing:", missing); return; }
      batchState("loading");
      var fd = new FormData(); fd.append("file", file, file.name);
      fetch("/upload", { method: "POST", body: fd })
        .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : "The server could not read this file."); return d; }); })
        .then(function (d) { batchRows = parsed.rows; batchResults = d.results; showBatch(file.name); })
        .catch(function (err) { badFile(err instanceof TypeError ? "Could not reach the prediction server. Try again in a moment." : err.message, null); });
    };
    reader.readAsText(file);
  }

  function showBatch(name) {
    var likely = batchResults.filter(function (r) { return r.prediction === "Likely to Churn"; }).length;
    $("b-summary").innerHTML = '<span class="mono"><b>' + batchResults.length + "</b></span> rows · " +
      '<span class="mono tone-risk"><b>' + likely + "</b></span> likely to churn · <span class=\"muted\">" + name.replace(/</g, "&lt;") + "</span>";
    var LIMIT = 200;
    $("b-body").innerHTML = batchResults.slice(0, LIMIT).map(function (r, i) {
      var row = batchRows[i] || {}, bad = r.prediction === "Likely to Churn";
      return "<tr><td class='mono'>" + (i + 1) + "</td><td>" + esc(row.state) + "</td><td>" + esc(row.international_plan) + "</td><td class='mono'>" +
        esc(row.number_customer_service_calls) + "</td><td class='mono'><b>" + (r.churn_probability * 100).toFixed(1) + "%</b></td><td><b class='" +
        (bad ? "tone-risk" : "tone-safe") + "'>" + (bad ? "Likely to churn" : "Unlikely") + "</b></td></tr>";
    }).join("");
    $("b-note").textContent = batchResults.length > LIMIT ? "Showing the first " + LIMIT + " rows. Download the CSV for all " + batchResults.length + "." : "";
    batchState("ok");
  }
  function esc(v) { return String(v === undefined ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }

  function resultsCSV(sep) {
    var head = COLUMNS.concat(["churn_probability", "prediction"]);
    var lines = [head.join(sep)];
    batchResults.forEach(function (r, i) {
      var row = batchRows[i] || {};
      lines.push(COLUMNS.map(function (c) { return row[c]; }).concat([r.churn_probability.toFixed(4), r.prediction]).join(sep));
    });
    return lines.join("\n");
  }

  $("choose").addEventListener("click", function () { $("file").click(); });
  $("b-retry").addEventListener("click", function () { $("file").value = ""; $("file").click(); });
  $("b-new").addEventListener("click", function () { $("file").value = ""; batchState("empty"); });
  $("file").addEventListener("change", function () { handleFile(this.files[0]); });
  $("use-sample").addEventListener("click", function () {
    batchState("loading");
    fetch("/sample.csv").then(function (r) { if (!r.ok) throw new Error("x"); return r.blob(); })
      .then(function (b) { handleFile(new File([b], "sample_upload.csv", { type: "text/csv" })); })
      .catch(function () { badFile("Could not load the sample file.", null); });
  });
  var drop = $("b-empty");
  ["dragover", "dragenter"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
  ["dragleave", "drop"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove("over"); }); });
  drop.addEventListener("drop", function (e) { handleFile(e.dataTransfer.files[0]); });

  $("b-download").addEventListener("click", function () {
    var url = URL.createObjectURL(new Blob([resultsCSV(",")], { type: "text/csv" }));
    var a = document.createElement("a"); a.href = url; a.download = "churn_predictions.csv"; a.click(); URL.revokeObjectURL(url);
  });
  $("b-copy").addEventListener("click", function () {
    var btn = this;
    navigator.clipboard.writeText(resultsCSV("\t")).then(function () { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy results"; }, 1800); })
      .catch(function () { btn.textContent = "Copy failed"; });
  });

  /* ---------- start ---------- */
  fetch("/stats").then(function (r) { if (!r.ok) throw new Error("x"); return r.json(); })
    .then(function (s) { stats = s; })
    .catch(function () { stats = FALLBACK; })
    .then(function () { fill(stats.defaults); setHints(); batchState("empty"); reset(); });
  fill(FALLBACK.defaults); setHints(); batchState("empty"); reset();
})();