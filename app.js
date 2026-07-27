// === State ===

const DIFFICULTY_CONFIG = {
  easy: { guestCount: 8, decksUnlocked: [1, 2], departureTime: 420, eventFrequency: 45 },
  normal: { guestCount: 14, decksUnlocked: [1, 2, 3], departureTime: 360, eventFrequency: 30 },
  hard: { guestCount: 20, decksUnlocked: [1, 2, 3, 4], departureTime: 300, eventFrequency: 20 }
};

const MUTINY_THRESHOLD = 35;
const MAX_PAUSE_SECONDS = 5;
const MOOD_MIN = 0;
const MOOD_MAX = 100;
const STARTING_GIFTS = 3;

const REQUEST_TRAITS = ['quiet', 'nearPool', 'budget', 'highDeck', 'largeSize', 'view'];

const EVENT_TYPES = {
  VIP_DISCOVERY: 'vip_discovery',
  DOUBLE_BOOKING: 'double_booking',
  BIRTHDAY: 'birthday',
  SEASICKNESS: 'seasickness',
  ANNIVERSARY: 'anniversary'
};

const MOOD_AURA = {
  GREEN: 'green',
  YELLOW: 'yellow',
  RED: 'red'
};

const PASSENGER_PORTRAITS = [
  'portrait-1', 'portrait-2', 'portrait-3', 'portrait-4',
  'portrait-5', 'portrait-6', 'portrait-7', 'portrait-8'
];

let guests = [];
let cabins = [];

let currentDeck = 1;
let departureTime = 0;
let isPaused = false;
let pauseTimeLeft = MAX_PAUSE_SECONDS;
let pauseUsed = false;

let avgSatisfaction = 100;

let activeEvents = [];
let eventSchedulerTimer = 0;

let draggedGuestId = null;
let selectedGuestId = null;

let viewTransform = { x: 0, y: 0, scale: 1 };

let voyageState = 'setup';
let difficulty = 'normal';

let giftInventory = STARTING_GIFTS;

let testimonials = [];
let finalStarRating = 0;
let finalScore = 0;

let shipName = 'MS Wanderlust';
let currentPort = 'Port: Departure';

let gameLoopHandle = null;
let lastTickTimestamp = 0;

// === DOM refs ===
const startScreenEl = document.getElementById('start-screen');
const gameTitleEl = document.getElementById('game-title');
const gameInstructionsEl = document.getElementById('game-instructions');
const difficultySelectorEl = document.getElementById('difficulty-selector');
const startBtnEl = document.getElementById('start-btn');

const gameScreenEl = document.getElementById('game-screen');
const gameHeaderEl = document.getElementById('game-header');
const shipNameEl = document.getElementById('ship-name');
const currentPortEl = document.getElementById('current-port');
const departureCountdownEl = document.getElementById('departure-countdown');
const satisfactionMeterEl = document.getElementById('satisfaction-meter');
const satisfactionValueEl = document.getElementById('satisfaction-value');
const pauseBtnEl = document.getElementById('pause-btn');

const mainLayoutEl = document.getElementById('main-layout');
const manifestSidebarEl = document.getElementById('manifest-sidebar');
const guestListEl = document.getElementById('guest-list');

const deckPlanAreaEl = document.getElementById('deck-plan-area');
const deckTabsEl = document.getElementById('deck-tabs');
const deckTab1El = document.getElementById('deck-tab-1');
const deckTab2El = document.getElementById('deck-tab-2');
const deckTab3El = document.getElementById('deck-tab-3');
const deckTab4El = document.getElementById('deck-tab-4');
const deckTabEls = [deckTab1El, deckTab2El, deckTab3El, deckTab4El];
const deckCanvasEl = document.getElementById('deck-canvas');

const eventBannerEl = document.getElementById('event-banner');
const eventMessageEl = document.getElementById('event-message');
const eventResolveBtnEl = document.getElementById('event-resolve-btn');

const guestDetailModalEl = document.getElementById('guest-detail-modal');
const guestDetailNameEl = document.getElementById('guest-detail-name');
const guestDetailRequestEl = document.getElementById('guest-detail-request');
const guestSatisfactionHistoryEl = document.getElementById('guest-satisfaction-history');
const giftBtnEl = document.getElementById('gift-btn');
const closeModalBtnEl = document.getElementById('close-modal-btn');

const voyageSummaryEl = document.getElementById('voyage-summary');
const starRatingEl = document.getElementById('star-rating');
const finalScoreEl = document.getElementById('final-score');
const testimonialsListEl = document.getElementById('testimonials-list');
const restartBtnEl = document.getElementById('restart-btn');

// === Core actions ===

function scoreMatch(guest, cabin) {
  const flags = guest.requestFlags || [];
  let delta = 0;

  if (flags.includes('quiet')) {
    delta += cabin.traits.noise === 'low' ? 25 : cabin.traits.noise === 'high' ? -25 : 5;
  }
  if (flags.includes('nearPool')) {
    delta += cabin.traits.nearPool ? 20 : -10;
  }
  if (flags.includes('budget')) {
    delta += cabin.traits.priceTier === 'low' ? 20 : cabin.traits.priceTier === 'high' ? -20 : 0;
  }
  if (flags.includes('large')) {
    delta += cabin.traits.size === 'large' ? 15 : cabin.traits.size === 'small' ? -15 : 0;
  }
  if (guest.isVIP && cabin.traits.priceTier !== 'high') {
    delta -= 15;
  }
  if (delta === 0) {
    delta = 5;
  }

  return delta;
}

function removeGuestFromCurrentCabin(guestId) {
  const guest = guests.find(function (g) { return g.id === guestId; });
  if (!guest || !guest.assignedCabin) return;

  const prevCabin = cabins.find(function (c) { return c.id === guest.assignedCabin; });
  if (prevCabin && prevCabin.occupantId === guestId) {
    prevCabin.occupantId = null;
  }
  guest.assignedCabin = null;
}

function assignGuestToCabin(guestId, cabinId) {
  const guest = guests.find(function (g) { return g.id === guestId; });
  const cabin = cabins.find(function (c) { return c.id === cabinId; });
  if (!guest || !cabin) return;

  if (cabin.occupantId && cabin.occupantId !== guestId) {
    activeEvents.push({
      type: 'doubleBooking',
      targetGuestId: guestId,
      conflictGuestId: cabin.occupantId,
      cabinId: cabin.id,
      timer: 60,
      resolved: false
    });
    render();
    return;
  }

  removeGuestFromCurrentCabin(guestId);
  cabin.occupantId = guestId;
  guest.assignedCabin = cabinId;

  const delta = scoreMatch(guest, cabin);
  updateMood(guestId, delta);
}

function unassignGuestFromCabin(cabinId) {
  const cabin = cabins.find(function (c) { return c.id === cabinId; });
  if (!cabin || !cabin.occupantId) return;

  const guest = guests.find(function (g) { return g.id === cabin.occupantId; });
  cabin.occupantId = null;
  if (guest) guest.assignedCabin = null;

  recalcAvgSatisfaction();
  render();
}

function bumpGuestToSteerage(guestId) {
  const guest = guests.find(function (g) { return g.id === guestId; });
  if (!guest) return;

  removeGuestFromCurrentCabin(guestId);
  guest.assignedCabin = 'steerage';
  updateMood(guestId, -20);
}

// Fired when the guest detail modal's close button/backdrop is clicked;
// referenced by both DOMContentLoaded listeners below.
function closeModal() {
  selectedGuestId = null;
  if (guestDetailModalEl) {
    guestDetailModalEl.classList.add('hidden');
  }
  render();
}

function playMoodCue(delta) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;

  const ctx = new Ctx();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.frequency.value = delta >= 0 ? 660 : 220;
  gain.gain.value = 0.05;
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.15);
}

function updateMood(guestId, delta) {
  const guest = guests.find(function (g) { return g.id === guestId; });
  if (!guest) return;

  guest.mood = Math.max(0, Math.min(100, guest.mood + delta));
  playMoodCue(delta);
  recalcAvgSatisfaction();
  render();
}

function recalcAvgSatisfaction() {
  if (guests.length === 0) {
    avgSatisfaction = 100;
  } else {
    const total = guests.reduce(function (sum, g) { return sum + g.mood; }, 0);
    avgSatisfaction = Math.round(total / guests.length);
  }
  render();
}

function applyGift(guestId) {
  const guest = guests.find(function (g) { return g.id === guestId; });
  if (!guest) return;
  if (typeof guest.gifts === 'number') {
    if (guest.gifts <= 0) return;
    guest.gifts -= 1;
  }
  updateMood(guestId, 15);
}

function togglePause() {
  if (isPaused || pauseTimeLeft <= 0) return;
  isPaused = true;
  render();
}

function endPause() {
  isPaused = false;
  pauseTimeLeft = 0;
  render();
}

function switchDeck(deckNumber) {
  if (deckNumber < 1 || deckNumber > 4) return;
  currentDeck = deckNumber;
  render();
}

function checkMutiny() {
  const MUTINY_THRESHOLD = 30;
  const unassigned = guests.filter(function (g) { return !g.assignedCabin; });

  if (departureTime <= 0 && unassigned.length > 0) {
    voyageState = 'ended';
    render();
    return true;
  }

  if (avgSatisfaction < MUTINY_THRESHOLD) {
    voyageState = 'ended';
    render();
    return true;
  }

  return false;
}

// === Guest/cabin generation + game init ===

function generateGuestName(index) {
  const firstNames = [
    'Amelia', 'Noah', 'Sofia', 'Liam', 'Grace', 'Oliver', 'Mia', 'Ethan',
    'Ava', 'Lucas', 'Isla', 'Henry', 'Nora', 'Felix', 'Ruby', 'Owen'
  ];
  const initial = String.fromCharCode(65 + (index % 26));
  return firstNames[index % firstNames.length] + ' ' + initial + '.';
}

function generateGuests(count) {
  const list = [];
  for (let i = 0; i < count; i++) {
    const flagCount = count > 12 ? 2 + (i % 2) : 1;
    const shuffled = REQUEST_TRAITS.slice().sort(function () { return Math.random() - 0.5; });
    const flags = shuffled.slice(0, flagCount);

    list.push({
      id: 'guest-' + i,
      name: generateGuestName(i),
      portrait: null,
      requestFlags: flags,
      mood: 60,
      isVIP: false,
      assignedCabin: null,
      _dragLocked: false
    });
  }
  return list;
}

function generateCabins(decksUnlocked) {
  const list = [];
  const noises = ['low', 'medium', 'high'];
  const sizes = ['small', 'medium', 'large'];
  const prices = ['low', 'medium', 'high'];

  decksUnlocked.forEach(function (deck) {
    for (let i = 1; i <= 6; i++) {
      list.push({
        id: 'D' + deck + '-' + i,
        deck: deck,
        occupantId: null,
        traits: {
          noise: noises[i % noises.length],
          nearPool: i % 3 === 0,
          size: sizes[i % sizes.length],
          priceTier: prices[i % prices.length]
        }
      });
    }
  });

  return list;
}

function initGame(diffKey) {
  const requestedDifficulty = (typeof diffKey === 'string' && DIFFICULTY_CONFIG[diffKey]) ? diffKey : difficulty;
  const config = DIFFICULTY_CONFIG[requestedDifficulty] || DIFFICULTY_CONFIG.normal;
  difficulty = requestedDifficulty;

  guests = generateGuests(config.guestCount);
  cabins = generateCabins(config.decksUnlocked);

  currentDeck = 1;
  departureTime = config.departureTime;
  isPaused = false;
  pauseTimeLeft = MAX_PAUSE_SECONDS;
  pauseUsed = false;

  activeEvents = [];
  eventSchedulerTimer = 0;

  draggedGuestId = null;
  selectedGuestId = null;

  viewTransform = { x: 0, y: 0, scale: 1 };

  giftInventory = STARTING_GIFTS;

  testimonials = [];
  finalStarRating = 0;
  finalScore = 0;

  voyageState = 'playing';

  if (startScreenEl) startScreenEl.classList.add('hidden');
  if (gameScreenEl) gameScreenEl.classList.remove('hidden');
  if (voyageSummaryEl) voyageSummaryEl.classList.add('hidden');

  recalcAvgSatisfaction();
  render();
}

// === Interaction handlers ===

function onDragStart(guestId, e) {
  draggedGuestId = guestId;
  if (e && e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', guestId);
  }
}

function onDragOver(a, b) {
  const e = (b !== undefined) ? b : a;
  if (e && typeof e.preventDefault === 'function') {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  }
}

function onDrop(a, b) {
  let cabinId;
  let e;

  if (b !== undefined) {
    cabinId = a;
    e = b;
  } else {
    e = a;
    const cabinEl = e && e.target && e.target.closest ? e.target.closest('[data-cabin-id]') : null;
    cabinId = cabinEl ? cabinEl.dataset.cabinId : null;
  }

  if (e && typeof e.preventDefault === 'function') e.preventDefault();

  const guestId = draggedGuestId || (e && e.dataTransfer ? e.dataTransfer.getData('text/plain') : null);
  if (!guestId || !cabinId) return;

  assignGuestToCabin(guestId, cabinId);
  draggedGuestId = null;
}

function openGuestDetail(guestId) {
  selectedGuestId = guestId;
  render();
}

function panZoom(e) {
  if (!deckCanvasEl || !e) return;

  if (e.type === 'wheel') {
    const zoomIntensity = 0.001;
    const delta = -e.deltaY * zoomIntensity;
    viewTransform.scale = Math.max(0.5, Math.min(2.5, viewTransform.scale + delta));
  } else if (e.type === 'touchmove' && e.touches && e.touches.length === 2) {
    const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
    const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
    if (typeof panZoom._lastX === 'number') {
      viewTransform.x += midX - panZoom._lastX;
      viewTransform.y += midY - panZoom._lastY;
    }
    panZoom._lastX = midX;
    panZoom._lastY = midY;
  }

  renderDeckPlan();
}

function findActiveEvent(idOrEvent) {
  if (!idOrEvent) return null;
  if (typeof idOrEvent === 'object') return idOrEvent;
  return activeEvents.find(function (ev) { return ev.id === idOrEvent; }) || null;
}

function resolveEvent(idOrEvent, expired) {
  const event = findActiveEvent(idOrEvent) || activeEvents.find(function (ev) { return !ev.resolved; });
  if (!event) return;

  event.resolved = true;

  if (!expired && event.targetGuestId) {
    updateMood(event.targetGuestId, event.type === 'doubleBooking' ? 5 : 10);
  } else if (expired && event.targetGuestId) {
    updateMood(event.targetGuestId, -10);
  }

  activeEvents = activeEvents.filter(function (ev) { return !ev.resolved; });
  render();
}

function jumpCameraToEvent(idOrEvent) {
  const event = findActiveEvent(idOrEvent) || activeEvents.find(function (ev) { return !ev.resolved; });
  if (!event || !event.cabinId) return;

  const cabin = cabins.find(function (c) { return c.id === event.cabinId; });
  if (!cabin) return;

  currentDeck = cabin.deck;
  viewTransform = { x: 0, y: 0, scale: 1 };
  render();
}

function scheduleEvent() {
  const eligible = guests.filter(function (g) {
    return g.assignedCabin && !hasActiveEventForGuest(g.id);
  });
  if (eligible.length === 0) return;

  const guest = eligible[Math.floor(Math.random() * eligible.length)];
  const types = ['birthday', 'seasickness', 'anniversary'];
  const type = types[Math.floor(Math.random() * types.length)];

  activeEvents.push({
    id: 'event-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
    type: type,
    targetGuestId: guest.id,
    cabinId: guest.assignedCabin,
    timer: 45,
    resolved: false
  });

  render();
}

function tickClock(seconds) {
  if (isPaused) {
    pauseTimeLeft = Math.max(0, pauseTimeLeft - seconds);
    if (pauseTimeLeft <= 0) endPause();
    return;
  }
  departureTime = clampDepartureTime(departureTime - seconds);
}

// === Render ===

function render() {
  renderHeader();
  renderManifest();
  renderDeckTabs();
  renderDeckPlan();
  renderEventBanner();
  if (selectedGuestId) {
    renderGuestDetailModal();
  }
  if (voyageState === 'ended') {
    renderVoyageSummary();
  }
}

function renderHeader() {
  if (!departureCountdownEl || !satisfactionValueEl) return;

  const minutes = Math.floor(departureTime / 60);
  const seconds = Math.floor(departureTime % 60);
  departureCountdownEl.textContent = minutes + ':' + String(seconds).padStart(2, '0');
  departureCountdownEl.classList.toggle('urgent', departureTime <= 30);

  satisfactionValueEl.textContent = Math.round(avgSatisfaction) + '%';
  satisfactionValueEl.classList.remove('mood-green', 'mood-yellow', 'mood-red');
  satisfactionValueEl.classList.add(moodAuraClass(avgSatisfaction));

  if (shipNameEl) shipNameEl.textContent = shipName || 'The Cruiser';
  if (currentPortEl) currentPortEl.textContent = currentPort || '';

  if (pauseBtnEl) {
    pauseBtnEl.disabled = isPaused || pauseTimeLeft <= 0;
    pauseBtnEl.textContent = isPaused ? 'Paused (' + Math.ceil(pauseTimeLeft) + 's)' : 'Pause';
  }
}

function moodAuraClass(mood) {
  if (mood >= 70) return 'mood-green';
  if (mood >= 40) return 'mood-yellow';
  return 'mood-red';
}

function renderManifest() {
  if (!guestListEl) return;
  guestListEl.innerHTML = '';

  const unassigned = guests.filter(function (g) { return !g.assignedCabin; });

  unassigned.forEach(function (guest) {
    guestListEl.appendChild(buildGuestCard(guest));
  });
}

function buildGuestCard(guest) {
  const card = document.createElement('div');
  card.className = 'guest-card';
  card.id = 'guest-card-' + guest.id;
  card.draggable = true;
  card.dataset.guestId = guest.id;
  if (guest.isVIP) card.classList.add('vip');

  const portrait = document.createElement('div');
  portrait.className = 'guest-portrait';
  if (guest.portrait) {
    portrait.style.backgroundImage = 'url(' + guest.portrait + ')';
  }
  card.appendChild(portrait);

  const name = document.createElement('div');
  name.className = 'guest-name';
  name.textContent = guest.name + (guest.isVIP ? ' ★' : '');
  card.appendChild(name);

  const bubble = document.createElement('div');
  bubble.className = 'speech-bubble';
  bubble.textContent = requestFlagsToText(guest.requestFlags);
  card.appendChild(bubble);

  return card;
}

function requestFlagsToText(flags) {
  if (!flags || flags.length === 0) return 'Anywhere is fine.';
  const phrases = {
    quiet: 'somewhere quiet',
    nearPool: 'near the pool',
    budget: 'something budget-friendly',
    highDeck: 'a high deck',
    lowDeck: 'a low deck',
    large: 'a spacious room'
  };
  const parts = flags.map(function (f) { return phrases[f] || f; });
  return 'I need ' + parts.join(' and ') + '.';
}

function renderDeckTabs() {
  [1, 2, 3, 4].forEach(function (n) {
    const tab = document.getElementById('deck-tab-' + n);
    if (!tab) return;
    tab.classList.toggle('active', currentDeck === n);
  });
}

function renderDeckPlan() {
  if (!deckCanvasEl) return;
  deckCanvasEl.innerHTML = '';
  deckCanvasEl.style.transform =
    'translate(' + viewTransform.x + 'px, ' + viewTransform.y + 'px) scale(' + viewTransform.scale + ')';

  const deckCabins = cabins.filter(function (c) { return c.deck === currentDeck; });

  deckCabins.forEach(function (cabin) {
    deckCanvasEl.appendChild(buildCabinEl(cabin));
  });
}

function buildCabinEl(cabin) {
  const el = document.createElement('div');
  el.className = 'cabin-card';
  el.id = 'cabin-' + cabin.id;
  el.dataset.cabinId = cabin.id;

  const occupant = cabin.occupantId ? guests.find(function (g) { return g.id === cabin.occupantId; }) : null;

  el.classList.remove('mood-green', 'mood-yellow', 'mood-red', 'empty');
  if (occupant) {
    el.classList.add(moodAuraClass(occupant.mood));
  } else {
    el.classList.add('empty');
  }

  const label = document.createElement('div');
  label.className = 'cabin-label';
  label.textContent = cabin.id;
  el.appendChild(label);

  const traits = document.createElement('div');
  traits.className = 'cabin-traits';
  traits.textContent = cabinTraitsToText(cabin.traits);
  el.appendChild(traits);

  if (occupant) {
    const occupantName = document.createElement('div');
    occupantName.className = 'cabin-occupant';
    occupantName.textContent = occupant.name;
    el.appendChild(occupantName);
  }

  return el;
}

function cabinTraitsToText(traits) {
  if (!traits) return '';
  const bits = [];
  if (traits.nearPool) bits.push('pool-side');
  bits.push(traits.noise + ' noise');
  bits.push(traits.size);
  bits.push(traits.priceTier);
  return bits.join(' · ');
}

function renderEventBanner() {
  if (!eventBannerEl || !eventMessageEl) return;

  const active = activeEvents.find(function (e) { return !e.resolved; });

  if (!active) {
    eventBannerEl.classList.add('hidden');
    return;
  }

  eventBannerEl.classList.remove('hidden');
  eventMessageEl.textContent = eventToText(active);
}

function eventToText(event) {
  const guest = guests.find(function (g) { return g.id === event.targetGuestId; });
  const guestName = guest ? guest.name : 'A guest';
  switch (event.type) {
    case 'vip':
      return guestName + ' turns out to be a VIP — upgrade their cabin!';
    case 'doubleBooking':
      return 'Double booking! Two guests are fighting over the same cabin.';
    case 'birthday':
      return "It's " + guestName + "'s birthday — make it special.";
    case 'seasickness':
      return guestName + ' is seasick and needs a calmer cabin.';
    case 'anniversary':
      return guestName + ' is celebrating an anniversary.';
    default:
      return guestName + ' needs attention.';
  }
}

function renderGuestDetailModal() {
  if (!guestDetailModalEl) return;

  const guest = guests.find(function (g) { return g.id === selectedGuestId; });
  if (!guest) {
    guestDetailModalEl.classList.add('hidden');
    return;
  }

  guestDetailModalEl.classList.remove('hidden');
  if (guestDetailNameEl) guestDetailNameEl.textContent = guest.name + (guest.isVIP ? ' ★' : '');
  if (guestDetailRequestEl) guestDetailRequestEl.textContent = requestFlagsToText(guest.requestFlags);

  if (guestSatisfactionHistoryEl) {
    guestSatisfactionHistoryEl.innerHTML = '';
    const bar = document.createElement('div');
    bar.className = 'satisfaction-bar';
    const fill = document.createElement('div');
    fill.className = 'satisfaction-fill ' + moodAuraClass(guest.mood);
    fill.style.width = Math.max(0, Math.min(100, guest.mood)) + '%';
    bar.appendChild(fill);
    guestSatisfactionHistoryEl.appendChild(bar);
  }

  if (giftBtnEl) {
    giftBtnEl.disabled = (giftInventory || 0) <= 0;
  }
}

function renderVoyageSummary() {
  if (!voyageSummaryEl) return;
  voyageSummaryEl.classList.remove('hidden');

  if (starRatingEl) {
    const stars = computeStarRating();
    starRatingEl.textContent = '★'.repeat(stars) + '☆'.repeat(5 - stars);
  }

  if (finalScoreEl) {
    finalScoreEl.textContent = Math.round(avgSatisfaction) + '%';
  }

  if (testimonialsListEl) {
    testimonialsListEl.innerHTML = '';
    testimonials.forEach(function (t) {
      const li = document.createElement('li');
      li.className = 'testimonial-item';
      li.textContent = t.name + ': "' + t.quote + '"';
      testimonialsListEl.appendChild(li);
    });
  }
}

function computeStarRating() {
  if (avgSatisfaction >= 90) return 5;
  if (avgSatisfaction >= 75) return 4;
  if (avgSatisfaction >= 60) return 3;
  if (avgSatisfaction >= 45) return 2;
  if (avgSatisfaction >= 30) return 1;
  return 0;
}

// === Events ===

document.addEventListener('DOMContentLoaded', () => {
  const startBtn = document.getElementById('start-btn');
  const pauseBtn = document.getElementById('pause-btn');
  const giftBtn = document.getElementById('gift-btn');
  const closeModalBtn = document.getElementById('close-modal-btn');
  const eventResolveBtn = document.getElementById('event-resolve-btn');
  const restartBtn = document.getElementById('restart-btn');
  const guestList = document.getElementById('guest-list');
  const deckCanvas = document.getElementById('deck-canvas');
  const deckTabs = document.getElementById('deck-tabs');
  const difficultySelector = document.getElementById('difficulty-selector');
  const eventBanner = document.getElementById('event-banner');
  const guestDetailModal = document.getElementById('guest-detail-modal');

  // --- Start screen ---
  if (startBtn) {
    startBtn.addEventListener('click', () => {
      const difficultySelect = difficultySelector
        ? difficultySelector.querySelector('select, input[name="difficulty"]:checked')
        : null;
      difficulty = difficultySelect ? difficultySelect.value : 'normal';
      initGame();
    });
  }

  // --- Guest manifest: drag start ---
  if (guestList) {
    guestList.addEventListener('dragstart', (e) => {
      const card = e.target.closest('[data-guest-id]');
      if (!card) return;
      onDragStart(card.dataset.guestId, e);
    });
  }

  // --- Deck plan: drag over / drop / click / contextmenu / long-press ---
  if (deckCanvas) {
    deckCanvas.addEventListener('dragover', (e) => {
      const cabinEl = e.target.closest('[data-cabin-id]');
      if (!cabinEl) return;
      onDragOver(cabinEl.dataset.cabinId, e);
    });

    deckCanvas.addEventListener('drop', (e) => {
      const cabinEl = e.target.closest('[data-cabin-id]');
      if (!cabinEl) return;
      onDrop(cabinEl.dataset.cabinId, e);
    });

    deckCanvas.addEventListener('click', (e) => {
      const cabinEl = e.target.closest('[data-cabin-id]');
      if (!cabinEl) return;
      const cabin = cabins.find((c) => c.id === cabinEl.dataset.cabinId);
      if (cabin && cabin.occupantId) {
        openGuestDetail(cabin.occupantId);
      }
    });

    deckCanvas.addEventListener('contextmenu', (e) => {
      const cabinEl = e.target.closest('[data-cabin-id]');
      if (!cabinEl) return;
      e.preventDefault();
      unassignGuestFromCabin(cabinEl.dataset.cabinId);
    });

    let longPressTimer = null;
    deckCanvas.addEventListener('touchstart', (e) => {
      const cabinEl = e.target.closest('[data-cabin-id]');
      if (!cabinEl) return;
      longPressTimer = setTimeout(() => {
        unassignGuestFromCabin(cabinEl.dataset.cabinId);
      }, 600);
    });
    deckCanvas.addEventListener('touchend', () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    });
    deckCanvas.addEventListener('touchmove', () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    });

    // --- Pan / zoom ---
    deckCanvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      panZoom(e);
    }, { passive: false });

    let touchPanState = null;
    deckCanvas.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        touchPanState = {
          x: (e.touches[0].clientX + e.touches[1].clientX) / 2,
          y: (e.touches[0].clientY + e.touches[1].clientY) / 2,
        };
      }
    });
    deckCanvas.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2 && touchPanState) {
        panZoom(e);
      }
    });
    deckCanvas.addEventListener('touchend', () => {
      touchPanState = null;
    });
  }

  // --- Deck tabs ---
  if (deckTabs) {
    deckTabs.addEventListener('click', (e) => {
      const tab = e.target.closest('.deck-tab');
      if (!tab) return;
      const deckNum = parseInt(tab.dataset.deck || tab.id.replace('deck-tab-', ''), 10);
      switchDeck(deckNum);
    });
  }

  // --- Guest detail modal ---
  if (closeModalBtn) {
    closeModalBtn.addEventListener('click', closeModal);
  }
  if (giftBtn) {
    giftBtn.addEventListener('click', () => {
      if (selectedGuestId) applyGift(selectedGuestId);
    });
  }
  if (guestDetailModal) {
    guestDetailModal.addEventListener('click', (e) => {
      if (e.target === guestDetailModal) closeModal();
    });
  }

  // --- Event banner ---
  if (eventResolveBtn) {
    eventResolveBtn.addEventListener('click', () => {
      const active = activeEvents.find((ev) => !ev.resolved);
      if (active) resolveEvent(active.id);
    });
  }

  // --- Pause / restart ---
  if (pauseBtn) {
    pauseBtn.addEventListener('click', togglePause);
  }
  if (restartBtn) {
    restartBtn.addEventListener('click', initGame);
  }

  // --- Global keydown ---
  document.addEventListener('keydown', (e) => {
    if (voyageState !== 'playing') return;

    if (e.key >= '1' && e.key <= '4') {
      switchDeck(parseInt(e.key, 10));
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      togglePause();
      return;
    }

    if (e.key === 'e' || e.key === 'E') {
      const active = activeEvents.find((ev) => !ev.resolved);
      if (active) jumpCameraToEvent(active.id);
      return;
    }

    if (e.key === 'g' || e.key === 'G') {
      if (selectedGuestId) applyGift(selectedGuestId);
      return;
    }
  });

  // --- Event banner click jumps camera ---
  if (eventBanner) {
    eventBanner.addEventListener('click', (e) => {
      if (e.target.closest('#event-resolve-btn')) return;
      const active = activeEvents.find((ev) => !ev.resolved);
      if (active) jumpCameraToEvent(active.id);
    });
  }
});

// === Validation/Polish ===

const BEST_RESULTS_STORAGE_KEY = 'cruiseSimulatorV4.bestResults';

function clampMood(value) {
  if (typeof value !== 'number' || isNaN(value)) return MOOD_MIN;
  return Math.max(MOOD_MIN, Math.min(MOOD_MAX, value));
}

function clampDepartureTime(value) {
  if (typeof value !== 'number' || isNaN(value)) return 0;
  return Math.max(0, value);
}

function findGuestById(guestId) {
  return guests.find(function (g) { return g.id === guestId; }) || null;
}

function findCabinById(cabinId) {
  return cabins.find(function (c) { return c.id === cabinId; }) || null;
}

// Guards a drag/drop assignment before scoreMatch/updateMood run.
function isValidAssignment(guestId, cabinId) {
  const guest = findGuestById(guestId);
  const cabin = findCabinById(cabinId);
  if (!guest || !cabin) return false;

  // Guest already parked in this exact cabin - no-op, not an error.
  if (guest.assignedCabin === cabinId) return false;

  // Occupied cabin drops are routed to double-booking event handling
  // instead of silently overwriting the current occupant.
  if (cabin.occupantId && cabin.occupantId !== guestId) {
    return false;
  }

  return true;
}

function isDoubleBookingDrop(guestId, cabinId) {
  const cabin = findCabinById(cabinId);
  if (!cabin) return false;
  return !!cabin.occupantId && cabin.occupantId !== guestId;
}

// Prevents a guest mid-relocation from being re-dragged into a second
// pending assignment before the first drop resolves.
function isGuestDragLocked(guestId) {
  const guest = findGuestById(guestId);
  if (!guest) return true;
  return guest._dragLocked === true;
}

function setGuestDragLocked(guestId, locked) {
  const guest = findGuestById(guestId);
  if (guest) guest._dragLocked = locked;
}

// Ignore duplicate interrupt events targeting a guest who already has
// an unresolved event of the same type active.
function hasActiveEventForGuest(guestId, type) {
  return activeEvents.some(function (ev) {
    if (ev.resolved) return false;
    if (ev.targetGuestId !== guestId) return false;
    return typeof type === 'undefined' || ev.type === type;
  });
}

function canScheduleEvent(guestId, type) {
  const guest = findGuestById(guestId);
  if (!guest) return false;
  if (voyageState !== 'playing') return false;
  return !hasActiveEventForGuest(guestId, type);
}

// Gifts are capped by whatever inventory count the state module tracks;
// default to 0 rather than assume an unlimited supply if it's missing.
function getGiftInventory() {
  return typeof giftInventory === 'number' ? giftInventory : 0;
}

function canApplyGift(guestId) {
  const guest = findGuestById(guestId);
  if (!guest) return false;
  if (getGiftInventory() <= 0) return false;
  return guest.mood < MOOD_MAX;
}

function safeApplyGiftGuard(guestId, applyFn) {
  if (!canApplyGift(guestId)) return false;
  applyFn();
  return true;
}

function isVoyageOver() {
  return voyageState === 'ended';
}

function safeSetDepartureTime(value) {
  departureTime = clampDepartureTime(value);
}

function safeSetMood(guestId, value) {
  const guest = findGuestById(guestId);
  if (!guest) return;
  guest.mood = clampMood(value);
}

// Best-result persistence across sessions, keyed by difficulty.
function loadBestResults() {
  try {
    const raw = window.localStorage.getItem(BEST_RESULTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (err) {
    return {};
  }
}

function saveBestResult(difficultyKey, stars, score) {
  if (!difficultyKey) return;
  try {
    const results = loadBestResults();
    const existing = results[difficultyKey];
    if (!existing || score > existing.score) {
      results[difficultyKey] = { stars: stars, score: score, savedAt: Date.now() };
      window.localStorage.setItem(BEST_RESULTS_STORAGE_KEY, JSON.stringify(results));
    }
  } catch (err) {
    // localStorage may be unavailable (private mode, quota) - persistence
    // is a nice-to-have and must never block the voyage-end flow.
  }
}

function getBestResult(difficultyKey) {
  const results = loadBestResults();
  return results[difficultyKey] || null;
}

// Defensive clamp for header rendering: never show NaN or an out-of-band
// value even if the guest list is momentarily empty.
function safeAvgSatisfaction(value) {
  if (typeof value !== 'number' || isNaN(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

// === Init ===

function startClockLoop() {
  setInterval(function () {
    if (voyageState !== 'playing') return;
    tickClock(1);
    for (var i = 0; i < activeEvents.length; i++) {
      var ev = activeEvents[i];
      if (!ev.resolved) {
        ev.timer -= 1;
        if (ev.timer <= 0) {
          resolveEvent(ev.id, true);
        }
      }
    }
    checkMutiny();
    recalcAvgSatisfaction();
    renderDeckPlan();
  }, 1000);
}

function startEventScheduler() {
  setInterval(function () {
    if (voyageState !== 'playing') return;
    scheduleEvent();
  }, 8000);
}

document.addEventListener('DOMContentLoaded', function () {
  var startBtn = document.getElementById('start-btn');
  var pauseBtn = document.getElementById('pause-btn');
  var giftBtn = document.getElementById('gift-btn');
  var closeModalBtn = document.getElementById('close-modal-btn');
  var eventResolveBtn = document.getElementById('event-resolve-btn');
  var eventBanner = document.getElementById('event-banner');
  var restartBtn = document.getElementById('restart-btn');
  var deckTabs = document.querySelectorAll('.deck-tab');
  var deckCanvas = document.getElementById('deck-canvas');

  startBtn.addEventListener('click', function () {
    var selector = document.getElementById('difficulty-selector');
    difficulty = selector ? selector.value : 'easy';
    initGame(difficulty);
    document.getElementById('start-screen').classList.add('hidden');
    document.getElementById('game-screen').classList.remove('hidden');
    voyageState = 'playing';
    currentDeck = 1;
    renderManifest();
    renderDeckPlan();
    recalcAvgSatisfaction();
  });

  pauseBtn.addEventListener('click', togglePause);

  giftBtn.addEventListener('click', function () {
    if (selectedGuestId) applyGift(selectedGuestId);
  });

  closeModalBtn.addEventListener('click', closeModal);

  eventResolveBtn.addEventListener('click', function () {
    var activeEvent = activeEvents.find(function (ev) { return !ev.resolved; });
    if (activeEvent) resolveEvent(activeEvent.id, false);
  });

  restartBtn.addEventListener('click', function () {
    document.getElementById('voyage-summary').classList.add('hidden');
    document.getElementById('start-screen').classList.remove('hidden');
    document.getElementById('game-screen').classList.add('hidden');
  });

  deckTabs.forEach(function (tab, index) {
    tab.addEventListener('click', function () {
      switchDeck(index + 1);
    });
  });

  document.addEventListener('keydown', function (e) {
    if (voyageState !== 'playing') return;
    if (e.key >= '1' && e.key <= '4') {
      switchDeck(parseInt(e.key, 10));
    } else if (e.code === 'Space') {
      e.preventDefault();
      togglePause();
    } else if (e.key === 'e' || e.key === 'E') {
      var activeEvent = activeEvents.find(function (ev) { return !ev.resolved; });
      if (activeEvent) jumpCameraToEvent(activeEvent);
    } else if (e.key === 'g' || e.key === 'G') {
      if (selectedGuestId) applyGift(selectedGuestId);
    }
  });

  deckCanvas.addEventListener('wheel', panZoom);
  deckCanvas.addEventListener('dragover', onDragOver);
  deckCanvas.addEventListener('drop', onDrop);

  eventBanner.addEventListener('click', function () {
    var activeEvent = activeEvents.find(function (ev) { return !ev.resolved; });
    if (activeEvent) jumpCameraToEvent(activeEvent);
  });

  startClockLoop();
  startEventScheduler();
});