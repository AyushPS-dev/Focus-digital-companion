// FOCUS Digital Companion 2.0 - Layer 2 Dual-Stage AI Classifier, Topic Graph & Cache

(function (root) {
  const CACHE_STORAGE_KEY = "classificationCache";
  const CACHE_MAX_ENTRIES = 400;
  const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

  const DOMAIN_CLUSTERS = {
    cs_dsa: [
      "computer science", "programming", "coding", "software", "algorithm", "algorithms",
      "data structure", "data structures", "dsa", "binary search", "binary tree", "bst",
      "avl", "red black", "tree", "trees", "graph", "graphs", "bfs", "dfs", "dijkstra",
      "recursion", "recursive", "backtracking", "dynamic programming", "dp", "memoization",
      "linked list", "stack", "queue", "heap", "priority queue", "hash table", "hashmap",
      "sorting", "quicksort", "mergesort", "big o", "time complexity", "space complexity",
      "pointer", "pointers", "memory", "malloc", "c++", "cpp", "c language", "python",
      "java", "javascript", "typescript", "rust", "golang", "leetcode", "interview",
      "operating system", "os", "threads", "concurrency", "database", "sql", "nosql",
      "system design", "compiler", "networking", "tcp", "http", "web dev", "react", "node",
      "machine learning", "neural network", "deep learning", "ai", "git", "linux"
    ],
    math: [
      "math", "mathematics", "maths", "calculus", "precalculus", "derivative", "derivatives",
      "integral", "integrals", "integration", "differentiation", "limit", "limits",
      "algebra", "linear algebra", "matrix", "matrices", "vector", "vectors", "eigenvalue",
      "eigenvector", "differential equation", "ode", "pde", "probability", "statistics",
      "bayesian", "distribution", "regression", "trigonometry", "geometry", "topology",
      "number theory", "discrete math", "combinatorics", "set theory", "proof", "theorem",
      "fourier", "laplace", "multivariable"
    ],
    physics_eng: [
      "physics", "mechanics", "kinematics", "dynamics", "newton", "thermodynamics",
      "entropy", "electromagnetism", "electricity", "magnetism", "maxwell", "optics",
      "waves", "quantum", "relativity", "astrophysics", "astronomy", "circuit", "circuits",
      "electronics", "signal", "signals", "control system", "fluid mechanics", "statics",
      "engineering", "semiconductor", "transistor"
    ],
    chemistry: [
      "chemistry", "organic chemistry", "inorganic chemistry", "physical chemistry",
      "stoichiometry", "mole", "periodic table", "chemical bond", "covalent", "ionic",
      "thermochemistry", "enthalpy", "kinetics", "equilibrium", "acid", "base", "redox",
      "electrochemistry", "reaction mechanism", "stereochemistry", "spectroscopy"
    ],
    biology_med: [
      "biology", "cell", "cells", "mitosis", "meiosis", "dna", "rna", "genetics",
      "evolution", "anatomy", "physiology", "biochemistry", "protein", "enzyme",
      "metabolism", "neuroscience", "microbiology", "immunology", "ecology", "pathology",
      "pharmacology", "medicine", "cardiology", "neet"
    ],
    econ_finance: [
      "economics", "microeconomics", "macroeconomics", "supply", "demand", "inflation",
      "gdp", "monetary policy", "fiscal policy", "finance", "accounting", "valuation",
      "investing", "portfolio", "derivatives", "options", "corporate finance", "game theory"
    ],
    history_humanities: [
      "history", "world history", "ancient", "medieval", "renaissance", "roman empire",
      "world war", "civilization", "revolution", "philosophy", "ethics", "epistemology",
      "psychology", "cognitive", "sociology", "political science", "geopolitics",
      "literature", "geography"
    ],
    languages: [
      "grammar", "vocabulary", "english", "spanish", "french", "german", "japanese",
      "mandarin", "chinese", "linguistics", "pronunciation", "ielts", "toefl", "writing"
    ]
  };

  function hashString(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function hashSessionTopic(sessionContext = {}) {
    const primary = String(sessionContext.primaryTopic || "").trim().toLowerCase();
    const approved = Array.isArray(sessionContext.approvedSubtopics)
      ? sessionContext.approvedSubtopics.map(x => String(x).trim().toLowerCase()).sort().join("|")
      : "";
    return hashString(`${primary}::${approved}`);
  }

  function extractTopicFromTitle(title = "") {
    return String(title || "")
      .replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
      .replace(/\s*[|\-–—:]\s*(full course|lecture\s*\d*|part\s*\d+|episode\s*\d+|ep\.?\s*\d+|tutorial|explained|crash course|one shot|#shorts).*$/i, "")
      .replace(/#\S+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 100);
  }

  function createDefaultSessionContext(primaryTopic = "") {
    return {
      primaryTopic: String(primaryTopic || "").trim().slice(0, 160),
      watchedVideoTitles: [],
      approvedSubtopics: [],
      updatedAt: Date.now()
    };
  }

  function updateSessionContextWithAllowedVideo(ctx, title, maxHistory = 10) {
    const next = {
      primaryTopic: String(ctx?.primaryTopic || "").trim(),
      watchedVideoTitles: Array.isArray(ctx?.watchedVideoTitles) ? [...ctx.watchedVideoTitles] : [],
      approvedSubtopics: Array.isArray(ctx?.approvedSubtopics) ? [...ctx.approvedSubtopics] : [],
      updatedAt: Date.now()
    };

    const cleanTitle = String(title || "").trim();
    if (cleanTitle) {
      if (!next.primaryTopic) {
        next.primaryTopic = extractTopicFromTitle(cleanTitle) || cleanTitle.slice(0, 100);
      }
      if (!next.watchedVideoTitles.includes(cleanTitle)) {
        next.watchedVideoTitles.push(cleanTitle);
        if (next.watchedVideoTitles.length > maxHistory) {
          next.watchedVideoTitles = next.watchedVideoTitles.slice(-maxHistory);
        }
      }
    }
    return next;
  }

  function addApprovedSubtopic(ctx, subtopic, title = "") {
    const next = updateSessionContextWithAllowedVideo(ctx, title);
    const cleanSub = String(subtopic || extractTopicFromTitle(title) || title || "").trim().slice(0, 120);
    if (cleanSub && !next.approvedSubtopics.some(s => s.toLowerCase() === cleanSub.toLowerCase())) {
      next.approvedSubtopics.push(cleanSub);
      if (next.approvedSubtopics.length > 30) {
        next.approvedSubtopics = next.approvedSubtopics.slice(-30);
      }
    }
    return next;
  }

  function tokenize(text) {
    const stop = new Set([
      "the", "and", "for", "with", "that", "this", "from", "into", "your", "how",
      "what", "why", "when", "where", "which", "video", "lecture", "tutorial",
      "course", "full", "explained", "part", "class", "lesson", "learn", "study",
      "introduction", "intro", "guide", "basics", "advanced", "complete"
    ]);
    return String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9+.#\s]/g, " ")
      .split(/\s+/)
      .filter(t => t.length >= 2 && !stop.has(t));
  }

  function detectDomains(text) {
    const lower = ` ${String(text || "").toLowerCase()} `;
    const matched = [];
    for (const [domain, keywords] of Object.entries(DOMAIN_CLUSTERS)) {
      let hits = 0;
      for (const kw of keywords) {
        const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const rx = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i");
        if (rx.test(lower)) hits++;
      }
      if (hits > 0) matched.push({ domain, hits });
    }
    matched.sort((a, b) => b.hits - a.hits);
    return matched;
  }

  function jaccardSimilarity(tokensA, tokensB) {
    if (!tokensA.length || !tokensB.length) return 0;
    const setA = new Set(tokensA);
    const setB = new Set(tokensB);
    let intersection = 0;
    for (const t of setA) {
      if (setB.has(t)) intersection++;
    }
    const union = setA.size + setB.size - intersection;
    return union > 0 ? intersection / union : 0;
  }

  /**
   * Local Semantic & Prerequisite Graph Fallback.
   * Evaluates whether a video is:
   * (A) Directly on-topic
   * (B) A valid prerequisite, continuation, or adjacent sub-topic
   * (C) Educational but unrelated topic drift
   * (D) Distraction
   */
  function evaluateTopicRelevanceLocal({
    meta = {},
    tier = "UNCERTAIN",
    sessionContext = {},
    settings = {}
  }) {
    if (tier === "DISTRACTION") {
      return {
        contentType: "DISTRACTION",
        topicRelevance: "D",
        inferredTopic: extractTopicFromTitle(meta.title),
        reason: "Classified as entertainment or distraction"
      };
    }

    if (tier === "EDUTAINMENT" && settings.edutainmentPolicy === "block") {
      return {
        contentType: "EDUTAINMENT",
        topicRelevance: "D",
        inferredTopic: extractTopicFromTitle(meta.title),
        reason: "Edutainment content is blocked by your strictness settings"
      };
    }

    if (tier === "UNCERTAIN") {
      return {
        contentType: "UNCERTAIN",
        topicRelevance: null,
        inferredTopic: extractTopicFromTitle(meta.title),
        reason: "Content classification is uncertain"
      };
    }

    const primaryTopic = String(sessionContext.primaryTopic || "").trim();
    const watchedTitles = Array.isArray(sessionContext.watchedVideoTitles) ? sessionContext.watchedVideoTitles : [];
    const approvedSubtopics = Array.isArray(sessionContext.approvedSubtopics) ? sessionContext.approvedSubtopics : [];

    // If no session topic is anchored yet, this first verified educational video anchors it as (A)
    if (!primaryTopic) {
      return {
        contentType: tier,
        topicRelevance: "A",
        inferredTopic: extractTopicFromTitle(meta.title),
        reason: "Anchored as primary study topic for this session"
      };
    }

    const candidateText = `${meta.title || ""} ${meta.channel || ""} ${meta.descriptionSnippet || meta.description || ""} ${meta.transcriptSnippet || ""}`;
    const candidateTokens = tokenize(`${meta.title || ""} ${meta.descriptionSnippet || meta.description || ""}`);
    const anchorTokens = tokenize(`${primaryTopic} ${watchedTitles.slice(-5).join(" ")}`);

    // Check explicit user-approved subtopics
    for (const sub of approvedSubtopics) {
      const subTokens = tokenize(sub);
      if (jaccardSimilarity(candidateTokens, subTokens) >= 0.25 ||
          String(meta.title || "").toLowerCase().includes(sub.toLowerCase())) {
        return {
          contentType: tier,
          topicRelevance: "B",
          inferredTopic: sub,
          reason: `Matches approved session sub-topic "${sub}"`
        };
      }
    }

    // Direct token overlap -> (A) Directly on-topic
    const sim = jaccardSimilarity(candidateTokens, anchorTokens);
    if (sim >= 0.22) {
      return {
        contentType: tier,
        topicRelevance: "A",
        inferredTopic: extractTopicFromTitle(meta.title),
        reason: `Directly on-topic for "${primaryTopic}"`
      };
    }

    // Domain & Prerequisite Graph check -> (B) Valid prerequisite / adjacent sub-topic
    const anchorDomains = detectDomains(`${primaryTopic} ${watchedTitles.join(" ")} ${approvedSubtopics.join(" ")}`);
    const candidateDomains = detectDomains(candidateText);

    if (anchorDomains.length > 0 && candidateDomains.length > 0) {
      const anchorDomainSet = new Set(anchorDomains.map(d => d.domain));
      const sharedDomain = candidateDomains.find(d => anchorDomainSet.has(d.domain));
      if (sharedDomain) {
        return {
          contentType: tier,
          topicRelevance: "B",
          inferredTopic: extractTopicFromTitle(meta.title),
          reason: `Related prerequisite or sub-topic in ${sharedDomain.domain.replace("_", "/")} learning path`
        };
      }

      // Both have clear, disjoint academic domains -> (C) Topic drift
      return {
        contentType: tier,
        topicRelevance: "C",
        inferredTopic: extractTopicFromTitle(meta.title),
        reason: `Educational video appears outside your current study topic ("${primaryTopic}")`
      };
    }

    // If anchor has a clear domain and candidate is educational without matching it -> (C) Topic drift
    if (anchorDomains.length > 0 && candidateDomains.length === 0 && sim < 0.1) {
      return {
        contentType: tier,
        topicRelevance: "C",
        inferredTopic: extractTopicFromTitle(meta.title),
        reason: `Educational video appears outside your current study topic ("${primaryTopic}")`
      };
    }

    // Otherwise allow as adjacent/general educational (B)
    return {
      contentType: tier,
      topicRelevance: "B",
      inferredTopic: extractTopicFromTitle(meta.title),
      reason: `Allowed as part of your "${primaryTopic}" study session`
    };
  }

  function buildSemanticPrompt({ meta = {}, sessionContext = {} }) {
    const primaryTopic = sessionContext.primaryTopic || "General Study";
    const recentTitles = Array.isArray(sessionContext.watchedVideoTitles) && sessionContext.watchedVideoTitles.length > 0
      ? sessionContext.watchedVideoTitles.slice(-5).join("; ")
      : "None yet";
    const approved = Array.isArray(sessionContext.approvedSubtopics) && sessionContext.approvedSubtopics.length > 0
      ? sessionContext.approvedSubtopics.join(", ")
      : "None";

    return [
      `User is studying "${primaryTopic}" and has watched: [${recentTitles}].`,
      `Approved sub-topics: [${approved}].`,
      `Evaluate next YouTube video:`,
      `- Title: ${meta.title || ""}`,
      `- Channel: ${meta.channel || ""}`,
      `- CategoryId: ${meta.categoryId || "unknown"}`,
      `- Description: ${(meta.descriptionSnippet || meta.description || "").slice(0, 300)}`,
      `- Transcript snippet: ${(meta.transcriptSnippet || "").slice(0, 400)}`,
      ``,
      `1. Classify contentType as one of: CORE_EDUCATIONAL, EDUTAINMENT, DISTRACTION.`,
      `2. Classify topicRelevance as one of:`,
      `   - "A": Directly on-topic`,
      `   - "B": A valid prerequisite, continuation, or adjacent sub-topic in the same learning path (e.g. Recursion or C++ Pointers when studying Binary Search Trees)`,
      `   - "C": Educational but unrelated topic drift`,
      `   - "D": Distraction`,
      `Respond ONLY with valid JSON: {"contentType":"...","topicRelevance":"A|B|C|D","inferredTopic":"...","reason":"..."}`
    ].join("\n");
  }

  function parseLLMJson(rawText) {
    const cleaned = String(rawText || "")
      .trim()
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();
    const parsed = JSON.parse(cleaned);
    const contentType = String(parsed.contentType || "").toUpperCase();
    const topicRelevance = String(parsed.topicRelevance || "").toUpperCase();

    if (!["CORE_EDUCATIONAL", "EDUTAINMENT", "DISTRACTION"].includes(contentType)) {
      throw new Error(`Invalid contentType: ${contentType}`);
    }
    if (!["A", "B", "C", "D"].includes(topicRelevance)) {
      throw new Error(`Invalid topicRelevance: ${topicRelevance}`);
    }
    return {
      contentType,
      topicRelevance,
      inferredTopic: String(parsed.inferredTopic || "").trim().slice(0, 100),
      reason: String(parsed.reason || "").trim().slice(0, 200)
    };
  }

  async function callLLMProvider({ meta, sessionContext, settings, fetchImpl = fetch }) {
    const provider = String(settings.aiProvider || "local").toLowerCase();
    const apiKey = String(settings.aiApiKey || "").trim();
    if (!apiKey || provider === "local") {
      throw new Error("No AI provider API key configured");
    }

    const prompt = buildSemanticPrompt({ meta, sessionContext });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);

    try {
      if (provider === "gemini") {
        const model = String(settings.aiModel || "gemini-2.0-flash").trim();
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const resp = await fetchImpl(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: "application/json"
            }
          }),
          signal: controller.signal
        });
        if (!resp.ok) throw new Error(`Gemini HTTP ${resp.status}`);
        const json = await resp.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        return parseLLMJson(text);
      }

      if (provider === "openai" || provider === "groq") {
        const endpoint = provider === "groq"
          ? "https://api.groq.com/openai/v1/chat/completions"
          : "https://api.openai.com/v1/chat/completions";
        const defaultModel = provider === "groq" ? "llama-3.1-8b-instant" : "gpt-4o-mini";
        const model = String(settings.aiModel || defaultModel).trim();

        const resp = await fetchImpl(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            messages: [
              { role: "system", content: "You are a strict JSON classifier for a student focus extension." },
              { role: "user", content: prompt }
            ]
          }),
          signal: controller.signal
        });
        if (!resp.ok) throw new Error(`${provider} HTTP ${resp.status}`);
        const json = await resp.json();
        const text = json?.choices?.[0]?.message?.content || "";
        return parseLLMJson(text);
      }

      throw new Error(`Unsupported AI provider: ${provider}`);
    } finally {
      clearTimeout(timeout);
    }
  }

  class VideoClassificationCache {
    constructor(storageAdapter = null) {
      this.memory = new Map();
      this.storage = storageAdapter;
      this.loaded = false;
    }

    makeKey(videoId, topicHash, url = "") {
      const idPart = videoId ? String(videoId).trim() : hashString(url);
      return `${idPart}::${topicHash}`;
    }

    async ensureLoaded() {
      if (this.loaded || !this.storage) return;
      try {
        const data = await this.storage.get({ [CACHE_STORAGE_KEY]: {} });
        const raw = data[CACHE_STORAGE_KEY] || {};
        const now = Date.now();
        for (const [k, entry] of Object.entries(raw)) {
          if (entry && entry.expiresAt > now) {
            this.memory.set(k, entry);
          }
        }
      } catch {}
      this.loaded = true;
    }

    async get(videoId, topicHash, url = "") {
      await this.ensureLoaded();
      const key = this.makeKey(videoId, topicHash, url);
      const entry = this.memory.get(key);
      if (!entry) return null;
      if (entry.expiresAt <= Date.now()) {
        this.memory.delete(key);
        return null;
      }
      return { ...entry.value, cached: true };
    }

    async set(videoId, topicHash, value, url = "") {
      await this.ensureLoaded();
      const key = this.makeKey(videoId, topicHash, url);
      const entry = {
        value,
        updatedAt: Date.now(),
        expiresAt: Date.now() + CACHE_TTL_MS
      };
      this.memory.delete(key);
      this.memory.set(key, entry);

      // LRU eviction
      while (this.memory.size > CACHE_MAX_ENTRIES) {
        const oldestKey = this.memory.keys().next().value;
        this.memory.delete(oldestKey);
      }

      if (this.storage) {
        try {
          const obj = {};
          for (const [k, v] of this.memory.entries()) {
            obj[k] = v;
          }
          await this.storage.set({ [CACHE_STORAGE_KEY]: obj });
        } catch {}
      }
    }

    async clear() {
      this.memory.clear();
      if (this.storage) {
        try {
          await this.storage.set({ [CACHE_STORAGE_KEY]: {} });
        } catch {}
      }
    }
  }

  const exported = {
    CACHE_STORAGE_KEY,
    hashString,
    hashSessionTopic,
    extractTopicFromTitle,
    createDefaultSessionContext,
    updateSessionContextWithAllowedVideo,
    addApprovedSubtopic,
    detectDomains,
    evaluateTopicRelevanceLocal,
    buildSemanticPrompt,
    parseLLMJson,
    callLLMProvider,
    VideoClassificationCache
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  } else {
    root.FocusAIClassifier = exported;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
