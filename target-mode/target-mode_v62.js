(function installTargetMode() {
  if (window.__targetModeInstalled) return;
  window.__targetModeInstalled = true;

  var enabled = false;
  var layer = null;
  var hoverBox = null;
  var hoverLabel = null;
  var badge = null;
  var hoverTarget = null;
  var suppressClickUntil = 0;
  var observedDocuments = new Map();
  var selectedItems = [];
  var selectedElements = [];
  var selectedBoxes = [];

  var TARGET_MODE_ROOT_ATTR = "data-target-mode-root";
  var TARGET_MODE_IGNORE_ATTR = "data-target-mode-ignore";
  var TARGET_MODE_SCOPE_ATTR = "data-target-mode-scope";
  var DATA_INSPECT_PATH = "data-inspect-path";
  var DATA_INSPECT_LABEL = "data-inspect-label";
  var DATA_INSPECT_ELEMENT = "data-inspect-element";
  var DATA_INSPECT_DESCRIPTION = "data-inspect-description";
  var DATA_INSPECT_ASSOCIATED_TEXT = "data-inspect-associated-text";
  var MIN_USEFUL_RECT_SIZE = 4;
  var MAX_LABEL_WIDTH = 320;
  var INTERACTIVE_SELECTOR = [
    "button",
    "a[href]",
    "input",
    "textarea",
    "select",
    "summary",
    '[role="button"]',
    '[role="link"]',
    '[role="menuitem"]',
    '[role="option"]',
    '[tabindex]:not([tabindex="-1"])',
  ].join(",");
  var SVG_INTERNAL_TAGS = {
    circle: true,
    clippath: true,
    defs: true,
    ellipse: true,
    g: true,
    line: true,
    mask: true,
    path: true,
    polygon: true,
    polyline: true,
    rect: true,
    symbol: true,
    text: true,
    use: true,
  };

  function normalizeText(value) {
    return (value || "").replace(/\s+/g, " ").trim();
  }

  function getActiveDomLanguage(element) {
    var owner = element ? element.ownerDocument : document;
    return normalizeText(owner.documentElement.lang);
  }

  function withLanguageContext(targetPath, activeLanguage) {
    if (!activeLanguage) return targetPath;

    var languageSegment = "language:'" + activeLanguage + "'";

    if (targetPath === languageSegment || targetPath.indexOf(languageSegment + " > ") === 0) {
      return targetPath;
    }

    return languageSegment + " > " + targetPath;
  }

  function quoteClipboardValue(value) {
    return value.replace(/"/g, "'");
  }

  function slugifyLabel(value) {
    return normalizeText(value)
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 72);
  }

  function getDomTarget(element) {
    return element.tagName.toLowerCase();
  }

  function normalizeTarget(node) {
    if (!node) return null;
    if (node.closest("[" + TARGET_MODE_IGNORE_ATTR + "]")) return null;
    return getPrimaryInspectTarget(node);
  }

  function getPointTarget(clientX, clientY, owner) {
    return normalizeTarget((owner || document).elementFromPoint(clientX, clientY));
  }

  function getEventTarget(target) {
    if (target && target.nodeType === 1) return normalizeTarget(target);
    if (target && target.nodeType === 3 && target.parentElement) return normalizeTarget(target.parentElement);
    return null;
  }

  function getPrimaryInspectTarget(element) {
    var tag = getDomTarget(element);
    var svgElement = tag === "svg" ? element : element.closest("svg");
    var isSvgInternalNode = SVG_INTERNAL_TAGS[tag] && !!svgElement;

    if (!isSvgInternalNode && tag !== "svg") return element;

    var interactiveAncestor = element.closest(INTERACTIVE_SELECTOR);
    if (interactiveAncestor && svgElement && interactiveAncestor.contains(svgElement)) {
      return interactiveAncestor;
    }

    return svgElement || element;
  }

  function getClosestAttribute(element, attribute) {
    var closest = element.closest("[" + attribute + "]");
    return closest ? closest.getAttribute(attribute) || "" : "";
  }

  function getClosestOptionalAttribute(element, attribute) {
    return normalizeText(getClosestAttribute(element, attribute));
  }

  function getClosestAttributeFromList(element, attributes) {
    for (var index = 0; index < attributes.length; index += 1) {
      var value = getClosestOptionalAttribute(element, attributes[index]);
      if (value) return value;
    }

    return "";
  }

  function getUsefulBoxElement(element) {
    var current = element;

    while (current && current !== element.ownerDocument.documentElement) {
      var rect = current.getBoundingClientRect();
      if (rect.width >= MIN_USEFUL_RECT_SIZE && rect.height >= MIN_USEFUL_RECT_SIZE) {
        return current;
      }

      current = current.parentElement;
    }

    return element;
  }

  function getReadableText(element) {
    var text = normalizeText(element.textContent);
    if (!text || text.length > 64) return "";
    if (text.split(" ").length > 8) return "";
    return text;
  }

  function getVisibleText(element) {
    var text = normalizeText(element.textContent);
    if (!text) return "";
    return text.length > 140 ? text.slice(0, 137) + "..." : text;
  }

  function getElementLabel(element) {
    var tag = getDomTarget(element);
    var inputElement = tag === "input" || tag === "textarea" ? element : null;
    var imageElement = tag === "img" ? element : null;
    var label =
      element.getAttribute(DATA_INSPECT_LABEL) ||
      element.getAttribute("aria-label") ||
      element.getAttribute("data-tooltip") ||
      element.getAttribute("title") ||
      (imageElement ? imageElement.alt : "") ||
      (inputElement ? inputElement.placeholder : "") ||
      (inputElement ? inputElement.name : "") ||
      getReadableText(element);

    return normalizeText(label);
  }

  var STABLE_ID_ATTRIBUTES = ["data-target-mode-id", DATA_INSPECT_ELEMENT, "data-testid", "data-test-id", "data-cy", "id", "data-dev-element-id", "data-dev-element"];

  function getExplicitIdentity(element) {
    for (var index = 0; index < STABLE_ID_ATTRIBUTES.length; index += 1) {
      var attribute = STABLE_ID_ATTRIBUTES[index];
      var value = normalizeText(attribute === "id" ? element.id : element.getAttribute(attribute));
      if (value) return { attribute: attribute, value: value };
    }
    return null;
  }

  function getExplicitElementId(element) {
    var identity = getExplicitIdentity(element);
    return slugifyLabel(identity ? identity.value : "");
  }

  function getElementKind(element) {
    var tag = getDomTarget(element);
    var role = element.getAttribute("role");

    if (tag === "button" || role === "button") return "button";
    if (tag === "a" || role === "link") return "link";
    if (tag === "input") return "input";
    if (tag === "textarea") return "textarea";
    if (tag === "select") return "select";
    if (tag === "img") return "image";
    if (tag === "svg" || tag === "path" || tag === "p-icon") return "icon";
    if (tag === "td" || tag === "th") return "cell";
    if (tag === "tr") return "row";
    if (/^h[1-6]$/.test(tag)) return "heading";
    if (tag === "label" || tag === "span") return "label";
    return "";
  }

  function withElementKind(label, element) {
    var slug = slugifyLabel(label);
    var kind = getElementKind(element);

    if (!slug) return "";
    if (!kind || slug.slice(-kind.length - 1) === "-" + kind || slug === kind) return slug;

    return slug + "-" + kind;
  }

  function getSemanticScope(element) {
    return element.closest("[" + TARGET_MODE_SCOPE_ATTR + '], [data-dev-inspectable="true"]');
  }

  function getOwnerScope(element) {
    return element.closest("[" + TARGET_MODE_SCOPE_ATTR + "], [data-target-mode-component], [" + DATA_INSPECT_PATH + "], [data-target-mode-section], [data-target-mode-page], [data-dev-inspectable=\"true\"]") || element.ownerDocument.body;
  }

  function getScopeName(scope) {
    return normalizeText(scope.getAttribute(TARGET_MODE_SCOPE_ATTR) || scope.getAttribute("data-target-mode-component") || scope.getAttribute(DATA_INSPECT_PATH) || scope.getAttribute("data-target-mode-section") || scope.getAttribute("data-target-mode-page") || getElementName(scope));
  }

  function isUniqueIdentity(identity, scope) {
    var matches = [scope].concat(Array.from(scope.querySelectorAll("[" + identity.attribute + "]"))).filter(function (entry) {
      if (entry.nodeType !== 1) return false;
      return normalizeText(identity.attribute === "id" ? entry.id : entry.getAttribute(identity.attribute)) === identity.value;
    });
    return matches.length === 1;
  }

  function getStableClasses(element) {
    var className = typeof element.className === "string" ? element.className : element.getAttribute("class") || "";
    return className.split(/\s+/).filter(function (part) {
      return part && !/^(active|selected|disabled|loading|open|closed)$/i.test(part) && !/^(css|sc)-[\w-]+$/i.test(part);
    }).slice(0, 2);
  }

  function getEquivalenceSignature(element) {
    return [getDomTarget(element), normalizeText(element.getAttribute("role")), getElementKind(element), getExplicitElementId(element), getStableClasses(element).join("."), slugifyLabel(getElementLabel(element))].join("|");
  }

  function getEquivalentElements(element, scope) {
    var signature = getEquivalenceSignature(element);
    return Array.from(scope.querySelectorAll("*")).filter(function (entry) {
      return getPrimaryInspectTarget(entry) === entry && getEquivalenceSignature(entry) === signature;
    });
  }

  function getLocatorSegment(element) {
    var identity = getExplicitIdentity(element);
    if (identity && isUniqueIdentity(identity, element.ownerDocument)) return identity.attribute === "id" ? "#" + identity.value : "[" + identity.attribute + '=\"' + identity.value.replace(/\"/g, "\\\"") + '\"]';
    var base = getDomTarget(element) + getStableClasses(element).map(function (part) { return "." + part; }).join("");
    var siblings = element.parentElement ? Array.from(element.parentElement.children).filter(function (entry) { return getDomTarget(entry) === getDomTarget(element); }) : [];
    return siblings.length > 1 ? base + ":nth-of-type(" + (siblings.indexOf(element) + 1) + ")" : base;
  }

  function getStructuralLocator(element, scope) {
    var segments = [], current = element;
    while (current && current !== scope && current !== element.ownerDocument.body) { segments.unshift(getLocatorSegment(current)); current = current.parentElement; }
    return segments.join(" > ");
  }

  function shortFingerprint(value) {
    var hash = 2166136261;
    for (var index = 0; index < value.length; index += 1) hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
    return (hash >>> 0).toString(16).slice(0, 6);
  }

  function getSemanticElementId(target) {
    var semanticScope = getSemanticScope(target);
    var current = target;

    while (current && current !== target.ownerDocument.documentElement) {
      var explicitElementId = getExplicitElementId(current);
      if (explicitElementId) return explicitElementId;

      var label = getElementLabel(current);
      var labeledElementId = withElementKind(label, current);
      if (labeledElementId) return labeledElementId;

      if (current === semanticScope) break;
      current = current.parentElement;
    }

    return getDomTarget(target);
  }

  function getTargetPathSegment(target) {
    var kind = getElementKind(target);
    var elementId = getSemanticElementId(target);
    var finalTarget = kind ? kind + ":" + elementId : elementId;

    return "final-target:'" + finalTarget + "'";
  }

  function getStructuredTargetPath(target) {
    var page = getClosestAttributeFromList(target, ["data-target-mode-page", "data-dev-page"]);
    var section = getClosestAttributeFromList(target, ["data-target-mode-section", "data-dev-section"]);
    var component = getClosestAttributeFromList(target, ["data-target-mode-component", "data-dev-component"]);

    if (!page && !section && !component) return "";

    return [
      page ? "page:" + page : "",
      section ? "section:" + section : "",
      component ? "component:" + component : "",
      getTargetPathSegment(target),
    ].filter(Boolean).join(" > ");
  }

  function getElementName(element) {
    var label = getElementLabel(element);
    if (label) return label;

    if (element.id) return "#" + element.id;

    var testId =
      element.getAttribute("data-testid") ||
      element.getAttribute("data-test-id") ||
      element.getAttribute("data-cy");
    if (testId) return "[" + testId + "]";

    var className = typeof element.className === "string" ? element.className : element.getAttribute("class") || "";
    var usefulClass = className.split(/\s+/).find(function (part) {
      return part && !/^(active|selected|disabled|loading|open|closed)$/i.test(part);
    });

    return usefulClass ? getDomTarget(element) + "." + usefulClass : getDomTarget(element);
  }

  function getTargetPath(element, activeLanguage) {
    activeLanguage = activeLanguage === undefined ? getActiveDomLanguage(element) : activeLanguage;
    var explicitPath = normalizeText(element.getAttribute(DATA_INSPECT_PATH) || getClosestAttribute(element, DATA_INSPECT_PATH));
    if (explicitPath) return withLanguageContext(explicitPath, activeLanguage);

    var structuredPath = getStructuredTargetPath(element);
    if (structuredPath) return withLanguageContext(structuredPath, activeLanguage);

    var segments = [];
    var current = element.parentElement;

    while (current && current !== element.ownerDocument.body && current !== element.ownerDocument.documentElement) {
      if (current.hasAttribute(TARGET_MODE_ROOT_ATTR) || current.hasAttribute(TARGET_MODE_IGNORE_ATTR)) break;

      segments.unshift(getElementName(current));
      if (current.hasAttribute(TARGET_MODE_SCOPE_ATTR)) break;

      current = current.parentElement;
    }

    return withLanguageContext(segments.concat([getTargetPathSegment(element)]).filter(Boolean).join(" > "), activeLanguage);
  }

  function getAssociatedVisibleText(target) {
    var explicitText = getClosestOptionalAttribute(target, DATA_INSPECT_ASSOCIATED_TEXT);
    if (explicitText) return explicitText;

    var ownText = getReadableText(target);
    if (ownText) return ownText;

    var semanticScope = getSemanticScope(target);
    var current = target.parentElement;

    while (current && current !== semanticScope && current !== target.ownerDocument.body) {
      var text = getVisibleText(current);
      if (text && text.length <= 140) return text;
      current = current.parentElement;
    }

    return "";
  }

  function getSemanticDescription(target) {
    var explicitDescription = getClosestOptionalAttribute(target, DATA_INSPECT_DESCRIPTION);
    if (explicitDescription) return explicitDescription;

    var label = getElementLabel(target);
    var associatedText = getAssociatedVisibleText(target);
    if (!label || label === associatedText) return "";

    return label;
  }

  function getTechnicalElement(element) {
    var parts = [getDomTarget(element)];
    var testId =
      element.getAttribute("data-testid") ||
      element.getAttribute("data-test-id") ||
      element.getAttribute("data-cy");
    var role = element.getAttribute("role");
    var className = typeof element.className === "string" ? element.className : element.getAttribute("class") || "";

    if (element.id) parts.push("#" + element.id);
    if (testId) parts.push('[data-testid="' + testId + '"]');
    if (role) parts.push('[role="' + role + '"]');
    className.split(/\s+/).filter(Boolean).slice(0, 3).forEach(function (part) {
      parts.push("." + part);
    });

    return parts.join("");
  }

  function getOverlayLabel(element) {
    return getSemanticElementId(element) + " | " + getDomTarget(element);
  }

  function getFrameChain(element) {
    var chain = [], owner = element.ownerDocument;
    while (owner !== document) {
      try {
        var frame = owner.defaultView && owner.defaultView.frameElement;
        if (!frame || !frame.isConnected || frame.contentDocument !== owner) return null;
        chain.unshift(frame);
        owner = frame.ownerDocument;
      } catch (_) {
        return null;
      }
    }
    return chain;
  }

  function getFrameReference(chain) {
    return chain.map(function (frame) {
      var locator = getStructuralLocator(frame, frame.ownerDocument.body) || getDomTarget(frame);
      var source = frame.getAttribute("src");
      if (!source) return locator;
      try { return locator + " (" + new URL(source, frame.ownerDocument.baseURI).pathname + ")"; }
      catch (_) { return locator; }
    }).join(" -> ");
  }

  function getRootRect(element, chain) {
    var rect = element.getBoundingClientRect();
    var result = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    for (var index = chain.length - 1; index >= 0; index -= 1) {
      var frame = chain[index];
      var frameRect = frame.getBoundingClientRect();
      var scaleX = frame.offsetWidth ? frameRect.width / frame.offsetWidth : 1;
      var scaleY = frame.offsetHeight ? frameRect.height / frame.offsetHeight : 1;
      result.left = frameRect.left + (frame.clientLeft + result.left) * scaleX;
      result.top = frameRect.top + (frame.clientTop + result.top) * scaleY;
      result.width *= scaleX;
      result.height *= scaleY;
    }
    result.bottom = result.top + result.height;
    return result;
  }

  function createItem(element) {
    var activeLanguage = getActiveDomLanguage(element);
    var frameReference = getFrameReference(getFrameChain(element) || []);
    var visibleText = getAssociatedVisibleText(element);
    var semanticDescription = getSemanticDescription(element);
    var scope = getOwnerScope(element);
    var scopeName = getScopeName(scope);
    var identity = getExplicitIdentity(element);
    var uniqueIdentity = identity && isUniqueIdentity(identity, scope);
    var equivalents = getEquivalentElements(element, scope);
    var instanceIndex = equivalents.indexOf(element);
    var instance = equivalents.length > 1 && instanceIndex >= 0 ? (instanceIndex + 1) + "/" + equivalents.length : "";
    var locator = uniqueIdentity ? "" : getStructuralLocator(element, scope);
    var fingerprint = uniqueIdentity ? "" : shortFingerprint(scopeName + ">" + locator);
    var item = {
      targetPath: getTargetPath(element, activeLanguage),
      technicalElement: getTechnicalElement(element),
    };

    if (frameReference) {
      var prefix = activeLanguage ? "language:'" + activeLanguage + "' > " : "";
      var localPath = prefix && item.targetPath.indexOf(prefix) === 0 ? item.targetPath.slice(prefix.length) : item.targetPath;
      item.targetPath = prefix + "frame:'" + frameReference.replace(/'/g, "") + "' > " + localPath;
      item.frame = frameReference;
    }
    if (activeLanguage) item.activeLanguage = activeLanguage;
    if (visibleText) item.visibleText = visibleText;
    if (semanticDescription) item.semanticDescription = semanticDescription;
    if (uniqueIdentity) item.uid = identity.value;
    if (scopeName) item.scope = scopeName;
    if (instance) item.instance = instance;
    if (locator) item.locator = locator;
    if (fingerprint) item.fingerprint = fingerprint;

    return item;
  }

  function createBox(element) {
    var chain = getFrameChain(element);
    if (!chain) return null;
    var visualElement = getUsefulBoxElement(element);
    var rect = getRootRect(visualElement, chain);

    if (rect.width < MIN_USEFUL_RECT_SIZE || rect.height < MIN_USEFUL_RECT_SIZE) return null;

    var labelTop = rect.top > 31 ? rect.top - 29 : rect.bottom + 7;
    var labelLeft = Math.min(Math.max(rect.left, 8), Math.max(8, window.innerWidth - MAX_LABEL_WIDTH - 8));

    return {
      key: getFrameReference(chain) + "::" + (getStructuralLocator(element, getOwnerScope(element)) || getTargetPath(element)),
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      labelTop: labelTop,
      labelLeft: labelLeft,
      label: getOverlayLabel(element),
    };
  }

  function formatSingle(item, index) {
    function field(name, value) { return name + ':"' + quoteClipboardValue(value) + '"'; }
    var fields = ["i:" + index];
    if (item.activeLanguage) fields.push(field("lang", item.activeLanguage));
    fields.push(field("path", item.targetPath), field("node", item.technicalElement));
    if (item.visibleText) fields.push(field("text", item.visibleText));
    if (item.semanticDescription) fields.push(field("description", item.semanticDescription));
    if (item.frame) fields.push(field("frame", item.frame));
    if (item.uid) fields.push(field("uid", item.uid));
    if (item.scope) fields.push(field("scope", item.scope));
    if (item.instance) fields.push("instance:" + item.instance);
    if (item.locator) fields.push(field("locator", item.locator));
    if (item.fingerprint) fields.push(field("fingerprint", item.fingerprint));
    fields.push('rule:"edit only this exact target"');
    return "{" + fields.join("; ") + ";}";
  }

  function formatClipboard(items) {
    return items.length === 1 ? formatSingle(items[0], 1) : "Targets[\n" + items.map(function (item, index) { return formatSingle(item, index + 1); }).join("\n") + "\n]";
  }

  function copyTargets(items) {
    var text = formatClipboard(items);

    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () {
        return copyTargetsFallback(text);
      });
    }

    return copyTargetsFallback(text);
  }

  function copyTargetsFallback(text) {
    var textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
    return Promise.resolve();
  }

  function removeSelectedBoxNodes() {
    if (!layer) return;
    layer.querySelectorAll(".target-mode-selected-box, .target-mode-selected-label").forEach(function (node) {
      node.remove();
    });
  }

  function renderBoxes() {
    if (!layer) return;

    removeSelectedBoxNodes();
    selectedBoxes.forEach(function (box) {
      var boxNode = document.createElement("div");
      boxNode.className = "target-mode-selected-box";
      boxNode.style.top = box.top + "px";
      boxNode.style.left = box.left + "px";
      boxNode.style.width = box.width + "px";
      boxNode.style.height = box.height + "px";

      var labelNode = document.createElement("div");
      labelNode.className = "target-mode-selected-label";
      labelNode.style.top = box.labelTop + "px";
      labelNode.style.left = box.labelLeft + "px";
      labelNode.textContent = box.label;

      layer.insertBefore(boxNode, hoverBox);
      layer.insertBefore(labelNode, hoverBox);
    });
  }

  function refreshSelectedBoxes() {
    selectedElements = selectedElements.filter(function (element) {
      return element.isConnected && getFrameChain(element) !== null;
    });
    selectedBoxes = selectedElements.map(createBox).filter(Boolean);
    renderBoxes();
    return selectedBoxes;
  }

  function setBadge(text) {
    if (badge) badge.textContent = text;
  }

  function hideHoverBox() {
    if (hoverBox) hoverBox.style.display = "none";
    if (hoverLabel) hoverLabel.style.display = "none";
  }

  function isSelectedBox(box) {
    return selectedBoxes.some(function (selectedBox) {
      return selectedBox.key === box.key;
    });
  }

  function updateHoverFromTarget(target) {
    hoverTarget = target;

    if (!target || !hoverBox || !hoverLabel) {
      hideHoverBox();
      return;
    }

    var box = createBox(target);
    if (!box || isSelectedBox(box)) {
      hideHoverBox();
      return;
    }

    hoverBox.style.display = "block";
    hoverBox.style.top = box.top + "px";
    hoverBox.style.left = box.left + "px";
    hoverBox.style.width = box.width + "px";
    hoverBox.style.height = box.height + "px";

    hoverLabel.style.display = "block";
    hoverLabel.style.top = box.labelTop + "px";
    hoverLabel.style.left = box.labelLeft + "px";
    hoverLabel.textContent = box.label;
  }

  function stopTargetModeEvent(event, preventDefault) {
    if (preventDefault !== false) event.preventDefault();
    event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
  }

  function inspectTarget(target, appendSelection) {
    if (!target || target === target.ownerDocument.documentElement || target === target.ownerDocument.body) return;

    var targetBox = createBox(target);
    if (!targetBox) return;

    if (appendSelection) {
      selectedElements = selectedElements.filter(function (entry) {
        var entryBox = createBox(entry);
        return entryBox && entryBox.key !== targetBox.key;
      }).concat(target);
    } else {
      selectedElements = [target];
    }

    refreshSelectedBoxes();
    selectedItems = selectedElements.map(createItem);
    updateHoverFromTarget(target);

    copyTargets(selectedItems)
      .then(function () {
        setBadge("Copied " + selectedItems.length + " target" + (selectedItems.length === 1 ? "" : "s"));
      })
      .catch(function () {
        setBadge("Copy failed");
      });
  }

  function enable() {
    enabled = true;
    selectedItems = [];
    selectedElements = [];
    selectedBoxes = [];
    hoverTarget = null;
    document.body.classList.add("target-mode-enabled");

    layer = document.createElement("div");
    layer.className = "target-mode-layer";
    layer.setAttribute(TARGET_MODE_ROOT_ATTR, "");
    layer.setAttribute(TARGET_MODE_IGNORE_ATTR, "");

    hoverBox = document.createElement("div");
    hoverBox.className = "target-mode-box";
    hoverBox.style.display = "none";

    hoverLabel = document.createElement("div");
    hoverLabel.className = "target-mode-label";
    hoverLabel.style.display = "none";

    badge = document.createElement("div");
    badge.className = "target-mode-badge";
    badge.textContent = "Target mode active";

    layer.appendChild(hoverBox);
    layer.appendChild(hoverLabel);
    layer.appendChild(badge);
    document.body.appendChild(layer);

    observedDocuments.forEach(function (entry) { setDocumentInteractions(entry, true); });
  }

  function disable() {
    enabled = false;
    selectedItems = [];
    selectedElements = [];
    selectedBoxes = [];
    hoverTarget = null;
    document.body.classList.remove("target-mode-enabled");
    observedDocuments.forEach(function (entry) { setDocumentInteractions(entry, false); });
    if (layer) layer.remove();
    layer = null;
    hoverBox = null;
    hoverLabel = null;
    badge = null;
  }

  function onPointerMove(event) {
    updateHoverFromTarget(getPointTarget(event.clientX, event.clientY, event.currentTarget.document) || getEventTarget(event.target));
  }

  function onPointerDown(event) {
    if (event.button !== 0) return;

    stopTargetModeEvent(event);
    suppressClickUntil = performance.now() + 650;
    inspectTarget(getPointTarget(event.clientX, event.clientY, event.currentTarget.document) || getEventTarget(event.target), event.ctrlKey || event.metaKey);
  }

  function onBlockedMouseEvent(event) {
    stopTargetModeEvent(event);
  }

  function onClick(event) {
    stopTargetModeEvent(event);

    if (performance.now() < suppressClickUntil) return;
    inspectTarget(getPointTarget(event.clientX, event.clientY, event.currentTarget.document) || getEventTarget(event.target), event.ctrlKey || event.metaKey);
  }

  function onScrollOrResize() {
    updateHoverFromTarget(hoverTarget);
    refreshSelectedBoxes();
  }

  function onShortcut(event) {
    if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "h" && !event.repeat) {
      event.preventDefault();
      if (enabled) disable();
      else enable();
    }
  }

  var interactionEvents = [
    ["pointermove", onPointerMove], ["pointerdown", onPointerDown],
    ["mousedown", onBlockedMouseEvent], ["mouseup", onBlockedMouseEvent],
    ["click", onClick], ["dblclick", onBlockedMouseEvent],
    ["auxclick", onBlockedMouseEvent], ["contextmenu", onBlockedMouseEvent],
    ["scroll", onScrollOrResize], ["resize", onScrollOrResize],
  ];

  function setDocumentInteractions(entry, active) {
    interactionEvents.forEach(function (binding) {
      entry.view[active ? "addEventListener" : "removeEventListener"](binding[0], binding[1], true);
    });
    if (entry.doc === document) return;
    if (active && entry.doc.body && !entry.style) {
      entry.style = entry.doc.createElement("style");
      entry.style.setAttribute(TARGET_MODE_IGNORE_ATTR, "");
      entry.style.textContent = "html, body, body * { cursor: crosshair !important; }";
      (entry.doc.head || entry.doc.documentElement).appendChild(entry.style);
    } else if (!active && entry.style) {
      entry.style.remove();
      entry.style = null;
    }
  }

  function documentIsCurrent(owner) {
    if (owner === document) return true;
    return !!owner.documentElement && getFrameChain(owner.documentElement) !== null;
  }

  function pruneDocuments() {
    observedDocuments.forEach(function (entry, owner) {
      if (documentIsCurrent(owner)) return;
      setDocumentInteractions(entry, false);
      entry.view.removeEventListener("keydown", onShortcut, true);
      owner.removeEventListener("load", onFrameLoad, true);
      entry.observer.disconnect();
      observedDocuments.delete(owner);
    });
    if (enabled) {
      refreshSelectedBoxes();
      if (hoverTarget && (!hoverTarget.isConnected || getFrameChain(hoverTarget) === null)) updateHoverFromTarget(null);
    }
  }

  function scanFrames(owner) {
    owner.querySelectorAll("iframe").forEach(function (frame) {
      try {
        var child = frame.contentDocument;
        if (child && child.defaultView && child.documentElement) observeDocument(child);
      } catch (_) { /* Cross-origin frames remain a single target. */ }
    });
  }

  function onFrameLoad(event) {
    var target = event.target;
    if (!target || target.nodeType !== 1 || target.tagName.toLowerCase() !== "iframe") return;
    pruneDocuments();
    scanFrames(target.ownerDocument);
  }

  function containsFrame(node) {
    return node.nodeType === 1 && (node.tagName.toLowerCase() === "iframe" || !!node.querySelector("iframe"));
  }

  function observeDocument(owner) {
    if (observedDocuments.has(owner) || !owner.defaultView) return;
    var view = owner.defaultView;
    var observer = new view.MutationObserver(function (changes) {
      var framesChanged = changes.some(function (change) {
        return Array.from(change.addedNodes).some(containsFrame) || Array.from(change.removedNodes).some(containsFrame);
      });
      if (framesChanged) { pruneDocuments(); scanFrames(owner); }
    });
    var entry = { doc: owner, view: view, observer: observer, style: null };
    observedDocuments.set(owner, entry);
    view.addEventListener("keydown", onShortcut, true);
    owner.addEventListener("load", onFrameLoad, true);
    observer.observe(owner.documentElement, { childList: true, subtree: true });
    if (enabled) setDocumentInteractions(entry, true);
    scanFrames(owner);
  }

  observeDocument(document);
})();
