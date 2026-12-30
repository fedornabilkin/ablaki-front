# Планы frontend

На 2 декабря 2026 в работе шесть планов. Прикладная версия production — [frontend `50dd8c9`](https://github.com/fedornabilkin/ablaki-front/actions/runs/46869071777). [Архив](done/)

| План | Следующий результат |
| --- | --- |
| [Ручная приёмка](2026-10-29-manual-ui-acceptance.md) | Один маршрут двух игроков с реальным API, днём 1–2 и возвратом на четырёх ширинах, затем экспорт результата для ACC. Отдельно остаются проверки списков сообщества и админки. |
| [Мир](2026-09-26-world-frontend.md) | Интерфейс NPC, производства, профессий, квестов и достижений. Проверка личных уведомлений входит в план отображения событий. |
| [Отображение событий](2026-11-30-world-activity.md) | Проверить два аккаунта, восстановление WebSocket, мобильный экран и задержку p95. |
| [Рынок в Атласе](2026-12-30-atlas-market.md) | Покупка и продажа с подтверждением в Атласе на test. Прямая торговля со складом бота остаётся отдельным этапом. |
| [Интерфейс рынка](2026-10-16-world-market-ui.md) | Расширенная навигация и история сделок, лоты игроков, обращения и сквозная приёмка. Компактный NPC-магазин работает в карточке города. |
| [Критические исправления](2026-09-05-critical-refactoring.md) | Typecheck, оставшиеся демонстрационные функции, контракты API, токены и браузерные регрессии. |
| [Wiki](2026-09-15-wiki.md) | Подключить меню к серверным категориям, добавить статьи и редактор, проверить права и мобильное дерево. |

## Недавние изменения Атласа на test

[Компактное подтверждение сделки](done/2026-12-30-market-confirmation.md) ·
[Указатели стоянок и подпись выбора](done/2026-12-30-atlas-wayposts.md) · [Торговая панель](2026-12-30-atlas-market.md)

## Объединённая приёмка

Реализация интерфейса закрытого теста и экономического контента опубликована. Открытые E2 обоих пакетов объединены в B1 ручной приёмки, E3 — в B2. Чеклист доступен игрокам, а итоги двух участников ещё предстоит собрать. [Архив UI](done/2026-10-15-world-closed-test-ui.md) · [Архив CONUI](done/2026-10-16-world-economy-content-ui.md) · [Чеклист](../operations/world-mvp-checklist.md)

## Функции участников

Колокольчик и раздел уведомлений опубликованы. Приёмка описана в [плане отображения событий](2026-11-30-world-activity.md). Личный каталог достижений остаётся в E7 [плана мира](2026-09-26-world-frontend.md). [План реферальной программы](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-11-19-referral-program.md) · [План зала славы](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-11-19-hall-of-fame.md)

## Связанные планы backend

[Завершённый план API мира](https://github.com/fedornabilkin/ablaki/blob/5394b66165d08832a58a18b627eb87c7514dc8f1/docs/plan/done/2026-12-13-world-api-responses.md) · [Реестр и результаты проверок](https://github.com/fedornabilkin/ablaki/blob/5394b66165d08832a58a18b627eb87c7514dc8f1/docs/reports/2026-12-13-world-api-audit.md#единый-формат-чтения)

17 декабря на тестовом стенде карта, навигация и домашняя страница перешли на дерево версии 2. Для пути используется `view=path`, для финансов владельца — `include=budget_tree`. Обновлять и откатывать фронтенд и сервер нужно вместе. После переключения обновите открытую вкладку. Для незавершённых команд сохраняются исходные ключи повтора.

[Приёмка MVP](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-10-15-world-closed-test-acceptance.md) · [Живые события](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-11-19-player-realtime.md) · [Самостоятельная жизнь мира](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-11-19-autonomous-world.md) · [Время выкладки](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-10-19-test-deployment-optimization.md)
