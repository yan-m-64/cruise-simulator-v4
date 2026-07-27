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