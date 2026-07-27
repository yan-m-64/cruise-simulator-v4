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