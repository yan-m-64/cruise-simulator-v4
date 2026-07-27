cruise-simulator-v4 is a drag-and-drop cabin management game where players assign a dockside queue of guests to open cabins on a cruise ship, balancing speech-bubble requests (quiet, near pool, budget) against cabin traits to keep the ship's satisfaction above a mutiny threshold before the departure clock runs out.

Key UI components:
- Cream-toned manifest sidebar with draggable guest cards showing speech-bubble requests
- Isometric multi-deck ship view (tab bar or 1-4 keys to switch decks), pannable/zoomable
- Cabin cards with color-coded mood aura (green/yellow/red), brass-and-white rail styling, soft drop shadows
- Departure clock and average-satisfaction meter in a manifest-style header
- Guest detail panel (portrait, request, satisfaction curve, apology-gift button)
- Event banner for VIP arrivals, double-bookings, birthdays, seasickness

JavaScript functionality:
- Drag-and-drop assignment with real-time trait-matching score and satisfaction tick
- Timer loop for departure clock, pausable via spacebar (5s cap)
- Event scheduler triggering interrupt events with their own patience timers
- State tracking per guest (mood value, cabin assignment, request flags) and per cabin (occupancy, traits)
- Pan/zoom canvas transform handling for deck view
- End-of-voyage scoring and testimonial generation

Color scheme and visual style: warm brass, white, and cream palette with coral/teal mood accents, rope-divider UI chrome, hand-drawn passenger portraits, soft shadows — nautical paper-manifest aesthetic, no sci-fi dashboard elements.