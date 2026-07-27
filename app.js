// === Constants ===

const DIFFICULTY_CONFIG = {
  easy:   { guestCount: 8,  decksUnlocked: [1, 2],       departureTime: 420 },
  normal: { guestCount: 14, decksUnlocked: [1, 2, 3],    departureTime: 360 },
  hard:   { guestCount: 20, decksUnlocked: [1, 2, 3, 4], departureTime: 300 }
};

const MUTINY_THRESHOLD  = 35;
const STARTING_GIFTS    = 3;
const FEEDBACK_DURATION = 2200;

const REQUEST_TRAITS = ['quiet', 'nearPool', 'budget', 'highDeck', 'largeSize', 'view'];

const TRAIT_LABELS = {
  quiet:    'Quiet',
  nearPool: 'Pool-side',
  budget:   'Budget',
  highDeck: 'High deck',
  largeSize:'Spacious',
  view:     'Ocean view'
};

const FIRST_NAMES = [
  'Amelia','Noah','Sofia','Liam','Grace','Oliver','Mia','Ethan',
  'Ava','Lucas','Isla','Henry','Nora','Felix','Ruby','Owen',
  'Cleo','Sam','Dana','Ray'
];

// === State ===

let guests          = [];
let cabins          = [];
let currentDeck     = 1;
let departureTime   = 0;
let isPaused        = false;
let avgSatisfaction = 100;
let activeEvents    = [];
let selectedGuestId = null;
let voyageState     = 'setup';
let difficulty      = 'normal';
let giftInventory   = STARTING_GIFTS;
let lastAssignment  = null;       // {guestId, cabinId} for undo
let clockHandle     = null;
let eventHandle     = null;
let feedbackTimer   = null;

// === Helpers ===

function clampMood(v) {
  return Math.max(0, Math.min(100, typeof v === 'number' && !isNaN(v) ? v : 0));
}

function moodClass(mood) {
  if (mood >= 70) return 'mood-green';
  if (mood >= 40) return 'mood-yellow';
  return 'mood-red';
}

function requestText(flags) {
  if (!flags || flags.length === 0) return 'Anywhere is fine.';
  return 'I need ' + flags.map(f => (TRAIT_LABELS[f] || f).toLowerCase()).join(' & ') + '.';
}

function cabinDesc(traits) {
  if (!traits) return '';
  const parts = [];
  if (traits.nearPool)             parts.push('pool-side');
  if (traits.noise)                parts.push(traits.noise + ' noise');
  if (traits.size)                 parts.push(traits.size);
  if (traits.priceTier)            parts.push(traits.priceTier + ' price');
  return parts.join(' · ');
}

// === Match scoring ===

function scoreMatch(guest, cabin) {
  const flags = guest.requestFlags || [];
  let delta = 0;
  if (flags.includes('quiet'))    delta += cabin.traits.noise === 'low' ? 25 : cabin.traits.noise === 'high' ? -20 : 5;
  if (flags.includes('nearPool')) delta += cabin.traits.nearPool ? 20 : -8;
  if (flags.includes('budget'))   delta += cabin.traits.priceTier === 'low' ? 20 : cabin.traits.priceTier === 'high' ? -18 : 0;
  if (flags.includes('largeSize'))delta += cabin.traits.size === 'large' ? 18 : cabin.traits.size === 'small' ? -15 : 0;
  if (flags.includes('highDeck')) delta += cabin.deck >= 3 ? 18 : cabin.deck === 1 ? -10 : 0;
  if (flags.includes('view'))     delta += cabin.traits.priceTier !== 'low' ? 15 : -5;
  if (guest.isVIP && cabin.traits.priceTier !== 'high') delta -= 15;
  return delta === 0 ? 5 : delta;
}

// === Game data generation ===

function generateGuests(count) {
  return Array.from({ length: count }, (_, i) => {
    const flagCount = count > 12 ? 2 + (i % 2) : 1 + (i % 2 === 0 ? 0 : 1);
    const shuffled  = REQUEST_TRAITS.slice().sort(() => Math.random() - .5);
    return {
      id:           'g' + i,
      name:         FIRST_NAMES[i % FIRST_NAMES.length] + ' ' + String.fromCharCode(65 + (i % 26)) + '.',
      requestFlags: shuffled.slice(0, flagCount),
      mood:         60,
      isVIP:        i < count && i % 5 === 0 && count > 6,
      assignedCabin:null
    };
  });
}

function generateCabins(decksUnlocked) {
  const noises  = ['low', 'medium', 'high'];
  const sizes   = ['small', 'medium', 'large'];
  const prices  = ['low', 'medium', 'high'];
  const list    = [];
  decksUnlocked.forEach(deck => {
    for (let i = 1; i <= 6; i++) {
      list.push({
        id:        'D' + deck + '-C' + i,
        deck,
        occupantId: null,
        traits: {
          noise:     noises[i % noises.length],
          nearPool:  i % 3 === 0,
          size:      sizes[i % sizes.length],
          priceTier: prices[i % prices.length]
        }
      });
    }
  });
  return list;
}

// === Core actions ===

function removeGuestFromCurrentCabin(guestId) {
  const guest = guests.find(g => g.id === guestId);
  if (!guest || !guest.assignedCabin) return;
  const cabin = cabins.find(c => c.id === guest.assignedCabin);
  if (cabin && cabin.occupantId === guestId) cabin.occupantId = null;
  guest.assignedCabin = null;
}

function assignGuestToCabin(guestId, cabinId) {
  const guest = guests.find(g => g.id === guestId);
  const cabin = cabins.find(c => c.id === cabinId);
  if (!guest || !cabin) return false;
  if (cabin.occupantId && cabin.occupantId !== guestId) return false;

  removeGuestFromCurrentCabin(guestId);
  cabin.occupantId    = guestId;
  guest.assignedCabin = cabinId;

  const delta = scoreMatch(guest, cabin);
  guest.mood  = clampMood(guest.mood + delta);
  return delta;
}

function undoLastAssignment() {
  if (!lastAssignment) return;
  const { guestId, cabinId } = lastAssignment;
  const guest = guests.find(g => g.id === guestId);
  const cabin = cabins.find(c => c.id === cabinId);
  if (guest && cabin && cabin.occupantId === guestId) {
    cabin.occupantId    = null;
    guest.assignedCabin = null;
    guest.mood          = clampMood(guest.mood - 10);
  }
  lastAssignment = null;
  recalcAvgSatisfaction();
  renderAll();
}

function recalcAvgSatisfaction() {
  avgSatisfaction = guests.length === 0 ? 100
    : Math.round(guests.reduce((s, g) => s + g.mood, 0) / guests.length);
}

function applyGift(guestId) {
  if (giftInventory <= 0) return;
  const guest = guests.find(g => g.id === guestId);
  if (!guest) return;
  guest.mood = clampMood(guest.mood + 15);
  giftInventory--;
  recalcAvgSatisfaction();
  renderAll();
}

function resolveEvent(ev, expired) {
  ev.resolved = true;
  if (ev.targetGuestId) {
    const guest = guests.find(g => g.id === ev.targetGuestId);
    if (guest) guest.mood = clampMood(guest.mood + (expired ? -10 : 10));
  }
  activeEvents = activeEvents.filter(e => !e.resolved);
  recalcAvgSatisfaction();
  renderAll();
}

function scheduleEvent() {
  if (voyageState !== 'playing') return;
  const eligible = guests.filter(g => g.assignedCabin && !activeEvents.some(e => !e.resolved && e.targetGuestId === g.id));
  if (eligible.length === 0) return;
  const guest = eligible[Math.floor(Math.random() * eligible.length)];
  const types  = ['birthday', 'seasickness', 'anniversary'];
  activeEvents.push({
    id:            'ev-' + Date.now(),
    type:          types[Math.floor(Math.random() * types.length)],
    targetGuestId: guest.id,
    timer:         45,
    resolved:      false
  });
  renderEventBanner();
}

function eventText(ev) {
  const guest = guests.find(g => g.id === ev.targetGuestId);
  const name  = guest ? guest.name : 'A guest';
  switch (ev.type) {
    case 'birthday':    return name + "'s birthday! Gift them to boost mood.";
    case 'seasickness': return name + ' is seasick — reassign to a lower deck.';
    case 'anniversary': return name + ' is celebrating — make them feel special.';
    default:            return name + ' needs attention.';
  }
}

function checkEndConditions() {
  if (voyageState !== 'playing') return;
  if (avgSatisfaction < MUTINY_THRESHOLD) {
    endVoyage('mutiny');
    return;
  }
  const allAssigned = guests.every(g => g.assignedCabin);
  if (departureTime <= 0) {
    endVoyage(allAssigned ? 'departed' : 'timeout');
  }
}

// === Guest selection / assignment flow ===

function selectGuest(guestId) {
  selectedGuestId = guestId;
  closeManifest();
  renderCurrentGuestCard();
  renderDeckPlan();
}

function onCabinTap(cabinId) {
  const cabin = cabins.find(c => c.id === cabinId);
  if (!cabin) return;

  if (!selectedGuestId) {
    if (cabin.occupantId) openGuestDetail(cabin.occupantId);
    return;
  }

  if (cabin.occupantId && cabin.occupantId !== selectedGuestId) {
    showFeedback('Cabin occupied — choose an empty one', 'poor');
    return;
  }

  const delta = assignGuestToCabin(selectedGuestId, cabinId);
  if (delta === false) return;

  lastAssignment = { guestId: selectedGuestId, cabinId };

  const quality = delta >= 20 ? 'great' : delta >= 5 ? 'good' : 'poor';
  const label   = delta >= 20 ? '★ Perfect match!' : delta >= 5 ? '✓ Good fit' : '~ Mediocre match';
  showFeedback(label, quality);

  recalcAvgSatisfaction();

  const prevId = selectedGuestId;
  const next   = guests.find(g => !g.assignedCabin && g.id !== prevId);
  selectedGuestId = next ? next.id : null;

  renderAll();
  updateUnassignBtn();
  checkEndConditions();
}

function nextGuest() {
  const unassigned = guests.filter(g => !g.assignedCabin);
  if (unassigned.length === 0) { selectedGuestId = null; renderCurrentGuestCard(); return; }
  const idx   = selectedGuestId ? unassigned.findIndex(g => g.id === selectedGuestId) : -1;
  const next  = unassigned[(idx + 1) % unassigned.length];
  selectGuest(next.id);
}

function showFeedback(text, quality) {
  const banner = document.getElementById('feedback-banner');
  if (!banner) return;
  banner.className = 'feedback-' + quality;
  const icon = document.getElementById('feedback-icon');
  const msg  = document.getElementById('feedback-text');
  if (icon) icon.textContent = quality === 'great' ? '★' : quality === 'good' ? '✓' : '~';
  if (msg)  msg.textContent  = text;
  if (feedbackTimer) clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => banner.classList.add('hidden'), FEEDBACK_DURATION);
}

// === Rendering ===

function renderAll() {
  renderHeader();
  renderCurrentGuestCard();
  renderDeckPlan();
  renderEventBanner();
}

function renderHeader() {
  const countdown = document.getElementById('departure-countdown');
  const satValue  = document.getElementById('satisfaction-value');
  if (!countdown || !satValue) return;

  const m = Math.floor(departureTime / 60);
  const s = Math.floor(departureTime % 60);
  countdown.textContent = m + ':' + String(s).padStart(2, '0');
  countdown.classList.toggle('urgent', departureTime <= 60);

  satValue.textContent = Math.round(avgSatisfaction) + '%';
  satValue.className   = moodClass(avgSatisfaction);

  const pauseBtn = document.getElementById('pause-btn');
  if (pauseBtn) {
    pauseBtn.textContent = isPaused ? '▶' : '⏸';
    pauseBtn.setAttribute('aria-label', isPaused ? 'Resume' : 'Pause');
  }
}

function renderCurrentGuestCard() {
  const namEl  = document.getElementById('active-guest-name');
  const vipEl  = document.getElementById('active-guest-vip');
  const tagsEl = document.getElementById('active-guest-tags');
  const reqEl  = document.getElementById('active-guest-request');
  const cntEl  = document.getElementById('guests-assigned-count');
  if (!namEl) return;

  const guest    = selectedGuestId ? guests.find(g => g.id === selectedGuestId) : null;
  const assigned = guests.filter(g => g.assignedCabin).length;
  if (cntEl) cntEl.textContent = assigned + ' / ' + guests.length;

  if (!guest) {
    namEl.textContent = guests.every(g => g.assignedCabin) ? 'All guests assigned!' : 'Tap Guests to pick one';
    if (vipEl)  vipEl.classList.add('hidden');
    if (tagsEl) tagsEl.innerHTML = '';
    if (reqEl)  reqEl.textContent = guests.every(g => g.assignedCabin)
      ? 'Review assignments below or wait for departure.'
      : 'Open the manifest to select a guest.';
    return;
  }

  namEl.textContent = guest.name;
  if (vipEl) vipEl.classList.toggle('hidden', !guest.isVIP);

  if (tagsEl) {
    tagsEl.innerHTML = '';
    (guest.requestFlags || []).forEach(f => {
      const tag = document.createElement('span');
      tag.className   = 'preference-tag';
      tag.textContent = TRAIT_LABELS[f] || f;
      tagsEl.appendChild(tag);
    });
  }

  if (reqEl) reqEl.textContent = requestText(guest.requestFlags);
}

function renderDeckPlan() {
  const canvas = document.getElementById('deck-canvas');
  if (!canvas) return;
  canvas.innerHTML = '';

  const deckCabins = cabins.filter(c => c.deck === currentDeck);
  deckCabins.forEach(cabin => {
    const el      = document.createElement('div');
    el.className  = 'cabin-card';
    el.dataset.cabinId = cabin.id;

    const occupant = cabin.occupantId ? guests.find(g => g.id === cabin.occupantId) : null;
    if (occupant) {
      el.classList.add('occupied', moodClass(occupant.mood));
    } else {
      el.classList.add('empty');
      if (selectedGuestId) el.classList.add('guest-selected');
    }

    const lbl = document.createElement('div');
    lbl.className   = 'cabin-label';
    lbl.textContent = cabin.id;
    el.appendChild(lbl);

    const tr = document.createElement('div');
    tr.className   = 'cabin-traits';
    tr.textContent = cabinDesc(cabin.traits);
    el.appendChild(tr);

    if (occupant) {
      const occ = document.createElement('div');
      occ.className   = 'cabin-occupant';
      occ.textContent = occupant.name;
      el.appendChild(occ);
    }

    el.addEventListener('click', () => onCabinTap(cabin.id));
    canvas.appendChild(el);
  });

  // Update deck tabs
  [1, 2, 3, 4].forEach(n => {
    const tab = document.getElementById('deck-tab-' + n);
    if (tab) {
      tab.classList.toggle('active', currentDeck === n);
      tab.setAttribute('aria-selected', currentDeck === n ? 'true' : 'false');
    }
  });
}

function renderEventBanner() {
  const banner = document.getElementById('event-banner');
  const msg    = document.getElementById('event-message');
  if (!banner) return;
  const ev = activeEvents.find(e => !e.resolved);
  if (!ev) { banner.classList.add('hidden'); return; }
  banner.classList.remove('hidden');
  if (msg) msg.textContent = eventText(ev);
}

function renderManifestList() {
  const list = document.getElementById('guest-list');
  if (!list) return;
  list.innerHTML = '';
  guests.forEach(guest => {
    const item = document.createElement('div');
    item.className  = 'guest-list-item';
    item.dataset.guestId = guest.id;
    if (guest.isVIP)           item.classList.add('vip');
    if (guest.assignedCabin)   item.classList.add('assigned');
    if (guest.id === selectedGuestId) item.classList.add('selected');

    const nameEl = document.createElement('div');
    nameEl.className = 'guest-item-name';
    nameEl.textContent = guest.name + (guest.isVIP ? ' ★' : '');

    const reqEl = document.createElement('div');
    reqEl.className = 'guest-item-req';
    reqEl.textContent = requestText(guest.requestFlags);

    const statusEl = document.createElement('div');
    statusEl.className = 'guest-item-status';
    if (guest.assignedCabin) {
      statusEl.textContent = '✓ ' + guest.assignedCabin;
      statusEl.classList.add('assigned-label');
    } else {
      statusEl.textContent = 'Unassigned';
    }

    item.appendChild(nameEl);
    item.appendChild(reqEl);
    item.appendChild(statusEl);

    if (!guest.assignedCabin) {
      item.addEventListener('click', () => selectGuest(guest.id));
    }

    list.appendChild(item);
  });
}

// === Manifest panel ===

function openManifest() {
  const panel    = document.getElementById('manifest-panel');
  const backdrop = document.getElementById('manifest-backdrop');
  const btn      = document.getElementById('manifest-toggle-btn');
  renderManifestList();
  if (panel)    panel.classList.remove('hidden');
  if (backdrop) backdrop.classList.remove('hidden');
  if (btn)      btn.setAttribute('aria-expanded', 'true');
}

function closeManifest() {
  const panel    = document.getElementById('manifest-panel');
  const backdrop = document.getElementById('manifest-backdrop');
  const btn      = document.getElementById('manifest-toggle-btn');
  if (panel)    panel.classList.add('hidden');
  if (backdrop) backdrop.classList.add('hidden');
  if (btn)      btn.setAttribute('aria-expanded', 'false');
}

// === Guest detail modal ===

function openGuestDetail(guestId) {
  const modal   = document.getElementById('guest-detail-modal');
  const nameEl  = document.getElementById('guest-detail-name');
  const reqEl   = document.getElementById('guest-detail-request');
  const histEl  = document.getElementById('guest-satisfaction-history');
  const giftBtn = document.getElementById('gift-btn');
  if (!modal) return;

  const guest = guests.find(g => g.id === guestId);
  if (!guest) return;

  if (nameEl) nameEl.textContent = guest.name + (guest.isVIP ? ' ★' : '');
  if (reqEl)  reqEl.textContent  = requestText(guest.requestFlags);
  if (histEl) {
    histEl.innerHTML = '';
    const bar  = document.createElement('div');
    bar.className   = 'satisfaction-bar';
    const fill = document.createElement('div');
    fill.className  = 'satisfaction-fill ' + moodClass(guest.mood);
    fill.style.width = Math.max(0, Math.min(100, guest.mood)) + '%';
    bar.appendChild(fill);
    histEl.appendChild(bar);
  }
  if (giftBtn) {
    giftBtn.disabled = giftInventory <= 0 || guest.mood >= 100;
    giftBtn.textContent = '🎁 Gift (' + giftInventory + ' left)';
    giftBtn.onclick = () => { applyGift(guestId); openGuestDetail(guestId); };
  }

  modal.classList.remove('hidden');
  modal._openForGuest = guestId;
}

function closeModal() {
  const modal = document.getElementById('guest-detail-modal');
  if (modal) modal.classList.add('hidden');
}

// === Voyage end ===

function endVoyage(reason) {
  voyageState = 'ended';
  if (clockHandle)  clearInterval(clockHandle);
  if (eventHandle)  clearInterval(eventHandle);

  const summary = document.getElementById('voyage-summary');
  const screen  = document.getElementById('game-screen');
  if (summary) summary.classList.remove('hidden');
  if (screen)  screen.classList.add('hidden');

  const stars     = computeStars();
  const starEl    = document.getElementById('star-rating');
  const scoreEl   = document.getElementById('final-score');
  const testimony = document.getElementById('testimonials-list');

  if (starEl)  starEl.textContent  = '★'.repeat(stars) + '☆'.repeat(5 - stars);
  if (scoreEl) {
    const msg = reason === 'mutiny' ? 'Mutiny! The passengers revolted.' :
                reason === 'timeout' ? 'Departed with unassigned guests.' : 'Smooth sailing!';
    scoreEl.textContent = msg + ' Satisfaction: ' + Math.round(avgSatisfaction) + '%';
  }
  if (testimony) {
    testimony.innerHTML = '';
    const quotes = [
      ['Felt rushed.', 'Could be worse.', 'Pleasant!', 'Wonderful voyage!', 'A perfect cruise!'],
    ];
    const sample = guests.slice(0, 4);
    sample.forEach(g => {
      const li = document.createElement('li');
      li.className   = 'testimonial-item';
      const tier = Math.min(4, Math.max(0, Math.floor(g.mood / 22)));
      li.textContent = g.name + ': "' + quotes[0][tier] + '"';
      testimony.appendChild(li);
    });
  }
}

function computeStars() {
  if (avgSatisfaction >= 90) return 5;
  if (avgSatisfaction >= 75) return 4;
  if (avgSatisfaction >= 60) return 3;
  if (avgSatisfaction >= 45) return 2;
  if (avgSatisfaction >= 30) return 1;
  return 0;
}

// === Clock ===

function startClock() {
  if (clockHandle) clearInterval(clockHandle);
  clockHandle = setInterval(() => {
    if (voyageState !== 'playing' || isPaused) return;
    departureTime = Math.max(0, departureTime - 1);

    activeEvents.forEach(ev => {
      if (!ev.resolved) {
        ev.timer--;
        if (ev.timer <= 0) resolveEvent(ev, true);
      }
    });

    recalcAvgSatisfaction();
    renderHeader();
    renderEventBanner();
    checkEndConditions();
  }, 1000);
}

// === Init ===

function initGame() {
  const selector  = document.getElementById('difficulty-selector');
  difficulty      = selector ? selector.value : 'normal';
  const cfg       = DIFFICULTY_CONFIG[difficulty] || DIFFICULTY_CONFIG.normal;

  guests          = generateGuests(cfg.guestCount);
  cabins          = generateCabins(cfg.decksUnlocked);
  currentDeck     = 1;
  departureTime   = cfg.departureTime;
  isPaused        = false;
  avgSatisfaction = 100;
  activeEvents    = [];
  selectedGuestId = guests[0] ? guests[0].id : null;
  giftInventory   = STARTING_GIFTS;
  lastAssignment  = null;
  voyageState     = 'playing';

  document.getElementById('start-screen').classList.add('hidden');
  document.getElementById('game-screen').classList.remove('hidden');
  document.getElementById('voyage-summary').classList.add('hidden');

  const feedbackBanner = document.getElementById('feedback-banner');
  if (feedbackBanner) feedbackBanner.classList.add('hidden');

  updateUnassignBtn();
  renderAll();
  startClock();

  if (eventHandle) clearInterval(eventHandle);
  eventHandle = setInterval(() => scheduleEvent(), 10000);
}

function updateUnassignBtn() {
  const btn = document.getElementById('unassign-btn');
  if (btn) btn.disabled = !lastAssignment;
}

// === Bootstrap ===

document.addEventListener('DOMContentLoaded', () => {
  // Start screen
  const startBtn = document.getElementById('start-btn');
  if (startBtn) startBtn.addEventListener('click', initGame);

  // Touch delegation for cabin grid (eliminates 300ms tap delay on mobile)
  const deckCanvasEl = document.getElementById('deck-canvas');
  if (deckCanvasEl) {
    deckCanvasEl.addEventListener('touchstart', e => {
      const el = e.target.closest('[data-cabin-id]');
      if (el) el._touched = true;
    }, { passive: true });
    deckCanvasEl.addEventListener('touchend', e => {
      const el = e.target.closest('[data-cabin-id]');
      if (el && el._touched) { el._touched = false; onCabinTap(el.dataset.cabinId); }
    }, { passive: true });
  }

  // Deck tabs
  const deckTabsEl = document.getElementById('deck-tabs');
  if (deckTabsEl) {
    deckTabsEl.addEventListener('click', e => {
      const tab = e.target.closest('.deck-tab');
      if (!tab) return;
      currentDeck = parseInt(tab.id.replace('deck-tab-', ''), 10);
      renderDeckPlan();
    });
  }

  // Pause
  const pauseBtn = document.getElementById('pause-btn');
  if (pauseBtn) {
    pauseBtn.addEventListener('click', () => {
      isPaused = !isPaused;
      renderHeader();
    });
  }

  // Manifest toggle
  const manifestToggle = document.getElementById('manifest-toggle-btn');
  if (manifestToggle) manifestToggle.addEventListener('click', openManifest);

  const manifestClose = document.getElementById('manifest-close-btn');
  if (manifestClose) manifestClose.addEventListener('click', closeManifest);

  const backdrop = document.getElementById('manifest-backdrop');
  if (backdrop) backdrop.addEventListener('click', closeManifest);

  // Bottom bar
  const nextBtn = document.getElementById('next-guest-btn');
  if (nextBtn) nextBtn.addEventListener('click', nextGuest);

  const undoBtn = document.getElementById('unassign-btn');
  if (undoBtn) undoBtn.addEventListener('click', () => {
    undoLastAssignment();
    updateUnassignBtn();
  });

  // Event banner
  const resolveBtn = document.getElementById('event-resolve-btn');
  if (resolveBtn) {
    resolveBtn.addEventListener('click', () => {
      const ev = activeEvents.find(e => !e.resolved);
      if (ev) resolveEvent(ev, false);
    });
  }

  // Guest detail modal close
  const closeModalBtn = document.getElementById('close-modal-btn');
  if (closeModalBtn) closeModalBtn.addEventListener('click', closeModal);

  const modalEl = document.getElementById('guest-detail-modal');
  if (modalEl) {
    modalEl.addEventListener('click', e => {
      if (e.target === modalEl) closeModal();
    });
  }

  // Restart
  const restartBtn = document.getElementById('restart-btn');
  if (restartBtn) {
    restartBtn.addEventListener('click', () => {
      document.getElementById('voyage-summary').classList.add('hidden');
      document.getElementById('start-screen').classList.remove('hidden');
      document.getElementById('game-screen').classList.add('hidden');
      if (clockHandle)  clearInterval(clockHandle);
      if (eventHandle)  clearInterval(eventHandle);
      voyageState = 'setup';
    });
  }

  // Keyboard shortcuts
  document.addEventListener('keydown', e => {
    if (voyageState !== 'playing') return;
    if (e.key >= '1' && e.key <= '4') {
      currentDeck = parseInt(e.key, 10);
      renderDeckPlan();
    } else if (e.code === 'Space') {
      e.preventDefault();
      isPaused = !isPaused;
      renderHeader();
    } else if (e.key === 'n' || e.key === 'N') {
      nextGuest();
    }
  });
});
