/**
 * Support case triage (DFD AD45). Deterministic keyword rules in English and Arabic: a suggested topic and priority so the admin
 * can sort the inbox. It is a hint only: the admin reads the message and decides. Nothing is stored; no AI is involved.
 */
export type TriageTopic = 'payment' | 'order' | 'delivery' | 'account' | 'complaint' | 'other';
export type TriagePriority = 'high' | 'normal';

const TOPICS: [TriageTopic, RegExp][] = [
  ['payment', /refund|payment|charge|paid|invoice|deposit|استرداد|دفع|دفعة|فاتورة|تأمين|مبلغ/i],
  ['delivery', /deliver|shipment|courier|driver|late|return pickup|توصيل|شحن|سائق|تأخر|تأخير/i],
  ['order', /order|rental|booking|cancel|quote|طلب|إيجار|حجز|إلغاء|عرض سعر/i],
  ['account', /account|login|password|sign in|register|verify|حساب|تسجيل|كلمة المرور|دخول|توثيق/i],
  ['complaint', /complain|bad|broken|damaged|rude|scam|fraud|شكوى|سيء|مكسور|تالف|احتيال/i],
];
const URGENT = /urgent|asap|immediately|today|fraud|scam|stolen|unsafe|injur|عاجل|فوراً|فورا|اليوم|احتيال|سرقة|خطر|إصابة/i;

export function triage(subject: string, message: string): { topic: TriageTopic; priority: TriagePriority } {
  const text = `${subject ?? ''} ${message ?? ''}`;
  const topic = TOPICS.find(([, re]) => re.test(text))?.[0] ?? 'other';
  return { topic, priority: URGENT.test(text) ? 'high' : 'normal' };
}
