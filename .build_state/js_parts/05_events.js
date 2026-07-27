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