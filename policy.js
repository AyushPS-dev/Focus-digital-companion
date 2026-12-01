// FOCUS Digital Companion 2.0 - Layer 1 Prefilter & Policy Engine

const EDU_CHANNEL_PATTERNS =
  /\b(khan academy|freecodecamp|free code camp|mit opencourseware|stanford online|harvard|3blue1brown|physics wallah|pw|unacademy|vedantu|byju|nptel|codewithharry|apna college|gate smashers|neso academy|organic chemistry tutor|professor leonard|numberphile|coursera|edx|computerphile|fireship|traversy media|neetcode|abdul bari|striver|take u forward|jenny's lectures|mycodeschool|ben eater|cs50|statquest|sentdex|corey schafer|tech with tim|programming with mosh|bro code|thenewboston)\b/i;

const EDUTAINMENT_CHANNEL_PATTERNS =
  /\b(veritasium|kurzgesagt|ted-ed|scishow|minutephysics|stand-up maths|mark rober|smartereveryday|vsauce|cgp grey|wendover productions|half as interesting|real engineering|tom scott|huberman lab|asapscience|crash course|crashcourse|polymatter|fern|lemmino|vox|johnny harris)\b/i;

const EDU_TOPIC_PATTERNS =
  /\b(lecture|lectures|tutorial|tutorials|explained|explanation|lesson|lessons|course|class\s*\d+|chapter\s*\d+|unit\s*\d+|revision|one shot|one-shot|concepts?|solved questions?|question practice|previous year questions?|pyq|notes|study|learn|learning|educational|education|how to solve|step by step|derivation|numericals?|lab practical|exam preparation|jee|neet|cbse|icse|ncert|gate|coding|programming|data structures?|algorithms?|binary search|binary tree|recursion|pointers?|linked list|dynamic programming|computer science|software engineering|web dev|javascript|typescript|python|c\+\+|rust|golang|java|mathematics|maths?|calculus|algebra|linear algebra|geometry|trigonometry|derivatives?|integrals?|physics|thermodynamics|quantum|chemistry|organic chemistry|biology|anatomy|biochemistry|genetics|astronomy|astrophysics|history|world history|geography|economics|macroeconomics|microeconomics|finance|philosophy|psychology|sociology|literature|grammar|english speaking|language learning|academic|thesis|research paper|walkthrough|crash course|guide|documentary|documentaries|leetcode|system design)\b/i;

const DISTRACTION_PATTERNS =
  /\b(gameplay|gaming|lets play|let's play|funny moments|comedy|stand up|prank|pranks|meme|memes|reaction|reacting|reacts to|roast|roasting|vlog|vlogs|daily vlog|highlights|montage|rank push|live stream|stream highlights|music video|official video|official audio|lyric video|trailer|movie scene|episode|sitcom|short film|fails|epic fail|trolling|skit|parody|tiktok compilation|bloopers|mukbang|unboxing|haul|gossip|drama|exposed|try not to laugh|speedrun|twitch clips|celebrity)\b/i;

const CLICKBAIT_CHALLENGE_PATTERNS =
  /\b(i tried|i survived|24 hours|100 days|last to leave|giving away|\$\d[\d,]*|crazy challenge|insane challenge|eating only|living like)\b/i;

/**
 * Normalizes raw YouTube metadata into structured Layer 1 signals.
 */
function extractPrefilterSignals(meta = {}) {
  const title = String(meta.title || "").trim();
  const channel = String(meta.channel || "").trim();
  const descriptionSnippet = String(meta.descriptionSnippet || meta.description || "").trim().slice(0, 300);
  const transcriptSnippet = String(meta.transcriptSnippet || "").trim().slice(0, 500);
  const categoryId = String(meta.categoryId || "").trim();
  const url = String(meta.url || "").trim();
  const videoId = String(meta.videoId || "").trim();
  const isShort = Boolean(meta.isShort) || /\/shorts\//i.test(url) || /#shorts\b/i.test(title);

  return {
    videoId,
    url,
    title,
    channel,
    descriptionSnippet,
    transcriptSnippet,
    categoryId,
    isShort
  };
}

/**
 * Classifies content into 3-tier educational/distraction taxonomy:
 * CORE_EDUCATIONAL | EDUTAINMENT | DISTRACTION | UNCERTAIN
 */
function classifyContentTier(meta = {}) {
  const s = extractPrefilterSignals(meta);
  const title = s.title.toLowerCase();
  const channel = s.channel.toLowerCase();
  const combinedText = `${title} ${s.descriptionSnippet.toLowerCase()} ${s.transcriptSnippet.toLowerCase()}`;

  const isCoreEduChannel = EDU_CHANNEL_PATTERNS.test(channel);
  const isEdutainmentChannel = EDUTAINMENT_CHANNEL_PATTERNS.test(channel);
  const hasEduSignals = EDU_TOPIC_PATTERNS.test(combinedText);
  const hasDistractionSignals = DISTRACTION_PATTERNS.test(title) || DISTRACTION_PATTERNS.test(channel);
  const hasClickbaitSignals = CLICKBAIT_CHALLENGE_PATTERNS.test(title);

  // YouTube categoryId priors: 27=Education, 28=Science & Tech; 10=Music, 17=Sports, 20=Gaming, 23=Comedy, 24=Entertainment
  const eduCatId = s.categoryId === "27" || s.categoryId === "28";
  const entCatId = ["10", "17", "20", "23", "24"].includes(s.categoryId);

  if (hasDistractionSignals && !hasEduSignals && !isCoreEduChannel) {
    return "DISTRACTION";
  }
  if (hasClickbaitSignals && !isCoreEduChannel && !hasEduSignals) {
    return "DISTRACTION";
  }
  if (entCatId && !hasEduSignals && !isCoreEduChannel && !isEdutainmentChannel) {
    return "DISTRACTION";
  }

  if (isCoreEduChannel && !hasDistractionSignals) {
    return "CORE_EDUCATIONAL";
  }
  if (isEdutainmentChannel || (hasEduSignals && (hasDistractionSignals || hasClickbaitSignals))) {
    return "EDUTAINMENT";
  }
  if (hasEduSignals || eduCatId) {
    return "CORE_EDUCATIONAL";
  }
  if (hasDistractionSignals || hasClickbaitSignals) {
    return "DISTRACTION";
  }
  return "UNCERTAIN";
}

/**
 * Deterministic local heuristic classifier based on visible YouTube metadata.
 * Preserved for backwards compatibility: returns EDUCATIONAL, ENTERTAINMENT, MIXED, or UNCERTAIN.
 */
function focusMockClassify(meta = {}) {
  const s = extractPrefilterSignals(meta);
  const title = s.title.toLowerCase();
  const channel = s.channel.toLowerCase();
  const description = s.descriptionSnippet.toLowerCase();
  const transcript = s.transcriptSnippet.toLowerCase();

  const edu =
    EDU_TOPIC_PATTERNS.test(title) ||
    EDU_TOPIC_PATTERNS.test(channel) ||
    EDU_TOPIC_PATTERNS.test(description) ||
    EDU_TOPIC_PATTERNS.test(transcript) ||
    EDU_CHANNEL_PATTERNS.test(channel) ||
    EDUTAINMENT_CHANNEL_PATTERNS.test(channel);

  const ent =
    DISTRACTION_PATTERNS.test(title) ||
    DISTRACTION_PATTERNS.test(channel) ||
    (CLICKBAIT_CHALLENGE_PATTERNS.test(title) && !edu);

  if (edu && ent) return "MIXED";
  if (edu) return "EDUCATIONAL";
  if (ent) return "ENTERTAINMENT";
  return "UNCERTAIN";
}

/**
 * Layer 1 Zero-Latency Prefilter.
 * Resolves Shorts, blocklists, allowlists, and obvious distractions before invoking Layer 2 AI.
 */
function focusPrefilterVideo({
  active = false,
  meta = {},
  isShort = false,
  settings = {}
}) {
  if (!active) {
    return {
      handled: true,
      category: "INACTIVE",
      decision: {
        action: "ALLOW",
        reason: "Focus Lock is inactive; normal playback allowed"
      },
      source: "prefilter"
    };
  }

  const signals = extractPrefilterSignals({ ...meta, isShort: isShort || meta.isShort });
  const channel = signals.channel;

  // MANDATORY: All YouTube Shorts are strictly blocked during active Focus Lock.
  if (signals.isShort) {
    return {
      handled: true,
      category: "SHORTS",
      decision: {
        action: "BLOCK",
        reason: "All YouTube Shorts are blocked while Focus Lock is active, including educational Shorts"
      },
      source: "prefilter_shorts"
    };
  }

  const normChannel = channel.toLowerCase();
  const blocklist = Array.isArray(settings.channelBlocklist) ? settings.channelBlocklist : [];
  if (normChannel && blocklist.some(b => String(b).trim().toLowerCase() === normChannel)) {
    return {
      handled: true,
      category: "BLOCKLISTED",
      decision: { action: "BLOCK", reason: `Channel "${channel}" is on your blocklist` },
      source: "channel_blocklist"
    };
  }

  const allowlist = Array.isArray(settings.channelAllowlist) ? settings.channelAllowlist : [];
  if (normChannel && allowlist.some(a => String(a).trim().toLowerCase() === normChannel)) {
    return {
      handled: true,
      category: "ALLOWLISTED",
      decision: { action: "ALLOW", reason: `Channel "${channel}" is on your allowlist` },
      source: "channel_allowlist"
    };
  }

  const tier = classifyContentTier(signals);
  if (tier === "DISTRACTION") {
    return {
      handled: true,
      category: "DISTRACTION",
      tier,
      decision: {
        action: "BLOCK",
        reason: "Entertainment or clickbait content is blocked during active Focus Lock"
      },
      source: "prefilter_distraction"
    };
  }

  return {
    handled: false,
    tier,
    signals
  };
}

/**
 * Evaluates the policy decision for a given video/page.
 * Authority: Focus Lock state (`active`).
 * Supports both legacy categories (EDUCATIONAL, ENTERTAINMENT, MIXED, UNCERTAIN)
 * and 3-layer pipeline tiers/relevance (CORE_EDUCATIONAL, EDUTAINMENT, DISTRACTION, TOPIC_DRIFT, A/B/C/D).
 */
function focusEvaluatePolicy({
  active = false,
  isShort = false,
  category = "UNCERTAIN",
  topicRelevance = null,
  settings = {},
  failed = false,
  channel = "",
  allowlist = null,
  blocklist = null
}) {
  if (!active) {
    return {
      action: "ALLOW",
      reason: "Focus Lock is inactive; normal browsing and playback allowed"
    };
  }

  // MANDATORY: All YouTube Shorts are strictly blocked during active Focus Lock.
  if (isShort) {
    return {
      action: "BLOCK",
      reason: "All YouTube Shorts are blocked while Focus Lock is active, including educational Shorts"
    };
  }

  // Channel blocklist check
  const normChannel = String(channel || "").trim().toLowerCase();
  const effectiveBlocklist = Array.isArray(blocklist) ? blocklist : (settings.channelBlocklist || []);
  if (normChannel && effectiveBlocklist.some(b => String(b).trim().toLowerCase() === normChannel)) {
    return { action: "BLOCK", reason: `Channel "${channel}" is on your blocklist` };
  }

  // Channel allowlist check (applies to long-form videos only)
  const effectiveAllowlist = Array.isArray(allowlist) ? allowlist : (settings.channelAllowlist || []);
  if (normChannel && effectiveAllowlist.some(a => String(a).trim().toLowerCase() === normChannel)) {
    return { action: "ALLOW", reason: `Channel "${channel}" is on your allowlist` };
  }

  // Handle classification failure
  if (failed) {
    const failureAction = (settings.failurePolicy || "block").toUpperCase();
    return {
      action: failureAction,
      reason: failureAction === "BLOCK"
        ? "Classification failed or backend unavailable; blocked by fallback policy"
        : "Classification failed or backend unavailable; allowed by fallback policy"
    };
  }

  // Layer 2 Topic Relevance evaluation (A, B, C, D)
  if (topicRelevance === "D") {
    return {
      action: "BLOCK",
      reason: "Distraction content is blocked during active Focus Lock"
    };
  }
  if (topicRelevance === "C") {
    return {
      action: "FRICTION",
      reason: "Educational video appears outside your current study topic"
    };
  }

  const mixedPref = settings.mixedPolicy || "block";
  const uncertainPref = settings.uncertainPolicy || "block";
  const edutainmentPref = settings.edutainmentPolicy || "allow";

  switch (category) {
    case "CORE_EDUCATIONAL":
    case "EDUCATIONAL":
      return {
        action: "ALLOW",
        reason: topicRelevance === "B"
          ? "Allowed: valid prerequisite or related sub-topic in your learning path"
          : "Educational content is allowed during active Focus Lock"
      };
    case "EDUTAINMENT":
      if (edutainmentPref === "block") {
        return {
          action: "BLOCK",
          reason: "Edutainment content is blocked by your strictness settings"
        };
      }
      if (edutainmentPref === "friction") {
        return {
          action: "FRICTION",
          reason: "Edutainment video detected; confirm if it belongs to your study session"
        };
      }
      return {
        action: "ALLOW",
        reason: "Edutainment content is allowed by policy"
      };
    case "TOPIC_DRIFT":
      return {
        action: "FRICTION",
        reason: "Educational video appears outside your current study topic"
      };
    case "DISTRACTION":
    case "ENTERTAINMENT":
      return {
        action: "BLOCK",
        reason: "Entertainment content is blocked during active Focus Lock"
      };
    case "MIXED":
      return {
        action: mixedPref.toUpperCase(),
        reason: mixedPref === "allow"
          ? "Mixed educational/entertainment content is allowed by policy"
          : "Mixed educational/entertainment content is blocked by policy"
      };
    case "UNCERTAIN":
    default:
      return {
        action: uncertainPref.toUpperCase(),
        reason: uncertainPref === "allow"
          ? "Uncertain content is allowed by policy"
          : "Uncertain content is blocked by policy"
      };
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    extractPrefilterSignals,
    classifyContentTier,
    focusMockClassify,
    focusPrefilterVideo,
    focusEvaluatePolicy
  };
}