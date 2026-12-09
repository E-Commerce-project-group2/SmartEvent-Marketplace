import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableCurrencies, convertFromJod, formatMoney, isStale, parseExchangeRates, parseOpenErApi } from './currency';
import { DICTIONARY, directionOf, isLang, loadDictionaries, translate } from './i18n';

const table = { base: 'JOD', asOf: '2026-12-01', source: 'Test table (not real rates)', rates: { USD: 1.4, EUR: 1.2, JOD: 5, bad: 3, XXX: -1 } };

test('lazy dictionaries: page texts load for any language, Arabic messages only when Arabic is requested', async () => {
  const { translateText } = await import('./i18n');
  assert.equal(translate('en', 'ui.risk-title'), 'ui.risk-title', 'nothing is loaded before the initializer runs');
  await loadDictionaries('en');
  assert.equal(translate('en', 'ui.risk-title'), 'Risks and contingency');
  assert.equal(translate('ar', 'ui.risk-title'), 'المخاطر والبدائل');
  assert.equal(translateText('ar', 'Hire delivery'), 'Hire delivery', 'message dictionary not loaded in English mode');
  await loadDictionaries('ar');
  assert.equal(translateText('ar', 'Hire delivery'), 'طلب توصيل');
  await loadDictionaries('ar'); // a second call is harmless
});

test('Arabic is right-to-left, English left-to-right, unknown languages are refused', () => {
  assert.equal(directionOf('ar'), 'rtl');
  assert.equal(directionOf('en'), 'ltr');
  assert.equal(isLang('fr'), false);
});

test('translation: Arabic text exists for every key, an unknown key shows itself', () => {
  for (const [key, entry] of Object.entries(DICTIONARY)) {
    assert.ok(entry.en.trim() && entry.ar.trim(), key);
    assert.equal(translate('ar', key), entry.ar);
  }
  assert.equal(translate('ar', 'no.such.key'), 'no.such.key');
});

test('rates: only a complete table with a source and a date is accepted; invalid rows are dropped', () => {
  assert.equal(parseExchangeRates(null), null);
  assert.equal(parseExchangeRates({ ...table, source: '' }), null);
  assert.equal(parseExchangeRates({ ...table, base: 'USD' }), null);
  assert.equal(parseExchangeRates({ ...table, rates: {} }), null);
  const ok = parseExchangeRates(table)!;
  assert.deepEqual(Object.keys(ok.rates).sort(), ['EUR', 'USD'], 'JOD itself, lowercase codes and negative rates are dropped');
});

test('without a table only JOD is offered and nothing is converted', () => {
  assert.deepEqual(availableCurrencies(null), ['JOD']);
  assert.equal(convertFromJod(10, 'USD', null), null);
  const v = formatMoney(10, 'USD', null, 'en-JO');
  assert.equal(v.converted, false);
  assert.match(v.text, /10\.000/);
});

test('conversion is deterministic and the JOD amount is always kept', () => {
  const rates = parseExchangeRates(table);
  assert.deepEqual(availableCurrencies(rates), ['JOD', 'EUR', 'USD']);
  assert.equal(convertFromJod(10, 'USD', rates), 14);
  assert.equal(convertFromJod(10, 'JOD', rates), 10);
  assert.equal(convertFromJod(10, 'GBP', rates), null, 'a currency with no rate is not guessed');
  assert.equal(convertFromJod(NaN, 'USD', rates), null);
  const v = formatMoney(10, 'USD', rates, 'en-JO');
  assert.equal(v.converted, true);
  assert.match(v.text, /≈/);
  assert.match(v.text, /10\.000/, 'the contractual JOD amount is never replaced by the conversion');
  assert.match(v.original, /10\.000/);
});

test('currency: stale or future-dated rate tables are not used', async () => {
  const { isStale } = await import('./currency');
  const table = { base: 'JOD' as const, asOf: '2026-12-09T08:00:00Z', source: 'approved', rates: { USD: 1.41 } };
  const now = Date.parse('2026-12-09T12:00:00Z');
  assert.equal(isStale(table, now), false);
  assert.equal(isStale(table, now + 49 * 3_600_000), true);
  assert.equal(isStale(table, now, 2), true, 'configurable age');
  assert.equal(isStale({ ...table, asOf: '2026-12-10T12:00:00Z' }, now), true, 'future-dated');
  assert.equal(isStale({ ...table, asOf: 'yesterday' }, now), true, 'unreadable timestamp');
});

test('translateText: known English messages, status codes and "message: detail"; unknown text is never changed', async () => {
  const { translateText } = await import('./i18n');
  await loadDictionaries('ar');
  assert.equal(translateText('en', 'Enter a valid email address.'), 'Enter a valid email address.');
  assert.equal(translateText('ar', 'Enter a valid email address.'), 'أدخل بريدًا إلكترونيًا صحيحًا.');
  assert.equal(translateText('ar', 'pending'), 'قيد الانتظار', 'stored status code');
  assert.match(translateText('ar', 'Could not restore the session: timeout'), /^تعذّرت استعادة الجلسة: timeout$/, 'the detail is kept');
  assert.equal(translateText('ar', 'Chairs from my own shop'), 'Chairs from my own shop', 'user content passes through');
  assert.equal(translateText('ar', null), '');
});

test('every dictionary entry has English and Arabic text', async () => {
  const { DICTIONARY } = await import('./i18n');
  const { PAGE_DICTIONARY } = await import('./page-dictionary');
  const { MESSAGE_DICTIONARY } = await import('./message-dictionary');
  for (const dict of [DICTIONARY, PAGE_DICTIONARY, MESSAGE_DICTIONARY]) for (const [k, v] of Object.entries(dict)) {
    assert.ok(v.en.trim(), `${k} en`);
    assert.ok(v.ar.length, `${k} ar`);
  }
});

test('C46: open.er-api.com responses are read with the provider publish time and only the display currencies', () => {
  const ok = { result: 'success', base_code: 'JOD', time_last_update_unix: 1796774552, rates: { JOD: 1, USD: 1.41, EUR: 1.2, XYZ: 9, AFN: 93.9 } };
  const t = parseOpenErApi(ok);
  assert.ok(t);
  assert.deepEqual(t!.rates, { USD: 1.41, EUR: 1.2 });
  assert.equal(t!.asOf, new Date(1796774552 * 1000).toISOString());
  assert.match(t!.source, /open\.er-api\.com/);
  assert.equal(parseOpenErApi({ ...ok, result: 'error' }), null, 'a failed response gives no rates');
  assert.equal(parseOpenErApi({ ...ok, base_code: 'USD' }), null, 'only a JOD base is accepted');
  assert.equal(parseOpenErApi({ ...ok, time_last_update_unix: undefined }), null, 'no publish time, no table');
  assert.equal(isStale(t!, 1796774552 * 1000 + 49 * 3_600_000), true, 'older than 48 hours is not used');
});
