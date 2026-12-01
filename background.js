// FOCUS Digital Companion 2.0 - Background Service Worker
// CORE ARCHITECTURE:
// System A: STUDY STOPWATCH (Pure study tracking, does not alter blocking)
// System B: SCHEDULED FOCUS LOCK (Authority for content blocking & settings protection)
// NEVER couple their states or lifecycles.

importScripts("policy.js", "analytics.js", "ai_classifier.js");

const DEFAULTS = {
  objective: "",
  activeStudyTopic: "",
  dailyTargetMinutes: 120,
  mixedPolicy: "block",
  uncertainPolicy: "block",
  failurePolicy: "block",
  edutainmentPolicy: "allow",
  scheduleEnabled: false,
  scheduleStart: "18:00",
  scheduleEnd: "20:00",
  scheduleDays: [1, 2, 3, 4, 5],
  backendUrl: "",
  aiProvider: "local",
  aiApiKey: "",
  aiModel: "",
  channelAllowlist: [],
  channelBlocklist: [],
  focusSession: null,
  sessionContext: {
    primaryTopic: "",
    watchedVideoTitles: [],
    approvedSubtopics: [],
    updatedAt: 0
  },
  savedDistractions: 0,
  classificationCache: {},
  history: [],
  lastKnownLockState: false
};

const videoCache = new FocusAIClassifier.VideoClassificationCache(chrome.storage.local);

async function readState() {
  const d = await chrome.storage.local.get(DEFAULTS);
  return d;
}

const parseTime = s => {
  const [h, m] = String(s || "0:0").split(":").map(Number);
  return (isNaN(h) ? 0 : h) * 60 + (isNaN(m) ? 0 : m);
};

/**
 * Pure evaluation of whether the scheduled Focus Lock is active at a given time.
 * Handles same-day windows and overnight windows crossing midnight.
 */
function scheduleIsActive(s, now = new Date()) {
  if (!s || !s.scheduleEnabled) return false;
  const days = Array.isArray(s.scheduleDays) ? s.scheduleDays : [];
  const cur = now.getHours() * 60 + now.getMinutes();
  const a = parseTime(s.scheduleStart);
  const b = parseTime(s.scheduleEnd);
  const d = now.getDay();

  if (a === b) return days.includes(d);
  if (a < b) return days.includes(d) && cur >= a && cur < b;
  // Overnight schedule spanning midnight:
  return (days.includes(d) && cur >= a) || (days.includes((d + 6) % 7) && cur < b);
}

function elapsed(s, now = Date.now()) {
  if (!s) return 0;
  return Math.max(0, (s.elapsedBeforeRun || 0) + (s.status === "running" ? Math.max(0, now - s.segmentStartedAt) : 0));
}

/**
 * Returns current state:
 * - lockActive: Authority for content blocking. True ONLY when schedule is active.
 * - session: The Study Stopwatch state. Completely independent of lockActive.
 */
async function policyState(now = new Date()) {
  const s = await readState();
  const lockActive = scheduleIsActive(s, now);
  return {
    lockActive,
    scheduledActive: lockActive,
    active: lockActive, // Compatibility alias for policy engine: blocking authority is lockActive
    session: s.focusSession,
    sessionContext: s.sessionContext,
    savedDistractions: s.savedDistractions || 0,
    settings: s,
    lockReason: lockActive
      ? "Scheduled Focus Lock is active"
      : "Focus Lock is inactive"
  };
}

async function broadcastPolicyChange() {
  try {
    const tabs = await chrome.tabs.query({ url: "https://www.youtube.com/*" });
    for (const t of tabs) {
      if (t.id) {
        chrome.tabs.sendMessage(t.id, { type: "FOCUS_POLICY_CHANGED" }).catch(() => {});
      }
    }
  } catch {}
}

/**
 * State reconciliation engine for Scheduled Focus Lock.
 * Detects transitions (inactive -> active or active -> inactive) and notifies tabs.
 */
async function reconcileScheduleState(now = new Date()) {
  const s = await readState();
  const currentlyActive = scheduleIsActive(s, now);
  const lastKnown = s.lastKnownLockState ?? false;

  if (currentlyActive !== lastKnown) {
    await chrome.storage.local.set({ lastKnownLockState: currentlyActive });
    await broadcastPolicyChange();
  }
  return currentlyActive;
}

// ==================================================
// SYSTEM A: STUDY STOPWATCH
// Independent study-tracking feature.
// Does NOT activate, deactivate, or alter Focus Lock.
// ==================================================
async function sessionAction(action, objective) {
  const s = await readState();
  let x = s.focusSession;
  let ctx = s.sessionContext || FocusAIClassifier.createDefaultSessionContext("");
  const now = Date.now();

  if (action === "start") {
    if (x && ["running", "paused"].includes(x.status)) {
      throw new Error("A study session is already active.");
    }
    const sessionObjective = typeof objective === "string" ? objective.trim().slice(0, 160) : "";
    x = {
      id: crypto.randomUUID(),
      objective: sessionObjective,
      startAt: now,
      segmentStartedAt: now,
      elapsedBeforeRun: 0,
      status: "running",
      updatedAt: now
    };
    const anchorTopic = sessionObjective || s.activeStudyTopic || "";
    ctx = FocusAIClassifier.createDefaultSessionContext(anchorTopic);
  } else if (action === "pause") {
    if (!x || x.status !== "running") {
      throw new Error("No running study session to pause.");
    }
    x.elapsedBeforeRun = elapsed(x, now);
    x.status = "paused";
    x.updatedAt = now;
  } else if (action === "resume") {
    if (!x || x.status !== "paused") {
      throw new Error("No paused study session to resume.");
    }
    x.segmentStartedAt = now;
    x.status = "running";
    x.updatedAt = now;
  } else if (action === "finish" || action === "cancel") {
    if (!x || !["running", "paused"].includes(x.status)) {
      throw new Error("No active study session to finish.");
    }
    const dur = elapsed(x, now);
    const record = {
      id: x.id,
      objective: x.objective || "Untitled session",
      startAt: x.startAt,
      endAt: now,
      activeDurationMs: dur,
      pausedDurationMs: Math.max(0, now - x.startAt - dur),
      status: action === "finish" ? "completed" : "cancelled",
      updatedAt: now
    };
    const h = s.history || [];
    if (!h.some(r => r.id === record.id)) {
      h.unshift(record);
    }
    s.history = h.slice(0, 1000);
    x = null;
    ctx = FocusAIClassifier.createDefaultSessionContext(s.activeStudyTopic || s.objective || "");
  } else {
    throw new Error(`Unknown session action: ${action}`);
  }

  await chrome.storage.local.set({
    focusSession: x,
    sessionContext: ctx,
    history: s.history || []
  });
  // Notice: Stopwatch actions DO NOT broadcast policy changes because they do not affect Focus Lock!
  return policyState();
}

// ==================================================
// SYSTEM B: SCHEDULED FOCUS LOCK - 3-LAYER CLASSIFICATION PIPELINE
// Content blocking is enforced ONLY when Focus Lock is active.
// ==================================================
async function classifyVideo(meta = {}, isShort = false, options = {}) {
  const isWatchPage = options.isWatchPage !== false;
  await reconcileScheduleState();
  const p = await policyState();

  // Layer 1: Fast Metadata & Intent Prefilter (Zero-Latency)
  const prefilter = focusPrefilterVideo({
    active: p.lockActive,
    meta,
    isShort,
    settings: p.settings
  });
  if (prefilter.handled) {
    return {
      category: prefilter.category,
      decision: prefilter.decision,
      source: prefilter.source,
      activeTopic: p.sessionContext?.primaryTopic || p.settings.activeStudyTopic || p.session?.objective || ""
    };
  }

  const signals = prefilter.signals;
  const rawCtx = p.sessionContext || FocusAIClassifier.createDefaultSessionContext("");
  const effectiveTopic =
    rawCtx.primaryTopic ||
    p.session?.objective ||
    p.settings.activeStudyTopic ||
    p.settings.objective ||
    "";
  const effectiveCtx = {
    ...rawCtx,
    primaryTopic: effectiveTopic
  };

  const topicHash = FocusAIClassifier.hashSessionTopic(effectiveCtx);

  // Layer 2 Cache Lookup
  const cached = await videoCache.get(signals.videoId, topicHash, signals.url);
  if (cached) {
    return {
      ...cached,
      activeTopic: effectiveCtx.primaryTopic
    };
  }

  // Custom Backend AI endpoint if configured
  const backend = (p.settings.backendUrl || "").trim().replace(/\/+$/, "");
  if (backend) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    try {
      const resp = await fetch(`${backend}/classify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: signals.url,
          videoId: signals.videoId,
          title: signals.title,
          channel: signals.channel,
          description: signals.descriptionSnippet,
          transcriptSnippet: signals.transcriptSnippet,
          categoryId: signals.categoryId,
          isShort: !!isShort,
          objective: effectiveCtx.primaryTopic,
          sessionContext: effectiveCtx
        }),
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!resp.ok) {
        throw new Error(`Backend returned HTTP status ${resp.status}`);
      }

      const json = await resp.json();
      const cat = String(json.category || "").toUpperCase();
      if (!["EDUCATIONAL", "CORE_EDUCATIONAL", "EDUTAINMENT", "ENTERTAINMENT", "DISTRACTION", "MIXED", "UNCERTAIN", "TOPIC_DRIFT"].includes(cat)) {
        throw new Error(`Unexpected category: "${cat}"`);
      }

      const decision = focusEvaluatePolicy({
        active: p.lockActive,
        isShort: !!isShort,
        category: cat,
        topicRelevance: json.topicRelevance || null,
        settings: p.settings,
        failed: false,
        channel: signals.channel
      });
      if (json.reason) decision.reason = json.reason;

      const result = {
        category: cat,
        topicRelevance: json.topicRelevance || null,
        inferredTopic: json.inferredTopic || FocusAIClassifier.extractTopicFromTitle(signals.title),
        decision,
        source: "backend_ai"
      };
      await videoCache.set(signals.videoId, topicHash, result, signals.url);
      return { ...result, activeTopic: effectiveCtx.primaryTopic };
    } catch (err) {
      clearTimeout(timeout);
      const decision = focusEvaluatePolicy({
        active: p.lockActive,
        isShort: !!isShort,
        settings: p.settings,
        failed: true,
        channel: signals.channel
      });
      return {
        category: "FAILURE",
        decision,
        source: "backend_failure_fallback",
        error: err.message,
        activeTopic: effectiveCtx.primaryTopic
      };
    }
  }

  // Layer 2: Dual-Stage AI Classification (LLM if configured on watch page, with local semantic fallback)
  let semanticResult = null;
  let source = "local_semantic";

  const hasLLM =
    isWatchPage &&
    p.settings.aiProvider &&
    p.settings.aiProvider !== "local" &&
    String(p.settings.aiApiKey || "").trim().length > 0;

  if (hasLLM) {
    try {
      semanticResult = await FocusAIClassifier.callLLMProvider({
        meta: signals,
        sessionContext: effectiveCtx,
        settings: p.settings
      });
      source = `ai_${p.settings.aiProvider}`;
    } catch {
      semanticResult = null;
    }
  }

  if (!semanticResult) {
    semanticResult = FocusAIClassifier.evaluateTopicRelevanceLocal({
      meta: signals,
      tier: prefilter.tier,
      sessionContext: effectiveCtx,
      settings: p.settings
    });
  }

  const decision = focusEvaluatePolicy({
    active: p.lockActive,
    isShort: !!isShort,
    category: semanticResult.contentType,
    topicRelevance: semanticResult.topicRelevance,
    settings: p.settings,
    failed: false,
    channel: signals.channel
  });

  if (semanticResult.reason && decision.action !== "BLOCK") {
    decision.reason = semanticResult.reason;
  }

  // Update rolling Session Context on allowed watch-page videos (auto-anchors if empty)
  let updatedTopic = effectiveCtx.primaryTopic;
  if (isWatchPage && decision.action === "ALLOW") {
    const nextCtx = FocusAIClassifier.updateSessionContextWithAllowedVideo(effectiveCtx, signals.title);
    updatedTopic = nextCtx.primaryTopic;
    await chrome.storage.local.set({ sessionContext: nextCtx });
  }

  const finalResult = {
    category: semanticResult.contentType,
    topicRelevance: semanticResult.topicRelevance,
    inferredTopic: semanticResult.inferredTopic,
    decision,
    source
  };

  await videoCache.set(signals.videoId, topicHash, finalResult, signals.url);
  return { ...finalResult, activeTopic: updatedTopic };
}

// Lifecycle listeners
chrome.runtime.onInstalled.addListener(async () => {
  const s = await chrome.storage.local.get(null);
  if (!("scheduleEnabled" in s)) {
    await chrome.storage.local.set(DEFAULTS);
  }
  chrome.alarms.create("focus-schedule", { periodInMinutes: 1 });
  await reconcileScheduleState();
});

chrome.runtime.onStartup.addListener(async () => {
  chrome.alarms.create("focus-schedule", { periodInMinutes: 1 });
  await reconcileScheduleState();

  const s = await readState();
  if (s.focusSession && s.focusSession.status === "running") {
    const x = s.focusSession;
    const now = Date.now();
    const lastHeartbeat = x.updatedAt || x.segmentStartedAt || x.startAt;
    const additionalTime = Math.min(Math.max(0, lastHeartbeat - x.segmentStartedAt), 60000);
    x.elapsedBeforeRun = (x.elapsedBeforeRun || 0) + additionalTime;
    x.status = "paused";
    x.updatedAt = now;
    await chrome.storage.local.set({ focusSession: x });
  }
});

chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name === "focus-schedule") {
    await reconcileScheduleState();

    const s = await readState();
    if (s.focusSession && s.focusSession.status === "running") {
      s.focusSession.updatedAt = Date.now();
      await chrome.storage.local.set({ focusSession: s.focusSession });
    }
  }
});

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  (async () => {
    if (!m || typeof m.type !== "string") throw new Error("Invalid message format");

    if (m.type === "GET_STATE") {
      await reconcileScheduleState();
      const p = await policyState();
      const s = await readState();
      const analytics = computeFocusAnalytics({
        history: s.history || [],
        currentSession: s.focusSession,
        savedDistractions: s.savedDistractions || 0,
        now: Date.now()
      });
      return {
        ok: true,
        ...p,
        history: s.history || [],
        analytics
      };
    }

    if (m.type === "SESSION_ACTION") {
      const p = await sessionAction(m.action, m.objective);
      return { ok: true, ...p };
    }

    if (m.type === "SET_STUDY_TOPIC") {
      const topic = String(m.topic || "").trim().slice(0, 160);
      const s = await readState();
      const nextCtx = FocusAIClassifier.createDefaultSessionContext(topic);
      await chrome.storage.local.set({
        activeStudyTopic: topic,
        sessionContext: nextCtx
      });
      await broadcastPolicyChange();
      return { ok: true, activeStudyTopic: topic, sessionContext: nextCtx };
    }

    if (m.type === "APPROVE_SUBTOPIC") {
      const s = await readState();
      const rawCtx = s.sessionContext || FocusAIClassifier.createDefaultSessionContext(s.activeStudyTopic || s.session?.objective || "");
      const nextCtx = FocusAIClassifier.addApprovedSubtopic(rawCtx, m.subtopic || m.title, m.title || "");
      await chrome.storage.local.set({ sessionContext: nextCtx });

      // Cache approval for this video under updated topicHash
      const newHash = FocusAIClassifier.hashSessionTopic(nextCtx);
      if (m.videoId) {
        await videoCache.set(m.videoId, newHash, {
          category: "CORE_EDUCATIONAL",
          topicRelevance: "B",
          inferredTopic: m.subtopic || m.title || "",
          decision: { action: "ALLOW", reason: "Approved by user for current study session" },
          source: "user_approved"
        }, m.url || "");
      }
      await broadcastPolicyChange();
      return { ok: true, sessionContext: nextCtx };
    }

    if (m.type === "LOG_SAVED_DISTRACTION") {
      const s = await readState();
      const nextCount = (Number(s.savedDistractions) || 0) + 1;
      await chrome.storage.local.set({ savedDistractions: nextCount });
      return { ok: true, savedDistractions: nextCount };
    }

    if (m.type === "CLASSIFY") {
      const res = await classifyVideo(m.meta || {}, !!m.isShort, {
        isWatchPage: m.isWatchPage !== false
      });
      return { ok: true, ...res };
    }

    if (m.type === "SAVE_SETTINGS") {
      await reconcileScheduleState();
      const p = await policyState();

      // ==================================================
      // SETTINGS PROTECTION:
      // While Focus Lock is active, settings cannot be changed.
      // ==================================================
      if (p.lockActive) {
        throw new Error("Settings are protected and cannot be changed while scheduled Focus Lock is active.");
      }

      const old = await readState();
      const v = m.settings || {};
      const nextTopic = typeof v.activeStudyTopic === "string"
        ? v.activeStudyTopic.trim().slice(0, 160)
        : (old.activeStudyTopic || "");

      const next = {
        ...old,
        ...v,
        activeStudyTopic: nextTopic,
        dailyTargetMinutes: Math.max(5, Math.min(1440, Number(v.dailyTargetMinutes) || 120)),
        scheduleDays: Array.isArray(v.scheduleDays)
          ? v.scheduleDays.map(Number).filter(n => n >= 0 && n <= 6)
          : [1, 2, 3, 4, 5],
        backendUrl: String(v.backendUrl || "").trim(),
        aiProvider: String(v.aiProvider || "local").trim().toLowerCase(),
        aiApiKey: String(v.aiApiKey || "").trim(),
        aiModel: String(v.aiModel || "").trim(),
        edutainmentPolicy: ["allow", "friction", "block"].includes(v.edutainmentPolicy) ? v.edutainmentPolicy : "allow"
      };

      if (nextTopic !== (old.activeStudyTopic || "")) {
        next.sessionContext = FocusAIClassifier.createDefaultSessionContext(nextTopic);
      }

      await chrome.storage.local.set(next);
      await reconcileScheduleState();
      const updated = await policyState();
      return { ok: true, ...updated };
    }

    throw new Error(`Unknown message type: ${m.type}`);
  })()
    .then(reply)
    .catch(e => reply({ ok: false, error: e.message || "Unexpected error" }));

  return true;
});