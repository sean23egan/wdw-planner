import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2, Save, ChevronDown, Mail, UserPlus, X } from 'lucide-react';
import { useStore } from '../store/useStore';
import { useAuth } from '../hooks/useAuth';
import { generateId } from '../utils/ids';
import { tripDateRange } from '../utils/dates';
import { sendTripInvite } from '../lib/sync';
import type { Park, PartyMember, ParkDay, DiningCounts, LLChoice, TransportMode, GolfTier } from '../types';

const PARKS: Park[] = ['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom'];

// Airport ↔ resort transport, one-way. 'mears' is per person; others are flat per trip.
const TRANSPORT_OPTIONS: { value: TransportMode; label: string; desc: string; perPerson: boolean; rate: number }[] = [
  { value: 'none', label: 'None / Own car', desc: 'Driving or rental — no estimate', perPerson: false, rate: 0 },
  { value: 'rideshare', label: 'Rideshare (Uber/Lyft)', desc: '~$60 each way, whole party', perPerson: false, rate: 60 },
  { value: 'mears', label: 'Mears Connect (shuttle)', desc: '~$17/person each way', perPerson: true, rate: 17 },
  { value: 'private', label: 'Private car / town car', desc: '~$200 each way, whole party', perPerson: false, rate: 200 },
];

function transportLegCost(mode: TransportMode | undefined, paxIncludingToddlers: number): number {
  const opt = TRANSPORT_OPTIONS.find((o) => o.value === (mode ?? 'none'));
  if (!opt) return 0;
  return opt.perPerson ? opt.rate * paxIncludingToddlers : opt.rate;
}

const RESORT_OPTIONS = [
  { group: 'Value Resorts', options: [
    "All-Star Movies Resort",
    "All-Star Music Resort",
    "All-Star Sports Resort",
    "Art of Animation Resort",
    "Pop Century Resort",
  ]},
  { group: 'Moderate Resorts', options: [
    "Caribbean Beach Resort",
    "Coronado Springs Resort",
    "Fort Wilderness Resort & Campground",
    "Port Orleans Resort — French Quarter",
    "Port Orleans Resort — Riverside",
  ]},
  { group: 'Deluxe Resorts', options: [
    "Animal Kingdom Lodge",
    "Animal Kingdom Lodge — Kidani Village",
    "Bay Lake Tower at Contemporary Resort",
    "Beach Club Resort",
    "Beach Club Villas",
    "BoardWalk Inn",
    "BoardWalk Villas",
    "Contemporary Resort",
    "Grand Floridian Resort & Spa",
    "Polynesian Village Resort",
    "Wilderness Lodge",
    "Yacht Club Resort",
  ]},
  { group: 'DVC Resorts', options: [
    "Boulder Ridge Villas at Wilderness Lodge",
    "Copper Creek Villas & Cabins at Wilderness Lodge",
    "Grand Floridian Villas",
    "Old Key West Resort",
    "Polynesian Villas & Bungalows",
    "Riviera Resort",
    "Saratoga Springs Resort & Spa",
    "Villas at Wilderness Lodge",
  ]},
  { group: 'Other On-Property', options: [
    "Shades of Green",
    "Swan Reserve",
    "Walt Disney World Swan",
    "Walt Disney World Dolphin",
  ]},
  { group: 'Off-Property', options: [
    "Off-Property Hotel",
  ]},
];

const DEFAULT_DINING: DiningCounts = {
  qsBreakfasts: 0,
  qsDinners: 0,
  qsDinnerAlcohol: true,
  tsDinners: 0,
  charBreakfasts: 0,
  charDinners: 0,
};

// Lightning Lane worst-case (peak) rates per person/day, by park.
// Multi = LL Multi Pass for the day; Single = one Individual Lightning Lane attraction.
const LL_RATES: Record<Park, { multi: number; single: number }> = {
  'Magic Kingdom':     { multi: 39, single: 32 },
  'Hollywood Studios': { multi: 39, single: 30 },
  'EPCOT':             { multi: 30, single: 25 },
  'Animal Kingdom':    { multi: 30, single: 30 },
};

// Ticket price estimates (per person, base park, date-flexible — WDW ~2025 pricing)
const TICKET_BASE_PRICES: Record<number, { adult: number; kid: number }> = {
  1: { adult: 150, kid: 145 }, 2: { adult: 280, kid: 268 }, 3: { adult: 365, kid: 350 },
  4: { adult: 415, kid: 398 }, 5: { adult: 450, kid: 432 }, 6: { adult: 480, kid: 460 },
  7: { adult: 505, kid: 485 }, 8: { adult: 520, kid: 500 }, 9: { adult: 530, kid: 510 },
  10: { adult: 540, kid: 520 },
};
const PARK_HOPPER_ADD_PER_PERSON = 65; // flat per person, any day count
const MWR_DISCOUNT = 0.33;             // Military/MWR = ~33% off

// Budget questionnaire rates
const GROCERY_PER_PERSON_DAY = 13;      // groceries: $/day/person
const GOLF_TIERS: Record<GolfTier, { label: string; rate: number }> = {
  twilight: { label: 'Twilight $75', rate: 75 },
  standard: { label: 'Standard $135', rate: 135 },
  peak:     { label: 'Peak $175', rate: 175 },
};
const MEMORY_MAKER = { passholder: 99, standard: 199 };

// WDW special ticketed events with approximate per-ticket prices (worst-case / typical)
const SPECIAL_EVENTS_LIST = [
  // Hard-ticket parties
  { id: 'mnsshp',         name: "Mickey's Not-So-Scary Halloween Party", emoji: '🎃', season: 'Sep–Oct',      price: 155,  note: 'Avg ~$109–$189; varies by date' },
  { id: 'mvmcp',          name: "Mickey's Very Merry Christmas Party",    emoji: '🎄', season: 'Nov–Dec',      price: 155,  note: 'Avg ~$109–$189; varies by date' },
  { id: 'jollywood',      name: 'Disney Jollywood Nights (Hollywood Studios)', emoji: '🎬', season: 'Nov–Dec', price: 155, note: 'HS holiday party; ~$109–$189' },
  // After Hours events
  { id: 'dah-mk',         name: 'Disney After Hours – Magic Kingdom',     emoji: '🏰', season: 'Select nights', price: 155, note: '~$145–$165 per person' },
  { id: 'dah-hs',         name: 'Disney After Hours – Hollywood Studios', emoji: '🎬', season: 'Select nights', price: 145, note: '~$145 per person' },
  { id: 'dah-ak',         name: 'Disney After Hours – Animal Kingdom',    emoji: '🦁', season: 'Select nights', price: 145, note: '~$145 per person' },
  // Fireworks / dessert experiences
  { id: 'dessert-party',  name: 'Dessert Party / Fireworks Package',      emoji: '🧁', season: 'Year-round',   price: 115,  note: '~$99–$135 per person' },
  { id: 'fireworks-vip',  name: 'Private Fireworks Cruise (group)',       emoji: '🎆', season: 'Year-round',   price: 399,  note: 'Flat group rate ~$399; enter 1 ticket' },
  // Holiday / seasonal add-ons
  { id: 'candlelight',    name: 'Candlelight Processional Dining Pkg',    emoji: '🕯️', season: 'Nov–Dec',      price: 110,  note: 'Varies by restaurant; ~$60–$200' },
  // Morning experiences
  { id: 'sunrise',        name: 'Early Morning Magic / Sunrise',          emoji: '🌅', season: 'Select dates', price: 99,   note: '~$89–$109 per person' },
  // Dinner shows
  { id: 'hoop-dee-doo',   name: 'Hoop-Dee-Doo Musical Revue',            emoji: '🤠', season: 'Year-round',   price: 90,   note: 'Fort Wilderness dinner show; ~$72–$99/adult' },
  // Creative workshops
  { id: 'savis',          name: "Savi's Workshop – Handbuilt Lightsabers",emoji: '⚔️', season: 'Year-round',   price: 260,  note: '~$259.99 per lightsaber/person (HS)' },
  { id: 'droid-depot',    name: 'Droid Depot – Build-a-Droid',            emoji: '🤖', season: 'Year-round',   price: 120,  note: '~$119.99 per droid (HS)' },
  { id: 'bbb',            name: 'Bibbidi Bobbidi Boutique',               emoji: '👑', season: 'Year-round',   price: 195,  note: 'Makeover; packages ~$75–$450+ per child' },
  // Tours
  { id: 'keys-to-kingdom', name: 'Keys to the Kingdom Tour (MK)',         emoji: '🗝️', season: 'Year-round',   price: 110,  note: '~$109/person; adults 16+ only' },
  { id: 'wild-africa',    name: 'Wild Africa Trek (Animal Kingdom)',       emoji: '🌍', season: 'Year-round',   price: 225,  note: '~$199–$249 per person' },
  { id: 'backstage-magic', name: 'Backstage Magic Tour (full day)',        emoji: '🎭', season: 'Year-round',   price: 275,  note: '~$275/person; multi-park backstage' },
  { id: 'behind-seeds',   name: 'Behind the Seeds Tour (EPCOT)',          emoji: '🌱', season: 'Year-round',   price: 30,   note: '~$30/person; Living with the Land greenhouse' },
  { id: 'trail-ride',     name: 'Fort Wilderness Trail Ride (horseback)', emoji: '🐴', season: 'Year-round',   price: 60,   note: '~$60/person' },
  // Entertainment
  { id: 'cirque',         name: 'Cirque du Soleil: Drawn to Life',        emoji: '🎪', season: 'Year-round',   price: 125,  note: 'Disney Springs; ~$89–$179 by section' },
  // Race events
  { id: 'rundisney',      name: 'runDisney Race Entry',                   emoji: '🏃', season: 'Varies',       price: 175,  note: '5K ~$75 · 10K ~$100 · Half ~$200+; enter 1 ticket per race' },
  // VIP
  { id: 'vip-tour',       name: 'VIP Private Tour (7 hr min)',            emoji: '🎩', season: 'Year-round',   price: 2450, note: '~$175–$450/hr × 7 hr min; enter 1 ticket' },
];

// Default per-person pricing with tax/tip baked in. Users can override each one.
const DINING_RATES = {
  qsBreakfastAdult: 22, qsBreakfastKid: 13,
  qsDinnerAdultAlcohol: 49, qsDinnerAdultNonAlcohol: 31, qsDinnerKid: 19,
  tableServiceDinnerAdult: 75, tableServiceDinnerKid: 23,
  characterBreakfastAdult: 73, characterBreakfastKid: 47,
  characterDinnerAdult: 111, characterDinnerKid: 66,
};
type DiningRateKey = keyof typeof DINING_RATES;

export default function TripSetup() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const trip = useStore((s) => s.trip);
  const parkDays = useStore((s) => s.parkDays);
  const budgetCategories = useStore((s) => s.budgetCategories);
  const setTrip = useStore((s) => s.setTrip);
  const addParkDay = useStore((s) => s.addParkDay);
  const updateParkDay = useStore((s) => s.updateParkDay);
  const removeParkDay = useStore((s) => s.removeParkDay);
  const updateBudgetCategory = useStore((s) => s.updateBudgetCategory);

  const [name, setName] = useState(trip?.name ?? '');
  const [startDate, setStartDate] = useState(trip?.startDate ?? '');
  const [endDate, setEndDate] = useState(trip?.endDate ?? '');
  const [resort, setResort] = useState(trip?.resortName ?? '');
  const [notes, setNotes] = useState(trip?.notes ?? '');
  const [partyMembers, setPartyMembers] = useState<PartyMember[]>(trip?.partyMembers ?? []);
  const [memberEmails, setMemberEmails] = useState<Record<string, string>>({});
  const [diningCounts, setDiningCounts] = useState<DiningCounts>(trip?.diningCounts ?? DEFAULT_DINING);
  const [diningRates, setDiningRates] = useState<Record<DiningRateKey, number>>({ ...DINING_RATES, ...(trip?.diningRates ?? {}) });
  const diningRatesCustomised = (Object.keys(DINING_RATES) as DiningRateKey[]).some((k) => diningRates[k] !== DINING_RATES[k]);
  const [arrivalTransport, setArrivalTransport] = useState<TransportMode>(trip?.arrivalTransport ?? 'none');
  const [departureTransport, setDepartureTransport] = useState<TransportMode>(trip?.departureTransport ?? 'none');
  // Ticket estimator state
  const [wantsTicketEstimate, setWantsTicketEstimate] = useState(trip?.wantsTicketEstimate ?? false);
  const [ticketDays, setTicketDays] = useState(() => {
    if (trip?.ticketDays) return trip.ticketDays.toString();
    if (trip?.startDate && trip?.endDate && trip.startDate <= trip.endDate) {
      return String(tripDateRange(trip.startDate, trip.endDate).length || 1);
    }
    return '1';
  });
  const [ticketParkHopper, setTicketParkHopper] = useState(trip?.ticketParkHopper ?? false);
  const [ticketMWR, setTicketMWR] = useState(trip?.ticketMWR ?? false);
  // Budget questionnaire state
  const [wantsGroceries, setWantsGroceries] = useState(trip?.wantsGroceries ?? false);
  const [wantsMemoryMaker, setWantsMemoryMaker] = useState(trip?.wantsMemoryMaker ?? false);
  const [anyPassholder, setAnyPassholder] = useState(trip?.anyPassholder ?? false);
  const [wantsSpecialEvents, setWantsSpecialEvents] = useState(
    (trip?.selectedSpecialEvents?.length ?? 0) > 0 || (trip?.otherEventsBudget ?? 0) > 0
  );
  const [selectedSpecialEvents, setSelectedSpecialEvents] = useState<{ id: string; tickets: number }[]>(
    trip?.selectedSpecialEvents ?? []
  );
  const [otherEventsBudget, setOtherEventsBudget] = useState((trip?.otherEventsBudget ?? 0).toString());
  const [wantsGolf, setWantsGolf] = useState((trip?.golfRounds?.length ?? 0) > 0);
  const [golfers, setGolfers] = useState((trip?.golfers ?? 1).toString());
  const [golfRounds, setGolfRounds] = useState<GolfTier[]>(trip?.golfRounds ?? []);
  const [snackBudget, setSnackBudget] = useState((trip?.snackBudget ?? 0).toString());
  const [souvenirBudget, setSouvenirBudget] = useState((trip?.souvenirBudget ?? 0).toString());
  const [giftCardBalance, setGiftCardBalance] = useState(trip?.giftCardBalance ? trip.giftCardBalance.toString() : '');
  const [saved, setSaved] = useState(false);
  const [localParkDays, setLocalParkDays] = useState<ParkDay[]>([]);
  const [shareEmail, setShareEmail] = useState('');
  const [shareStatus, setShareStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [shareError, setShareError] = useState<string | null>(null);

  useEffect(() => {
    if (startDate && endDate && startDate <= endDate) {
      const dates = tripDateRange(startDate, endDate);
      const tripId = trip?.id ?? generateId();
      const merged = dates.map((date) => {
        const existing = parkDays.find((d) => d.date === date);
        return existing ?? {
          id: generateId(),
          tripId,
          date,
          park: 'Magic Kingdom' as Park,
          isHopDay: false,
        };
      });
      setLocalParkDays(merged);
    } else {
      setLocalParkDays([]);
    }
  }, [startDate, endDate]);

  const addPartyMember = () => {
    const id = generateId();
    setPartyMembers([...partyMembers, { id, name: '', role: 'adult' }]);
  };

  const updateMember = (id: string, field: 'name' | 'role', value: string) => {
    setPartyMembers(
      partyMembers.map((m) =>
        m.id === id ? { ...m, [field]: value } : m
      )
    );
  };

  const removeMember = (id: string) => {
    setPartyMembers(partyMembers.filter((m) => m.id !== id));
    setMemberEmails((prev) => { const next = { ...prev }; delete next[id]; return next; });
  };

  const handleShareNow = async () => {
    if (!trip || !shareEmail.trim()) return;
    setShareStatus('sending');
    setShareError(null);
    const { error } = await sendTripInvite(trip.id, trip.name, shareEmail.trim());
    if (error) { setShareError(error); setShareStatus('error'); }
    else { setShareStatus('sent'); setShareEmail(''); setTimeout(() => setShareStatus('idle'), 3000); }
  };

  const rateInput = (key: DiningRateKey, label: string) => (
    <label className="inline-flex items-center gap-0.5 whitespace-nowrap">
      {label} $
      <input
        type="number"
        inputMode="decimal"
        min="0"
        value={diningRates[key] || ''}
        onChange={(e) => setDiningRates((prev) => ({ ...prev, [key]: Math.max(0, parseFloat(e.target.value) || 0) }))}
        aria-label={`${label} price`}
        className={`w-11 border rounded px-1 py-0 text-xs text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 ${
          diningRates[key] !== DINING_RATES[key] ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-gray-200 text-gray-600'
        }`}
      />
    </label>
  );
  const ratePair = (adultKey: DiningRateKey, kidKey: DiningRateKey) => (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-400 mt-1">
      {rateInput(adultKey, 'Adult')}
      {rateInput(kidKey, 'Kid')}
    </div>
  );

  const setDC = (field: keyof DiningCounts, value: number | boolean) => {
    setDiningCounts((prev) => ({ ...prev, [field]: value }));
  };

  const computeDiningEstimate = (members: PartyMember[], dc: DiningCounts) => {
    const adults = members.filter((m) => m.role === 'adult').length;
    const kids = members.filter((m) => m.role === 'kid').length;
    return (
      dc.qsBreakfasts * (adults * diningRates.qsBreakfastAdult + kids * diningRates.qsBreakfastKid) +
      dc.qsDinners * (
        adults * (dc.qsDinnerAlcohol ? diningRates.qsDinnerAdultAlcohol : diningRates.qsDinnerAdultNonAlcohol) +
        kids * diningRates.qsDinnerKid
      ) +
      dc.tsDinners * (adults * diningRates.tableServiceDinnerAdult + kids * diningRates.tableServiceDinnerKid) +
      dc.charBreakfasts * (adults * diningRates.characterBreakfastAdult + kids * diningRates.characterBreakfastKid) +
      dc.charDinners * (adults * diningRates.characterDinnerAdult + kids * diningRates.characterDinnerKid)
    );
  };

  // LL estimate: adults + kids (toddlers skip LL), priced per park, skipping no-park days
  const computeLLEstimate = (members: PartyMember[], days: ParkDay[]) => {
    const pax = members.filter((m) => m.role === 'adult' || m.role === 'kid').length;
    if (pax === 0) return 0;
    return days.reduce((sum, day) => {
      if (day.noPark) return sum;
      const choice = day.llChoice ?? 'none';
      const rate = LL_RATES[day.park] ?? LL_RATES['Magic Kingdom'];
      if (choice === 'multi') return sum + pax * rate.multi;
      if (choice === 'single') return sum + pax * rate.single;
      if (choice === 'both') return sum + pax * (rate.multi + rate.single);
      return sum;
    }, 0);
  };

  // Budget questionnaire estimates
  const tripDays = startDate && endDate && startDate <= endDate ? tripDateRange(startDate, endDate).length : 0;
  const groceryEstimate = wantsGroceries ? GROCERY_PER_PERSON_DAY * tripDays * Math.max(1, partyMembers.length) : 0;
  const memoryMakerEstimate = wantsMemoryMaker ? (anyPassholder ? MEMORY_MAKER.passholder : MEMORY_MAKER.standard) : 0;
  const golfEstimate = wantsGolf
    ? Math.max(1, parseInt(golfers) || 0) * golfRounds.reduce((s, t) => s + GOLF_TIERS[t].rate, 0)
    : 0;
  const specialEventsEstimate = wantsSpecialEvents
    ? selectedSpecialEvents.reduce((sum, sel) => {
        const ev = SPECIAL_EVENTS_LIST.find((e) => e.id === sel.id);
        return sum + (ev ? sel.tickets * ev.price : 0);
      }, 0) + Math.max(0, parseFloat(otherEventsBudget) || 0)
    : 0;
  const snackEstimate = Math.max(0, parseFloat(snackBudget) || 0);
  const souvenirEstimate = Math.max(0, parseFloat(souvenirBudget) || 0);

  // Ticket estimate
  const tDays = Math.min(10, Math.max(1, parseInt(ticketDays) || 1));
  const tPrices = TICKET_BASE_PRICES[tDays];
  const adults = partyMembers.filter((m) => m.role === 'adult').length;
  const kids = partyMembers.filter((m) => m.role === 'kid').length;
  const ticketSubtotalBeforeDiscount =
    (adults * (tPrices.adult + (ticketParkHopper ? PARK_HOPPER_ADD_PER_PERSON : 0))) +
    (kids   * (tPrices.kid  + (ticketParkHopper ? PARK_HOPPER_ADD_PER_PERSON : 0)));
  const ticketEstimate = wantsTicketEstimate
    ? Math.round(ticketMWR ? ticketSubtotalBeforeDiscount * (1 - MWR_DISCOUNT) : ticketSubtotalBeforeDiscount)
    : 0;

  const handleSave = async () => {
    if (!name || !startDate || !endDate) return;

    const tripId = trip?.id ?? generateId();

    const catUpdates = buildCatUpdates();

    const tDaysVal = Math.min(10, Math.max(1, parseInt(ticketDays) || 1));
    const store = useStore.getState();
    const { finalById, updates, additions } = planCategoryAmounts(catUpdates);
    updates.forEach((u) => updateBudgetCategory(u.id, { plannedAmount: u.amount }));
    additions.forEach((u) =>
      store.addBudgetCategory({ id: u.id, name: u.name, plannedAmount: u.amount, actualAmount: 0, paidOff: false, icon: u.icon })
    );

    // Overall budget = live sum of every category's planned amount
    const overallBudget = Object.values(finalById).reduce((a, b) => a + b, 0);

    setTrip({
      id: tripId,
      name,
      startDate,
      endDate,
      partyMembers,
      overallBudget,
      resortName: resort,
      notes,
      giftCardBalance: Math.max(0, parseFloat(giftCardBalance) || 0),
      savedCash: trip?.savedCash,
      diningCounts,
      diningRates: Object.fromEntries(
        (Object.keys(DINING_RATES) as DiningRateKey[])
          .filter((k) => diningRates[k] !== DINING_RATES[k])
          .map((k) => [k, diningRates[k]])
      ),
      arrivalTransport,
      departureTransport,
      wantsTicketEstimate,
      ticketDays: tDaysVal,
      ticketParkHopper,
      ticketMWR,
      wantsGroceries,
      wantsMemoryMaker,
      anyPassholder,
      specialEventsBudget: specialEventsEstimate,
      selectedSpecialEvents,
      otherEventsBudget: Math.max(0, parseFloat(otherEventsBudget) || 0),
      golfers: Math.max(1, parseInt(golfers) || 0),
      golfRounds,
      snackBudget: snackEstimate,
      souvenirBudget: souvenirEstimate,
    });

    // Sync park days
    const existingIds = parkDays.map((d) => d.id);
    localParkDays.forEach((day) => {
      if (existingIds.includes(day.id)) {
        updateParkDay(day.id, { park: day.park, isHopDay: day.isHopDay, hopToPark: day.hopToPark, hopTime: day.hopTime, llChoice: day.llChoice, noPark: day.noPark, travelTag: day.travelTag });
      } else {
        addParkDay({ ...day, tripId });
      }
    });
    parkDays.forEach((d) => {
      if (!localParkDays.find((ld) => ld.id === d.id)) {
        removeParkDay(d.id);
      }
    });

    // Send invites for any party member who had an email filled in
    const emailsToInvite = Object.values(memberEmails).filter(Boolean);
    if (emailsToInvite.length > 0 && user) {
      await Promise.all(emailsToInvite.map((email) => sendTripInvite(tripId, name, email)));
      setMemberEmails({});
    }

    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      navigate('/');
    }, 1000);
  };

  const diningEstimate = computeDiningEstimate(partyMembers, diningCounts);
  const llEstimate = computeLLEstimate(partyMembers, localParkDays);
  const transportPax = Math.max(1, partyMembers.length);
  const transportEstimate =
    transportLegCost(arrivalTransport, transportPax) + transportLegCost(departureTransport, transportPax);

  type CatUpdate = { id: string; name: string; icon: string; amount: number; writeZero: boolean; detail?: string; match: (c: { id: string; name: string }) => boolean };

  // Plain-English "how we got this number" for the budget breakdown.
  const IRREGULAR: Record<string, string> = { person: 'people', category: 'categories', 'other category': 'other categories' };
  const plural = (n: number, word: string) => `${n} ${n === 1 ? word : IRREGULAR[word] ?? word + 's'}`;
  const people = Math.max(1, partyMembers.length);
  const llPax = partyMembers.filter((m) => m.role === 'adult' || m.role === 'kid').length;
  const llDays = localParkDays.filter((d) => !d.noPark && (d.llChoice ?? 'none') !== 'none').length;
  const diningMeals = ([
    [diningCounts.qsBreakfasts, 'quick-service breakfast'],
    [diningCounts.qsDinners, 'quick-service dinner'],
    [diningCounts.tsDinners, 'table-service dinner'],
    [diningCounts.charBreakfasts, 'character breakfast'],
    [diningCounts.charDinners, 'character dinner'],
  ] as [number, string][]).filter(([n]) => n > 0).map(([n, w]) => plural(n, w));
  const eventTickets = selectedSpecialEvents.reduce((sum, sel) => sum + sel.tickets, 0);
  const partyLabel = [adults ? plural(adults, 'adult') : '', kids ? plural(kids, 'kid') : ''].filter(Boolean).join(' + ') || 'No party members';
  const CAT_DETAILS: Record<string, string> = {
    'bc-tickets': wantsTicketEstimate
      ? `${partyLabel} × ${tDays}-day ticket${ticketParkHopper ? ' + Park Hopper' : ''}${ticketMWR ? ' − MWR discount' : ''}`
      : 'Ticket estimate is off',
    'bc-transport': `Arrival + departure for ${plural(transportPax, 'person')}`,
    'bc-dining': diningMeals.length ? `${diningMeals.join(', ')} × party` : 'No meals entered',
    'bc-ll': llDays ? `${plural(llDays, 'park day')} with Lightning Lane × ${plural(llPax, 'person')}` : 'No Lightning Lane days',
    'bc-groceries': wantsGroceries ? `$${GROCERY_PER_PERSON_DAY}/person/day × ${plural(tripDays, 'day')} × ${plural(people, 'person')}` : 'Groceries are off',
    'bc-memory-maker': wantsMemoryMaker ? `${anyPassholder ? 'Passholder' : 'Standard'} rate, whole party` : 'Memory Maker is off',
    'bc-events': wantsSpecialEvents
      ? `${plural(eventTickets, 'event ticket')}${(parseFloat(otherEventsBudget) || 0) > 0 ? ' + other events' : ''}`
      : 'Special events are off',
    'bc-golf': wantsGolf ? `${plural(Math.max(1, parseInt(golfers) || 0), 'golfer')} × ${plural(golfRounds.length, 'round')}` : 'Golf is off',
    'bc-misc': 'Your snack amount',
    'bc-gifts': 'Your souvenir amount',
  };

  const buildCatUpdates = (): CatUpdate[] => {
    const round = (n: number) => Math.round(n);
    // Each questionnaire-driven category: canonical id, display, amount, and whether to
    // overwrite even when the amount is 0 (toggle categories own their value outright).
    const list: CatUpdate[] = [
    { id: 'bc-tickets', name: 'Tickets/Passes', icon: '🎫', amount: round(ticketEstimate), writeZero: true, match: (c) => c.id === 'bc-tickets' || c.name.toLowerCase().includes('ticket') || c.name.toLowerCase().includes('pass') },
    { id: 'bc-transport', name: 'Transportation', icon: '✈️', amount: round(transportEstimate), writeZero: false, match: (c) => c.id === 'bc-transport' || c.name.toLowerCase().includes('transport') },
    { id: 'bc-dining', name: 'Dining', icon: '🍽️', amount: round(diningEstimate), writeZero: false, match: (c) => c.id === 'bc-dining' || c.name.toLowerCase().includes('dining') || c.name.toLowerCase().includes('food') },
    { id: 'bc-ll', name: 'Lightning Lane', icon: '⚡', amount: round(llEstimate), writeZero: false, match: (c) => c.id === 'bc-ll' || c.name.toLowerCase().includes('lightning') },
    { id: 'bc-groceries', name: 'Groceries', icon: '🛒', amount: round(groceryEstimate), writeZero: true, match: (c) => c.id === 'bc-groceries' || c.name.toLowerCase().includes('grocer') },
    { id: 'bc-memory-maker', name: 'Memory Maker', icon: '📸', amount: round(memoryMakerEstimate), writeZero: true, match: (c) => c.id === 'bc-memory-maker' || c.name.toLowerCase().includes('memory') },
    { id: 'bc-events', name: 'Special Events', icon: '🎉', amount: round(specialEventsEstimate), writeZero: true, match: (c) => c.id === 'bc-events' || c.name.toLowerCase().includes('event') },
    { id: 'bc-golf', name: 'Golfing', icon: '⛳', amount: round(golfEstimate), writeZero: true, match: (c) => c.id === 'bc-golf' || c.name.toLowerCase().includes('golf') },
    { id: 'bc-misc', name: 'Misc / Snacks', icon: '🍦', amount: round(snackEstimate), writeZero: true, match: (c) => c.id === 'bc-misc' || c.name.toLowerCase().includes('snack') || c.name.toLowerCase().includes('misc') },
    { id: 'bc-gifts', name: 'Gifts/Souvenirs', icon: '🛍️', amount: round(souvenirEstimate), writeZero: true, match: (c) => c.id === 'bc-gifts' || c.name.toLowerCase().includes('souvenir') || c.name.toLowerCase().includes('gift') },
    ];
    return list.map((u) => ({ ...u, detail: CAT_DETAILS[u.id] }));
  };

  // Same logic for the live preview and for Save, so the two always agree.
  // Categories are matched by name (ids differ between trips), and amounts
  // Trip Setup doesn't own are kept as they are on the Budget page.
  const planCategoryAmounts = (updatesIn: CatUpdate[]) => {
    const finalById: Record<string, number> = {};
    budgetCategories.forEach((c) => { finalById[c.id] = c.plannedAmount; });
    const updates: { id: string; amount: number }[] = [];
    const additions: CatUpdate[] = [];
    const ownerById: Record<string, CatUpdate> = {};
    updatesIn.forEach((u) => {
      const existing = budgetCategories.find(u.match);
      const shouldWrite = u.amount > 0 || u.writeZero;
      if (existing) {
        if (shouldWrite) {
          updates.push({ id: existing.id, amount: u.amount });
          finalById[existing.id] = u.amount;
          ownerById[existing.id] = u;
        }
      } else if (u.amount > 0) {
        additions.push(u);
        finalById[u.id] = u.amount;
        ownerById[u.id] = u;
      }
    });
    return { finalById, updates, additions, ownerById };
  };

  const previewPlan = planCategoryAmounts(buildCatUpdates());
  const overallBudgetPreview = Math.round(
    Object.values(previewPlan.finalById).reduce((a, b) => a + b, 0)
  );
  // One row per category, in Budget-page order, for the "how it adds up" list.
  const breakdownRows = [
    ...budgetCategories.map((c) => ({ id: c.id, name: c.name, icon: c.icon ?? '' })),
    ...previewPlan.additions.map((u) => ({ id: u.id, name: u.name, icon: u.icon })),
  ].map((r) => {
    const owner = previewPlan.ownerById[r.id];
    return {
      ...r,
      amount: Math.round(previewPlan.finalById[r.id] ?? 0),
      note: owner ? owner.detail ?? 'From Trip Setup' : 'Set on the Budget page',
      fromSetup: !!owner,
    };
  });
  const breakdownShown = breakdownRows.filter((r) => r.amount > 0);
  const breakdownZero = breakdownRows.length - breakdownShown.length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Trip Setup</h1>
        <p className="text-gray-500 text-sm mt-1">Configure your Walt Disney World vacation details.</p>
      </div>

      {/* Trip info */}
      <div className="bg-white rounded-xl shadow-sm p-4 space-y-4">
        <h2 className="font-bold text-gray-700">Trip Details</h2>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Trip Name *</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder='e.g. "Family Magic 2025"'
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Start Date *</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                const newStart = e.target.value;
                setStartDate(newStart);
                // Pre-fill end date so its calendar opens on the same month
                if (!endDate || endDate < newStart) setEndDate(newStart);
              }}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">End Date *</label>
            <input
              type="date"
              value={endDate}
              min={startDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Resort / Hotel</label>
          <div className="relative">
            <select
              value={resort}
              onChange={(e) => setResort(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none pr-8"
            >
              <option value="">— Select a resort —</option>
              {RESORT_OPTIONS.map((group) => (
                <optgroup key={group.group} label={group.group}>
                  {group.options.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Any special notes about this trip..."
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
          />
        </div>
      </div>

      {/* Party members */}
      <div className="bg-white rounded-xl shadow-sm p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold text-gray-700">Party Members</h2>
          <button
            onClick={addPartyMember}
            className="flex items-center gap-1 text-blue-700 text-sm font-medium hover:text-blue-800"
          >
            <Plus size={16} /> Add
          </button>
        </div>
        {partyMembers.length === 0 ? (
          <p className="text-gray-400 text-sm">No party members added yet.</p>
        ) : (
          <div className="space-y-3">
            {partyMembers.map((member) => (
              <div key={member.id} className="space-y-1.5">
                <div className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={member.name}
                    onChange={(e) => updateMember(member.id, 'name', e.target.value)}
                    placeholder="Name"
                    className="flex-1 min-w-0 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="relative w-32 sm:w-36 shrink-0">
                    <select
                      value={member.role}
                      onChange={(e) => updateMember(member.id, 'role', e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none pr-7"
                    >
                      <option value="adult">Adult (10+)</option>
                      <option value="kid">Kid (3–9)</option>
                      <option value="toddler">Toddler (0–2)</option>
                    </select>
                    <ChevronDown size={13} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                  </div>
                  <button
                    onClick={() => removeMember(member.id)}
                    className="text-red-400 hover:text-red-600 p-1 shrink-0"
                    aria-label={`Remove ${member.name || 'party member'}`}
                    title="Remove from party"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <div className="flex items-center gap-2 pl-1">
                  <Mail size={13} className="text-gray-400 shrink-0" />
                  <input
                    type="email"
                    value={memberEmails[member.id] ?? ''}
                    onChange={(e) => setMemberEmails((prev) => ({ ...prev, [member.id]: e.target.value }))}
                    placeholder="Email to invite (optional)"
                    className="flex-1 border border-gray-200 rounded-lg px-3 py-1.5 text-xs text-gray-600 focus:outline-none focus:ring-1 focus:ring-blue-400 placeholder:text-gray-400"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
        {partyMembers.length > 0 && (
          <div className="mt-3 flex gap-3 text-xs text-gray-500">
            <span>{partyMembers.filter((m) => m.role === 'adult').length} adult{partyMembers.filter((m) => m.role === 'adult').length !== 1 ? 's' : ''}</span>
            <span>{partyMembers.filter((m) => m.role === 'kid').length} kid{partyMembers.filter((m) => m.role === 'kid').length !== 1 ? 's' : ''}</span>
            <span>{partyMembers.filter((m) => m.role === 'toddler').length} toddler{partyMembers.filter((m) => m.role === 'toddler').length !== 1 ? 's' : ''}</span>
          </div>
        )}
      </div>

      {/* Share trip */}
      {trip && (
        <div className="bg-white rounded-xl shadow-sm p-4 space-y-3">
          <h2 className="font-bold text-gray-700 flex items-center gap-2">
            <UserPlus size={16} /> Share Trip
          </h2>
          <p className="text-xs text-gray-400">
            Invite someone by email — they'll see this trip when they sign in. You can also add their email to a party member above and it'll be sent on Save.
          </p>
          <div className="flex gap-2">
            <input
              type="email"
              value={shareEmail}
              onChange={(e) => setShareEmail(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleShareNow()}
              placeholder="friend@example.com"
              className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              onClick={handleShareNow}
              disabled={!shareEmail.trim() || shareStatus === 'sending'}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 ${
                shareStatus === 'sent' ? 'bg-green-600 text-white' : 'bg-blue-700 text-white hover:bg-blue-800'
              }`}
            >
              {shareStatus === 'sending' ? 'Sending…' : shareStatus === 'sent' ? 'Sent!' : 'Invite'}
            </button>
          </div>
          {shareStatus === 'error' && shareError && (
            <p className="text-red-500 text-xs">{shareError}</p>
          )}
        </div>
      )}

      {/* Dining counts */}
      <div className="bg-white rounded-xl shadow-sm p-4 space-y-4">
        <div>
          <h2 className="font-bold text-gray-700">Dining Estimate</h2>
          <p className="text-xs text-gray-400 mt-0.5">Enter how many meals of each type to auto-calculate your Dining budget. Prices are per person, including tax and tip. Tap a price to change it.</p>
          {diningRatesCustomised && (
            <button
              type="button"
              onClick={() => setDiningRates({ ...DINING_RATES })}
              className="text-xs text-blue-600 hover:underline mt-1"
            >
              Reset to default prices
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">QS Breakfasts</label>
            <input
              type="number"
              min="0"
              value={diningCounts.qsBreakfasts}
              onChange={(e) => setDC('qsBreakfasts', parseInt(e.target.value) || 0)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {ratePair('qsBreakfastAdult', 'qsBreakfastKid')}
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">QS Dinners</label>
            <input
              type="number"
              min="0"
              value={diningCounts.qsDinners}
              onChange={(e) => setDC('qsDinners', parseInt(e.target.value) || 0)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {ratePair('qsDinnerAdultNonAlcohol', 'qsDinnerKid')}
            <label className="flex items-center gap-1.5 mt-1 text-xs text-gray-500 cursor-pointer">
              <input
                type="checkbox"
                checked={diningCounts.qsDinnerAlcohol}
                onChange={(e) => setDC('qsDinnerAlcohol', e.target.checked)}
                className="rounded"
              />
              With alcohol
            </label>
            {diningCounts.qsDinnerAlcohol && (
              <div className="text-xs text-gray-400 mt-1">{rateInput('qsDinnerAdultAlcohol', 'Adult w/ drinks')}</div>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Table Service Dinners</label>
            <input
              type="number"
              min="0"
              value={diningCounts.tsDinners}
              onChange={(e) => setDC('tsDinners', parseInt(e.target.value) || 0)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {ratePair('tableServiceDinnerAdult', 'tableServiceDinnerKid')}
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Character Breakfasts</label>
            <input
              type="number"
              min="0"
              value={diningCounts.charBreakfasts}
              onChange={(e) => setDC('charBreakfasts', parseInt(e.target.value) || 0)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {ratePair('characterBreakfastAdult', 'characterBreakfastKid')}
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Character Dinners</label>
            <input
              type="number"
              min="0"
              value={diningCounts.charDinners}
              onChange={(e) => setDC('charDinners', parseInt(e.target.value) || 0)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {ratePair('characterDinnerAdult', 'characterDinnerKid')}
          </div>
        </div>

        {diningEstimate > 0 && (
          <div className="flex items-center justify-between rounded-lg bg-blue-50 border border-blue-100 px-4 py-3">
            <span className="text-sm font-medium text-blue-800">Estimated Dining Total</span>
            <span className="text-lg font-bold text-blue-900">
              ${diningEstimate.toLocaleString('en-US', { maximumFractionDigits: 0 })}
            </span>
          </div>
        )}
        {diningEstimate > 0 && (
          <p className="text-xs text-gray-400 -mt-2">This amount will be applied to your Dining budget category on save.</p>
        )}
      </div>

      {/* Airport transportation */}
      <div className="bg-white rounded-xl shadow-sm p-4 space-y-4">
        <div>
          <h2 className="font-bold text-gray-700">Airport Transportation</h2>
          <p className="text-xs text-gray-400 mt-0.5">How will you get between MCO airport and your resort? Pick each leg separately.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {([
            { label: 'Arrival (airport → resort)', value: arrivalTransport, set: setArrivalTransport },
            { label: 'Departure (resort → airport)', value: departureTransport, set: setDepartureTransport },
          ] as const).map((leg) => (
            <div key={leg.label}>
              <label className="block text-xs font-medium text-gray-600 mb-1">{leg.label}</label>
              <select
                value={leg.value}
                onChange={(e) => leg.set(e.target.value as TransportMode)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {TRANSPORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <p className="text-xs text-gray-400 mt-0.5">
                {TRANSPORT_OPTIONS.find((o) => o.value === leg.value)?.desc}
                {(() => {
                  const cost = transportLegCost(leg.value, transportPax);
                  return cost > 0 ? ` · ~$${cost.toLocaleString('en-US')}` : '';
                })()}
              </p>
            </div>
          ))}
        </div>

        {transportEstimate > 0 && (
          <>
            <div className="flex items-center justify-between rounded-lg bg-sky-50 border border-sky-100 px-4 py-3">
              <span className="text-sm font-medium text-sky-800">Estimated Round-Trip Transport</span>
              <span className="text-lg font-bold text-sky-900">
                ${transportEstimate.toLocaleString('en-US', { maximumFractionDigits: 0 })}
              </span>
            </div>
            <p className="text-xs text-gray-400 -mt-2">This amount will be applied to your Transportation budget category on save.</p>
          </>
        )}
      </div>

      {/* Park days */}
      {localParkDays.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm p-4">
          <h2 className="font-bold text-gray-700 mb-3">Park Days</h2>
          <div className="space-y-3">
            {localParkDays.map((day, idx) => (
              <div key={day.id} className="border border-gray-100 rounded-lg p-3 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium text-gray-600 w-28 shrink-0">
                    {new Date(day.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                  </span>
                  <select
                    value={day.noPark ? '__none__' : day.park}
                    onChange={(e) => {
                      const v = e.target.value;
                      const updated = [...localParkDays];
                      updated[idx] = v === '__none__'
                        ? { ...day, noPark: true, isHopDay: false }
                        : { ...day, noPark: false, park: v as Park };
                      setLocalParkDays(updated);
                    }}
                    className="flex-1 min-w-32 border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {PARKS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                    <option value="__none__">No Park / Rest Day</option>
                  </select>
                  <select
                    value={day.travelTag ?? ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      const updated = [...localParkDays];
                      updated[idx] = { ...day, travelTag: v === '' ? undefined : (v as 'arrival' | 'departure') };
                      setLocalParkDays(updated);
                    }}
                    className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    title="Tag this as a travel day"
                  >
                    <option value="">— Tag —</option>
                    <option value="arrival">✈️ Arrival</option>
                    <option value="departure">✈️ Departure</option>
                  </select>
                  {!day.noPark && (
                    <label className="flex items-center gap-1 text-sm text-gray-600 shrink-0">
                      <input
                        type="checkbox"
                        checked={day.isHopDay}
                        onChange={(e) => {
                          const updated = [...localParkDays];
                          updated[idx] = { ...day, isHopDay: e.target.checked };
                          setLocalParkDays(updated);
                        }}
                        className="rounded"
                      />
                      Hop
                    </label>
                  )}
                </div>
                {!day.noPark && day.isHopDay && (
                  <div className="flex gap-2 items-center pl-28">
                    <span className="text-xs text-gray-500">Hop to:</span>
                    <select
                      value={day.hopToPark ?? ''}
                      onChange={(e) => {
                        const updated = [...localParkDays];
                        updated[idx] = { ...day, hopToPark: e.target.value as Park };
                        setLocalParkDays(updated);
                      }}
                      className="flex-1 border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Select park</option>
                      {PARKS.filter((p) => p !== day.park).map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                    <input
                      type="time"
                      value={day.hopTime ?? ''}
                      onChange={(e) => {
                        const updated = [...localParkDays];
                        updated[idx] = { ...day, hopTime: e.target.value };
                        setLocalParkDays(updated);
                      }}
                      className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                )}
                {day.noPark ? (
                  <p className="text-xs text-gray-400 pl-28">Rest / non-park day — no tickets or Lightning Lane needed.</p>
                ) : (
                  <div className="flex items-center gap-1.5 pt-1">
                    <span className="text-xs text-gray-500 w-28 shrink-0">Lightning Lane:</span>
                    <div className="flex gap-1">
                      {(['none', 'multi', 'single', 'both'] as LLChoice[]).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            const updated = [...localParkDays];
                            updated[idx] = { ...day, llChoice: opt };
                            setLocalParkDays(updated);
                          }}
                          className={`text-xs px-2 py-1 rounded-lg font-medium border transition-colors ${
                            (day.llChoice ?? 'none') === opt
                              ? opt === 'none'
                                ? 'bg-gray-200 text-gray-700 border-gray-300'
                                : 'bg-blue-700 text-white border-blue-700'
                              : 'bg-white text-gray-500 border-gray-200 hover:border-blue-400'
                          }`}
                        >
                          {opt === 'none' ? 'None' : opt === 'multi' ? 'LL Multi' : opt === 'single' ? 'LL Single' : 'Both'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
          {llEstimate > 0 && (
            <div className="mt-3 flex items-center justify-between rounded-lg bg-purple-50 border border-purple-100 px-4 py-3">
              <div>
                <span className="text-sm font-medium text-purple-800">Estimated Lightning Lane Total</span>
                <p className="text-xs text-purple-500 mt-0.5">Worst-case, priced per park (MK/HS up to ~$39 Multi · EPCOT/AK ~$30)</p>
              </div>
              <span className="text-lg font-bold text-purple-900">
                ${llEstimate.toLocaleString('en-US', { maximumFractionDigits: 0 })}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Budget questions */}
      <div className="bg-white rounded-xl shadow-sm p-4 space-y-4">
        <div>
          <h2 className="font-bold text-gray-700">Budget Questions</h2>
          <p className="text-xs text-gray-400 mt-0.5">Answer these and we'll fill each budget category for you. Your overall budget is the sum below.</p>
        </div>

        {/* Tickets */}
        <div className="border-b border-gray-100 pb-3">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-sm font-medium text-gray-700">🎫 Estimate park ticket cost?</span>
            <input type="checkbox" checked={wantsTicketEstimate} onChange={(e) => setWantsTicketEstimate(e.target.checked)} className="rounded w-4 h-4 accent-blue-700" />
          </label>
          {wantsTicketEstimate && (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Days of tickets</label>
                  <input
                    type="number" min="1" max="10" value={ticketDays}
                    onChange={(e) => setTicketDays(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <p className="text-xs text-gray-400 mt-0.5">Max 10</p>
                </div>
                <div className="space-y-2 pt-1">
                  <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                    <input type="checkbox" checked={ticketParkHopper} onChange={(e) => setTicketParkHopper(e.target.checked)} className="rounded accent-blue-700" />
                    Park Hopper (+$65/person)
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                    <input type="checkbox" checked={ticketMWR} onChange={(e) => setTicketMWR(e.target.checked)} className="rounded accent-green-600" />
                    🪖 MWR Discount (–33%)
                  </label>
                </div>
              </div>
              {(adults + kids) > 0 && (
                <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-600 space-y-1">
                  <div className="flex justify-between">
                    <span>{adults} adult(s) × ${(tPrices.adult + (ticketParkHopper ? PARK_HOPPER_ADD_PER_PERSON : 0)).toLocaleString()}</span>
                    <span>${(adults * (tPrices.adult + (ticketParkHopper ? PARK_HOPPER_ADD_PER_PERSON : 0))).toLocaleString()}</span>
                  </div>
                  {kids > 0 && (
                    <div className="flex justify-between">
                      <span>{kids} kid(s) × ${(tPrices.kid + (ticketParkHopper ? PARK_HOPPER_ADD_PER_PERSON : 0)).toLocaleString()}</span>
                      <span>${(kids * (tPrices.kid + (ticketParkHopper ? PARK_HOPPER_ADD_PER_PERSON : 0))).toLocaleString()}</span>
                    </div>
                  )}
                  {ticketMWR && (
                    <div className="flex justify-between text-green-700">
                      <span>MWR discount (–33%)</span>
                      <span>–${Math.round(ticketSubtotalBeforeDiscount * MWR_DISCOUNT).toLocaleString()}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold text-gray-800 pt-1 border-t border-gray-200">
                    <span>Estimated Total</span>
                    <span>${ticketEstimate.toLocaleString()}</span>
                  </div>
                </div>
              )}
              <p className="text-xs text-gray-400">Base prices are approximate date-flexible tickets. Check Disney's site or MWR/ITT for exact pricing.</p>
            </div>
          )}
        </div>

        {/* Groceries */}
        <div className="border-b border-gray-100 pb-3">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-sm font-medium text-gray-700">🛒 Buying groceries / delivery?</span>
            <input type="checkbox" checked={wantsGroceries} onChange={(e) => setWantsGroceries(e.target.checked)} className="rounded w-4 h-4 accent-blue-700" />
          </label>
          {wantsGroceries && (
            <p className="text-xs text-gray-500 mt-1">${GROCERY_PER_PERSON_DAY}/person/day × {tripDays} day{tripDays === 1 ? '' : 's'} × {Math.max(1, partyMembers.length)} = <strong>${groceryEstimate.toLocaleString('en-US')}</strong></p>
          )}
        </div>

        {/* Memory Maker */}
        <div className="border-b border-gray-100 pb-3">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-sm font-medium text-gray-700">📸 Memory Maker (PhotoPass)?</span>
            <input type="checkbox" checked={wantsMemoryMaker} onChange={(e) => setWantsMemoryMaker(e.target.checked)} className="rounded w-4 h-4 accent-blue-700" />
          </label>
          {wantsMemoryMaker && (
            <div className="mt-2 space-y-1">
              <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                <input type="checkbox" checked={anyPassholder} onChange={(e) => setAnyPassholder(e.target.checked)} className="rounded accent-blue-700" />
                Anyone in the group an annual passholder?
              </label>
              <p className="text-xs text-gray-500">{anyPassholder ? 'Passholder rate' : 'Standard rate'}: <strong>${memoryMakerEstimate}</strong> (one purchase, whole party)</p>
            </div>
          )}
        </div>

        {/* Special events */}
        <div className="border-b border-gray-100 pb-3">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-sm font-medium text-gray-700">🎉 Special events / tours / parties?</span>
            <input
              type="checkbox"
              checked={wantsSpecialEvents}
              onChange={(e) => setWantsSpecialEvents(e.target.checked)}
              className="rounded w-4 h-4 accent-blue-700"
            />
          </label>
          {wantsSpecialEvents && (
            <div className="mt-3 space-y-2">
              {SPECIAL_EVENTS_LIST.map((event) => {
                const sel = selectedSpecialEvents.find((s) => s.id === event.id);
                const isSelected = !!sel;
                const defaultTickets = Math.max(1, partyMembers.filter((m) => m.role !== 'toddler').length);
                return (
                  <div
                    key={event.id}
                    className={`border rounded-lg p-2.5 transition-colors ${isSelected ? 'border-blue-300 bg-blue-50' : 'border-gray-200 bg-white'}`}
                  >
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedSpecialEvents([...selectedSpecialEvents, { id: event.id, tickets: defaultTickets }]);
                          } else {
                            setSelectedSpecialEvents(selectedSpecialEvents.filter((s) => s.id !== event.id));
                          }
                        }}
                        className="rounded accent-blue-700 mt-0.5 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-gray-700">{event.emoji} {event.name}</span>
                          <span className="text-xs text-gray-400 shrink-0">{event.season}</span>
                        </div>
                        {!isSelected && (
                          <p className="text-xs text-gray-400 mt-0.5">~${event.price.toLocaleString('en-US')}/ticket · {event.note}</p>
                        )}
                      </div>
                    </label>
                    {isSelected && (
                      <div className="mt-2 pl-6 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs text-gray-500 shrink-0">Tickets:</span>
                          <input
                            type="number"
                            min="1"
                            value={sel.tickets}
                            onChange={(e) => {
                              const n = Math.max(1, parseInt(e.target.value) || 1);
                              setSelectedSpecialEvents(
                                selectedSpecialEvents.map((s) =>
                                  s.id === event.id ? { ...s, tickets: n } : s
                                )
                              );
                            }}
                            className="w-16 border border-gray-300 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                          <span className="text-xs text-gray-500">
                            × ~${event.price.toLocaleString('en-US')} ={' '}
                            <strong className="text-gray-800">${(sel.tickets * event.price).toLocaleString('en-US')}</strong>
                          </span>
                        </div>
                        <p className="text-xs text-gray-400">{event.note}</p>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Other / not listed */}
              <div className="flex items-center gap-2 pt-1">
                <span className="text-sm text-gray-500 shrink-0">Other / not listed $</span>
                <input
                  type="number"
                  min="0"
                  value={otherEventsBudget}
                  onChange={(e) => setOtherEventsBudget(e.target.value)}
                  placeholder="0"
                  className="w-28 border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {specialEventsEstimate > 0 && (
                <div className="flex items-center justify-between rounded-lg bg-amber-50 border border-amber-100 px-3 py-2 mt-1">
                  <span className="text-sm font-medium text-amber-800">Special Events Total</span>
                  <span className="text-base font-bold text-amber-900">${specialEventsEstimate.toLocaleString('en-US')}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Golfing */}
        <div className="border-b border-gray-100 pb-3">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-sm font-medium text-gray-700">⛳ Golfing?</span>
            <input type="checkbox" checked={wantsGolf} onChange={(e) => { setWantsGolf(e.target.checked); if (e.target.checked && golfRounds.length === 0) setGolfRounds(['standard']); }} className="rounded w-4 h-4 accent-blue-700" />
          </label>
          {wantsGolf && (
            <div className="mt-2 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500"># Golfers</span>
                <input
                  type="number" min="1" value={golfers}
                  onChange={(e) => setGolfers(e.target.value)}
                  className="w-20 border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="space-y-1.5">
                {golfRounds.map((tier, ri) => (
                  <div key={ri} className="flex items-center gap-2">
                    <span className="text-xs text-gray-500 w-16">Round {ri + 1}</span>
                    <select
                      value={tier}
                      onChange={(e) => {
                        const next = [...golfRounds]; next[ri] = e.target.value as GolfTier; setGolfRounds(next);
                      }}
                      className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {(Object.keys(GOLF_TIERS) as GolfTier[]).map((t) => (
                        <option key={t} value={t}>{GOLF_TIERS[t].label}</option>
                      ))}
                    </select>
                    <button type="button" onClick={() => setGolfRounds(golfRounds.filter((_, i) => i !== ri))} className="text-gray-300 hover:text-red-400">
                      <X size={14} />
                    </button>
                  </div>
                ))}
                <button type="button" onClick={() => setGolfRounds([...golfRounds, 'standard'])} className="flex items-center gap-1 text-xs text-blue-700 font-medium hover:text-blue-800">
                  <Plus size={12} /> Add round
                </button>
              </div>
              <p className="text-xs text-gray-500">{Math.max(1, parseInt(golfers) || 0)} golfer(s) × {golfRounds.length} round(s) = <strong>${golfEstimate.toLocaleString('en-US')}</strong></p>
            </div>
          )}
        </div>

        {/* Snacks + souvenirs */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">🍦 Snack budget $</label>
            <input
              type="number" min="0" value={snackBudget}
              onChange={(e) => setSnackBudget(e.target.value)}
              placeholder="0"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">🛍️ Souvenir budget $</label>
            <input
              type="number" min="0" value={souvenirBudget}
              onChange={(e) => setSouvenirBudget(e.target.value)}
              placeholder="0"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Gift cards */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">🎁 Disney gift card balance $</label>
          <input
            type="number" min="0" step="0.01" inputMode="decimal" value={giftCardBalance}
            aria-label="Disney gift card balance"
            onChange={(e) => setGiftCardBalance(e.target.value)}
            placeholder="0"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <p className="text-xs text-gray-500 mt-1">Total on all your gift cards. When you mark something paid with “Gift card” on the Budget page, it's taken off this balance.</p>
        </div>
      </div>

      {/* Overall budget preview */}
      <div className="bg-gradient-to-br from-blue-700 to-blue-900 rounded-xl p-5 text-white shadow-sm flex items-center justify-between">
        <div>
          <p className="text-blue-200 text-sm">Estimated trip budget</p>
          <p className="text-xs text-blue-300 mt-0.5">Sum of all budget categories</p>
        </div>
        <span className="text-3xl font-bold">${overallBudgetPreview.toLocaleString('en-US')}</span>
      </div>

      {/* How the estimate adds up */}
      <div className="bg-white rounded-xl shadow-sm p-4 -mt-3">
        <h2 className="font-bold text-gray-700 text-sm mb-2">How it adds up</h2>
        {breakdownShown.length === 0 ? (
          <p className="text-sm text-gray-400">Nothing estimated yet. Fill in the sections above.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {breakdownShown.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <div className="text-sm text-gray-800">{r.icon && <span className="mr-1">{r.icon}</span>}{r.name}</div>
                  <div className={`text-xs ${r.fromSetup ? 'text-gray-500' : 'text-blue-600'}`}>{r.note}</div>
                </div>
                <span className="text-sm font-semibold text-gray-800 shrink-0">${r.amount.toLocaleString('en-US')}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t border-gray-200 mt-1 pt-2 flex justify-between font-bold text-gray-800">
          <span>Total</span>
          <span>${overallBudgetPreview.toLocaleString('en-US')}</span>
        </div>
        {breakdownZero > 0 && (
          <p className="text-xs text-gray-400 mt-1">{plural(breakdownZero, 'other category')} at $0 not shown.</p>
        )}
      </div>

      <button
        onClick={handleSave}
        disabled={!name || !startDate || !endDate}
        className={`w-full flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-white transition-colors ${
          saved ? 'bg-green-600' : 'bg-blue-700 hover:bg-blue-800'
        } disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <Save size={18} />
        {saved ? 'Saved!' : 'Save Trip'}
      </button>
    </div>
  );
}
