# Планы frontend

На 2 декабря 2026 в работе шесть планов. Прикладная версия production — [frontend `50dd8c9`](https://github.com/fedornabilkin/ablaki-front/actions/runs/46869071777). [Архив](done/)

| План | Следующий результат |
| --- | --- |
| [Ручная приёмка](2026-10-29-manual-ui-acceptance.md) | Один маршрут двух игроков с реальным API, днём 1–2 и возвратом на четырёх ширинах, затем экспорт результата для ACC. Отдельно остаются проверки списков сообщества и админки. |
| [Мир](2026-09-26-world-frontend.md) | Интерфейс NPC, производства, профессий, квестов и достижений. Проверка личных уведомлений входит в план отображения событий. |
| [Отображение событий](2026-11-30-world-activity.md) | Проверить два аккаунта, восстановление WebSocket, мобильный экран и задержку p95. |
| [Интерфейс рынка](2026-10-16-world-market-ui.md) | Расширенная навигация и история сделок, лоты игроков, обращения и сквозная приёмка. Компактный NPC-магазин работает в карточке города. |
| [Критические исправления](2026-09-05-critical-refactoring.md) | Typecheck, оставшиеся демонстрационные функции, контракты API, токены и браузерные регрессии. |
| [Wiki](2026-09-15-wiki.md) | Подключить меню к серверным категориям, добавить статьи и редактор, проверить права и мобильное дерево. |

## Объединённая приёмка

Реализация интерфейса закрытого теста и экономического контента опубликована. Открытые E2 обоих пакетов объединены в B1 ручной приёмки, E3 — в B2. Чеклист доступен игрокам, а итоги двух участников ещё предстоит собрать. [Архив UI](done/2026-10-15-world-closed-test-ui.md) · [Архив CONUI](done/2026-10-16-world-economy-content-ui.md) · [Чеклист](../operations/world-mvp-checklist.md)

## Функции участников

Колокольчик и раздел уведомлений опубликованы. Приёмка описана в [плане отображения событий](2026-11-30-world-activity.md). Личный каталог достижений остаётся в E7 [плана мира](2026-09-26-world-frontend.md). [План реферальной программы](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-11-19-referral-program.md) · [План зала славы](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-11-19-hall-of-fame.md)

## Связанные планы backend

[Единые представления и деревья в API мира](https://github.com/fedornabilkin/ablaki/blob/7e8205e06cc2f8d2c27f402175034f3185eeb187/docs/plan/2026-12-13-world-api-responses.md) · [Реестр ручек и адаптеров](https://github.com/fedornabilkin/ablaki/blob/7e8205e06cc2f8d2c27f402175034f3185eeb187/docs/reports/2026-12-13-world-api-audit.md)

Задачи API ведём в общем плане. На этапе B сверяем общие поля моделей в разных ответах. Перед серверной переработкой в отдельной ветке по C1 и C2 готовим фикстуры старого и нового форматов, адаптеры и проверку восстановления незавершённых команд. Клиент должен работать с прежним сервером при отключённой новой версии.

[Приёмка MVP](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-10-15-world-closed-test-acceptance.md) · [Живые события](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-11-19-player-realtime.md) · [Самостоятельная жизнь мира](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-11-19-autonomous-world.md) · [Время выкладки](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-10-19-test-deployment-optimization.md)
