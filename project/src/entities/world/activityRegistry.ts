// One entry describes a known v1 fact. The recipient and visible scope
// come from the server. Nothing here authorises a read or a game action.
type BuildingFact = {
  refresh: 'visible-object';
  describe: (place: string, alternate: boolean) => string;
};

const buildingFacts = new Map<string, BuildingFact>([
  ['world.construction.finished', {
    refresh: 'visible-object',
    describe(place, alternate) {
      if (!place) return 'Рабочие закончили стройку, и на карте появилась новая постройка.';
      return alternate ? `У стройки больше не слышалось стука молотков. На карте появилась новая постройка — ${place}.` : `Стройка подошла к концу. На карте появилась новая постройка — ${place}.`;
    },
  }],
  ['world.construction.started', {
    refresh: 'visible-object',
    describe: place => place ? `На карте появилась новая стройплощадка — ${place}.` : 'На карте появилась новая стройплощадка.',
  }],
  ['world.repair.started', {
    refresh: 'visible-object',
    describe: place => place ? `Пришло время привести в порядок ${place}. Здесь открыли заказ на работы.` : 'В мире открыли новый заказ на ремонт.',
  }],
  ['world.building.repaired', {
    refresh: 'visible-object',
    describe: place => place ? `Ремонт позади. ${place} снова в порядке.` : 'Ремонт позади. Прочность объекта восстановлена.',
  }],
]);

export function buildingFact({ type, version = 1 }: { type: string; version?: number }) {
  return version === 1 ? buildingFacts.get(type) : undefined;
}
