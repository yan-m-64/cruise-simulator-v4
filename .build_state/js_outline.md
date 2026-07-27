STATE VARIABLES
- guests: array of {id, name, portrait, requestFlags[], mood(0-100), assignedCabin, isVIP, patienceTimer}
- cabins: array of {id, deck, traits{noise, size, priceTier, nearPool}, occupantId, moodAura}
- currentDeck: number (1-4)
- departureTime: number (seconds remaining)
- isPaused: boolean, pauseTimeLeft: number
- avgSatisfaction: number
- activeEvents: array of {type, targetGuestId, timer, resolved}
- draggedGuestId: string|null
- selectedGuestId: string|null (for detail modal)
- viewTransform: {x, y, scale} for pan/zoom
- voyageState: 'setup'|'playing'|'ended'
- difficulty: string
- testimonials: array (built at voyage end)

KEY DOM IDS/CLASSES
#guest-list, #deck-canvas, #deck-tabs/.deck-tab, #departure-countdown, #satisfaction-value, #event-banner/#event-message, #guest-detail-modal (+name/request/history), #gift-btn, #voyage-summary/#star-rating/#testimonials-list

FUNCTIONS
- initGame(): reset state, build guest/cabin roster per difficulty
- renderManifest(): draw unassigned guest cards
- renderDeckPlan(): draw cabins for currentDeck with mood aura colors
- onDragStart/onDragOver/onDrop(): handle card-to-cabin assignment
- scoreMatch(guest, cabin): compute trait match, return mood delta
- updateMood(guestId, delta): adjust mood, recolor aura, play sound cue
- tickClock(dt): decrement departureTime unless paused
- togglePause(): pause up to 5s, disable after use
- switchDeck(n): change currentDeck, re-render
- panZoom(event): update viewTransform, apply CSS transform
- scheduleEvent()/triggerEvent(): spawn VIP/double-booking/birthday events with own timers
- resolveEvent(eventId): apply outcome, remove banner
- openGuestDetail(guestId)/closeModal()
- applyGift(guestId): boost mood, consume gift
- checkMutiny(): end voyage early if avgSatisfaction or clock fails
- endVoyage(): compute stars, generate testimonials, show summary
- recalcAvgSatisfaction(): loop guests, update header value

EVENT LISTENERS
- dragstart/dragover/drop on guest cards & cabins
- click on cabin (detail modal), contextmenu/long-press (unassign)
- click/keydown for deck-tabs, keys 1-4
- keydown for spacebar (pause), 'e' (jump to event), 'g' (gift)
- wheel/touch for pan/zoom on #deck-canvas
- click #pause-btn, #gift-btn, #close-modal-btn, #event-resolve-btn, #restart-btn, #start-btn

RENDER LOOP
Central game loop (requestAnimationFrame or setInterval) ticks clock and event timers each frame/second; re-render triggered on: assignment change, mood update, deck switch, event trigger/resolve, pause toggle. Manifest/deck-plan re-render only affected nodes, not full rebuild.

VALIDATION
- Prevent drop on occupied cabin without triggering double-booking logic
- Clamp mood 0-100; clamp departureTime ≥ 0
- Guard against dragging already-assigned guest incorrectly
- Ignore duplicate event triggers on same guest
- Cap gifts by inventory count

INITIALIZATION (DOMContentLoaded)
1. Attach start-screen listeners
2. On start: read difficulty, call initGame()
3. Build guest/cabin data, render manifest + deck 1
4. Start clock loop and event scheduler
5. Bind all persistent event listeners once