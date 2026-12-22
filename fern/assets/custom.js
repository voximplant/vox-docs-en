(function () {
  function setAccordionState(shouldOpen) {
    var root = document.getElementById("capabilities-accordion-root");
    if (!root) return;

    var details = root.querySelectorAll("details");
    details.forEach(function (item) {
      item.open = shouldOpen;
    });
  }

  function findAccordionForTarget(target) {
    if (!target) return null;

    var tag = (target.tagName || "").toLowerCase();
    if (tag === "details") return target;

    if (typeof target.closest === "function") {
      var parentDetails = target.closest("details");
      if (parentDetails) return parentDetails;
    }

    var sibling = target.nextElementSibling;
    while (sibling) {
      if ((sibling.tagName || "").toLowerCase() === "details") {
        return sibling;
      }
      sibling = sibling.nextElementSibling;
    }

    return null;
  }

  function isFernAccordionTrigger(button) {
    if (!button || typeof button.click !== "function") return false;
    if (button.closest && button.closest(".fern-code-block")) return false;
    if (button.getAttribute("aria-haspopup")) return false;

    var label = (button.getAttribute("aria-label") || button.textContent || "").trim();
    if (/report incorrect code/i.test(label)) return false;

    return true;
  }

  function clickFernAccordionForTarget(target) {
    if (!target) return false;

    var sibling = target.nextElementSibling;
    while (sibling) {
      var buttons =
        sibling.querySelectorAll &&
        sibling.querySelectorAll(
          'button[aria-expanded="false"], [role="button"][aria-expanded="false"]'
        );
      if (buttons && buttons.length) {
        for (var i = 0; i < buttons.length; i += 1) {
          if (isFernAccordionTrigger(buttons[i])) {
            buttons[i].click();
            return true;
          }
        }
      }
      sibling = sibling.nextElementSibling;
    }

    return false;
  }

  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === "function") {
      return window.CSS.escape(value);
    }
    return String(value).replace(/["\\]/g, "\\$&");
  }

  function getHashId() {
    var hash = window.location.hash;
    if (!hash || hash.length < 2) return "";

    return decodeURIComponent(hash.slice(1));
  }

  function findVoxEngineTabMarker(id, target) {
    if (target) {
      if (target.matches && target.matches("[data-voxengine-tab]")) return target;
      var inline = target.querySelector && target.querySelector("[data-voxengine-tab]");
      if (inline) return inline;
    }

    return document.querySelector('[data-voxengine-tab-anchor="' + cssEscape(id) + '"]');
  }

  function findTabButtonById(tabId) {
    var escaped = cssEscape(tabId);
    var selectors = [
      '[role="tab"][id="' + escaped + '"]',
      '[role="tab"][data-value="' + escaped + '"]',
      '[role="tab"][aria-controls="' + escaped + '"]',
      'button[id="' + escaped + '"]',
      'button[data-value="' + escaped + '"]',
      'button[value="' + escaped + '"]',
    ];

    for (var i = 0; i < selectors.length; i += 1) {
      var hit = document.querySelector(selectors[i]);
      if (hit) return hit;
    }

    return null;
  }

  function findTabButtonNearMarker(marker, label) {
    var map = marker && marker.closest && marker.closest("[data-voxengine-tab-map]");
    var root = map && map.nextElementSibling;
    var buttons = root
      ? root.querySelectorAll('[role="tab"], button')
      : document.querySelectorAll('[role="tab"], button');
    var wanted = String(label || "").trim().toLowerCase();
    if (!wanted) return null;

    for (var i = 0; i < buttons.length; i += 1) {
      if (String(buttons[i].textContent || "").trim().toLowerCase() === wanted) {
        return buttons[i];
      }
    }

    return null;
  }

  function activateVoxEngineTab(marker) {
    if (!marker) return false;

    var tabId = marker.getAttribute("data-voxengine-tab");
    var label = marker.getAttribute("data-voxengine-tab-label");
    var button = (tabId && findTabButtonById(tabId)) || findTabButtonNearMarker(marker, label);

    if (!button || button.getAttribute("aria-selected") === "true") {
      return false;
    }

    button.click();
    return true;
  }

  function openAccordionForTarget(target) {
    if (!target) return false;

    var accordion = findAccordionForTarget(target);
    if (accordion) {
      accordion.open = true;
      return true;
    }

    return clickFernAccordionForTarget(target);
  }

  function openAccordionForHash() {
    var id = getHashId();
    if (!id) return;

    var target = document.getElementById(id);
    var marker = findVoxEngineTabMarker(id, target);
    var activatedTab = activateVoxEngineTab(marker);

    window.setTimeout(function () {
      var nextTarget = document.getElementById(id) || target;
      if (!nextTarget) return;

      openAccordionForTarget(nextTarget);
      if (activatedTab && typeof nextTarget.scrollIntoView === "function") {
        nextTarget.scrollIntoView({ block: "start" });
      }
    }, activatedTab ? 100 : 0);
  }

  function scheduleOpenAccordionForHash() {
    [0, 100, 300, 700, 1500, 2500].forEach(function (delay) {
      setTimeout(openAccordionForHash, delay);
    });
  }

  // Preserve inherited fragments on retired author-page redirects.
  var legacySections = {
    "/platform/getting-started": ["buy-a-phone-number", "create-a-routing-rule", "create-a-scenario", "create-an-application", "create-users"],
    "/voice-ai/overview": ["direct-agent-and-real-time-connectors"],
    "/voice-ai/getting-started": ["pipeline-architectures"]
  };

  function openLegacySection() {
    if (window.location.hash) return;
    var allowed = legacySections[window.location.pathname.replace(/\/$/, "")];
    if (!allowed) return;
    var url = new URL(window.location.href);
    var values = url.searchParams.getAll("legacy-section");
    if (values.length !== 1 || allowed.indexOf(values[0]) === -1) return;
    var target = document.getElementById(values[0]);
    if (!target) return;
    url.hash = values[0];
    window.history.replaceState(window.history.state, "", url.href);
    target.scrollIntoView({ block: "start" });
    scheduleOpenAccordionForHash();
  }

  function scheduleLegacySection() {
    [0, 100, 300, 700, 1500, 2500].forEach(function (delay) {
      window.setTimeout(openLegacySection, delay);
    });
  }

  function installVoxEngineTocHandler() {
    document.addEventListener("click", function (event) {
      var anchor = event.target.closest("a[href*='#']");
      if (anchor) {
        scheduleOpenAccordionForHash();
      }
    });
  }

  function initHashHandlers() {
    window.addEventListener("hashchange", scheduleOpenAccordionForHash);
    document.addEventListener("astro:page-load", scheduleLegacySection);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scheduleLegacySection);
    else scheduleLegacySection();

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", scheduleOpenAccordionForHash);
    } else {
      scheduleOpenAccordionForHash();
    }
  }

  document.addEventListener("click", function (event) {
    var button = event.target.closest("[data-capabilities-accordion-action]");
    if (button) {
      var action = button.getAttribute("data-capabilities-accordion-action");
      if (action === "expand") {
        setAccordionState(true);
      }
      if (action === "collapse") {
        setAccordionState(false);
      }
      return;
    }

  });

  installVoxEngineTocHandler();
  initHashHandlers();
})();

(function () {
  const platformOrigin = "https://manage.voximplant.com";
  const storageKey = "voximplant.docs.campaign";
  const utmKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
  const linkSelector = "a[href]";

  const query = new URLSearchParams(window.location.search);
  let campaign = new URLSearchParams();
  for (const key of utmKeys) {
    const value = query.get(key);
    if (value) campaign.set(key, value);
  }

  try {
    if (campaign.size) {
      sessionStorage.setItem(storageKey, campaign.toString());
    } else {
      campaign = new URLSearchParams(sessionStorage.getItem(storageKey));
    }
  } catch {
    // The current page's campaign still works when storage is blocked.
  }

  if (!campaign.size) return;

  function forwardUtms(link) {
    let destination;
    try {
      destination = new URL(link.getAttribute("href"), document.baseURI);
    } catch {
      return;
    }
    if (destination.protocol !== "https:" || destination.origin !== platformOrigin) return;

    const originalHref = destination.href;
    for (const key of utmKeys) {
      const value = campaign.get(key);
      if (value && !destination.searchParams.has(key)) {
        destination.searchParams.set(key, value);
      }
    }
    if (destination.href !== originalHref) link.setAttribute("href", destination.href);
  }

  function updateLinks(root) {
    if (root.matches(linkSelector)) forwardUtms(root);
    root.querySelectorAll(linkSelector).forEach(forwardUtms);
  }

  // Fern can mount or rewrite anchors during client-side navigation.
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes" && record.target.matches(linkSelector)) {
        forwardUtms(record.target);
      }
      for (const node of record.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) updateLinks(node);
      }
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributeFilter: ["href"],
  });
  updateLinks(document.documentElement);
})();

(function () {
  const resetTimers = new WeakMap();

  document.addEventListener("click", async function (event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
    const link = event.target.closest("a.sdk-reference-permalink");
    if (!link || !navigator.clipboard?.writeText) return;

    event.preventDefault();
    const url = new URL(link.href);
    url.search = "";
    try {
      await navigator.clipboard.writeText(url.href);
    } catch {
      // Copy can be refused by the browser. The permalink still works as a link.
      if (link.isConnected) window.location.hash = url.hash;
      return;
    }

    const status = link.nextElementSibling;
    link.setAttribute("data-copied", "");
    if (status) status.textContent = "Link copied";
    clearTimeout(resetTimers.get(link));
    resetTimers.set(link, setTimeout(function () {
      link.removeAttribute("data-copied");
      if (status) status.textContent = "";
    }, 2000));
  }, { capture: true }); // Handle the permalink before Astro's client-side router.
})();

(function () {
  // CSS cannot split Shiki collisions: light keywords share a color with
  // operators, and dark methods share a color with punctuation. This painter
  // only classifies existing code-block spans, writes idempotent attributes,
  // and never observes its own attribute updates.
  var KEYWORDS = {
    await: 1, const: 1, let: 1, var: 1, function: 1, return: 1, if: 1, else: 1,
    for: 1, while: 1, do: 1, switch: 1, case: 1, break: 1, continue: 1, new: 1,
    class: 1, import: 1, export: 1, from: 1, default: 1, async: 1, try: 1,
    catch: 1, finally: 1, throw: 1, typeof: 1, instanceof: 1, in: 1, of: 1,
    true: 1, false: 1, null: 1, undefined: 1, this: 1, void: 1, yield: 1,
    static: 1, extends: 1, super: 1, debugger: 1, with: 1,
    def: 1, None: 1, True: 1, False: 1, elif: 1, pass: 1, lambda: 1, as: 1,
    and: 1, or: 1, not: 1, is: 1, then: 1, fi: 1, done: 1, esac: 1
  };
  var painting = false;
  var scheduled = false;
  var BLOCK = ".fern-code-block, .fern-endpoint-request-snippet, .fern-endpoint-response-snippet";

  function trim(text) {
    return String(text || "").replace(/^\s+|\s+$/g, "");
  }

  function isComment(text) {
    var t = trim(text);
    return t.indexOf("//") === 0 || t.indexOf("/*") === 0 || t.indexOf("*/") !== -1 || /^\*\s/.test(t) || /^#(?!\{)/.test(t);
  }

  function isString(text) {
    var t = trim(text);
    return /^['"`]/.test(t) || /['"`]$/.test(t) || t === "`";
  }

  function identName(text) {
    var t = trim(text).replace(/^\./, "").replace(/:$/, "");
    return /^[A-Za-z_$][\w$]*$/.test(t) ? t : "";
  }

  function neighbor(trimmed, index, step) {
    for (var i = index + step; i >= 0 && i < trimmed.length; i += step) {
      if (trimmed[i]) return trimmed[i];
    }
    return "";
  }

  // The original Shiki light color is the reliable signal for tokens that the
  // text alone cannot identify, such as the middle of a multi-line string.
  var SHIKI_STRING = "rgb(34, 134, 58)";
  var SHIKI_COMMENT = "rgb(194, 195, 197)";
  var SHIKI_JSON_KEY = /rgb\(211, 47, 47\).*--shiki-dark:\s*#F8F8F8/i;

  function shikiStyle(span) {
    return span.getAttribute("style") || span.getAttribute("data-fern-style") || "";
  }

  function classify(trimmed, index, style) {
    var t = trimmed[index];
    if (!t) return "plain";
    if (SHIKI_JSON_KEY.test(style)) return "property";
    if (style.indexOf(SHIKI_COMMENT) !== -1) return "comment";
    if (style.indexOf(SHIKI_STRING) !== -1) {
      var follower = neighbor(trimmed, index, 1);
      return follower.charAt(0) === ":" ? "property" : "string";
    }
    if (isComment(t) && !isString(t)) return "comment";
    if (isString(t)) {
      var afterString = neighbor(trimmed, index, 1);
      if (afterString === ":" || afterString.charAt(0) === ":") return "property";
      return "string";
    }
    if (KEYWORDS[t]) return "keyword";
    if (t === "," || t === "=>") return "muted";
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(t) || /^0x[0-9a-f]+$/i.test(t)) {
      return "plain";
    }

    var name = identName(t);
    if (!name) return "plain";

    var next = neighbor(trimmed, index, 1);
    var prev = neighbor(trimmed, index, -1);
    var called = next.charAt(0) === "(";
    var afterDot = prev === "." || t.charAt(0) === ".";
    var keyed = t.charAt(t.length - 1) === ":" || next.charAt(0) === ":";
    var objectKey = keyed && (prev === "" || prev === "{" || prev === "," || prev.charAt(prev.length - 1) === "{" || prev.charAt(prev.length - 1) === ",");
    var pascal = /^[A-Z]/.test(name);

    if (t.charAt(0) === "." && pascal) return "plain";
    if (called || t.charAt(0) === ".") return "method";
    if (next === "." || next.charAt(0) === ".") {
      // Anything accessed with a dot is an object or a class.
      return "type";
    }
    if (pascal && afterDot) return "plain";
    if (pascal) return "type";
    if (objectKey) return "property";
    return "plain";
  }

  function tokenSpans(line) {
    var candidates = line.querySelectorAll("[data-fern-style], span[style]");
    var spans = [];
    for (var i = 0; i < candidates.length; i += 1) {
      var el = candidates[i];
      if (el.querySelector && el.querySelector("[data-fern-style], span[style]")) continue;
      spans.push(el);
    }
    return spans;
  }

  function paintLine(line) {
    var spans = tokenSpans(line);
    var count = spans.length;
    if (!count) return;
    var trimmed = new Array(count);
    for (var i = 0; i < count; i += 1) trimmed[i] = trim(spans[i].textContent || "");
    for (var s = 0; s < count; s += 1) {
      var span = spans[s];
      var src = span.textContent || "";
      if (span.getAttribute("data-vox-src") === src) continue;
      span.setAttribute("data-vox-token", classify(trimmed, s, shikiStyle(span)));
      span.setAttribute("data-vox-src", src);
    }
  }

  function paintBlock(block) {
    var lines = block.querySelectorAll(".code-block-line");
    if (!lines.length) {
      paintLine(block);
      return;
    }
    for (var l = 0; l < lines.length; l += 1) paintLine(lines[l]);
  }

  var pending = [];

  function enqueue(block) {
    if (!block || pending.indexOf(block) !== -1) return;
    pending.push(block);
  }

  function collectBlocks(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.matches && node.matches(BLOCK)) enqueue(node);
    else if (node.closest) enqueue(node.closest(BLOCK));
    if (!node.querySelectorAll) return;
    var nested = node.querySelectorAll(BLOCK);
    for (var i = 0; i < nested.length; i += 1) enqueue(nested[i]);
  }

  function paintPending() {
    if (painting) return;
    painting = true;
    try {
      if (!pending.length) {
        collectBlocks(document.documentElement);
      }
      var blocks = pending;
      pending = [];
      for (var i = 0; i < blocks.length; i += 1) {
        if (blocks[i] && blocks[i].isConnected) paintBlock(blocks[i]);
      }
    } finally {
      painting = false;
    }
  }

  function schedule(node) {
    if (node) collectBlocks(node);
    if (scheduled || painting) return;
    scheduled = true;
    requestAnimationFrame(function () {
      scheduled = false;
      paintPending();
    });
  }

  collectBlocks(document.documentElement);
  paintPending();
  document.addEventListener("astro:page-load", function () { schedule(document.documentElement); });
  document.addEventListener("astro:after-swap", function () { schedule(document.documentElement); });

  var observer = new MutationObserver(function (records) {
    if (painting) return;
    var found = false;
    for (var i = 0; i < records.length; i += 1) {
      var added = records[i].addedNodes;
      for (var j = 0; j < added.length; j += 1) {
        collectBlocks(added[j]);
        found = true;
      }
    }
    if (found && pending.length) schedule();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
