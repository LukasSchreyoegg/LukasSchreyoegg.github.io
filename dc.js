// dc.js: kleine Laufzeit für die Seiten aus dem Design-Canvas.
// Rendert das Template mit {{Platzhaltern}}, <sc-for> und <sc-if>, verbindet
// Ereignisse (onClick, onPointerDown, ...) und gleicht bei jeder Änderung nur
// die Unterschiede im DOM ab, damit Animationen und Zeiger-Erfassung erhalten bleiben.
(function () {
  'use strict';
  var SITE = window.SITE || {};
  var HTML_NS = 'http://www.w3.org/1999/xhtml';
  var WHOLE = /^\s*\{\{([^}]+)\}\}\s*$/;
  var currentLang = 'en';

  function get(scope, expr) {
    var p = String(expr).trim();
    if (p === 'true') return true;
    if (p === 'false') return false;
    if (p === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(p)) return +p;
    return p.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, scope);
  }
  function val(scope, attr) {
    if (attr == null) return undefined;
    var m = attr.match(WHOLE);
    return m ? get(scope, m[1]) : attr;
  }
  function sub(str, scope) {
    return str.replace(/\{\{([^}]+)\}\}/g, function (_, p) {
      var v = get(scope, p);
      return v == null || typeof v === 'function' ? '' : String(v);
    });
  }
  function eventName(attr, el) {
    var n = attr.slice(2);
    if (n === 'change') {
      var t = (el.getAttribute('type') || '').toLowerCase();
      if (el.localName === 'textarea' || (el.localName === 'input' && !/^(checkbox|radio|file|range|color)$/.test(t))) return 'input';
    }
    return n;
  }

  // Baut aus dem Template einen neuen Teilbaum (noch nicht im Dokument).
  function build(node, scope, out, ctx) {
    var kids = node.childNodes;
    for (var i = 0; i < kids.length; i++) {
      var ch = kids[i];
      if (ch.nodeType === 3) {
        out.appendChild(document.createTextNode(ch.nodeValue.indexOf('{{') >= 0 ? sub(ch.nodeValue, scope) : ch.nodeValue));
        continue;
      }
      if (ch.nodeType !== 1) continue;
      var tag = ch.localName;
      if (tag === 'sc-for') {
        var list = val(scope, ch.getAttribute('list')) || [];
        var as = ch.getAttribute('as') || 'item';
        for (var j = 0; j < list.length; j++) {
          var s = Object.assign({}, scope); s[as] = list[j]; s.$index = j;
          build(ch, s, out, ctx);
        }
        continue;
      }
      if (tag === 'sc-if') {
        if (val(scope, ch.getAttribute('value'))) build(ch, scope, out, ctx);
        continue;
      }
      // Gesperrte Kacheln (data-lock="schlüssel"), freigeschaltet über SITE.unlocked
      var key = ch.getAttribute('data-lock');
      var locked = !!key && !((SITE.unlocked || {})[key]);
      var inLocked = ctx.locked || locked;
      if (inLocked && ch.hasAttribute('data-lock-hide')) continue;
      var name = locked && tag === 'a' ? 'div' : tag;
      var el = ch.namespaceURI === HTML_NS ? document.createElement(name) : document.createElementNS(ch.namespaceURI, name);
      var handlers = {};
      for (var k = 0; k < ch.attributes.length; k++) {
        var a = ch.attributes[k], n = a.name, v = a.value;
        if (n.indexOf('hint-') === 0 || n === 'data-lock-hide' || n === 'data-lock-label') continue;
        if (n === 'href' && ch.hasAttribute('data-cv') && SITE.cv) { el.setAttribute('href', SITE.cv[currentLang] || SITE.cv.en || v); continue; }
        if (/^on[a-z]+$/.test(n)) {
          var f = val(scope, v);
          if (typeof f === 'function') handlers[eventName(n, ch)] = f;
          continue;
        }
        if (locked && (n === 'href' || n === 'target' || n === 'rel')) continue;
        var w = v.match(WHOLE), outV;
        if (w) {
          var r = get(scope, w[1]);
          var keepBool = /^(aria|data)-/.test(n);
          if (r == null || r === false) { if (!keepBool) continue; outV = String(r); }
          else if (r === true) outV = keepBool ? 'true' : '';
          else if (typeof r === 'function') continue;
          else outV = String(r);
        } else outV = v.indexOf('{{') >= 0 ? sub(v, scope) : v;
        el.setAttribute(n, outV);
      }
      if (locked) {
        el.setAttribute('aria-disabled', 'true');
        el.classList.remove('tile');
        el.classList.add('locked');
      }
      el.__h = handlers;
      if (inLocked && ch.hasAttribute('data-lock-label')) {
        el.appendChild(document.createTextNode((scope.t && scope.t.soon) || 'Coming soon'));
      } else {
        build(ch, scope, el, { locked: inLocked });
      }
      out.appendChild(el);
    }
  }

  function wire(el) {
    var h = el.__h;
    if (!h) return;
    if (!el.__w) el.__w = {};
    Object.keys(h).forEach(function (type) {
      if (el.__w[type]) return;
      el.__w[type] = true;
      el.addEventListener(type, function (e) { var f = el.__h && el.__h[type]; if (f) f(e); });
    });
  }
  function wireTree(root) {
    if (root.nodeType !== 1) return;
    wire(root);
    var all = root.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) wire(all[i]);
  }
  function same(a, b) {
    if (a.nodeType !== b.nodeType) return false;
    if (a.nodeType !== 1) return true;
    return a.localName === b.localName && a.namespaceURI === b.namespaceURI;
  }
  function syncAttrs(live, fresh) {
    var i, a;
    for (i = 0; i < fresh.attributes.length; i++) {
      a = fresh.attributes[i];
      if (live.getAttribute(a.name) !== a.value) live.setAttribute(a.name, a.value);
    }
    for (i = live.attributes.length - 1; i >= 0; i--) {
      a = live.attributes[i];
      if (!fresh.hasAttribute(a.name)) live.removeAttribute(a.name);
    }
    if ((live.localName === 'input' || live.localName === 'textarea') && fresh.hasAttribute('value')) {
      var v = fresh.getAttribute('value');
      if (live.value !== v) live.value = v;
    }
  }
  // Gleicht die Kinder von live an die von fresh an.
  function patch(live, fresh) {
    var L = Array.prototype.slice.call(live.childNodes);
    var F = Array.prototype.slice.call(fresh.childNodes);
    for (var i = 0; i < F.length; i++) {
      var f = F[i], l = L[i];
      if (!l) { live.appendChild(f); wireTree(f); continue; }
      if (same(l, f)) {
        if (l.nodeType === 1) {
          syncAttrs(l, f);
          l.__h = f.__h; wire(l);
          patch(l, f);
        } else if (l.nodeValue !== f.nodeValue) l.nodeValue = f.nodeValue;
      } else { live.replaceChild(f, l); wireTree(f); }
    }
    for (var j = L.length - 1; j >= F.length; j--) live.removeChild(L[j]);
  }

  function initialLang() {
    var q = (location.search.match(/[?&]lang=(en|de)\b/) || [])[1];
    if (q) return q;
    try { var s = localStorage.getItem('lang'); if (s === 'en' || s === 'de') return s; } catch (e) {}
    return 'en';
  }

  function DCLogic(props) { this.props = props || {}; this.state = {}; this._q = false; }
  DCLogic.prototype.setState = function (s) {
    if (typeof s === 'function') s = s(this.state);
    Object.assign(this.state, s || {});
    if (s && 'lang' in s) {
      try { localStorage.setItem('lang', this.state.lang); } catch (e) {}
      document.documentElement.lang = this.state.lang;
    }
    this._sched();
  };
  DCLogic.prototype.forceUpdate = function () { this._sched(); };
  DCLogic.prototype._sched = function () {
    var self = this;
    if (self._q || !self._root) return;
    self._q = true;
    Promise.resolve().then(function () { self._q = false; render(self); });
  };

  function render(c) {
    currentLang = c.state.lang === 'de' ? 'de' : 'en';
    var frag = document.createDocumentFragment();
    build(c._tpl.content, c.renderVals(), frag, { locked: false });
    if (!c._mounted) {
      c._root.appendChild(frag);
      wireTree(c._root);
      c._mounted = true;
      if (typeof c.componentDidMount === 'function') c.componentDidMount();
    } else {
      var shell = document.createElement('div');
      shell.appendChild(frag);
      patch(c._root, shell);
    }
  }

  window.DCLogic = DCLogic;
  window.DC = {
    mount: function (Component, defaults) {
      var props = Object.assign({}, defaults || {}, SITE.props || {});
      var c = new Component(props);
      c.state = c.state || {};
      c.state.lang = initialLang();
      document.documentElement.lang = c.state.lang;
      c._tpl = document.getElementById('dc-template');
      c._root = document.getElementById('dc-root');
      render(c);
      return c;
    }
  };
})();
