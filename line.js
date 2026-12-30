/* The live request queue. Reads a small snapshot that the SILEX Requests app keeps up to date while a request
   night is on. Read only: nothing a viewer types here is sent anywhere. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var NEAR_EVERY = 10000, LIVE_EVERY = 20000, LEFT_OPEN_EVERY = 60000, IDLE_EVERY = 120000, SLOWEST = 300000, LEFT_OPEN_AFTER = 15 * 60000;
  var config = null, snap = null, state = "loading", fails = 0, timer = null, paused = false, editing = false, showAll = false, SHORT = 10;
  var touched = Date.now(), lastSaid = null, rowsByKey = {};
  var still = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };

  // ---------- small helpers
  function clean(s) { return String(s || "").trim().replace(/^@+/, "").toLowerCase(); }
  function songs(n) { return n === 1 ? "1 song" : n + " songs"; }
  function who(r) { return r.by ? "@" + r.by : (r.name || "SILEX"); }
  function text(el, v) { if (el.textContent !== v) el.textContent = v; }     // no change, no flicker, nothing read twice
  function show(el, on) { if (el.hidden === !!on) el.hidden = !on; }
  function make(tag, cls, words) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (words != null) e.textContent = words;
    return e;
  }
  function say(words) { if (words !== lastSaid) { lastSaid = words; $("say").textContent = words; } }
  function saved() { try { return localStorage.getItem("silex-queue-name") || ""; } catch (e) { return ""; } }
  function save(v) { try { v ? localStorage.setItem("silex-queue-name", v) : localStorage.removeItem("silex-queue-name"); } catch (e) {} }
  function title(r) { return r.title || r.song || ""; }
  function spotify(r) { return /^[A-Za-z0-9]+$/.test(r.sp || "") ? "https://open.spotify.com/track/" + r.sp : ""; }
  var me = clean(saved());

  // ---------- reading the line
  function every() {
    // Quick when your song is close, slower otherwise, and slower still each time the store doesn't answer.
    var mine = spots(), wait = state !== "open" && state !== "stale" ? IDLE_EVERY
      : Date.now() - touched > LEFT_OPEN_AFTER ? LEFT_OPEN_EVERY : mine.length && mine[0] <= 3 ? NEAR_EVERY : LIVE_EVERY;
    wait = Math.min(SLOWEST, wait * Math.pow(2, Math.min(fails, 4)));
    return Math.round(wait * (0.85 + Math.random() * 0.3));                  // spread out, so phones don't all ask at once
  }
  function touch() {
    var away = Date.now() - touched > LEFT_OPEN_AFTER;
    touched = Date.now();
    if (away && !document.hidden) cycle();
  }
  ["pointerdown", "keydown", "scroll"].forEach(function (n) { window.addEventListener(n, touch, { passive: true }); });
  function load() {
    if (window.SILEX_DEMO) { snap = window.SILEX_DEMO(); state = snap ? "open" : "closed"; render(); return Promise.resolve(); }
    if (config) return read();
    return fetch("/queue/config.json", { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (c) { config = c || {}; return read(); }, function () { state = "trouble"; render(); });
  }
  function read() {
    if (!config.url || !config.token) { snap = null; state = "closed"; render(); return Promise.resolve(); }
    return fetch(String(config.url).replace(/\/+$/, "") + "/get/" + encodeURIComponent(config.key || "silex-queue") +
      "?_token=" + encodeURIComponent(config.token), { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (body) {
      var got = body && body.result ? JSON.parse(body.result) : null;
      snap = got && typeof got === "object" && Array.isArray(got.list) ? got : null;
      fails = 0;
      state = snap ? "open" : "closed";
    }).catch(function () {
      fails += 1;
      if (snap && fails < 4) state = "stale"; else { snap = null; state = "trouble"; }
    }).then(function () { if (!paused) render(); });
  }
  function schedule() {
    clearTimeout(timer);
    if (!document.hidden && !paused) timer = setTimeout(cycle, every());
  }
  function cycle() { return load().then(schedule, schedule); }
  document.addEventListener("visibilitychange", function () {
    clearTimeout(timer);
    if (!document.hidden && !paused) { touched = Date.now(); cycle(); }
  });

  // ---------- drawing it
  function spots() {
    var out = [];
    if (!me || !snap) return out;
    snap.list.forEach(function (r) { if (clean(r.by) === me) out.push(r.n); });
    (snap.more || []).forEach(function (n, i) { if (clean(n) === me) out.push(snap.list.length + i + 1); });
    return out;
  }
  // the song someone asked for when another viewer already had it in
  function shared() {
    var has = function (r) { return !!r && (r.also || []).some(function (h) { return clean(h) === me; }); };
    if (!me || !snap) return null;
    return has(snap.now) ? { now: true, r: snap.now } : snap.list.filter(has).map(function (r) { return { r: r }; })[0] || null;
  }
  function render() {
    var open = (state === "open" || state === "stale") && !!snap;
    show($("queue"), open);
    document.documentElement.className = open ? "open" : "";
    show($("navQueue").parentNode, open);
    show($("credit"), open);
    drawHead(open);
    drawNow(open);
    drawSpot(open);
    if (open) drawRows();
    drawSkip(open);
    drawHow(open);
  }

  function drawHead(open) {
    var n = open ? snap.count || 0 : 0;
    text($("state"), !open ? (state === "loading" ? "Loading the queue..." : state === "trouble" ? "We can't load the queue right now. Your request still counts. Ask in the live for your spot."
        : "The queue is closed. Message me on TikTok and make your case. Begging works.")
      : state === "stale" ? "Connection lost. Showing the last queue we loaded."
      : (n ? songs(n) + " in the queue. " : "The queue is empty. ") + (snap.intake !== "closed" && snap.closes ? "Last call. Requests close at " + new Date(snap.closes * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + "."
        : snap.intake === "open" ? "Requests are open."
        : snap.intake === "skips" ? "Gift skips only right now." : "Requests are closed."));
    text($("live"), state === "closed" ? "Convince me to go live" : "Watch live on TikTok");
    $("live").href = "https://www.tiktok.com/@therealsilex" + (state === "closed" ? "" : "/live");
  }

  function drawNow(open) {
    var r = open && snap.now;
    show($("now"), !!r);
    if (!r) return;
    text($("nowTitle"), title(r) + (r.artist ? " by " + r.artist : ""));
    text($("nowBy"), "Requested by " + who(r) + (r.gift ? " with " + r.gift : ""));
    var link = spotify(r);
    show($("nowLink"), !!link);
    if (link) $("nowLink").href = link;
  }

  function drawSpot(open) {
    var mine = open ? spots() : [], playing = !!(open && me && snap.now && clean(snap.now.by) === me);
    var found = mine.length > 0 && !editing;
    var theirs = open && !editing && !found && !playing ? shared() : null;
    show($("found"), found || !!theirs || (playing && !editing));
    show($("form"), !open || editing || !me || (!mine.length && !playing && !theirs));
    show($("change"), open && !!me && !editing && (found || playing || !!theirs));
    text($("spotHead"), open ? (found || theirs || (playing && !editing) ? "@" + me : "Find your song") : "Save your username");
    text($("go"), open ? "Search" : "Save");
    text($("hint"), open ? "Your username is only saved on this device."
      : me ? "Saved as @" + me + ". Your spot will show here when the queue opens." : "Your spot will show here when the queue opens.");
    document.title = "Song Requests | SILEX";
    var miss = "";
    if (found) {
      var first = mine[0], ahead = first - 1;
      text($("place"), ahead ? "You're #" + first : "You're up next");
      text($("before"), ahead ? songs(ahead) + " ahead of you" : "Get back to the live. Your song is next.");
      text($("also"), mine.length > 1 ? "Your other songs: " + mine.slice(1).map(function (n) { return "#" + n; }).join(", ") : "");
      document.title = ahead ? "#" + first + " in the queue | SILEX" : "You're up next! | SILEX";
      say("@" + me + (ahead ? ", you're number " + first + ". " + songs(ahead) + " ahead of you." : ", you're up next. Get back to the live."));
      var stuck = snap.list.filter(function (r) { return r.swap && clean(r.by) === me; })[0];
      if (stuck) text($("also"), "We couldn't find \"" + title(stuck) + "\". Comment \"" + (snap.trigger || "play") + "\" and another song in the live chat. You keep your spot.");
    } else if (playing && !editing) {
      text($("place"), "Your song is playing now");
      text($("before"), title(snap.now));
      text($("also"), "");
      say("@" + me + ", your song is playing now.");
    } else if (theirs) {
      var where = theirs.now ? "Your song is playing now" : "Your song is #" + theirs.r.n;
      text($("place"), where);
      text($("before"), title(theirs.r) + (theirs.now ? "" : " is already in the queue. " + who(theirs.r) + " asked first."));
      text($("also"), theirs.now || !snap.gift_note ? "" : "A skip gift gets you your own spot, closer to the front.");
      say("@" + me + ", " + where.charAt(0).toLowerCase() + where.slice(1) + ".");
    } else if (open && me && !editing) {
      miss = "We couldn't find @" + me + " in the queue. Check the spelling, or request a song in the LIVE chat.";
      say(miss);
    }
    cheer(found && mine[0] === 1);
    show($("miss"), !!miss);
    text($("miss"), miss);
  }

  // The moment you reach the front: the box lights up, and phones that allow it buzz once.
  var wasNext = false;
  function cheer(next) {
    $("found").classList.toggle("next", next);
    if (next && !wasNext && !still.matches && navigator.vibrate) { try { navigator.vibrate([180, 90, 180]); } catch (e) {} }
    wasNext = next;
  }

  function row(r) {
    var li = make("li"), n = make("span", "n"), song = make("div"), by = make("p", "who", who(r));
    song.appendChild(make("p", "title", title(r)));
    if (r.artist) song.appendChild(make("p", "artist", r.artist));
    if (r.swap) by.appendChild(make("span", "tag", "Needs a new song"));
    else if (r.gift || r.free_skip) {
      by.appendChild(make("span", "tag", r.gift || "Free skip"));
    }
    li.append(n, song, by);
    var link = spotify(r);
    if (link) {
      var a = make("a", "sp", "Spotify");
      a.href = link;
      a.setAttribute("aria-label", "Spotify: " + title(r) + (r.artist ? " by " + r.artist : ""));
      li.appendChild(a);
    }
    li.__n = n;
    return li;
  }
  function drawRows() {
    var box = $("rows"), focus = document.activeElement, next = {}, seen = {}, was = {}, parts = document.createDocumentFragment();
    Object.keys(rowsByKey).forEach(function (k) { was[k] = rowsByKey[k].getBoundingClientRect().top; });
    snap.list.forEach(function (r) {
      var k = [r.by, title(r), r.artist, r.gift, r.free_skip, r.sp, r.swap].join("|");
      seen[k] = (seen[k] || 0) + 1;
      k += "#" + seen[k];
      var li = rowsByKey[k] || row(r);
      li.className = (r.paid ? "paid" : "") + (me && clean(r.by) === me ? " mine" : "");
      text(li.__n, String(r.n));
      parts.appendChild(li);
      next[k] = li;
    });
    box.replaceChildren(parts);
    var n = snap.list.length, long = n > SHORT + 2;                          // a long queue opens short, always with your own songs
    if (long && !showAll) snap.list.forEach(function (r, i) { box.children[i].hidden = i >= SHORT && !(me && clean(r.by) === me); });
    else Array.prototype.forEach.call(box.children, function (li) { li.hidden = false; });
    show($("all"), long);
    text($("all"), showAll ? "Show fewer songs" : "Show all " + n + " songs");
    $("all").setAttribute("aria-expanded", String(showAll));
    rowsByKey = next;
    if (focus && focus !== document.body && box.contains(focus)) focus.focus({ preventScroll: true });
    if (!still.matches && document.body.animate) Object.keys(next).forEach(function (k) {   // rows slide up as the queue moves
      if (!(k in was) || next[k].hidden) return;
      var d = was[k] - next[k].getBoundingClientRect().top;
      if (d && Math.abs(d) < 900) next[k].animate([{ transform: "translateY(" + d + "px)" }, { transform: "none" }], { duration: 350, easing: "ease-out" });
    });
    var left = (snap.count || 0) - snap.list.length;
    show($("rest"), !snap.count || (left > 0 && (showAll || !long)));
    text($("rest"), left > 0 ? "Plus " + left + " more " + (left === 1 ? "song" : "songs") + ". Search your username to see your spot." : "No songs are waiting.");
  }

  function drawHow(open) {
    var word = open && snap.trigger || "play";
    text($("howDo"), "Type \"" + word + "\", then the song and the artist. For example: " + word + " Thriller Michael Jackson");
  }

  // Gift lines, best first. A gift puts a song at the back of its own line, so the new spot is
  // everyone in that line and the lines above it, plus one. Real numbers only, and only gifts that would help.
  function giftLines() { return (snap.lines || []).filter(function (l) { return l.label !== "Free"; }); }
  var JET = '<path d="M32 4c3 0 5 6 5 13v7l21 13v6l-21-6v12l7 5v5l-12-3-12 3v-5l7-5V37L6 43v-6l21-13v-7c0-7 2-13 5-13z" fill="currentColor"/>';
  var ICONS = [
    '<circle cx="21" cy="43" r="12" fill="currentColor"/><path d="M31 33 58 6M35 43 57 25M21 29 39 7" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>',
    '<path d="M32 34C30 20 18 14 6 16c3 10 12 16 22 17zM32 34c2-14 14-20 26-18-3 10-12 16-22 17z" fill="currentColor"/><path d="M32 32v10M6 50c6-6 11-6 17 0s11 6 17 0 11-6 18 0" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>',
    '<circle cx="32" cy="32" r="13" fill="currentColor"/><ellipse cx="32" cy="32" rx="28" ry="9" transform="rotate(-24 32 32)" fill="none" stroke="currentColor" stroke-width="4.5"/>'];
  function drawSkip(open) {
    var lines = open && snap.gift_note && snap.intake !== "closed" ? giftLines() : [], mine = open ? spots() : [];
    var from = mine.length ? mine[0] : (snap ? snap.count || 0 : 0) + 1, before = 0, h = [];
    lines.forEach(function (l, i) {
      before += l.count || 0;
      var to = before + 1;
      if (to < from) h.push({ label: l.label, to: to, skips: from - to, i: i });
    });
    show($("skip"), h.length > 0);
    var next = mine[0] === 1;
    barOn = mine.length > 0 && (h.length > 0 || next);
    if (barOn) {
      text($("barPlace"), next ? "You're up next" : "You're #" + from);
      text($("barAhead"), next ? "Get back to the live" : songs(from - 1) + " ahead of you");
      text($("barGo"), next ? "Watch live" : "Skip the line");
      $("barGo").href = next ? "https://www.tiktok.com/@therealsilex/live" : "#skip";
    }
    drawBar();
    if (!h.length) return;
    text($("skipLead"), (mine.length ? "Send one of these gifts on the live and your song is guaranteed to play." : "A new free request would be #" + from + ". Send one of these gifts and your song is guaranteed to play."));
    text($("skipFine"), (mine.length ? "Your song moves up by itself when the gift comes in." : "Send the gift, then comment your song.") +
      " Bigger gifts play first, so your spot can move back. Free requests play as time allows and aren't guaranteed. No refunds. Ages 18 and up to send gifts.");
    var key = JSON.stringify([h, mine.length]);
    if ($("gifts").__k === key) return;
    $("gifts").__k = key;
    var at = document.activeElement, keep = at && at.getAttribute("data-gift"), out = h.map(function (g) {
      var li = make("li"), a = make("a", "gift"), words = make("span", "words");
      a.href = "https://www.tiktok.com/@therealsilex/live";
      a.setAttribute("data-gift", g.label);
      a.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + (/jet/i.test(g.label) ? JET : ICONS[/meteor/i.test(g.label) ? 0 : /whale/i.test(g.label) ? 1 : /galaxy/i.test(g.label) ? 2 : Math.min(g.i, 2)]) + "</svg>";
      [["name", g.label], ["jump", (mine.length ? "Jump to #" : "Get in at #") + g.to], ["less", "Skip " + songs(g.skips)]].forEach(function (x) {
        var e = make("span", x[0], x[1]); words.appendChild(e);
      });
      a.append(words, make("span", "cta", "Send gift"));
      li.appendChild(a);
      return li;
    });
    $("gifts").replaceChildren.apply($("gifts"), out);
    if (keep) out.forEach(function (li) { if (li.firstChild.getAttribute("data-gift") === keep) li.firstChild.focus({ preventScroll: true }); });
  }

  // Phones only: once your spot and the gifts have scrolled away, a small bar keeps them in reach.
  var barOn = false, inView = {};
  function drawBar() { show($("bar"), barOn && !inView.spot && !inView.skip && !inView.hero); }
  if (window.IntersectionObserver) {
    var watch = new IntersectionObserver(function (es) {
      es.forEach(function (e) { inView[e.target.id || "hero"] = e.isIntersecting; });
      drawBar();
    });
    [$("spot"), $("skip"), document.querySelector(".hero")].forEach(function (e) { watch.observe(e); });
  }

  // ---------- what a viewer can do
  $("form").addEventListener("submit", function (e) {
    e.preventDefault();
    me = clean($("name").value);
    save(me);
    editing = false;
    lastSaid = null;
    render();
    if (state === "closed") say(me ? "Saved as @" + me + "." : "Username cleared.");
    if (!$("change").hidden) $("change").focus({ preventScroll: true });
  });
  $("change").addEventListener("click", function () { editing = true; render(); $("name").focus(); $("name").select(); });
  $("all").addEventListener("click", function () {
    showAll = !showAll;
    render();
    if (!showAll) $("queue").scrollIntoView();
  });
  $("pause").addEventListener("click", function () {
    paused = !paused;
    text($("pause"), paused ? "Resume" : "Pause");
    text($("fresh"), paused ? "Paused at " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      : "Updates automatically");
    document.body.className = paused ? "paused" : "";
    clearTimeout(timer);
    if (!paused) cycle();
  });
  $("name").value = me ? "@" + me : "";
  window.SILEX_REFRESH = cycle;
  cycle();
})();
