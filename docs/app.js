/* TIL: draws the index that the GitHub Action already generates.
 *
 * The workflow (.github/workflows/main.yml) runs newtils.py on every push and rewrites README.md.
 * Below its "# Index" heading, newtils.py writes:
 *     ## Topic            a top-level folder that contains notes
 *     ### Subtopic        a nested folder (#### and deeper for further levels)
 *     - [Title](.//Folder/Sub%20Folder/File.md)
 * This page fetches that README and renders it, so the automation stays the single source of truth
 * and no workflow change is needed. */
(function () {
  'use strict';

  var RAW  = 'https://raw.githubusercontent.com/xexeo/til/master/README.md';
  var BLOB = 'https://github.com/xexeo/til/blob/master/';
  var API  = 'https://api.github.com/repos/xexeo/til/commits/master';

  var $ = function (id) { return document.getElementById(id); };
  var topics = [];            // [{ name, count, groups: [{ sub, notes: [{ title, url }] }] }]
  var current = 'all';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text != null) { e.textContent = text; }
    return e;
  }

  // ".//Folder/My%20Note.md" -> "https://github.com/xexeo/til/blob/master/Folder/My%20Note.md"
  function noteUrl(href) {
    var path = href.replace(/^\.\/+/, '').replace(/^\/+/, '');
    var decoded; try { decoded = decodeURIComponent(path); } catch (e) { decoded = path; }
    return BLOB + decoded.split('/').map(encodeURIComponent).join('/');
  }

  function parse(md) {
    var start = md.search(/^#\s+Index\s*$/m);
    if (start < 0) { return []; }
    var out = [], topic = null, group = null;
    md.slice(start).split(/\r?\n/).slice(1).forEach(function (line) {
      var h = line.match(/^(#{2,6})\s+(.+?)\s*$/);
      if (h) {
        var depth = h[1].length;
        if (depth === 2) {
          topic = { name: h[2], count: 0, groups: [] }; out.push(topic);
          group = { sub: '', notes: [] }; topic.groups.push(group);
        } else if (topic) {
          // keep the trail of nested folders, e.g. "Integrate with GitHub"
          group = { sub: h[2], notes: [] }; topic.groups.push(group);
        }
        return;
      }
      var n = line.match(/^\s*-\s+\[([^\]]+)\]\(([^)]+)\)/);
      if (n && topic && group) {
        group.notes.push({ title: n[1], url: noteUrl(n[2]) });
        topic.count++;
      }
    });
    out.forEach(function (t) { t.groups = t.groups.filter(function (g) { return g.notes.length; }); });
    return out.filter(function (t) { return t.count; });
  }

  function renderChips() {
    var box = $('chips'); box.innerHTML = '';
    var total = topics.reduce(function (n, t) { return n + t.count; }, 0);
    function chip(key, label, count) {
      var b = el('button', 'chip' + (key === current ? ' active' : ''));
      b.type = 'button'; b.dataset.key = key;
      b.appendChild(document.createTextNode(label + ' '));
      b.appendChild(el('span', 'chip-n', String(count)));
      b.addEventListener('click', function () { current = key; renderChips(); apply(); });
      box.appendChild(b);
    }
    chip('all', 'All', total);
    topics.forEach(function (t) { chip(t.name, t.name, t.count); });
  }

  function renderTopics() {
    var box = $('topics'); box.innerHTML = '';
    topics.forEach(function (t) {
      var card = el('article', 'topic'); card.dataset.topic = t.name;
      var head = el('header', 'topic-head');
      head.appendChild(el('h3', '', t.name));
      head.appendChild(el('span', 'topic-count', t.count + (t.count === 1 ? ' note' : ' notes')));
      card.appendChild(head);
      t.groups.forEach(function (g) {
        var wrap = el('div', 'group');
        if (g.sub) { wrap.appendChild(el('h4', '', g.sub)); }
        var ul = el('ul', 'notes');
        g.notes.forEach(function (n) {
          var li = el('li', 'note'); li.dataset.q = (n.title + ' ' + g.sub + ' ' + t.name).toLowerCase();
          var a = el('a', '', n.title); a.href = n.url; a.target = '_blank'; a.rel = 'noopener';
          li.appendChild(a); ul.appendChild(li);
        });
        wrap.appendChild(ul); card.appendChild(wrap);
      });
      box.appendChild(card);
    });
  }

  function apply() {
    var q = $('q').value.trim().toLowerCase(), shown = 0, any = false;
    document.querySelectorAll('.topic').forEach(function (card) {
      var inTopic = current === 'all' || card.dataset.topic === current, n = 0;
      card.querySelectorAll('.note').forEach(function (li) {
        var ok = inTopic && (!q || li.dataset.q.indexOf(q) !== -1);
        li.hidden = !ok; if (ok) { n++; }
      });
      card.querySelectorAll('.group').forEach(function (g) {
        g.hidden = !g.querySelector('.note:not([hidden])');
      });
      card.hidden = n === 0; shown += n; if (n) { any = true; }
    });
    $('empty').hidden = any;
    $('result').textContent = q || current !== 'all' ? shown + (shown === 1 ? ' note' : ' notes') + ' found' : '';
  }

  function stats() {
    var total = topics.reduce(function (n, t) { return n + t.count; }, 0);
    var s = $('stats'); s.innerHTML = '';
    [[total, 'notes'], [topics.length, 'topics']].forEach(function (p) {
      var d = el('div', 'stat'); d.appendChild(el('strong', '', String(p[0]))); d.appendChild(el('span', '', p[1])); s.appendChild(d);
    });
    // optional: when the index was last regenerated (silently skipped if the API is unavailable)
    fetch(API).then(function (r) { return r.ok ? r.json() : null; }).then(function (c) {
      if (!c || !c.commit) { return; }
      var d = new Date(c.commit.committer.date);
      var x = el('div', 'stat'); x.appendChild(el('strong', '', d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })));
      x.appendChild(el('span', '', 'last update')); s.appendChild(x);
    }).catch(function () { /* ignore */ });
  }

  $('q').addEventListener('input', apply);

  fetch(RAW, { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) { throw new Error(r.status); } return r.text(); })
    .then(function (md) {
      topics = parse(md);
      if (!topics.length) { throw new Error('empty'); }
      stats(); renderChips(); renderTopics(); apply();
    })
    .catch(function () {
      $('topics').innerHTML = '<p class="empty">Could not load the index right now. Browse the notes on <a href="https://github.com/xexeo/til">GitHub</a>.</p>';
    });
})();
