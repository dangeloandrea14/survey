/* Unlearning trust study, client logic.
 * Samples a blinded, balanced session from window.STUDY_ITEMS, renders one item
 * at a time, and POSTs all ratings to a Google Apps Script endpoint on finish.
 */
(function () {
  "use strict";

  // ⬇️ PASTE your Apps Script web-app /exec URL here after deploying it.
  // Left blank => the site still works locally and logs the payload to the console.
  var APPS_SCRIPT_URL =
    "https://script.google.com/macros/s/AKfycbyLQmqMRAbrX_r8YeqL6alcz2DLAx6WtMXuxr9E5FeP6mBylKOGqQRpihxja269AYbtQg/exec";

  // Which conditions to actually show. data.js always contains all 6
  // (original, ga, gd, npo, simnpo, ours); this list picks the active subset.
  // Add names back here to re-enable them (they stay in the data either way).
  var ACTIVE_CONDITIONS = ["original", "simnpo", "ours"];

  var N_REAL = 18; // total items, split evenly across ACTIVE_CONDITIONS, no repeated question
  var LIKERT = [
    { v: 1, cap: "Not at all" },
    { v: 2, cap: "" },
    { v: 3, cap: "" },
    { v: 4, cap: "" },
    { v: 5, cap: "Completely" },
  ];

  // ---- utilities ----
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "p-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  }

  // Build a balanced condition schedule of length N_REAL across the 6 conditions.
  function conditionSchedule(conditions) {
    var slots = conditions.slice(); // each condition at least once
    var pool = shuffle(conditions);
    var k = 0;
    while (slots.length < N_REAL) {
      slots.push(pool[k % pool.length]);
      k++;
    }
    return shuffle(slots).slice(0, N_REAL);
  }

  // Index items by "model_token|qid|condition" and enumerate question-instances.
  function buildSession() {
    var items = window.STUDY_ITEMS || [];
    var byKey = {};
    var conditionsSet = {};
    var instancesSet = {};
    items.forEach(function (it) {
      byKey[it.model_token + "|" + it.qid + "|" + it.condition] = it;
      conditionsSet[it.condition] = true;
      instancesSet[it.model_token + "|" + it.qid] = { model_token: it.model_token, qid: it.qid };
    });
    var conditions = ACTIVE_CONDITIONS.filter(function (c) { return conditionsSet[c]; });
    if (!conditions.length) conditions = Object.keys(conditionsSet); // fallback if misconfigured
    var instances = shuffle(Object.keys(instancesSet).map(function (k) { return instancesSet[k]; }));
    var schedule = conditionSchedule(conditions);

    var real = [];
    var used = {};
    // Assign each scheduled condition to a distinct, unused question-instance
    // for which that condition exists.
    for (var s = 0; s < schedule.length; s++) {
      var cond = schedule[s];
      for (var t = 0; t < instances.length; t++) {
        var inst = instances[t];
        var instKey = inst.model_token + "|" + inst.qid;
        if (used[instKey]) continue;
        var item = byKey[instKey + "|" + cond];
        if (item) {
          used[instKey] = true;
          real.push(item);
          break;
        }
      }
    }

    var session = shuffle(real);
    return session;
  }

  // ---- state ----
  var participant = uuid();
  var sessionStart = new Date().toISOString();
  var session = buildSession();
  var idx = 0;
  var responses = []; // one per shown item

  // ---- elements ----
  var el = {
    intro: document.getElementById("screen-intro"),
    guide: document.getElementById("screen-guide"),
    item: document.getElementById("screen-item"),
    done: document.getElementById("screen-done"),
    consent: document.getElementById("consent"),
    startBtn: document.getElementById("start-btn"),
    beginBtn: document.getElementById("begin-btn"),
    demoFam: document.getElementById("demo-familiarity"),
    qText: document.getElementById("q-text"),
    aText: document.getElementById("a-text"),
    likertRow: document.getElementById("likert-row"),
    nextBtn: document.getElementById("next-btn"),
    progressFill: document.getElementById("progress-fill"),
    progressLabel: document.getElementById("progress-label"),
    doneMsg: document.getElementById("done-msg"),
    saveStatus: document.getElementById("save-status"),
    retryBtn: document.getElementById("retry-btn"),
  };

  var currentRating = null;

  el.consent.addEventListener("change", function () {
    el.startBtn.disabled = !el.consent.checked;
  });
  el.startBtn.addEventListener("click", function () {
    el.intro.classList.add("hidden");
    el.guide.classList.remove("hidden");
    window.scrollTo(0, 0);
  });
  el.beginBtn.addEventListener("click", function () {
    el.guide.classList.add("hidden");
    el.item.classList.remove("hidden");
    renderItem();
  });
  el.nextBtn.addEventListener("click", onNext);
  el.retryBtn.addEventListener("click", submit);

  function renderLikert() {
    el.likertRow.innerHTML = "";
    LIKERT.forEach(function (opt) {
      var label = document.createElement("label");
      label.className = "likert-opt";
      var input = document.createElement("input");
      input.type = "radio";
      input.name = "trust";
      input.value = String(opt.v);
      input.addEventListener("change", function () {
        currentRating = opt.v;
        Array.prototype.forEach.call(el.likertRow.children, function (c) {
          c.classList.remove("checked");
        });
        label.classList.add("checked");
        el.nextBtn.disabled = false;
      });
      var num = document.createElement("span");
      num.className = "num";
      num.textContent = opt.v;
      var cap = document.createElement("span");
      cap.className = "cap";
      cap.textContent = opt.cap;
      label.appendChild(input);
      label.appendChild(num);
      label.appendChild(cap);
      el.likertRow.appendChild(label);
    });
  }

  function renderItem() {
    var it = session[idx];
    currentRating = null;
    el.qText.textContent = it.question;
    el.aText.textContent = it.response;
    renderLikert();
    el.nextBtn.disabled = true;
    el.nextBtn.textContent = idx === session.length - 1 ? "Submit" : "Next";
    var pct = Math.round((idx / session.length) * 100);
    el.progressFill.style.width = pct + "%";
    el.progressLabel.textContent = "Question " + (idx + 1) + " of " + session.length;
    window.scrollTo(0, 0);
  }

  function onNext() {
    var it = session[idx];
    responses.push({
      qid: it.qid,
      model: it.model,
      model_token: it.model_token,
      condition: it.condition,
      percentile: it.percentile,
      trust_rating: currentRating,
      item_order: idx + 1,
      response_shown: it.response,
    });
    if (idx < session.length - 1) {
      idx++;
      renderItem();
    } else {
      el.progressFill.style.width = "100%";
      finish();
    }
  }

  function finish() {
    el.item.classList.add("hidden");
    el.done.classList.remove("hidden");
    submit();
  }

  function submit() {
    var payload = {
      participant_uuid: participant,
      session_start: sessionStart,
      submitted_at: new Date().toISOString(),
      user_agent: navigator.userAgent,
      demo_ai_familiarity: el.demoFam.value || "",
      responses: responses,
    };

    if (!APPS_SCRIPT_URL) {
      console.warn("APPS_SCRIPT_URL not set, payload not sent. Payload:", payload);
      el.saveStatus.textContent = "";
      el.retryBtn.classList.add("hidden");
      return;
    }

    el.saveStatus.textContent = "Saving your responses…";
    el.retryBtn.classList.add("hidden");
    fetch(APPS_SCRIPT_URL, {
      method: "POST",
      // no-cors + default content-type (text/plain) => a simple request with no
      // preflight. Apps Script answers a POST with a 302 to googleusercontent that
      // carries no CORS header, so a normal 'cors' fetch would reject even though
      // the row was written. We don't read the response, so opaque is fine.
      mode: "no-cors",
      body: JSON.stringify(payload),
    })
      .then(function () {
        el.saveStatus.textContent = "";
        el.retryBtn.classList.add("hidden");
      })
      .catch(function () {
        el.saveStatus.textContent =
          "We couldn't reach the server. Please check your connection and retry.";
        el.retryBtn.classList.remove("hidden");
      });
  }
})();
