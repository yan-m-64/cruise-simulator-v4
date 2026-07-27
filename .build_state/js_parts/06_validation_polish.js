// === Validation/Polish ===

const MOOD_MIN = 0;
const MOOD_MAX = 100;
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