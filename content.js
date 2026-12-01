// FOCUS Digital Companion 2.0 - Content Script (YouTube)
// Layer 1 Metadata Extraction + Layer 3 Smart Friction Intervention & Feed Filtering

(() => {
  if (window.__focusLoaded) return;
  window.__focusLoaded = true;

  let lastUrl = location.href;
  let lastEvaluatedKey = "";
  let lastLoggedBlockKey = "";
  let queued = false;
  let frictionTimer = null;
  const processed = new WeakMap();
  let playbackGuardMode = "none"; // "none" | "block" | "friction"

  const GENRE_TO_CATEGORY_ID = {
    "music": "10",
    "sports": "17",
    "gaming": "20",
    "comedy": "23",
    "entertainment": "24",
    "education": "27",
    "science & technology": "28",
    "science & tech": "28"
  };

  function stopBlockedPlayback(resetTime = true) {
    document.querySelectorAll("video, audio").forEach(media => {
      try {
        media.pause();
        if (resetTime) media.currentTime = 0;
      } catch {}
    });
    try { document.getElementById("movie_player")?.pauseVideo?.(); } catch {}
    if (resetTime) {
      try { document.getElementById("movie_player")?.stopVideo?.(); } catch {}
    }
  }

  // Intercept play attempts while content is blocked or paused for friction
  document.addEventListener("play", event => {
    if (playbackGuardMode !== "none" && event.target instanceof HTMLMediaElement) {
      try {
        event.target.pause();
        if (playbackGuardMode === "block") event.target.currentTime = 0;
      } catch {}
    }
  }, true);

  const isShortUrl = u => {
    try {
      return new URL(u, location.origin).pathname.startsWith("/shorts/");
    } catch {
      return false;
    }
  };

  const isWatchPage = () => {
    const p = location.pathname;
    return p === "/watch" || p.startsWith("/shorts/");
  };

  const videoId = u => {
    try {
      const x = new URL(u, location.origin);
      return x.pathname.startsWith("/shorts/") ? x.pathname.split("/")[2] : x.searchParams.get("v");
    } catch {
      return null;
    }
  };

  function extractCategoryId() {
    try {
      const playerCategory = window.ytInitialPlayerResponse?.microformat?.playerMicroformatRenderer?.category;
      if (playerCategory) {
        const mapped = GENRE_TO_CATEGORY_ID[String(playerCategory).toLowerCase().trim()];
        if (mapped) return mapped;
      }
    } catch {}

    const genreMeta = document.querySelector("meta[itemprop='genre']")?.content;
    if (genreMeta) {
      const mapped = GENRE_TO_CATEGORY_ID[genreMeta.toLowerCase().trim()];
      if (mapped) return mapped;
    }
    return "";
  }

  function extractTranscriptSnippet() {
    const segments = document.querySelectorAll("ytd-transcript-segment-renderer .segment-text");
    if (segments.length > 0) {
      const text = Array.from(segments)
        .slice(0, 12)
        .map(el => el.textContent?.trim() || "")
        .filter(Boolean)
        .join(" ");
      if (text) return text.slice(0, 500);
    }

    const captions = document.querySelectorAll(".ytp-caption-segment");
    if (captions.length > 0) {
      return Array.from(captions)
        .map(el => el.textContent?.trim() || "")
        .filter(Boolean)
        .join(" ")
        .slice(0, 500);
    }
    return "";
  }

  function currentMeta() {
    const title =
      document.querySelector("ytd-watch-metadata h1 yt-formatted-string, h1 yt-formatted-string, #title h1, h1.ytd-watch-metadata")?.textContent?.trim() ||
      document.querySelector("meta[name='title']")?.content ||
      document.title.replace(/ - YouTube$/, "").trim();

    const channel =
      document.querySelector("#owner #channel-name, ytd-video-owner-renderer #channel-name, ytd-channel-name")?.textContent?.trim() ||
      document.querySelector("meta[itemprop='author']")?.content ||
      "";

    const rawDesc =
      document.querySelector("#description-inline-expander, #description, meta[name='description']")?.textContent?.trim() ||
      document.querySelector("meta[name='description']")?.content ||
      "";

    return {
      url: location.href,
      videoId: videoId(location.href),
      title,
      channel,
      categoryId: extractCategoryId(),
      descriptionSnippet: rawDesc.slice(0, 300),
      description: rawDesc.slice(0, 300),
      transcriptSnippet: extractTranscriptSnippet(),
      isShort: isShortUrl(location.href)
    };
  }

  function clearFrictionTimer() {
    if (frictionTimer) {
      clearInterval(frictionTimer);
      frictionTimer = null;
    }
  }

  function removeOverlay() {
    clearFrictionTimer();
    const el = document.getElementById("focus-companion-block");
    if (el) el.remove();
  }

  function ensureOverlayRoot() {
    let el = document.getElementById("focus-companion-block");
    if (!el) {
      el = document.createElement("div");
      el.id = "focus-companion-block";
      el.style.cssText =
        "position:fixed;inset:0;z-index:2147483647;background:rgba(11,18,32,0.96);color:#e7edf7;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased;backdrop-filter:blur(6px)";
      document.documentElement.append(el);
    }
    return el;
  }

  function showBlockOverlay(reason) {
    clearFrictionTimer();
    const el = ensureOverlayRoot();

    const box = document.createElement("div");
    box.style.cssText = "max-width:480px;background:#121d30;border:1px solid #26354e;border-radius:16px;padding:32px 28px;box-shadow:0 20px 40px rgba(0,0,0,0.5)";

    const badge = document.createElement("div");
    badge.textContent = "FOCUS LOCK ACTIVE";
    badge.style.cssText = "display:inline-block;background:#7c5cff;color:#fff;font-size:11px;font-weight:700;letter-spacing:1px;padding:4px 10px;border-radius:99px;margin-bottom:16px";
    box.appendChild(badge);

    const heading = document.createElement("h2");
    heading.textContent = "Stay on your goal";
    heading.style.cssText = "font-size:22px;margin:0 0 12px;color:#fff";
    box.appendChild(heading);

    const reasonBox = document.createElement("p");
    reasonBox.textContent = reason || "Distraction blocked during focus session.";
    reasonBox.style.cssText = "font-size:14px;color:#cbd5e1;background:#0b1424;border:1px solid #33435e;border-radius:8px;padding:12px 14px;margin:16px 0;line-height:1.5";
    box.appendChild(reasonBox);

    const backBtn = document.createElement("button");
    backBtn.textContent = "Return to YouTube Home";
    backBtn.style.cssText = "border:1px solid #35445e;border-radius:10px;padding:10px 16px;background:#1b2940;color:#eaf0fa;font-weight:600;font-size:13px;cursor:pointer;margin-bottom:14px";
    backBtn.onclick = () => {
      location.href = "https://www.youtube.com/";
    };
    box.appendChild(backBtn);

    const slogan = document.createElement("p");
    slogan.textContent = "“Block distractions, not learning.”";
    slogan.style.cssText = "font-size:12px;color:#9caec8;font-style:italic;margin:0";
    box.appendChild(slogan);

    el.replaceChildren(box);
  }

  function showFrictionOverlay({ meta, result }) {
    clearFrictionTimer();
    const el = ensureOverlayRoot();
    const currentTopic = result.activeTopic || "your study session";

    const box = document.createElement("div");
    box.style.cssText = "max-width:500px;background:#121d30;border:1px solid #35445e;border-radius:16px;padding:30px 28px;box-shadow:0 20px 40px rgba(0,0,0,0.55)";

    const badge = document.createElement("div");
    badge.textContent = "TOPIC DRIFT CHECK";
    badge.style.cssText = "display:inline-block;background:#f59e0b;color:#0b1220;font-size:11px;font-weight:800;letter-spacing:1px;padding:4px 10px;border-radius:99px;margin-bottom:14px";
    box.appendChild(badge);

    const heading = document.createElement("h2");
    heading.textContent = "Is this part of your study session?";
    heading.style.cssText = "font-size:20px;margin:0 0 12px;color:#fff";
    box.appendChild(heading);

    const promptText = document.createElement("p");
    promptText.style.cssText = "font-size:14px;color:#cbd5e1;background:#0b1424;border:1px solid #33435e;border-radius:10px;padding:14px 16px;margin:14px 0;line-height:1.55";
    promptText.append("This video looks outside your current study topic (");
    const strongTopic = document.createElement("strong");
    strongTopic.textContent = currentTopic;
    strongTopic.style.color = "#fff";
    promptText.append(strongTopic, "). Is it part of your study session?");
    box.appendChild(promptText);

    const btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:18px";

    let secondsLeft = 5;
    const yesBtn = document.createElement("button");
    yesBtn.textContent = `Yes, Add to Session Topic (${secondsLeft}s)`;
    yesBtn.disabled = true;
    yesBtn.style.cssText = "border:1px solid #7c5cff;border-radius:10px;padding:11px 16px;background:#7c5cff;color:#fff;font-weight:650;font-size:13px;cursor:not-allowed;opacity:0.65";

    const noBtn = document.createElement("button");
    noBtn.textContent = "No, Go Back";
    noBtn.style.cssText = "border:1px solid #35445e;border-radius:10px;padding:11px 16px;background:#1b2940;color:#eaf0fa;font-weight:650;font-size:13px;cursor:pointer";

    frictionTimer = setInterval(() => {
      secondsLeft -= 1;
      if (secondsLeft <= 0) {
        clearFrictionTimer();
        yesBtn.disabled = false;
        yesBtn.textContent = "Yes, Add to Session Topic";
        yesBtn.style.cursor = "pointer";
        yesBtn.style.opacity = "1";
      } else {
        yesBtn.textContent = `Yes, Add to Session Topic (${secondsLeft}s)`;
      }
    }, 1000);

    yesBtn.onclick = async () => {
      if (yesBtn.disabled) return;
      try {
        await chrome.runtime.sendMessage({
          type: "APPROVE_SUBTOPIC",
          videoId: meta.videoId,
          url: meta.url,
          title: meta.title,
          subtopic: result.inferredTopic || meta.title
        });
      } catch {}
      playbackGuardMode = "none";
      removeOverlay();
      document.querySelectorAll("video").forEach(v => {
        try { v.play(); } catch {}
      });
    };

    noBtn.onclick = async () => {
      try {
        await chrome.runtime.sendMessage({ type: "LOG_SAVED_DISTRACTION" });
      } catch {}
      playbackGuardMode = "none";
      removeOverlay();
      if (history.length > 1) {
        history.back();
      } else {
        location.href = "https://www.youtube.com/";
      }
    };

    btnRow.appendChild(yesBtn);
    btnRow.appendChild(noBtn);
    box.appendChild(btnRow);
    el.replaceChildren(box);
  }

  async function evaluatePage(force = false) {
    if (!isWatchPage()) {
      playbackGuardMode = "none";
      lastEvaluatedKey = "";
      removeOverlay();
      return;
    }

    const meta = currentMeta();
    const key = `${meta.videoId || ""}::${meta.title || ""}::${location.href}`;
    if (!force && key === lastEvaluatedKey) return;
    if (!meta.title && !meta.isShort) return;
    lastEvaluatedKey = key;

    try {
      const r = await chrome.runtime.sendMessage({
        type: "CLASSIFY",
        meta,
        isShort: meta.isShort,
        isWatchPage: true
      });

      if (!r || !r.ok) return;

      const action = r.decision?.action || "ALLOW";
      if (action === "BLOCK") {
        playbackGuardMode = "block";
        showBlockOverlay(r.decision.reason);
        stopBlockedPlayback(true);
        if (lastLoggedBlockKey !== key) {
          lastLoggedBlockKey = key;
          chrome.runtime.sendMessage({ type: "LOG_SAVED_DISTRACTION" }).catch(() => {});
        }
      } else if (action === "FRICTION") {
        playbackGuardMode = "friction";
        stopBlockedPlayback(false);
        showFrictionOverlay({ meta, result: r });
      } else {
        playbackGuardMode = "none";
        removeOverlay();
      }
    } catch {}
  }

  async function cardCheck(card) {
    if (!(card instanceof Element) || processed.get(card) === location.href) return;
    const a = card.querySelector('a[href*="/watch"], a[href*="/shorts/"]');
    if (!a) return;

    const titleEl = card.querySelector("#video-title, [title], h3");
    const channelEl = card.querySelector("#channel-name, ytd-channel-name, .ytd-channel-name");
    const meta = {
      url: a.href,
      videoId: videoId(a.href),
      title: titleEl?.getAttribute("title") || titleEl?.textContent?.trim() || "",
      channel: channelEl?.textContent?.trim() || "",
      descriptionSnippet: card.querySelector("#description-text")?.textContent?.trim()?.slice(0, 300) || ""
    };

    const cardIsShort = isShortUrl(a.href) || Boolean(card.closest("ytd-reel-shelf-renderer, ytd-rich-shelf-renderer[is-shorts]"));
    if (!meta.videoId && !cardIsShort) return;
    processed.set(card, location.href);

    try {
      const r = await chrome.runtime.sendMessage({
        type: "CLASSIFY",
        meta,
        isShort: cardIsShort,
        isWatchPage: false
      });

      if (r && r.ok) {
        const action = r.decision?.action || "ALLOW";
        if (action === "BLOCK") {
          card.style.outline = "2px solid rgba(239, 68, 68, 0.7)";
          card.style.opacity = "0.28";
          card.style.borderRadius = "10px";
        } else if (action === "FRICTION") {
          card.style.outline = "2px solid rgba(245, 158, 11, 0.65)";
          card.style.opacity = "0.55";
          card.style.borderRadius = "10px";
        } else {
          card.style.outline = "";
          card.style.opacity = "";
        }
        card.dataset.focusDecision = action;
        card.title = `[FOCUS] ${r.decision.reason}`;
      }
    } catch {}
  }

  function scan(forcePage = false) {
    if (queued && !forcePage) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        playbackGuardMode = "none";
        lastEvaluatedKey = "";
        removeOverlay();
      }
      document.querySelectorAll(
        "ytd-video-renderer, ytd-compact-video-renderer, ytd-rich-item-renderer, ytd-grid-video-renderer, ytd-reel-item-renderer, yt-lockup-view-model"
      ).forEach(cardCheck);
      evaluatePage(forcePage);
    });
  }

  // Observe dynamic DOM updates
  new MutationObserver(() => scan(false)).observe(document.documentElement, { childList: true, subtree: true });

  // SPA navigation events
  window.addEventListener("popstate", () => scan(true));
  window.addEventListener("yt-navigate-finish", () => scan(true));
  window.addEventListener("yt-page-data-updated", () => scan(true));

  // Background policy update broadcasts
  chrome.runtime.onMessage.addListener(msg => {
    if (msg && msg.type === "FOCUS_POLICY_CHANGED") {
      playbackGuardMode = "none";
      lastEvaluatedKey = "";
      removeOverlay();
      scan(true);
    }
  });

  // Initial scan
  scan(true);
})();