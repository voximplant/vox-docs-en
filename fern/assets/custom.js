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
