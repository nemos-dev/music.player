// Music Player Pro — HTML/CSS/JS only
const DEMO_TRACK = {
  id: "demo-listen",
  name: "Listen to Your Heart",
  artist: "Miyagi & Эндшпиль",
  src: "songs/listen-to-your-heart.mp3",
  cover: "cover/listen.jpg",
  local: false,
  fav: false,
};

const $ = (id) => document.getElementById(id);

// DOM
const audio = $("audio");
const cover = $("cover");
const songEl = $("song");
const artistEl = $("artist");
const statusEl = $("status");

const playBtn = $("play");
const prevBtn = $("prev");
const nextBtn = $("next");
const shuffleBtn = $("shuffle");
const repeatBtn = $("repeat");

const seek = $("seek");
const cur = $("cur");
const dur = $("dur");

const muteBtn = $("mute");
const vol = $("vol");
const volTxt = $("volTxt");

const speed = $("speed");
const speedTxt = $("speedTxt");

const setABtn = $("setA");
const setBBtn = $("setB");
const clrABtn = $("clrAB");
const abTxt = $("abTxt");

const favBtn = $("favBtn");

const listEl = $("list");
const countEl = $("count");
const searchEl = $("search");
const sortBtn = $("sortBtn");
const clearLibBtn = $("clearLib");

const fileInput = $("fileInput");
const dropzone = $("dropzone");

const themeBtn = $("themeBtn");
const themeLabel = $("themeLabel");

const miniCover = $("miniCover");
const miniTitle = $("miniTitle");
const miniSub = $("miniSub");
const miniSeek = $("miniSeek");
const miniPrev = $("miniPrev");
const miniPlay = $("miniPlay");
const miniNext = $("miniNext");

// Visualizer
const viz = $("viz");
const vctx = viz.getContext("2d", { alpha: true });

// State
let library = [DEMO_TRACK];
let index = 0;
let isPlaying = false;
let isShuffle = false;
let repeatMode = "off"; // off|all|one

let abA = null;
let abB = null;
let abEnabled = false;

let sortMode = "default"; // default|title|artist|fav

let audioCtx = null;
let analyser = null;
let sourceNode = null;

const URLS_TO_REVOKE = new Set();

// IndexedDB
const DB_NAME = "music_player_pro_db";
const DB_STORE = "songs";

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbPut(song) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).put(song);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbGetAll() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readonly");
    const req = tx.objectStore(DB_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function dbDelete(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// Helpers
function fmt(sec) {
  if (!isFinite(sec)) return "0:00";
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
function setStatus(t) { statusEl.textContent = t; }
function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  themeLabel.textContent = theme === "light" ? "Light" : "Dark";
  localStorage.setItem("mpp_theme", theme);
}
function toggleTheme() {
  const curTheme = document.documentElement.getAttribute("data-theme") || "dark";
  setTheme(curTheme === "dark" ? "light" : "dark");
}
function setRepeatLabel() {
  repeatBtn.textContent =
    repeatMode === "off" ? "Repeat: Off" :
    repeatMode === "all" ? "Repeat: All" : "Repeat: One";
}
function setShuffleUI() { shuffleBtn.classList.toggle("active", isShuffle); }
function setFavUI() {
  const t = library[index];
  const isFav = !!t?.fav;
  favBtn.textContent = isFav ? "♥" : "♡";
  favBtn.classList.toggle("active", isFav);
}
function setPlayUI() {
  playBtn.textContent = isPlaying ? "⏸" : "▶";
  miniPlay.textContent = playBtn.textContent;
}
function setMuteUI() {
  muteBtn.textContent = (audio.muted || audio.volume === 0) ? "🔇" : "🔊";
}
function setSpeedUI() {
  const v = Number(speed.value) / 100;
  speedTxt.textContent = `${v.toFixed(2)}×`;
}
function setABUI() {
  const a = abA == null ? "—" : fmt(abA);
  const b = abB == null ? "—" : fmt(abB);
  abTxt.textContent = `A: ${a}  B: ${b}${abEnabled ? "  (ON)" : ""}`;
}
function currentTrack() { return library[index]; }
function ensureIndexValid() {
  if (library.length === 0) library = [DEMO_TRACK];
  index = Math.max(0, Math.min(index, library.length - 1));
}
function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
function highlightActiveRow() {
  const rows = listEl.querySelectorAll(".row");
  rows.forEach(r => r.classList.remove("active"));
  const t = currentTrack();
  const active = listEl.querySelector(`.row[data-id="${t?.id}"]`);
  if (active) active.classList.add("active");
}
function updateMini() {
  const t = currentTrack();
  miniCover.src = t.cover;
  miniTitle.textContent = t.name;
  miniSub.textContent = t.artist;
}
function updateMediaSession() {
  if (!("mediaSession" in navigator)) return;
  const t = currentTrack();
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.name,
      artist: t.artist,
      artwork: [
        { src: t.cover, sizes: "512x512", type: "image/jpeg" },
        { src: t.cover, sizes: "1024x1024", type: "image/jpeg" },
      ]
    });
    navigator.mediaSession.setActionHandler("play", () => play());
    navigator.mediaSession.setActionHandler("pause", () => pause());
    navigator.mediaSession.setActionHandler("previoustrack", () => prev());
    navigator.mediaSession.setActionHandler("nexttrack", () => next(false));
    navigator.mediaSession.setActionHandler("seekto", (details) => {
      if (details.fastSeek && "fastSeek" in audio) audio.fastSeek(details.seekTime);
      else audio.currentTime = details.seekTime;
    });
  } catch {}
}
function updateDurationsAsync() {
  const ids = Array.from(listEl.querySelectorAll("[data-dur]"))
    .map(el => el.getAttribute("data-dur"));
  ids.forEach((id) => {
    const t = library.find(x => x.id === id);
    if (!t) return;
    const temp = new Audio();
    temp.src = t.src;
    temp.addEventListener("loadedmetadata", () => {
      const el = listEl.querySelector(`[data-dur="${id}"]`);
      if (el) el.textContent = fmt(temp.duration);
    }, { once: true });
  });
}
function rebuildVisibleList() {
  const q = (searchEl.value || "").trim().toLowerCase();

  let arr = library.slice();
  if (sortMode === "title") arr.sort((a,b)=>a.name.localeCompare(b.name));
  if (sortMode === "artist") arr.sort((a,b)=>a.artist.localeCompare(b.artist));
  if (sortMode === "fav") arr.sort((a,b)=>Number(!!b.fav)-Number(!!a.fav) || a.name.localeCompare(b.name));

  const mapped = arr
    .map((t) => ({ t, i: library.findIndex(x=>x.id===t.id) }))
    .filter((o) => ((o.t.name + " " + o.t.artist).toLowerCase().includes(q)));

  listEl.innerHTML = "";
  for (const o of mapped) {
    const t = o.t;
    const row = document.createElement("div");
    row.className = "row";
    row.dataset.id = t.id;
    row.dataset.i = String(o.i);

    row.innerHTML = `
      <div class="leftMeta">
        <img class="thumb" src="${t.cover}" alt="c">
        <div class="tMeta">
          <div class="tName">${escapeHtml(t.name)}</div>
          <div class="tArtist">${escapeHtml(t.artist)}</div>
        </div>
      </div>
      <div class="rightMeta">
        ${t.local ? '<span class="badge">local</span>' : ''}
        ${t.fav ? '<span class="badge fav">fav</span>' : ''}
        <div class="time" data-dur="${t.id}">--:--</div>
      </div>
    `;

    row.addEventListener("click", () => {
      const i = Number(row.dataset.i);
      loadTrack(i, true);
      play();
    });

    // right click = remove (only added, not demo)
    row.addEventListener("contextmenu", async (e) => {
      e.preventDefault();
      if (t.id === DEMO_TRACK.id) {
        setStatus("Demo track cannot be removed");
        return;
      }
      await removeTrackById(t.id);
    });

    listEl.appendChild(row);
  }

  countEl.textContent = `${library.length} tracks (right click to remove added songs)`;
  highlightActiveRow();
  updateDurationsAsync();
}

// Visualizer
function attachAudioGraphOnce() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 1024;

  sourceNode = audioCtx.createMediaElementSource(audio);
  sourceNode.connect(analyser);
  analyser.connect(audioCtx.destination);

  drawViz();
}
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w/2, h/2);
  ctx.beginPath();
  ctx.moveTo(x+rr, y);
  ctx.arcTo(x+w, y, x+w, y+h, rr);
  ctx.arcTo(x+w, y+h, x, y+h, rr);
  ctx.arcTo(x, y+h, x, y, rr);
  ctx.arcTo(x, y, x+w, y, rr);
  ctx.closePath();
}
function drawViz() {
  requestAnimationFrame(drawViz);
  if (!analyser) {
    vctx.clearRect(0,0,viz.width,viz.height);
    return;
  }
  const w = viz.width, h = viz.height;
  const data = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(data);

  vctx.clearRect(0,0,w,h);
  vctx.globalAlpha = 0.22;
  vctx.fillStyle = "rgba(0,0,0,0.55)";
  vctx.fillRect(0,0,w,h);
  vctx.globalAlpha = 1;

  const bars = 80;
  const step = Math.floor(data.length / bars);
  const gap = 6;
  const barW = (w - gap*(bars-1)) / bars;

  for (let i=0;i<bars;i++) {
    const v = data[i*step] / 255;
    const barH = Math.max(6, v * (h-12));
    const x = i*(barW+gap);
    const y = h - barH;

    const grad = vctx.createLinearGradient(0,y,0,h);
    grad.addColorStop(0, "rgba(139,92,246,0.95)");
    grad.addColorStop(0.6, "rgba(6,182,212,0.75)");
    grad.addColorStop(1, "rgba(34,197,94,0.55)");
    vctx.fillStyle = grad;

    roundRect(vctx, x, y, barW, barH, 10);
    vctx.fill();
  }
}

// Playback
function loadTrack(i, userAction=false) {
  ensureIndexValid();
  index = i;
  const t = currentTrack();

  audio.src = t.src;
  cover.src = t.cover;
  songEl.textContent = t.name;
  artistEl.textContent = t.artist;

  updateMini();
  updateMediaSession();

  abEnabled = false;
  setABUI();

  seek.value = 0;
  miniSeek.value = 0;
  cur.textContent = "0:00";
  dur.textContent = "0:00";

  highlightActiveRow();
  setFavUI();

  audio.load();
  setStatus(userAction ? "Loaded" : "Auto loaded");
}
function play() {
  attachAudioGraphOnce();
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(()=>{});
  audio.play().then(() => {
    isPlaying = true;
    setPlayUI();
    setStatus("Playing");
  }).catch(() => {
    setStatus("Browser blocked autoplay — click Play again");
  });
}
function pause() {
  audio.pause();
  isPlaying = false;
  setPlayUI();
  setStatus("Paused");
}
function togglePlay() { isPlaying ? pause() : play(); }
function jumpToRandom() {
  if (library.length <= 1) return;
  let candidate = index;
  let guard = 0;
  while (candidate === index && guard < 25) {
    candidate = Math.floor(Math.random() * library.length);
    guard++;
  }
  loadTrack(candidate, true);
  play();
}
function prev() {
  if (library.length <= 1) return;
  if (isShuffle) return jumpToRandom();
  const i = (index - 1 + library.length) % library.length;
  loadTrack(i, true);
  play();
}
function next(auto=false) {
  if (repeatMode === "one" && auto) {
    audio.currentTime = 0;
    play();
    return;
  }
  if (library.length <= 1) {
    if (repeatMode === "all") {
      audio.currentTime = 0;
      play();
    } else {
      pause();
      setStatus("Ended");
    }
    return;
  }
  if (isShuffle) return jumpToRandom();

  let i = index + 1;
  if (i >= library.length) {
    if (repeatMode === "all") i = 0;
    else {
      pause();
      setStatus("Playlist ended");
      return;
    }
  }
  loadTrack(i, true);
  play();
}
function syncSeekBars() {
  if (!isFinite(audio.duration) || audio.duration <= 0) return;
  const v = Math.floor((audio.currentTime / audio.duration) * 1000);
  seek.value = String(v);
  miniSeek.value = String(v);
}
function checkABLoop() {
  if (!abEnabled || abA == null || abB == null) return;
  if (abB <= abA) return;
  if (audio.currentTime >= abB) audio.currentTime = abA;
}

// Library add
function guessMeta(fileName) {
  const base = fileName.replace(/\.[^/.]+$/, "");
  const parts = base.split(" - ");
  if (parts.length >= 2) {
    return { artist: parts[0].trim().slice(0,60), title: parts.slice(1).join(" - ").trim().slice(0,60) };
  }
  return { artist: "Local", title: base.trim().slice(0,60) };
}
function makeId() {
  return "local-" + Math.random().toString(16).slice(2) + "-" + Date.now().toString(16);
}
async function addFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;

  let added = 0;
  for (const file of files) {
    if (!file.type.startsWith("audio/")) continue;

    const id = makeId();
    const meta = guessMeta(file.name);

    const url = URL.createObjectURL(file);
    URLS_TO_REVOKE.add(url);

    const track = {
      id,
      name: meta.title,
      artist: meta.artist,
      src: url,
      cover: DEMO_TRACK.cover,
      local: true,
      fav: false,
    };
    library.push(track);

    try {
      await dbPut({
        id,
        name: track.name,
        artist: track.artist,
        cover: track.cover,
        fav: false,
        blob: file,
      });
      setStatus(`Saved: ${track.name}`);
    } catch {
      setStatus(`Added (not saved): ${track.name}`);
    }

    added++;
  }

  if (added) {
    rebuildVisibleList();
    setStatus(`Added ${added} song(s) ✅`);
  } else {
    setStatus("No audio files found");
  }
}
async function restoreFromDB() {
  try {
    const all = await dbGetAll();
    if (!all.length) return;
    for (const s of all) {
      if (library.some(x => x.id === s.id)) continue;
      const url = URL.createObjectURL(s.blob);
      URLS_TO_REVOKE.add(url);
      library.push({
        id: s.id,
        name: s.name,
        artist: s.artist,
        src: url,
        cover: s.cover || DEMO_TRACK.cover,
        local: true,
        fav: !!s.fav,
      });
    }
    setStatus(`Restored ${all.length} saved song(s)`);
  } catch {}
}
async function removeTrackById(id) {
  const pos = library.findIndex(t => t.id === id);
  if (pos < 0) return;
  const t = library[pos];
  if (t.id === DEMO_TRACK.id) return;

  const wasCurrent = (pos === index);

  if (t.local && t.src && t.src.startsWith("blob:")) {
    try { URL.revokeObjectURL(t.src); } catch {}
    URLS_TO_REVOKE.delete(t.src);
  }

  library.splice(pos, 1);
  try { await dbDelete(id); } catch {}

  if (wasCurrent) {
    index = 0;
    loadTrack(index, true);
    pause();
  } else {
    ensureIndexValid();
  }

  rebuildVisibleList();
  setStatus("Removed");
}
async function clearAddedSongs() {
  const toRemove = library.filter(t => t.id !== DEMO_TRACK.id).map(t => t.id);
  for (const id of toRemove) await removeTrackById(id);
  setStatus("Cleared added songs");
}

// Events
playBtn.addEventListener("click", togglePlay);
miniPlay.addEventListener("click", togglePlay);

prevBtn.addEventListener("click", prev);
miniPrev.addEventListener("click", prev);

nextBtn.addEventListener("click", () => next(false));
miniNext.addEventListener("click", () => next(false));

shuffleBtn.addEventListener("click", () => {
  isShuffle = !isShuffle;
  setShuffleUI();
  setStatus(isShuffle ? "Shuffle ON" : "Shuffle OFF");
});

repeatBtn.addEventListener("click", () => {
  repeatMode = repeatMode === "off" ? "all" : repeatMode === "all" ? "one" : "off";
  setRepeatLabel();
  setStatus(`Repeat: ${repeatMode.toUpperCase()}`);
});

favBtn.addEventListener("click", async () => {
  const t = currentTrack();
  t.fav = !t.fav;
  setFavUI();
  rebuildVisibleList();

  if (t.local) {
    try {
      const all = await dbGetAll();
      const rec = all.find(x => x.id === t.id);
      if (rec) {
        rec.fav = t.fav;
        await dbPut(rec);
      }
    } catch {}
  }
});

muteBtn.addEventListener("click", () => {
  audio.muted = !audio.muted;
  setMuteUI();
});

vol.addEventListener("input", () => {
  audio.volume = Number(vol.value)/100;
  audio.muted = false;
  volTxt.textContent = `${vol.value}%`;
  setMuteUI();
});

speed.addEventListener("input", () => {
  const v = Number(speed.value)/100;
  audio.playbackRate = v;
  setSpeedUI();
});

seek.addEventListener("input", () => {
  if (!isFinite(audio.duration)) return;
  audio.currentTime = (Number(seek.value)/1000) * audio.duration;
});
miniSeek.addEventListener("input", () => {
  if (!isFinite(audio.duration)) return;
  audio.currentTime = (Number(miniSeek.value)/1000) * audio.duration;
});

audio.addEventListener("loadedmetadata", () => {
  dur.textContent = fmt(audio.duration);
});

audio.addEventListener("timeupdate", () => {
  cur.textContent = fmt(audio.currentTime);
  syncSeekBars();
  checkABLoop();
});

audio.addEventListener("ended", () => next(true));

fileInput.addEventListener("change", (e) => {
  addFiles(e.target.files);
  fileInput.value = "";
});

// Drag & Drop
["dragenter","dragover"].forEach(ev => {
  window.addEventListener(ev, (e) => {
    e.preventDefault();
    dropzone.style.opacity = "1";
  });
});
["dragleave","drop"].forEach(ev => {
  window.addEventListener(ev, (e) => {
    e.preventDefault();
    dropzone.style.opacity = "";
  });
});
window.addEventListener("drop", (e) => {
  const files = e.dataTransfer?.files;
  if (files && files.length) addFiles(files);
});

// A-B loop
setABtn.addEventListener("click", () => {
  abA = audio.currentTime;
  abEnabled = (abA != null && abB != null && abB > abA);
  setABUI();
  setStatus("Set A");
});
setBBtn.addEventListener("click", () => {
  abB = audio.currentTime;
  abEnabled = (abA != null && abB != null && abB > abA);
  setABUI();
  setStatus("Set B");
});
clrABtn.addEventListener("click", () => {
  abA = null; abB = null; abEnabled = false;
  setABUI();
  setStatus("A–B cleared");
});

searchEl.addEventListener("input", rebuildVisibleList);

sortBtn.addEventListener("click", () => {
  sortMode =
    sortMode === "default" ? "title" :
    sortMode === "title" ? "artist" :
    sortMode === "artist" ? "fav" : "default";
  sortBtn.textContent =
    sortMode === "default" ? "Sort: Default" :
    sortMode === "title" ? "Sort: Title" :
    sortMode === "artist" ? "Sort: Artist" : "Sort: Favorites";
  rebuildVisibleList();
});

clearLibBtn.addEventListener("click", clearAddedSongs);

themeBtn.addEventListener("click", toggleTheme);

// Hotkeys
window.addEventListener("keydown", (e) => {
  const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
  if (tag === "input" || tag === "textarea") return;

  const k = e.key.toLowerCase();
  if (e.code === "Space") {
    e.preventDefault();
    togglePlay();
  } else if (e.key === "ArrowRight") {
    next(false);
  } else if (e.key === "ArrowLeft") {
    prev();
  } else if (k === "s") {
    shuffleBtn.click();
  } else if (k === "r") {
    repeatBtn.click();
  } else if (k === "m") {
    muteBtn.click();
  } else if (k === "t") {
    themeBtn.click();
  } else if (k === "f") {
    favBtn.click();
  } else if (k === "a") {
    setABtn.click();
  } else if (k === "b") {
    setBBtn.click();
  } else if (k === "l") {
    clrABtn.click();
  } else if (k === "+" || k === "=") {
    vol.value = String(Math.min(100, Number(vol.value)+5));
    vol.dispatchEvent(new Event("input"));
  } else if (k === "-") {
    vol.value = String(Math.max(0, Number(vol.value)-5));
    vol.dispatchEvent(new Event("input"));
  } else if (k === ".") {
    speed.value = String(Math.min(200, Number(speed.value)+5));
    speed.dispatchEvent(new Event("input"));
  } else if (k === ",") {
    speed.value = String(Math.max(50, Number(speed.value)-5));
    speed.dispatchEvent(new Event("input"));
  }
});

// Init
function init() {
  const savedTheme = localStorage.getItem("mpp_theme") || "dark";
  setTheme(savedTheme);

  audio.volume = Number(vol.value)/100;
  volTxt.textContent = `${vol.value}%`;
  setMuteUI();

  audio.playbackRate = Number(speed.value)/100;
  setSpeedUI();

  setRepeatLabel();
  setShuffleUI();
  setABUI();

  loadTrack(0, false);
  updateMini();

  restoreFromDB().then(() => {
    rebuildVisibleList();
    ensureIndexValid();
    highlightActiveRow();
  });

  rebuildVisibleList();
  setStatus("Ready ✅  (Add songs with button or drag&drop)");
}

init();