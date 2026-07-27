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