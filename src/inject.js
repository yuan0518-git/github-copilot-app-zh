(() => {
  const PAYLOAD = __GH_COPILOT_ZH_TW_PAYLOAD__;
  if (!PAYLOAD || typeof PAYLOAD !== 'object') return;

  if (window.__GH_COPILOT_ZH_TW__ && window.__GH_COPILOT_ZH_TW__.version === PAYLOAD.version) {
    window.__GH_COPILOT_ZH_TW__.scan();
    return;
  }

  if (window.__GH_COPILOT_ZH_TW__ && typeof window.__GH_COPILOT_ZH_TW__.dispose === 'function') {
    window.__GH_COPILOT_ZH_TW__.dispose();
  }

  const EXACT = new Map(Object.entries(PAYLOAD.exact || {}));
  const EXACT_NORM = new Map();
  const EXACT_LOWER = new Map();
  function normalizeKey(s) {
    return s.replace(/\u2026/g, '...').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\s+/g, ' ').trim();
  }
  for (const [k, v] of EXACT.entries()) {
    const nk = normalizeKey(k);
    if (!EXACT_NORM.has(nk)) EXACT_NORM.set(nk, v);
    const lk = nk.toLowerCase();
    if (!EXACT_LOWER.has(lk)) EXACT_LOWER.set(lk, v);
  }

  const PATTERNS = (PAYLOAD.patterns || [])
    .map((item) => {
      try {
        return { re: new RegExp(item.pattern, item.flags || ''), replace: item.replace };
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'CODE',
    'PRE',
    'KBD',
    'SAMP',
    'TEXTAREA',
    'SVG',
    'PATH',
    'CANVAS',
    'VIDEO',
    'AUDIO',
    'IFRAME',
  ]);

  const SKIP_SELECTOR = [
    'code',
    'pre',
    'kbd',
    'samp',
    'textarea',
    '[contenteditable="true"]',
    '[contenteditable=""]',
    '[data-copilot-no-translate]',
    '.monaco-editor',
    '.xterm',
    '.cm-editor',
    '.CodeMirror',
    '.hljs',
    '.shiki',
    '.markdown-body',
    '.prose',
    '[data-message-role]',
    '[data-testid*="message-content"]',
    '[data-testid*="chat-message"]',
    '[data-testid*="transcript"]',
    '[data-testid*="code-block"]',
    '[data-testid*="diff-view"]',
    '[role="textbox"]',
  ].join(',');

  const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
  const translatedNodes = new WeakMap();
  const translatedAttrs = new WeakMap();
  const untranslatedSet = new Set();

  function shouldSkipElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    if (SKIP_TAGS.has(el.tagName)) return true;
    try {
      if (el.closest(SKIP_SELECTOR)) return true;
    } catch {
      // ignore invalid selector edge cases
    }
    return false;
  }

  function looksLikeIdentifierOrPath(text) {
    if (!text) return true;
    if (text.length > 400) return true;
    if (!/[A-Za-z]{2,}/.test(text)) return true;
    if (/^https?:\/\//i.test(text)) return true;
    if (/^[a-zA-Z]:[\\/]/.test(text)) return true;
    if (/^[~.]?\//.test(text)) return true;
    if (/^@[a-zA-Z0-9._-]+$/.test(text)) return true;
    if (/^#[a-zA-Z0-9._-]+$/.test(text)) return true;
    if (/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(text)) return true;
    if (/^[0-9a-f]{7,40}$/i.test(text)) return true;
    if (/^(gpt|claude|gemini|o1|o3|o4|llama|qwen|deepseek|mistral|codex|sonar)[-a-z0-9._ ]*$/i.test(text)) return true;
    if (/^(Ctrl|Control|Alt|Shift|Meta|Cmd)(\s*\+\s*[A-Za-z0-9 ]+)+$/i.test(text)) return true;
    return false;
  }

  function translateCore(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (!/[A-Za-z]/.test(trimmed)) return null;

    let hit = EXACT.get(trimmed);
    if (hit !== undefined) {
      return raw.replace(trimmed, hit);
    }

    const norm = normalizeKey(trimmed);
    hit = EXACT_NORM.get(norm);
    if (hit !== undefined) {
      return raw.replace(trimmed, hit);
    }

    if (norm.length <= 60 && !/^[A-Z0-9_.-]+$/.test(norm)) {
      const lowerHit = EXACT_LOWER.get(norm.toLowerCase());
      if (lowerHit !== undefined) {
        return raw.replace(trimmed, lowerHit);
      }
    }

    for (let i = 0; i < PATTERNS.length; i++) {
      const p = PATTERNS[i];
      if (p.re.test(norm)) {
        const replaced = norm.replace(p.re, p.replace);
        if (replaced !== norm) {
          return raw.replace(trimmed, replaced);
        }
      }
    }

    // Handle trailing ellipsis fallback when base phrase exists
    if (norm.endsWith('...') && norm.length > 4) {
      const base = norm.slice(0, -3).trim();
      const baseHit = EXACT_NORM.get(base) || (base.length <= 40 ? EXACT_LOWER.get(base.toLowerCase()) : undefined);
      if (baseHit !== undefined) {
        const ellipsis = trimmed.endsWith('\u2026') ? '\u2026' : '...';
        return raw.replace(trimmed, `${baseHit}${ellipsis}`);
      }
    }

    return null;
  }

  function recordUntranslated(text) {
    if (!PAYLOAD.captureUntranslated) return;
    if (untranslatedSet.size >= 2500) return;
    const trimmed = text.trim();
    if (looksLikeIdentifierOrPath(trimmed)) return;
    if (/[\u4e00-\u9fff]/.test(trimmed)) return;
    untranslatedSet.add(trimmed);
  }

  function processTextNode(node) {
    if (!node || node.nodeType !== Node.TEXT_NODE) return;
    const parent = node.parentElement;
    if (!parent || shouldSkipElement(parent)) return;

    const current = node.nodeValue;
    if (!current || !current.trim()) return;
    if (translatedNodes.get(node) === current) return;

    const translated = translateCore(current);
    if (translated !== null && translated !== current) {
      translatedNodes.set(node, translated);
      node.nodeValue = translated;
    } else {
      recordUntranslated(current);
    }
  }

  function processElementAttrs(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
    if (SKIP_TAGS.has(el.tagName)) return;
    // Allow placeholder/aria-label/title translation on inputs & buttons even inside containers
    const isFormControl = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
    if (!isFormControl && shouldSkipElement(el)) return;

    let cache = translatedAttrs.get(el);
    if (!cache) {
      cache = {};
      translatedAttrs.set(el, cache);
    }

    for (let i = 0; i < ATTRS.length; i++) {
      const attr = ATTRS[i];
      if (attr === 'alt' && isFormControl) continue;
      const val = el.getAttribute(attr);
      if (!val || !val.trim()) continue;
      if (cache[attr] === val) continue;

      const translated = translateCore(val);
      if (translated !== null && translated !== val) {
        cache[attr] = translated;
        el.setAttribute(attr, translated);
      } else {
        recordUntranslated(val);
      }
    }
  }

  function scanSubtree(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) {
      processTextNode(root);
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) {
      return;
    }
    if (root.nodeType === Node.ELEMENT_NODE) {
      processElementAttrs(root);
      if (shouldSkipElement(root)) return;
    }

    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      null
    );
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeType === Node.TEXT_NODE) {
        processTextNode(node);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        processElementAttrs(node);
      }
    }
  }

  let scheduled = false;
  const pendingRoots = new Set();

  function flush() {
    scheduled = false;
    const roots = Array.from(pendingRoots);
    pendingRoots.clear();
    for (let i = 0; i < roots.length; i++) {
      const root = roots[i];
      if (root && root.isConnected !== false) {
        scanSubtree(root);
      }
    }
  }

  function schedule(node) {
    if (!node) return;
    pendingRoots.add(node);
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(flush);
    }
  }

  const observer = new MutationObserver((mutations) => {
    for (let i = 0; i < mutations.length; i++) {
      const m = mutations[i];
      if (m.type === 'childList') {
        for (let j = 0; j < m.addedNodes.length; j++) {
          schedule(m.addedNodes[j]);
        }
      } else if (m.type === 'characterData') {
        processTextNode(m.target);
      } else if (m.type === 'attributes') {
        processElementAttrs(m.target);
      }
    }
  });

  function start() {
    if (!document.documentElement) {
      document.addEventListener('DOMContentLoaded', start, { once: true });
      return;
    }
    document.documentElement.lang = 'zh-TW';
    scanSubtree(document.documentElement);
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });
  }

  window.__GH_COPILOT_ZH_TW__ = {
    version: PAYLOAD.version,
    active: true,
    scan: () => scanSubtree(document.documentElement),
    dump: () => ({
      url: location.href,
      items: Array.from(untranslatedSet).slice(0, 2500),
    }),
    dispose: () => {
      observer.disconnect();
      window.__GH_COPILOT_ZH_TW__.active = false;
    },
  };

  start();
})();
