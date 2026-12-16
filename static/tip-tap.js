/*
 * tip-tap.js (2026-12-10, בקשת המשתמש: "על כל ההגדרות האלו בנייד שים אייקון סימן קטן, ומי שילחץ תעלה את ההסבר שיש בטופטיפ").
 * מקור: TV/server-scripts/basicedit/plugin/BasicEdit/tip-tap.js. אותו קובץ בכל אתרי הרשת.
 *
 * בטלפון ובטאבלט (אין ריחוף עכבר) טופטיפ לא נראה אף פעם. לכן ליד כל רכיב שיש לו טופטיפ שמוסיף מידע
 * (title / data-tooltip / data-tip / data-original-title; ובכפתור אייקון קטן בלי כיתוב גם aria-label) נוסף סימן ? קטן; לחיצה עליו פותחת בועה עם ההסבר,
 * ולחיצה נוספת / בחוץ / גלילה סוגרת. הלחיצה על הסימן לא מפעילה את הכפתור. במחשב (עם עכבר) הקובץ לא עושה כלום.
 *
 * מה מקבל סימן: טופטיפ שהוא הסבר (3 מילים ו-15 תווים לפחות) ואינו חוזר על הטקסט שכבר מוצג.
 * לא מקבלים: כרטיסים עם תמונה (השם בטופטיפ), תגיות קטנות (.badge / .label), נגן, iframe.
 * רכיב שלא צריך סימן: data-notip. רכיב חדש עם הסבר: מספיק title בעברית, הסימן מופיע לבד.
 * בדיקה במחשב: sessionStorage.tipTapTest = '1' ורענון. חל רק על הלשונית הזו ונמחק כשסוגרים אותה, כדי שדגל
 * שנשכח לא יישאר בדפדפן של המשתמש (2026-12-16: דגל ב-localStorage נשאר אצלו והסימנים הופיעו לו במחשב).
 */
(function () {
  if (window.__gTipTap) { return; }
  window.__gTipTap = true;
  var touch = false;
  try { touch = window.matchMedia('(hover: none)').matches || window.matchMedia('(pointer: coarse)').matches; } catch (e) {}
  try { window.localStorage.removeItem('tipTapTest'); } catch (e) {} // דגל ישן שנשכח בדפדפנים
  try { if (window.sessionStorage.getItem('tipTapTest') === '1') { touch = true; } } catch (e) {}
  if (!touch) { return; }

  var MIN = 15, WORDS = 3;
  var ATTRS = ['data-tooltip', 'data-tip', 'data-original-title', 'title'];
  var SEL = '[title], [data-tooltip], [data-tip], [data-original-title], button[aria-label], a[aria-label], [role=button][aria-label]';
  var SKIP = 'header, .header, [data-notip], .gTipI, #gTipBubble, iframe, svg, option, video, audio, .badge, .label, .benefit-cta';
  var CSS =
    '.gTipI { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 18px; height: 18px; ' +
    'margin: 0 4px; padding: 0; font: 700 12px/1 Arial, sans-serif; color: #fff; background: #2f80ed; border: 0; ' +
    'border-radius: 50%; vertical-align: middle; cursor: pointer; opacity: .9; position: relative; z-index: 5; ' +
    '-webkit-tap-highlight-color: transparent; text-decoration: none; text-transform: none; letter-spacing: 0; }' +
    '.gTipI.gCorner { position: absolute; top: -6px; inset-inline-start: -6px; width: 16px; height: 16px; margin: 0; font-size: 11px; z-index: 6; }' +
    '.gTipI.gCorner.gIn { top: 1px; inset-inline-start: 1px; }' +
    '.gTipI.gOn { background: #f0a020; opacity: 1; }' +
    '#gTipBubble { position: fixed; z-index: 2147483200; max-width: min(300px, calc(100vw - 16px)); padding: 9px 12px; ' +
    'font: 14px/1.5 system-ui, Arial, sans-serif; color: #f3f6f9; background: #1f2a33; border: 1px solid rgba(47, 128, 237, .6); ' +
    'border-radius: 10px; box-shadow: 0 10px 30px rgba(0, 0, 0, .45); direction: rtl; text-align: right; white-space: pre-line; }';

  function list(x) { return Array.prototype.slice.call(x || []); }
  function shown(el) { return !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)); }
  function rawTip(el) {
    for (var i = 0; i < ATTRS.length; i++) { var v = el.getAttribute(ATTRS[i]); if (v) { return v; } }
    // כפתור אייקון בלבד (בלי כיתוב) וקטן: התווית הנגישה היא ההסבר היחיד שלו
    var al = el.getAttribute('aria-label');
    if (al && !/[A-Za-z\u0590-\u05FF]{2}/.test(el.innerText || '') && el.offsetWidth <= 64 && el.offsetHeight <= 64) { return al; }
    return '';
  }
  var parser = window.DOMParser ? new window.DOMParser() : null;
  // טקסט הטופטיפ (גם טופטיפ HTML), בלי להריץ שום HTML
  function tipText(el) {
    var raw = rawTip(el);
    if (!raw) { return ''; }
    if (/[<&]/.test(raw) && parser) {
      var doc = parser.parseFromString('<div>' + raw.replace(/<br\s*\/?>/gi, '\n') + '</div>', 'text/html');
      raw = doc.body.textContent || '';
    }
    return raw.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  }
  function visibleText(el) {
    return ((el.innerText || '') + ' ' + (el.value || '') + ' ' + (el.getAttribute('placeholder') || ''))
      .replace(/\s+/g, ' ').trim();
  }
  function anchorOf(el) {
    if (el.tagName === 'LI') { return el.querySelector('a, button'); }
    return el;
  }
  var done = new WeakMap(), tipOf = new WeakMap(), textOf = new WeakMap();
  function scan() {
    list(document.querySelectorAll(SEL)).forEach(function (el) {
      var raw = rawTip(el);
      if (done.get(el) === raw) { return; }
      if (el.closest(SKIP) || !shown(el)) { return; }
      var text = tipText(el);
      if (text.length < MIN || text.split(/\s+/).length < WORDS) { done.set(el, raw); return; }
      // קישור עם תמונה (כרטיס): הטופטיפ הוא השם, לא הסבר
      var link = el.closest('a');
      if ((link && link.querySelector('img')) || el.querySelector('img')) { done.set(el, raw); return; }
      var vis = visibleText(el);
      if (vis && vis.indexOf(text.replace(/\s+/g, ' ')) >= 0) { done.set(el, raw); return; }
      var anchor = anchorOf(el);
      if (!anchor || !anchor.parentNode || anchor.closest('.gTipI')) { return; }
      done.set(el, raw);
      // יש כיתוב: הסימן בתוך הרכיב, בסוף הכיתוב (בלי לשנות את הפריסה). כפתור אייקון ממוקם: עיגול קטן בפינה שלו.
      // שדה טופס / כפתור אייקון רגיל: מיד אחריו
      var field = /^(INPUT|SELECT|TEXTAREA|IMG)$/.test(anchor.tagName);
      var cs = field ? null : window.getComputedStyle(anchor);
      var corner = !field && !(anchor.innerText || '').trim() && cs.position !== 'static';
      var inside = !field && (corner || !!(anchor.innerText || '').trim());
      if (inside ? anchor.querySelector(':scope > .gTipI') : (anchor.nextElementSibling && anchor.nextElementSibling.classList.contains('gTipI'))) { return; }
      var b = document.createElement('span');
      b.className = 'gTipI' + (corner ? ' gCorner' + (cs.overflow !== 'visible' ? ' gIn' : '') : '');
      b.textContent = '?';
      b.setAttribute('role', 'button');
      b.setAttribute('tabindex', '0');
      b.setAttribute('aria-label', 'הסבר');
      tipOf.set(b, el);
      textOf.set(b, text);
      if (inside) { anchor.appendChild(b); } else { anchor.parentNode.insertBefore(b, anchor.nextSibling); }
    });
  }

  var bubble = null, owner = null;
  function hide() {
    if (bubble) { bubble.remove(); bubble = null; }
    if (owner) { owner.classList.remove('gOn'); owner = null; }
  }
  function show(btn) {
    hide();
    var src = tipOf.get(btn);
    // הטקסט העדכני; אם כבר אינו נקרא (כפתור האייקון התרחב בגלל הסימן), זה שנמצא בסריקה
    var text = (src && tipText(src)) || textOf.get(btn) || '';
    if (!text) { return; }
    bubble = document.createElement('div');
    bubble.id = 'gTipBubble';
    bubble.setAttribute('role', 'tooltip');
    bubble.textContent = text;
    document.body.appendChild(bubble);
    owner = btn;
    btn.classList.add('gOn');
    var r = btn.getBoundingClientRect(), w = bubble.offsetWidth, h = bubble.offsetHeight;
    var left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8);
    var top = r.bottom + 8;
    if (top + h > window.innerHeight - 8) { top = Math.max(8, r.top - h - 8); }
    bubble.style.left = left + 'px';
    bubble.style.top = top + 'px';
  }
  function toggle(btn) { if (owner === btn) { hide(); } else { show(btn); } }
  function mark(e) { return e.target && e.target.closest ? e.target.closest('.gTipI') : null; }
  // בטלפון: preventDefault ב-touchend מבטל את ה-click שהדפדפן היה מייצר, ולכן הכפתור שהסימן בתוכו לא מופעל
  var touched = 0;
  window.addEventListener('touchend', function (e) {
    var btn = mark(e);
    if (!btn) { return; }
    e.preventDefault();
    e.stopPropagation();
    touched = Date.now();
    toggle(btn);
  }, { capture: true, passive: false });
  window.addEventListener('keydown', function (e) {
    var btn = mark(e);
    if (btn && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); toggle(btn); }
  }, true);
  window.addEventListener('click', function (e) {
    var btn = mark(e);
    if (btn) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (Date.now() - touched > 700) { toggle(btn); }
      return;
    }
    if (bubble) { hide(); }
  }, true);
  ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup'].forEach(function (t) {
    window.addEventListener(t, function (e) { if (mark(e)) { e.stopPropagation(); } }, true);
  });
  // גלילה סוגרת רק כשהיא מזיזה את הסימן (הדף, או אזור שהסימן בתוכו); לא פס רץ / קרוסלה אחרים בדף
  window.addEventListener('scroll', function (e) {
    var t = e.target;
    if (owner && (t === document || t === document.documentElement || (t.contains && t.contains(owner)))) { hide(); }
  }, true);
  window.addEventListener('resize', hide);

  var queued = false;
  function queue() {
    if (queued) { return; }
    queued = true;
    window.setTimeout(function () { queued = false; scan(); }, 300);
  }
  function start() {
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    scan();
    if (window.MutationObserver) {
      new window.MutationObserver(queue).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['title', 'data-tooltip', 'data-tip', 'data-original-title', 'aria-label'] });
    }
    window.setInterval(scan, 2000);
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', start); } else { start(); }
})();
