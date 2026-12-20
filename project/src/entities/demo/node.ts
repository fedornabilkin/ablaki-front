// Workshop and islands simulate a single visit. Settlement reads the world API.
export const variants = {
  settlement: { label: 'Посёлок', icon: 'house' },
  workshop: { label: 'Крафт', name: 'Медная гора', icon: 'hammer', goal: 'Скуйте кирку и удвойте добычу руды',
    idea: 'Вид в разрезе и быстрый сбор навеяны Terraria и Craft the World. Нажмите на лес или жилу, а затем откройте кузницу.' },
  islands: { label: 'Острова', name: 'Янтарная бухта', icon: 'anchor', goal: 'Заработайте 20 Cr на поставках',
    idea: 'Вдохновились играми «Остров» и Anno. Сравните цены в двух портах, выберите объём груза и отправьте судно со своего причала.' },
} as const;
export type Variant = keyof typeof variants;
export type Scenario = Exclude<Variant, 'settlement'>;
export const sites = {
  workshop: [
    { label: 'Лес', x: 18, y: 34, icon: 'tree' },
    { label: 'Жила', x: 32, y: 82, icon: 'gem' },
    { label: 'Кузница', x: 79, y: 61, icon: 'fire' },
  ],
  islands: [
    { label: 'Кедровый', x: 20, y: 42, icon: 'tree' },
    { label: 'Скалы', x: 81, y: 36, icon: 'mountain' },
    { label: 'Причал', x: 48, y: 86, icon: 'anchor' },
  ],
} as const;

export const cargo = [
  { title: 'Древесина', buy: 2, sell: 5, to: 'Кедровый', seconds: 5 },
  { title: 'Камень', buy: 4, sell: 9, to: 'Скалы', seconds: 8 },
] as const;
export type Resource = 0 | 1;
export const walk = 6;
interface Voyage { port: Resource; amount: number; arrival: number }
export function newDemo(variant: Scenario) {
  return {
    variant, selected: 0, here: true, arriving: 0,
    wood: 2, stone: 2, bars: 0, pick: false,
    coins: 24, profit: 0,
    voyage: null as Voyage | null, quantity: 2, delivered: 0,
    log: [variant === 'workshop' ? 'Под соснами разведали жилу медной руды.' : 'Торговцы с двух островов открыли приём грузов.'],
  };
}
export type Demo = ReturnType<typeof newDemo>;
function note(d: Demo, message: string) {
  d.log.unshift(message);
  if (d.log.length > 3) d.log.pop();
}
export const canSmelt = (d: Demo) => d.wood >= 1 && d.stone >= 2;
export const canForge = (d: Demo) => !d.pick && d.wood >= 2 && d.bars >= 2;
export const complete = (d: Demo) => d.variant === 'workshop' ? d.pick : d.profit >= 20;

export function gather(d: Demo, place: Resource) {
  if (d.variant !== 'workshop') return;
  d.selected = place;
  if (place === 0) d.wood += 2;
  else d.stone += d.pick ? 4 : 2;
  note(d, place === 0 ? 'С лесной опушки принесли 2 бревна.' : `Шахтёры добыли руду · +${d.pick ? 4 : 2}.`);
}
export function craft(d: Demo, item: 'bar' | 'pick') {
  if (d.variant !== 'workshop') return;
  d.selected = 2;
  if (item === 'bar' && canSmelt(d)) {
    d.wood--; d.stone -= 2; d.bars++;
    note(d, 'В кузнице отлили медный слиток.');
  } else if (item === 'pick' && canForge(d)) {
    d.wood -= 2; d.bars -= 2; d.pick = true;
    note(d, 'Кирка готова. Теперь каждый удар приносит 4 руды.');
  }
}
export function send(d: Demo, port: Resource, now: number) {
  const order = cargo[port];
  if (d.variant !== 'islands' || d.voyage || !Number.isInteger(d.quantity) || d.quantity < 1 || d.quantity > 5 || d.quantity * order.buy > d.coins) return;
  d.coins -= d.quantity * order.buy;
  d.voyage = { port, amount: d.quantity, arrival: now + order.seconds };
  note(d, `Судно с грузом вышло в море. Порт назначения — ${order.to}.`);
}
export function travel(d: Demo, now: number) {
  if (!d.arriving) d.arriving = now + walk;
}
export function advance(d: Demo, now: number) {
  if (d.arriving && now >= d.arriving) {
    d.here = !d.here; d.arriving = 0;
    note(d, `Пилигрим прибыл в «${d.here ? variants[d.variant].name : 'Солнечный'}».`);
  }
  const trip = d.voyage;
  if (trip && now >= trip.arrival) {
    const order = cargo[trip.port];
    d.voyage = null; d.delivered++;
    d.coins += trip.amount * order.sell;
    const gain = (order.sell - order.buy) * trip.amount;
    d.profit += gain;
    note(d, `Порт «${order.to}» принял груз. Прибыль +${gain} Cr.`);
  }
}
