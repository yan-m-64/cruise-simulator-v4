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

let gameLoopHandle = null;
let lastTickTimestamp = 0;