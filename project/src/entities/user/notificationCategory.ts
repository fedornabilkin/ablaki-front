import { faBell, faClockRotateLeft, faHammer, faIndustry, faSeedling, faStar, faTriangleExclamation, faTrophy, faUsers } from '@fortawesome/free-solid-svg-icons';

const categories = new Map([
  ['absence', { label: 'За время отсутствия', icon: faClockRotateLeft }],
  ['autonomy', { label: 'Помощь персонажу', icon: faTriangleExclamation }],
  ['construction', { label: 'Строительство', icon: faHammer }],
  ['cultivation', { label: 'Урожай', icon: faSeedling }],
  ['production', { label: 'Производство', icon: faIndustry }],
  ['npc', { label: 'Работники', icon: faUsers }],
  ['quest', { label: 'Награды', icon: faTrophy }],
  ['progression', { label: 'Развитие', icon: faStar }],
]);

export function notificationCategory(type: string) {
  return categories.get(type) ?? { label: type || 'Уведомление', icon: faBell };
}
export const notificationTypeOptions = Array.from(categories, ([value, { label }]) => ({ value, label }));
