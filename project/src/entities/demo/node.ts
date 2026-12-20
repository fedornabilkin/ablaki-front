// A single visit to the demo owns all state. No account, storage or transport.
export const variants = {
  settlement: { label: 'Посёлок', name: 'Сосновый бор', icon: 'house', goal: 'Постройте дом для четвёртого работника',
    idea: 'Как в «Казаках», поселением можно управлять прямо с карты. Распределите людей между лесопилкой и карьером, затем выберите стройку.' },
  workshop: { label: 'Крафт', name: 'Медная гора', icon: 'hammer', goal: 'Скуйте кирку и удвойте добычу руды',
    idea: 'Вид в разрезе и быстрый сбор навеяны Terraria и Craft the World. Нажмите на лес или жилу, а затем откройте кузницу.' },
  islands: { label: 'Острова', name: 'Янтарная бухта', icon: 'anchor', goal: 'Заработайте 20 Cr на поставках',
    idea: 'Вдохновились играми «Остров» и Anno. Сравните цены в двух портах, выберите объём груза и отправьте судно со своего причала.' },
} as const;
export type Variant = keyof typeof variants;
export const sites = {
  settlement: [
    { label: 'Лесопилка', x: 21, y: 36, icon: 'tree' },
    { label: 'Карьер', x: 79, y: 32, icon: 'mountain' },
    { label: 'Стройка', x: 53, y: 81, icon: 'house' },
  ],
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
export const shift = 5, walk = 6;
interface Voyage { port: Resource; amount: number; arrival: number }
export function newDemo(variant: Variant) {
  return {
    variant, selected: 0, here: variant !== 'settlement', arriving: 0,
    wood: variant === 'settlement' ? 4 : 2, stone: 2, bars: 0, pick: false,
    workers: [1, 1], house: false, nextYield: 0, coins: 24, profit: 0,
    voyage: null as Voyage | null, quantity: 2, delivered: 0,
    log: [variant === 'settlement' ? 'Плотники наметили место для нового дома.'
      : variant === 'workshop' ? 'Под соснами разведали жилу медной руды.' : 'Торговцы с двух островов открыли приём грузов.'],
  };
}
export type Demo = ReturnType<typeof newDemo>;
function note(d: Demo, message: string) {
  d.log.unshift(message);
  if (d.log.length > 3) d.log.pop();
}
export const available = (d: Demo) => (d.house ? 4 : 3) - d.workers[0] - d.workers[1];
export const canBuild = (d: Demo) => !d.house && d.wood >= 8 && d.stone >= 4;
export const canSmelt = (d: Demo) => d.wood >= 1 && d.stone >= 2;
export const canForge = (d: Demo) => !d.pick && d.wood >= 2 && d.bars >= 2;
export const complete = (d: Demo) => d.variant === 'settlement' ? d.house : d.variant === 'workshop' ? d.pick : d.profit >= 20;

export function assign(d: Demo, place: Resource, delta: -1 | 1, now: number) {
  if (d.variant !== 'settlement' || (delta === 1 ? !available(d) : !d.workers[place])) return;
  if (!d.workers.some(Boolean)) d.nextYield = now + shift;
  d.workers[place] += delta;
  if (!d.workers.some(Boolean)) d.nextYield = 0;
}
export function build(d: Demo) {
  if (d.variant !== 'settlement' || !canBuild(d)) return;
  d.wood -= 8; d.stone -= 4; d.house = true;
  note(d, 'В новом доме поселился ещё один работник.');
}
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
  if (d.variant === 'settlement' && d.workers.some(Boolean)) {
    if (!d.nextYield) d.nextYield = now + shift;
    if (now >= d.nextYield) {
      const turns = Math.floor((now - d.nextYield) / shift) + 1;
      d.nextYield += turns * shift;
      const wood = d.workers[0] * turns, stone = d.workers[1] * turns;
      d.wood += wood; d.stone += stone;
      const goods = [wood && `дерево +${wood}`, stone && `камень +${stone}`].filter(Boolean).join(', ');
      const message = `Поставка на склад · ${goods}.`;
      if (message !== d.log[0]) note(d, message);
    }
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
