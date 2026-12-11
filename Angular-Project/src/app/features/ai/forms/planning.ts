// 05 budget, 13 schedule, 16 feasibility, 17 layout, 20 risk, 21 sustainability.
import { BUDGET_CATEGORIES, EVENT_TYPES, PRODUCT_CATEGORIES } from '../../../core/ai/models/domain.models';
import type { ScheduleItem } from '../../../core/ai/models/domain.models';
import { PLACES } from '../../../core/ai/services/ai.service';
import { addDays, allocate, availableUnits, defaultShares, isDay, money, planLayout, rentalPrice, scheduleProblems, today } from '../../../core/ai/utils/maths';
import type { SeatingStyle } from '../../../core/ai/utils/maths';
import { guidelineQuantities } from '../../../core/ai/utils/guidelines';
import { arr, num, obj, oneOf, str } from '../../../core/ai/validators/schema';
import { cards, list, table, text } from './kit';
import type { Block, FeatureForm } from './kit';

const type = { key: 'type', label: 'Event type', type: 'select', options: EVENT_TYPES, value: 'wedding' } as const;
const guests = { key: 'guests', label: 'Guests', type: 'number', required: true } as const;
const advice = obj({ tips: arr(str(), 8) });

const budget: FeatureForm = {
  button: 'Plan my budget',
  fields: [
    { key: 'budget', label: 'Total budget (JOD)', type: 'number', required: true },
    type,
    { key: 'guests', label: 'Guests', type: 'number' },
    { key: 'needs', label: 'What do you need? (venue, food, decor, photography...)', type: 'textarea' },
    { key: 'notes', label: 'What matters most to you?', type: 'textarea' },
    ...BUDGET_CATEGORIES.map((c) => ({ key: `spent_${c}`, label: `Already committed: ${c} (JOD)`, type: 'number' as const })),
  ],
  async run(v, { ai, signal }) {
    const total = v.num('budget');
    const plan = await ai.structured<{ weights: Record<string, number>; tips: string[] }>({
      system: 'Suggest percentage weights per budget category and short money-saving tips (rental instead of purchase, simpler options). Do not quote prices.',
      user: `Event: ${v.text('type')}${v.num('guests') ? ` for ${v.num('guests')} guests` : ''}. Budget ${total} JOD. Needs: ${ai.security.clean(v.text('needs')) || 'not given'}. Priorities: ${ai.security.clean(v.text('notes')) || 'none given'}. Typical weights: ${BUDGET_CATEGORIES.map((c, i) => `${c} ${defaultShares(v.text('type'))[i]}`).join(', ')}.`,
      schema: obj({ weights: obj(Object.fromEntries(BUDGET_CATEGORIES.map((c) => [c, num(0, 100)]))), tips: arr(str(), 6) }),
      signal,
    });
    const lines = allocate(total, BUDGET_CATEGORIES.map((c) => plan.weights[c] ?? 0));
    const rows = lines.map((l) => ({ ...l, spent: v.num(`spent_${l.category}`), left: money(l.planned - v.num(`spent_${l.category}`)) }));
    const spent = money(rows.reduce((a, r) => a + r.spent, 0));
    const warnings = rows.filter((r) => r.left < 0).map((r) => `${r.category} is over plan by ${-r.left} JOD.`);
    if (spent > total) warnings.unshift(`Total budget exceeded by ${money(spent - total)} JOD.`);
    // Real lower-cost options: for each equipment need, the cheapest listing to rent against the cheapest to buy.
    const cheaper: Block[] = [];
    if (v.num('guests') > 0) {
      const products = await ai.catalog.products();
      const rows = guidelineQuantities(v.num('guests'), v.text('type')).map((need) => {
        const same = products.filter((p) => p.category === need.category);
        const rent = same.filter((p) => p.offerType !== 'sale' && p.rentPricePerDay > 0).sort((a, b) => a.rentPricePerDay - b.rentPricePerDay)[0];
        const buy = same.filter((p) => p.offerType !== 'rent' && p.salePrice > 0).sort((a, b) => a.salePrice - b.salePrice)[0];
        const rentTotal = rent ? money(rent.rentPricePerDay * need.quantity) : null;
        const buyTotal = buy ? money(buy.salePrice * need.quantity) : null;
        const pick = rentTotal !== null && (buyTotal === null || rentTotal <= buyTotal) ? 'rent' : buyTotal !== null ? 'buy' : '-';
        return { need, rent, buy, rentTotal, buyTotal, pick };
      });
      const equipment = rows.reduce((a, r) => a + (r.pick === 'rent' ? r.rentTotal! : r.pick === 'buy' ? r.buyTotal! : 0), 0);
      const planned = lines.find((l) => l.category === 'equipment')?.planned ?? 0;
      cheaper.push(table('Lower-cost equipment options (real listings, one rental day)', ['Category', 'Qty', 'Cheapest rent', 'Rent JOD', 'Cheapest buy', 'Buy JOD', 'Cheaper'],
        rows.map((r) => [r.need.category, r.need.quantity, r.rent?.name ?? 'none listed', r.rentTotal ?? '-', r.buy?.name ?? 'none listed', r.buyTotal ?? '-', r.pick])));
      if (money(equipment) > planned) warnings.push(`The cheapest equipment found (${money(equipment)} JOD) is above the equipment plan of ${planned} JOD.`);
      cheaper.push(cards('Cheapest listings', rows.flatMap((r) => (r.pick === 'rent' && r.rent ? [r.rent] : r.pick === 'buy' && r.buy ? [r.buy] : []))));
    }
    return [
      table('Allocation (calculated by the platform)', ['Category', 'Planned JOD', 'Committed JOD', 'Remaining JOD'], [...rows.map((r) => [r.category, r.planned, r.spent, r.left]), ['Total', total, spent, money(total - spent)]]),
      ...(warnings.length ? [list('Overspend warnings', warnings, 'warn')] : []),
      ...cheaper,
      list('AI suggestions', plan.tips),
    ];
  },
};

const schedule: FeatureForm = {
  button: 'Generate schedule',
  fields: [
    type,
    { key: 'start', label: 'Event starts', type: 'time', required: true, value: '17:00' },
    { key: 'end', label: 'Event ends', type: 'time', required: true, value: '23:00' },
    { key: 'sessions', label: 'Number of sessions', type: 'number' },
    { key: 'breaks', label: 'Number of breaks', type: 'number' },
    { key: 'activities', label: 'Sessions and activities', type: 'textarea', required: true },
    { key: 'speakers', label: 'Speakers or performers', type: 'textarea' },
    { key: 'event', label: 'Save into my event (optional)', type: 'event' },
  ],
  async run(v, { ai, signal }) {
    const start = v.text('start');
    const end = v.text('end');
    if (end <= start) throw new Error('The event must end after it starts.');
    const { items } = await ai.structured<{ items: ScheduleItem[] }>({
      system: 'Build an event programme with 24-hour HH:mm times. Put setup before the start, teardown after the end, everything else inside, add breaks, and never use a room or speaker twice at once.',
      user: `Event: ${v.text('type')} from ${start} to ${end}.${v.num('sessions') ? ` Exactly ${v.num('sessions')} sessions.` : ''}${v.num('breaks') ? ` Exactly ${v.num('breaks')} breaks.` : ''}\nActivities: ${ai.security.clean(v.text('activities'))}\nSpeakers: ${ai.security.clean(v.text('speakers')) || 'none'}`,
      schema: obj({ items: arr(obj({ title: str(), kind: oneOf(['setup', 'session', 'activity', 'break', 'teardown']), start: str(), end: str(), room: str(), speaker: str() }, ['title', 'kind', 'start', 'end']), 30) }),
      signal,
    });
    const sorted = [...items].sort((a, b) => a.start.localeCompare(b.start));
    const problems = scheduleProblems(sorted, start, end);
    const count = (kind: string) => sorted.filter((i) => i.kind === kind).length;
    if (v.num('sessions') && count('session') !== v.num('sessions')) problems.push(`You asked for ${v.num('sessions')} sessions; the proposal has ${count('session')}. Edit the lines below.`);
    if (v.num('breaks') && count('break') !== v.num('breaks')) problems.push(`You asked for ${v.num('breaks')} breaks; the proposal has ${count('break')}. Edit the lines below.`);
    return [
      problems.length ? list('Conflicts to fix', problems, 'warn') : list('Check', ['No time conflicts found.'], 'ok'),
      table('Programme', ['Start', 'End', 'Item', 'Type', 'Room', 'Speaker'], sorted.map((i) => [i.start, i.end, i.title, i.kind, i.room ?? '', i.speaker ?? ''])),
      {
        kind: 'schedule',
        title: 'Edit, then save into your event',
        eventId: v.text('event'),
        // setup and teardown are stored as "other" in the event, which keeps session, break and other
        items: sorted.map((i) => ({ start: i.start, end: i.end, title: i.room ? `${i.title} (${i.room})` : i.title, speaker: i.speaker ?? '', kind: i.kind === 'session' || i.kind === 'break' ? i.kind : 'other' })),
      },
      { kind: 'draft', title: 'Editable copy', text: sorted.map((i) => `${i.start}-${i.end}  ${i.title}${i.room ? ` (${i.room})` : ''}${i.speaker ? ` - ${i.speaker}` : ''}`).join('\n') },
    ];
  },
};

const feasibility: FeatureForm = {
  button: 'Check feasibility',
  note: 'Verified checks use your figures and the live catalog. Advice is the model’s opinion.',
  fields: [
    type,
    { key: 'date', label: 'Date', type: 'date', required: true },
    guests,
    { key: 'budget', label: 'Budget (JOD)', type: 'number', required: true },
    { key: 'capacity', label: 'Venue capacity (if known)', type: 'number' },
    { key: 'venue', label: 'Venue cost (JOD)', type: 'number' },
    { key: 'catering', label: 'Catering cost (JOD)', type: 'number' },
    { key: 'other', label: 'Other services cost (JOD)', type: 'number' },
  ],
  async run(v, { ai, signal }) {
    const date = v.text('date');
    if (!isDay(date)) throw new Error('Choose a valid date.');
    const [products, reservations] = await Promise.all([ai.catalog.products(), ai.catalog.reservations()]);
    const ok: string[] = [];
    const gaps: string[] = [];
    (date >= today() ? ok : gaps).push(date >= today() ? `The date ${date} is in the future.` : `The date ${date} has passed.`);
    const capacity = v.num('capacity');
    if (!capacity) gaps.push('Venue capacity is unknown. Confirm it with the venue.');
    else (capacity >= v.num('guests') ? ok : gaps).push(`Venue capacity ${capacity} for ${v.num('guests')} guests.`);

    let equipment = 0;
    const rows = guidelineQuantities(v.num('guests'), v.text('type')).map((need) => {
      const options = products
        .filter((p) => p.category === need.category && p.offerType !== 'sale' && p.rentPricePerDay > 0)
        .map((p) => ({ p, free: availableUnits(p, reservations, date, addDays(date, 1)) })) // one rental night, the shared rule
        .sort((a, b) => a.p.rentPricePerDay - b.p.rentPricePerDay);
      const pick = options.find((o) => o.free >= need.quantity);
      const cost = pick ? (() => { const r = rentalPrice(pick.p, need.quantity, date, addDays(date, 1)); return money(r.total - r.deposit); })() : 0; // checkout price, refundable deposit excluded
      equipment = money(equipment + cost);
      if (!pick) gaps.push(`${need.category}: ${need.quantity} needed, no single listing has them free that day.`);
      return [need.category, need.quantity, pick ? pick.p.name : 'not found', pick ? cost : '-'];
    });
    const known = money(v.num('venue') + v.num('catering') + v.num('other') + equipment);
    (known <= v.num('budget') ? ok : gaps).push(`Known costs ${known} JOD against a budget of ${v.num('budget')} JOD.`);

    const { tips } = await ai.structured<{ tips: string[] }>({
      system: 'Give short practical advice and cheaper alternatives for the listed gaps. Do not invent prices or suppliers.',
      user: `Event ${v.text('type')}, ${v.num('guests')} guests. Gaps: ${gaps.join(' | ') || 'none'}.`,
      schema: advice,
      signal,
    });
    return [
      ...(gaps.length ? [list('Gaps (verified)', gaps, 'warn')] : []),
      list('Satisfied (verified)', ok, 'ok'),
      table('Equipment estimate for one day', ['Category', 'Suggested quantity', 'Cheapest available listing', 'JOD'], rows),
      list('AI advice (not verified)', tips),
    ];
  },
};

const layout: FeatureForm = {
  button: 'Draw layout',
  note: 'Geometry is calculated by the platform from the size you enter. Measure the room; photos cannot give dimensions.',
  fields: [
    { key: 'width', label: 'Room width (m)', type: 'number', required: true },
    { key: 'length', label: 'Room length (m)', type: 'number', required: true },
    guests,
    { key: 'style', label: 'Seating', type: 'select', options: ['banquet', 'theatre', 'classroom'], value: 'banquet' },
    { key: 'stage', label: 'Stage', type: 'checkbox', value: true },
    { key: 'screen', label: 'Screen', type: 'checkbox' },
    { key: 'lighting', label: 'Lighting', type: 'checkbox', value: true },
    { key: 'sound', label: 'Sound system', type: 'checkbox', value: true },
  ],
  async run(v, { ai, signal }) {
    const input = { widthM: v.num('width'), lengthM: v.num('length'), guests: v.num('guests'), stage: v.bool('stage'), screen: v.bool('screen'), lighting: v.bool('lighting'), sound: v.bool('sound') };
    const result = planLayout({ ...input, style: v.text('style') as SeatingStyle });
    const compare = (['banquet', 'theatre', 'classroom'] as const).map((style) => {
      const r = planLayout({ ...input, style });
      return [style, r.seats, r.tables, r.seats >= input.guests ? 'yes' : 'no'];
    });
    const blocks: Block[] = [
      { kind: 'layout', title: `${v.text('style')}: ${result.seats} seats`, width: input.widthM, length: input.lengthM, shapes: result.shapes },
      list('Notes', result.warnings, 'warn'),
      table('Seating styles compared', ['Style', 'Seats placed', 'Tables', 'Fits everyone'], compare),
    ];
    // The equipment the plan places, from real listings, so the layout can be ordered.
    const wanted = new Set<string>([v.text('style') === 'theatre' ? 'Chairs' : 'Tables', 'Chairs', ...(input.stage ? ['Stages'] : []), ...(input.screen ? ['Screens'] : []), ...(input.lighting ? ['Lighting'] : []), ...(input.sound ? ['Sound'] : [])]);
    const products = await ai.catalog.products();
    const per = [...wanted].map((c) => products.filter((p) => p.category === c && p.offerType !== 'sale' && p.rentPricePerDay > 0).sort((a, b) => a.rentPricePerDay - b.rentPricePerDay)[0]).filter((p) => !!p);
    if (products.length) blocks.push(cards('Equipment for this layout', per));
    try {
      const { tips } = await ai.structured<{ tips: string[] }>({
        system: 'Give short layout advice about entrance, service area, sightlines, lighting and sound placement, comfort, accessibility and safety. Do not state dimensions or capacities.',
        user: `Room ${input.widthM} x ${input.lengthM} m, ${input.guests} guests, ${v.text('style')} seating${input.lighting ? ', lighting' : ''}${input.sound ? ', sound system' : ''}.`,
        schema: advice,
        signal,
      });
      blocks.push(list('AI advice', tips));
    } catch (e) {
      if (signal.aborted) throw e;
      blocks.push(text('AI advice', e instanceof Error ? e.message : 'Unavailable.'));
    }
    return blocks;
  },
};

const risk: FeatureForm = {
  button: 'Assess risks',
  fields: [
    type,
    { key: 'date', label: 'Date (taken from the event when you choose one)', type: 'date' },
    { key: 'city', label: 'Governorate', type: 'select', options: Object.keys(PLACES), value: 'Amman' },
    { key: 'guests', label: 'Guests', type: 'number' },
    { key: 'outdoor', label: 'Outdoor event', type: 'checkbox' },
    { key: 'concerns', label: 'Anything already worrying you?', type: 'textarea' },
    { key: 'event', label: 'Check one of my events (optional)', type: 'event' },
  ],
  async run(v, { ai, signal }) {
    const facts = v.text('event') ? await ai.eventFacts(v.text('event')) : null;
    const date = facts?.date || v.text('date');
    const guestCount = facts?.attendees || v.num('guests');
    if (!isDay(date) || date < today()) throw new Error('Choose today or a later date.');
    const weather = await ai.weather(v.text('city'), date);
    const forecast = weather
      ? `Rain chance ${weather.rainChance}%, ${weather.minTemp}–${weather.maxTemp} °C, wind up to ${weather.windKmh} km/h.`
      : 'No forecast available for this date (forecasts cover about 16 days).';
    const known: string[] = [];
    if (facts) {
      if (facts.open.length) known.push(`No supplier yet for: ${facts.open.join(', ')}.`);
      if (!facts.scheduleItems) known.push('The event has no schedule yet, so clashes cannot be checked.');
      const daysLeft = Math.round((Date.parse(date) - Date.parse(today())) / 86_400_000);
      if (facts.open.length && daysLeft <= 14) known.push(`Only ${daysLeft} day(s) left and ${facts.open.length} requirement(s) still open.`);
    }
    const { risks } = await ai.structured<{ risks: { risk: string; likelihood: string; backup: string }[] }>({
      system: 'List possible risks for this event (cancellation, equipment failure, delays, weather, clashes) with a backup plan for each. They are possibilities, not facts.',
      user: `Event ${facts?.type || v.text('type')}, ${guestCount || 'unknown number of'} guests, ${v.bool('outdoor') ? 'outdoor' : 'indoor'}, ${v.text('city')}, ${date}. Forecast: ${forecast} Concerns: ${ai.security.clean(v.text('concerns')) || 'none'}${facts ? `\nBooked: ${facts.linked.join(', ') || 'nothing yet'}. Still open: ${facts.open.join(', ') || 'nothing'}.` : ''}`,
      schema: obj({ risks: arr(obj({ risk: str(), likelihood: oneOf(['low', 'medium', 'high']), backup: str() }), 8) }),
      signal,
    });
    return [
      ...(known.length ? [list(`Found in "${facts!.name}" (verified)`, known, 'warn')] : facts ? [list(`Found in "${facts.name}" (verified)`, ['Every requirement has a supplier.'], 'ok')] : []),
      text('Weather (open-meteo.com)', forecast), table('Possible risks and backups', ['Risk', 'Likelihood (AI estimate)', 'Backup'], risks.map((r) => [r.risk, r.likelihood, r.backup]))];
  },
};

const sustainability: FeatureForm = {
  button: 'Get advice',
  note: 'No environmental figures or certifications are claimed. Tags shown are declared by suppliers.',
  fields: [type, guests, { key: 'plan', label: 'What are you planning to use?', type: 'textarea', required: true }],
  async run(v, { ai, signal }) {
    const { tips, categories } = await ai.structured<{ tips: { tip: string; why: string }[]; categories: string[] }>({
      system: 'Suggest ways to reduce waste and energy use: reusable items, rental, efficient equipment. No numbers, percentages or certification names.',
      user: `Event ${v.text('type')}, ${v.num('guests')} guests. Plan: ${ai.security.clean(v.text('plan'))}`,
      schema: obj({ tips: arr(obj({ tip: str(), why: str() }), 8), categories: arr(oneOf(PRODUCT_CATEGORIES), 6) }),
      signal,
    });
    const products = (await ai.catalog.products()).filter((p) => categories.includes(p.category) && (p.offerType !== 'sale' || p.sustainability));
    return [table('Advice', ['Idea', 'Why'], tips.map((t) => [t.tip, t.why])), cards('Rentable or supplier-tagged products', products.slice(0, 8), (p) => p.sustainability && `Supplier says: ${p.sustainability}`)];
  },
};

export const PLANNING_FORMS: Record<string, FeatureForm> = {
  'budget-planner': budget,
  'schedule-generator': schedule,
  'feasibility-analyzer': feasibility,
  'venue-layout-optimizer': layout,
  'risk-planner': risk,
  'sustainability-advisor': sustainability,
};
