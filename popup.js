// FOCUS Digital Companion 2.0 - Popup Script
// Controls Study Stopwatch, Active Study Topic & displays Scheduled Focus Lock status

const $ = id => document.getElementById(id);
let st = null;
let hist = [];
let objectiveInitialized = false;
let topicInitialized = false;

function elapsed(s) {
  if (!s) return 0;
  return Math.max(0, (s.elapsedBeforeRun || 0) + (s.status === "running" ? Date.now() - s.segmentStartedAt : 0));
}

function fmt(ms) {
  const n = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const sec = n % 60;
  return [h, m, sec].map(x => String(x).padStart(2, "0")).join(":");
}

function syncObjectiveField() {
  const s = st?.session;
  if (s) {
    $("objective").value = s.objective || "";
    $("objective").disabled = true;
    objectiveInitialized = false;
  } else {
    $("objective").disabled = false;
    if (!objectiveInitialized) {
      $("objective").value = st?.settings?.objective || "";
      objectiveInitialized = true;
    }
  }

  if (!topicInitialized) {
    $("studyTopic").value =
      st?.sessionContext?.primaryTopic ||
      st?.settings?.activeStudyTopic ||
      "";
    topicInitialized = true;
  }
}

function render() {
  const s = st?.session;
  $("timer").textContent = fmt(elapsed(s));

  if (st?.lockActive) {
    $("badge").textContent = "Focus Lock Active";
    $("badge").classList.add("active");
  } else {
    $("badge").textContent = "Lock Inactive";
    $("badge").classList.remove("active");
  }

  if (s) {
    $("state").textContent = s.status === "paused" ? "Stopwatch paused" : "Study stopwatch in progress";
  } else if (st?.lockActive) {
    $("state").textContent = "Scheduled Focus Lock is active. Ready to track study time.";
  } else {
    $("state").textContent = "Ready when you are.";
  }

  $("start").hidden = !!s;
  $("pause").hidden = !s || s.status !== "running";
  $("resume").hidden = !s || s.status !== "paused";
  $("finish").hidden = !s;

  const metrics = computeFocusAnalytics({
    history: hist,
    currentSession: s,
    savedDistractions: st?.savedDistractions || 0,
    now: Date.now()
  });

  $("today").textContent = `${metrics.todayMinutes}m`;
  $("completed").textContent = String(metrics.completedCount);
  $("saved").textContent = String(metrics.savedDistractions);
}

async function refresh() {
  const r = await chrome.runtime.sendMessage({ type: "GET_STATE" });
  if (!r.ok) throw new Error(r.error || "Failed to load state");
  st = r;
  hist = r.history || [];
  syncObjectiveField();
  render();
}

async function action(a) {
  try {
    const objective = $("objective").value.trim();
    const r = await chrome.runtime.sendMessage({
      type: "SESSION_ACTION",
      action: a,
      objective
    });
    if (!r.ok) throw new Error(r.error || "Action failed");
    topicInitialized = false;
    await refresh();
    $("notice").textContent = "";
  } catch (e) {
    $("notice").textContent = e.message || String(e);
  }
}

$("setTopic").onclick = async () => {
  try {
    const topic = $("studyTopic").value.trim();
    const r = await chrome.runtime.sendMessage({
      type: "SET_STUDY_TOPIC",
      topic
    });
    if (!r.ok) throw new Error(r.error || "Failed to update study topic");
    $("notice").style.color = "#10b981";
    $("notice").textContent = topic ? `Study topic set to "${topic}".` : "Study topic cleared (auto-anchor enabled).";
    setTimeout(() => { $("notice").textContent = ""; }, 2500);
    await refresh();
  } catch (e) {
    $("notice").style.color = "#ef4444";
    $("notice").textContent = e.message || String(e);
  }
};

$("start").onclick = () => action("start");
$("pause").onclick = () => action("pause");
$("resume").onclick = () => action("resume");
$("finish").onclick = () => action("finish");

refresh().catch(e => {
  $("notice").textContent = e.message;
});

setInterval(() => {
  if (st) render();
}, 500);