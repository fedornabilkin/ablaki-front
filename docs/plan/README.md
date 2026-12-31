# Планы frontend

На 31 декабря 2026. [Очередь разработки](2026-12-30-release-backlog.md) · [Архив](done/) · [Карта](done/2026-12-30-public-world-map.md) · [Городские службы](done/2026-12-30-city-services.md) · [Работа и ремонт](done/2026-12-30-work-care.md)

**31 декабря 2026 · Производственный выпуск.** Активная пара 96a1d4f / 1804046. [Три этапа, хотфикс завершения добычи, сверка и откат](https://github.com/fedornabilkin/ablaki/blob/5834c767275f74c7125f1f6a4c56da0b0c0a340c/docs/reports/2026-12-31-production-mining.md). Отдельная внешняя копия не подтверждена. Исключение владельца относится только к этому выпуску. Кампания подписки и пилот не включались.

## История предыдущих этапов

**31 декабря 2026 · Отдельный выпуск шахты.** В production работают сервер f96bb72 и [клиент 806ce06](https://github.com/fedornabilkin/ablaki-front/actions/runs/52974266844/job/164017839085). На test та же правка входит в [d25d515](https://github.com/fedornabilkin/ablaki-front/actions/runs/52952986288/job/163947552249). Для [следующих трёх этапов](https://github.com/fedornabilkin/ablaki/blob/ba3bb24a191d8e11d6ab304efeb764498e27b10c/docs/operations/2026-12-31-staged-release.md) заменить клиентскую базу 0967b22 на 806ce06, а кандидат b55c9d8 на [698a3a6](https://github.com/fedornabilkin/ablaki-front/actions/runs/52974514781). Требования к резерву и серверу 1bb1f69 сохранены.

**31 декабря 2026 · Подготовка 11 пакетов.** Ветка `feature/42-release-rehearsal`, сервер e804fc1 и клиент 388ab1d, прошла CI без выкладки. [Состав, проверка БД, условия выпуска и отката](https://github.com/fedornabilkin/ablaki/blob/91aa0aca52bf819a15f660584e94f9c3d67bf7bc/docs/operations/2026-12-31-release-11.md). Для production остаются обязательными подтверждение восстановления вне VDS, репетиция порядка миграций и отдельное решение владельца. На момент этой сверки работала пара f96bb72 / dc041b6.

**31 декабря 2026 · G2b на test.** [Сервер 27cf59a](https://github.com/fedornabilkin/ablaki/actions/runs/52929047120/job/163867246421) → [клиент 2bfac8a](https://github.com/fedornabilkin/ablaki-front/actions/runs/52929392272/job/163869053876). Согласованы [B3 и B4 Атласа](https://github.com/fedornabilkin/ablaki-front/blob/6a1f753390421af24a6255e6c53f43e567b8c094/docs/plan/2026-12-28-node-map.md). Для перехода нужны пересечение сторон положительной длины, исследование и доступ. Многоклеточным объектам нужны явные входы. Шаг внутри постройки 2 м и в старом дереве. [Маршруты, три размера экрана, миграция и границы отката](https://github.com/fedornabilkin/ablaki/blob/5ff4b64a904218ae25f7fe4e1580511904254d0d/docs/reports/2026-12-31-map-entrances.md).

**31 декабря 2026 · G5 на test.** Клиент [test f91f5a4](https://github.com/fedornabilkin/ablaki-front/actions/runs/52883200339/job/163716961083) восстанавливает исходное согласие на регистрацию при входе через Telegram. Для старой заявки на вход без сохранённого выбора требуется новый старт. Сервер 8de748f без изменений. [Сценарии, сверка и ограничения](https://github.com/fedornabilkin/ablaki/blob/267054e8df1685d445266964618aca162e9755d4/docs/reports/2026-12-31-auth-recovery.md).

**30 декабря 2026. Выпущено в production.** [Сервер f96bb72](https://github.com/fedornabilkin/ablaki/actions/runs/52843026267/job/163581389397) · [клиент dc041b6](https://github.com/fedornabilkin/ablaki-front/actions/runs/52843682919/job/163584675147) · [проверка старой вкладки и трёх размеров](https://github.com/fedornabilkin/ablaki-front/actions/runs/52843540114/job/163582977940). На test при сверке работали f365cce и c7380ef. Документация публикуется независимо от приложений.

| План | Следующий результат |
| --- | --- |
| [Ручная приёмка](2026-10-29-manual-ui-acceptance.md) | Один маршрут двух игроков с реальным API, днём 1–2 и возвратом на четырёх ширинах, затем экспорт результата для ACC. Отдельно остаются проверки списков сообщества и админки. |
| [Мир](2026-09-26-world-frontend.md) | Действия на участках и ремонт опубликованы. Дальше личный каталог достижений, профессии и квесты. Проверка личных уведомлений входит в план отображения событий. |
| [Отображение событий](2026-11-30-world-activity.md) | Проверить два аккаунта, восстановление WebSocket, мобильный экран и задержку p95. |
| [Интерфейс рынка](2026-10-16-world-market-ui.md) | Расширенная навигация и история сделок, лоты игроков, обращения и сквозная приёмка. В Атласе работают лавки и прямой склад бота. |
| [Критические исправления](2026-09-05-critical-refactoring.md) | Typecheck, оставшиеся демонстрационные функции, контракты API, токены и браузерные регрессии. |
| [Wiki](2026-09-15-wiki.md) | Подключить меню к серверным категориям, добавить статьи и редактор, проверить права и мобильное дерево. |

## Объединённая приёмка

Реализация интерфейса закрытого теста и экономического контента опубликована. Открытые E2 обоих пакетов объединены в B1 ручной приёмки, E3 — в B2. Чеклист доступен игрокам, а итоги двух участников ещё предстоит собрать. [Архив UI](done/2026-10-15-world-closed-test-ui.md) · [Архив CONUI](done/2026-10-16-world-economy-content-ui.md) · [Чеклист](../operations/world-mvp-checklist.md)

## Функции участников

Колокольчик и раздел уведомлений опубликованы. Приёмка описана в [плане отображения событий](2026-11-30-world-activity.md). Личный каталог достижений остаётся в E7 [плана мира](2026-09-26-world-frontend.md). [План реферальной программы](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-11-19-referral-program.md) · [План зала славы](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-11-19-hall-of-fame.md)

## Связанные планы backend

[Завершённый план API мира](https://github.com/fedornabilkin/ablaki/blob/5394b66165d08832a58a18b627eb87c7514dc8f1/docs/plan/done/2026-12-13-world-api-responses.md) · [Реестр и результаты проверок](https://github.com/fedornabilkin/ablaki/blob/5394b66165d08832a58a18b627eb87c7514dc8f1/docs/reports/2026-12-13-world-api-audit.md#единый-формат-чтения)

17 декабря на тестовом стенде карта, навигация и домашняя страница перешли на дерево версии 2. Для пути используется `view=path`, для финансов владельца — `include=budget_tree`. Обновлять и откатывать фронтенд и сервер нужно вместе. После переключения обновите открытую вкладку. Для незавершённых команд сохраняются исходные ключи повтора.

[Приёмка MVP](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-10-15-world-closed-test-acceptance.md) · [Живые события](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-11-19-player-realtime.md) · [Самостоятельная жизнь мира](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-11-19-autonomous-world.md) · [Время выкладки](https://github.com/fedornabilkin/ablaki/blob/master/docs/plan/2026-10-19-test-deployment-optimization.md)
