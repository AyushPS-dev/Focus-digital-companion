const test = require("node:test");
const assert = require("node:assert/strict");
const {
  focusMockClassify,
  focusEvaluatePolicy,
  classifyContentTier,
  focusPrefilterVideo
} = require("../policy.js");
const {
  hashSessionTopic,
  createDefaultSessionContext,
  addApprovedSubtopic,
  evaluateTopicRelevanceLocal,
  VideoClassificationCache
} = require("../ai_classifier.js");

test("policy: Educational video on current study objective is allowed", () => {
  const meta = {
    title: "Calculus 1 - Full College Course",
    channel: "freeCodeCamp.org",
    description: "Learn Calculus 1 in this full college course."
  };
  const category = focusMockClassify(meta);
  assert.equal(category, "EDUCATIONAL");

  const decision = focusEvaluatePolicy({
    active: true,
    isShort: false,
    category,
    settings: { mixedPolicy: "block", uncertainPolicy: "block" }
  });
  assert.equal(decision.action, "ALLOW");
  assert.match(decision.reason, /educational/i);
});

test("policy: Educational video from different subject than focus objective is allowed", () => {
  // User's focus objective is calculus, but they are watching a biology lecture
  const meta = {
    title: "Human Anatomy & Physiology: Crash Course Biology",
    channel: "CrashCourse",
    description: "Hank introduces you to the complex anatomy of the human body."
  };
  const category = focusMockClassify(meta);
  assert.equal(category, "EDUCATIONAL");

  const decision = focusEvaluatePolicy({
    active: true,
    isShort: false,
    category,
    settings: { mixedPolicy: "block", uncertainPolicy: "block" }
  });
  assert.equal(decision.action, "ALLOW");
  assert.match(decision.reason, /educational/i);
});

test("policy: Entertainment video is blocked during active focus", () => {
  const meta = {
    title: "GTA 5 Best Funny Moments Gameplay & Fails",
    channel: "GamerVids",
    description: "Watch hilarious gaming gameplay and prank moments."
  };
  const category = focusMockClassify(meta);
  assert.equal(category, "ENTERTAINMENT");

  const decision = focusEvaluatePolicy({
    active: true,
    isShort: false,
    category,
    settings: { mixedPolicy: "block", uncertainPolicy: "block" }
  });
  assert.equal(decision.action, "BLOCK");
  assert.match(decision.reason, /entertainment/i);
});

test("policy: Mixed content policy respects settings (block vs allow)", () => {
  const meta = {
    title: "Learn Python while watching funny memes and gameplay",
    channel: "CodeMeme",
    description: "Coding tutorial comedy parody"
  };
  const category = focusMockClassify(meta);
  assert.equal(category, "MIXED");

  const blockDecision = focusEvaluatePolicy({
    active: true,
    isShort: false,
    category,
    settings: { mixedPolicy: "block" }
  });
  assert.equal(blockDecision.action, "BLOCK");

  const allowDecision = focusEvaluatePolicy({
    active: true,
    isShort: false,
    category,
    settings: { mixedPolicy: "allow" }
  });
  assert.equal(allowDecision.action, "ALLOW");
});

test("policy: Uncertain content policy respects settings (block vs allow)", () => {
  const meta = {
    title: "Random Ambiguous Video Title Without Clear Signals",
    channel: "SomeUnknownChannel",
    description: ""
  };
  const category = focusMockClassify(meta);
  assert.equal(category, "UNCERTAIN");

  const blockDecision = focusEvaluatePolicy({
    active: true,
    isShort: false,
    category,
    settings: { uncertainPolicy: "block" }
  });
  assert.equal(blockDecision.action, "BLOCK");

  const allowDecision = focusEvaluatePolicy({
    active: true,
    isShort: false,
    category,
    settings: { uncertainPolicy: "allow" }
  });
  assert.equal(allowDecision.action, "ALLOW");
});

test("policy: MANDATORY - All YouTube Shorts are blocked during active focus, even educational Shorts", () => {
  const educationalShortMeta = {
    title: "Learn Calculus derivatives in 30 seconds! #shorts",
    channel: "Khan Academy",
    description: "Quick calculus revision tutorial"
  };
  const category = focusMockClassify(educationalShortMeta);
  assert.equal(category, "EDUCATIONAL");

  // Even though category is EDUCATIONAL, isShort: true MUST force BLOCK!
  const decision = focusEvaluatePolicy({
    active: true,
    isShort: true,
    category,
    settings: { mixedPolicy: "allow", uncertainPolicy: "allow" }
  });
  assert.equal(decision.action, "BLOCK");
  assert.match(decision.reason, /shorts are blocked/i);
});

test("policy: Channel allowlist does NOT override the Shorts rule", () => {
  const shortMeta = {
    title: "3Blue1Brown Linear Algebra Short",
    channel: "3Blue1Brown",
    description: "Visual math short"
  };
  const category = focusMockClassify(shortMeta);

  // 3Blue1Brown is on the allowlist
  const decision = focusEvaluatePolicy({
    active: true,
    isShort: true,
    category,
    channel: "3Blue1Brown",
    allowlist: ["3Blue1Brown"],
    settings: {}
  });
  assert.equal(decision.action, "BLOCK");
  assert.match(decision.reason, /shorts are blocked/i);
});

test("policy: Channel allowlist permits long-form videos even if uncertain", () => {
  const longFormMeta = {
    title: "Special Member Announcement",
    channel: "Khan Academy",
    description: "General channel announcement"
  };
  const category = focusMockClassify(longFormMeta);

  const decision = focusEvaluatePolicy({
    active: true,
    isShort: false,
    category,
    channel: "Khan Academy",
    allowlist: ["Khan Academy"],
    settings: { uncertainPolicy: "block" }
  });
  assert.equal(decision.action, "ALLOW");
  assert.match(decision.reason, /allowlist/i);
});

test("policy: Channel blocklist blocks long-form videos", () => {
  const meta = {
    title: "Educational Lecture on Physics",
    channel: "BannedStreamer",
    description: "Physics class"
  };
  const category = focusMockClassify(meta);

  const decision = focusEvaluatePolicy({
    active: true,
    isShort: false,
    category,
    channel: "BannedStreamer",
    blocklist: ["BannedStreamer"],
    settings: {}
  });
  assert.equal(decision.action, "BLOCK");
  assert.match(decision.reason, /blocklist/i);
});

test("policy: Classification failure respects failurePolicy setting", () => {
  const blockDecision = focusEvaluatePolicy({
    active: true,
    isShort: false,
    failed: true,
    settings: { failurePolicy: "block" }
  });
  assert.equal(blockDecision.action, "BLOCK");
  assert.match(blockDecision.reason, /classification failed/i);

  const allowDecision = focusEvaluatePolicy({
    active: true,
    isShort: false,
    failed: true,
    settings: { failurePolicy: "allow" }
  });
  assert.equal(allowDecision.action, "ALLOW");
  assert.match(allowDecision.reason, /classification failed/i);
});

test("policy: When focus is inactive, all videos and shorts are allowed", () => {
  const shortDecision = focusEvaluatePolicy({
    active: false,
    isShort: true,
    category: "ENTERTAINMENT"
  });
  assert.equal(shortDecision.action, "ALLOW");
  assert.match(shortDecision.reason, /inactive/i);

  const videoDecision = focusEvaluatePolicy({
    active: false,
    isShort: false,
    category: "ENTERTAINMENT"
  });
  assert.equal(videoDecision.action, "ALLOW");
  assert.match(videoDecision.reason, /inactive/i);
});

test("3-layer: Educational vs Non-educational tier classification and clickbait prefilter", () => {
  const coreEdu = classifyContentTier({
    title: "Binary Search Trees - Full Lecture",
    channel: "Abdul Bari",
    descriptionSnippet: "Learn BST insertion and deletion algorithms",
    categoryId: "27"
  });
  assert.equal(coreEdu, "CORE_EDUCATIONAL");

  const edutainment = classifyContentTier({
    title: "Why No One Can Solve This Math Problem",
    channel: "Veritasium",
    descriptionSnippet: "Exploring the Collatz conjecture"
  });
  assert.equal(edutainment, "EDUTAINMENT");

  const clickbait = focusPrefilterVideo({
    active: true,
    isShort: false,
    meta: {
      videoId: "cb123",
      title: "I Survived 24 Hours In A Haunted Mansion!",
      channel: "VloggerX",
      categoryId: "24"
    }
  });
  assert.equal(clickbait.handled, true);
  assert.equal(clickbait.category, "DISTRACTION");
  assert.equal(clickbait.decision.action, "BLOCK");

  const strictEdutainment = focusEvaluatePolicy({
    active: true,
    isShort: false,
    category: "EDUTAINMENT",
    settings: { edutainmentPolicy: "block" }
  });
  assert.equal(strictEdutainment.action, "BLOCK");
});

test("3-layer: Prerequisite and adjacent sub-topic allowance without false positives", () => {
  const sessionContext = {
    primaryTopic: "Binary Search Trees",
    watchedVideoTitles: ["Binary Search Tree Insertion & Traversal"],
    approvedSubtopics: []
  };

  // Switching to Recursion or C++ Pointers while studying Binary Search Trees
  const recursionResult = evaluateTopicRelevanceLocal({
    meta: {
      videoId: "rec1",
      title: "Recursion Explained Simply",
      channel: "freeCodeCamp.org",
      descriptionSnippet: "Understanding base cases and recursive call stacks"
    },
    tier: "CORE_EDUCATIONAL",
    sessionContext
  });
  assert.equal(recursionResult.topicRelevance, "B");

  const recursionDecision = focusEvaluatePolicy({
    active: true,
    isShort: false,
    category: recursionResult.contentType,
    topicRelevance: recursionResult.topicRelevance
  });
  assert.equal(recursionDecision.action, "ALLOW");

  const pointersResult = evaluateTopicRelevanceLocal({
    meta: {
      videoId: "ptr1",
      title: "C++ Pointers and Memory Allocation Tutorial",
      channel: "TheCherno",
      descriptionSnippet: "How pointers work in C++"
    },
    tier: "CORE_EDUCATIONAL",
    sessionContext
  });
  assert.equal(pointersResult.topicRelevance, "B");
});

test("3-layer: Educational topic drift triggers Friction Overlay and approval persists", () => {
  const sessionContext = createDefaultSessionContext("Binary Search Trees");

  const driftResult = evaluateTopicRelevanceLocal({
    meta: {
      videoId: "hist1",
      title: "The Fall of the Roman Empire - Full Documentary",
      channel: "HistoryMatters",
      descriptionSnippet: "World history lecture on ancient Rome"
    },
    tier: "CORE_EDUCATIONAL",
    sessionContext
  });
  assert.equal(driftResult.topicRelevance, "C");

  const frictionDecision = focusEvaluatePolicy({
    active: true,
    isShort: false,
    category: driftResult.contentType,
    topicRelevance: driftResult.topicRelevance
  });
  assert.equal(frictionDecision.action, "FRICTION");

  // User clicks [Yes, Add to Session Topic]
  const updatedContext = addApprovedSubtopic(
    sessionContext,
    driftResult.inferredTopic,
    "The Fall of the Roman Empire - Full Documentary"
  );
  const reEvaluated = evaluateTopicRelevanceLocal({
    meta: {
      videoId: "hist1",
      title: "The Fall of the Roman Empire - Full Documentary",
      channel: "HistoryMatters",
      descriptionSnippet: "World history lecture on ancient Rome"
    },
    tier: "CORE_EDUCATIONAL",
    sessionContext: updatedContext
  });
  assert.equal(reEvaluated.topicRelevance, "B");
});

test("3-layer: VideoClassificationCache hits for evaluated videoIds and respects topicHash", async () => {
  const storeData = {};
  const mockStorage = {
    async get(defaults) {
      const res = {};
      for (const k of Object.keys(defaults)) {
        res[k] = storeData[k] !== undefined ? storeData[k] : defaults[k];
      }
      return res;
    },
    async set(items) {
      Object.assign(storeData, items);
    }
  };

  const cache = new VideoClassificationCache(mockStorage);
  const ctx1 = createDefaultSessionContext("Binary Search Trees");
  const hash1 = hashSessionTopic(ctx1);

  assert.equal(await cache.get("vid_bst_1", hash1), null);

  await cache.set("vid_bst_1", hash1, {
    category: "CORE_EDUCATIONAL",
    topicRelevance: "A",
    decision: { action: "ALLOW", reason: "On-topic" }
  });

  const hit = await cache.get("vid_bst_1", hash1);
  assert.ok(hit);
  assert.equal(hit.cached, true);
  assert.equal(hit.decision.action, "ALLOW");

  // Changing study topic produces a different hash -> cache miss
  const ctx2 = createDefaultSessionContext("Organic Chemistry");
  const hash2 = hashSessionTopic(ctx2);
  assert.notEqual(hash1, hash2);
  assert.equal(await cache.get("vid_bst_1", hash2), null);
});
