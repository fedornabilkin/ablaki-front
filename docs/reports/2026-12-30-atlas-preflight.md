# Бюджет, склад и рюкзак. Выпуск 30 декабря 2026

**Выпуск 30 декабря завершён.** В production опубликованы [API 1df1132](https://github.com/fedornabilkin/ablaki/actions/runs/52757734521/job/163290530329) и [интерфейс 31427ff](https://github.com/fedornabilkin/ablaki-front/actions/runs/52758270865/job/163292613011). Доступны [перенос вещей](#мобильная-панель-переноса), [разные значки исследования и перехода](#значки-атласа), [восстановление платежей и компактный рюкзак](../plan/done/2026-12-30-backpack.md).

- [До выпуска](https://github.com/fedornabilkin/ablaki/actions/runs/52755601674/job/163283202434) записали версию и хеш входного файла. [Резерв PostgreSQL 16](https://github.com/fedornabilkin/ablaki/actions/runs/52757331805/job/163288992594) с необходимым WAL проверили через pg_verifybackup и запуск отдельной копии без сети. Сжатый архив остался на сервере. На время восстановления проверяли остаток от 1,5 ГиБ, перед переключением более 2 ГиБ. Непрерывное архивирование WAL выключено. Восстановление на произвольный момент не подтверждено.
- Сначала обновили API. [Повторная сверка](https://github.com/fedornabilkin/ablaki/actions/runs/52758090379/job/163291564912) подтвердила SHA, работающие PHP, cron, обработчик и WebSocket. Новых миграций нет. Мир не переинициализировали.
- После переключения клиента [независимая проверка по HTTPS](https://github.com/fedornabilkin/ablaki/actions/runs/52758558316/job/163293174927) подтвердила версию, загрузку страниц и ресурсов атласа, бюджета, склада, рюкзака и архива, сохранность прежнего входного файла и доступность старых модулей атласа и ноды. Получены ответы статистики, гостевой хроники и маршрута WebSocket. На production не входили в игровые аккаунты, не проводили платежей и не перемещали вещи. Интерактивные сценарии ниже проверяли в изоляции.

[Планы и варианты следующего шага](../plan/README.md#что-выбрать-дальше) · [Порядок выпуска](#порядок-выпуска) · [Все различия](#состав-пакета)

## Какие версии сравнивали

Сравнение с предыдущей версией production сохранено для проверки состава и отката. Рабочие версии опубликованы без слияния test в master.

| Состояние | API | Интерфейс |
| --- | --- | --- |
| Production до выпуска | [4ba5b74](https://github.com/fedornabilkin/ablaki/actions/runs/52700312713/job/163097991376) | [566f8c6](https://github.com/fedornabilkin/ablaki-front/actions/runs/52700653636/job/163099286132) |
| Текущий test | [34d44ce](https://github.com/fedornabilkin/ablaki/actions/runs/52736994647/job/163221726301) | [85cab5c](https://github.com/fedornabilkin/ablaki-front/actions/runs/52749073238/job/163261785515) · [расширенные проверки](https://github.com/fedornabilkin/ablaki-front/actions/runs/52749073238/job/163262138171) |
| Production после выпуска | [1df1132](https://github.com/fedornabilkin/ablaki/commit/1df11327ba03bb9350bbb328ad7abcf474d4bedd) · [CI](https://github.com/fedornabilkin/ablaki/actions/runs/52735507709) | [31427ff](https://github.com/fedornabilkin/ablaki-front/commit/31427ffb99146f69150ab5c386778885dcd59cee) · [CI](https://github.com/fedornabilkin/ablaki-front/actions/runs/52748626059) |
| Прежняя проверенная основа рюкзака | `1df1132` | [6b549e7](https://github.com/fedornabilkin/ablaki-front/commit/6b549e700990073a3e3e48d0bf9bb200474a786b) · [прежний test f552c7b](https://github.com/fedornabilkin/ablaki-front/actions/runs/52737739568/job/163223550950) |

В `31427ff` над прежней основой находятся [восстановление платежей](https://github.com/fedornabilkin/ablaki-front/commit/df7413510d0482b2573dff2f1df6981e81b0d468), [компоновка](https://github.com/fedornabilkin/ablaki-front/commit/66923c5bf192da8b052f1ce1035cd5d938aec666), [границы подписей](https://github.com/fedornabilkin/ablaki-front/commit/b1f1dff30f371d6e045fe3894834e5074ba2269d), [значки атласа](https://github.com/fedornabilkin/ablaki-front/commit/3ae4b5639b378023ef47a3c99b5dd4de46aabcf7) и [панель переноса](https://github.com/fedornabilkin/ablaki-front/commit/31427ffb99146f69150ab5c386778885dcd59cee). Отдельно подготовлены [пакет test](https://github.com/fedornabilkin/ablaki-front/actions/runs/52748626059/job/163259656599) и [пакет production](https://github.com/fedornabilkin/ablaki-front/actions/runs/52748626059/job/163259656035). Подготовка пакета production не переключала сайт.

## Что проверено

Проверки выполнялись в изоляции на синтетических данных. В Chromium открывали обычные маршруты собранного приложения. Вызовы мира направлялись в PHP с PostgreSQL 16 через локальный тестовый адаптер. Авторизация, доставка уведомления о ревизии, сетевой обрыв и отзыв чтения имитировались. Записи операций и остатки проверялись в самой изолированной БД. Проверки на реальных аккаунтах и измерений задержки живого WebSocket не было.

### Пополнение с потерей ответа

1. В атласе открыть сумму бюджета и внести 1 Cr. Оборвать ответ после фиксации платежа, обновить страницу и вернуть отказ на чтение бюджета. Проверить отсутствие автоматической отправки, старого остатка и доступной кнопки повтора.
2. Открыть доступный склад и перенести стопку. На исходной версии при ширине 320 px карточка заблокирована. Пополнение и перенос делили одну запись незавершённой команды. Повторного списания не обнаружено.
3. После исправления на 320, 390 и 1280 px перенос прошёл. После возврата доступа и обновления страницы нажатие «Проверить результат» отправило исходную команду с тем же ключом. В каждом опыте личный остаток уменьшился на 1 Cr, бюджет вырос на 1 Cr и появилась одна проводка. Второй дебет отсутствует.

Восстановление разделено на бюджет и прочие действия. В пределах вкладки сохраняются исходная запись и при необходимости вторая. Квитанция удаляет только свою команду. Покрыты оба порядка потери ответов, старый формат, чужой аккаунт и отказ при повторной сверке. Другие бюджетные команды по-прежнему ждут выяснения результата. При окончательной потере прав автоматической отмены или повторного списания нет. Закрытие вкладки или очистка `sessionStorage` не гарантирует сохранение ключа. Перед новой оплатой при неизвестном результате потребуется сверка по журналу.

### Склад и архив

- В актуальной панели склада нет поля поиска. На 320, 390 и 1280 px открывали карточку доски в прокрученном рюкзаке. После смены ревизии остались прежними склад, открытая информация, прокрутка и адрес камеры. Когда новый снимок опередил расчёт переноса, команда не ушла. После отказа в чтении содержимое и подсказки скрылись. На исходном клиенте контрольный сценарий пройден на 320 px.
- Отдельно на сервере получили `409 REVISION_CHANGED` при изменении склада после расчёта и `403 REMOTE_STORAGE` после ухода персонажа. В обоих случаях остались прежними строки вещей, ревизии хранилищ, баланс и число операций, перемещений, событий публикации и проводок. Денежной цены у переноса нет. Старый формат `position/quantity` переместил одну вещь, повтор с исходным ключом сохранил результат. Проверка цены постоянных слотов относится к [отдельной приёмке рюкзака](../plan/2026-12-28-interface-improvement.md#рюкзак-и-карточки-на-test--30-декабря-2026).
- В рюкзаке ввели «Доска» и через футер открыли архив. Пройдены девять ссылок и возврат на каждой ширине, всего 27 открытий без ошибок страницы и горизонтального переполнения. Предупреждение о работе с игровыми данными видно. Из демо игровые команды не отправляли. Раскладки, список архива, ссылки и маршруты уже входят в `566f8c6`. Изменения общих компонентов рюкзака и персонажа видны и в демо. Демо используют текущий аккаунт, поэтому на production ручную проверку ограничить чтением.

### Мобильная панель переноса

Локальный Chromium, собранный клиент, изолированные PHP и PostgreSQL 16 с синтетическими предметами. Вход через «Мир» (`/world/camp`) и через склад на `/world/atlas/49`. На 320 и 390 px эмулировали касания, на 1280 px проверили мышь и клавиатуру.

- При смене склада на 320 px исходная высота панели менялась с 595 до 145 и обратно до 595 px. После правки высота оставалась 577 px при 320 × 680, 617 px при 390 × 844 и 1280 × 900. Замер через `ResizeObserver`. Во время чтения нового склада старые карточки не видны. Задержанный ответ не подменил выбор. В ленте из 13 изображений проверили прокрутку, фокус и длинное имя с подменой списка только в браузере.
- Перенесли 14 единиц волокна и вернули. Пока выполнялся запрос, смена склада и повторная отправка были заблокированы. После записи оборвали ответ, на 390 px дополнительно перезагрузили страницу. Ручная проверка использовала то же тело и ключ. В БД две операции на полный путь туда и обратно. Суммарное количество вещей и балансы не изменились.
- На заполненном мини-складе `409 NO_FIT` оставил стопку на месте. В отдельной проверке на 320 px из четырёх камней в ячейку с 99 перешёл один. На складе 100, в рюкзаке три. Уведомление показало «Перенесено 1 шт. Осталось 3 шт.». Ошибка и успех исчезали автоматически.
- После имитации события смены ревизии сохранились открытое описание доски, адрес камеры и прокрутка. При смене склада положение рюкзака восстанавливается только для того же рюкзака с неизменной ревизией. При устаревшем расчёте команда не ушла. После отказа в чтении карточки скрылись. API вернул `409 REVISION_CHANGED` при устаревшей ревизии и `403 REMOTE_STORAGE` после ухода персонажа. Остатки и балансы сохранились. На всех трёх ширинах после потери ответа о пополнении и имитации отзыва доступа к бюджету удалось перенести стопку. Повторная проверка оплаты с прежним ключом подтвердила одно списание.
- Выложенную версию проверили по архиву, HTML и контрольной сумме входного JS. Из облака запрос `/world/camp` на test вернул HTTP 403. Авторизованный сеанс test и физический телефон остаются для ручной приёмки.

### Значки атласа

В Chromium на локальной сборке с синтетическими ответами API открывали атлас через пункт «Мир» (`/world/camp`) и прямые ссылки `/world/atlas/{id}`. Проверили SVG, подсказки и доступные имена при выборе клеток на 320, 390 и 1280 px. Касаниями в эмуляции и с клавиатуры прошли от мира до уровня 7. Отдельно проверили вложенные участки 5 → 6 → 7 и переход с помощью мыши. На седьмом уровне участка нет перехода ниже. На закрытой стройке и недоступной клетке лупа не появилась. У исследованного участка одновременно видны монеты и лупа с плюсом. Запросов на изменение данных не было.

При публикации GitHub Actions проверил архив, ссылку на входной скрипт в HTML и совпадение SHA-256 этого скрипта с файлом сборки. Из облака прямой запрос страницы test вернул HTTP 403. Выбор клетки на устройстве в авторизованной сессии test остаётся пунктом ручной приёмки.

### Автоматические проверки

- API `1df1132`. В CI прошли [регрессия](https://github.com/fedornabilkin/ablaki/actions/runs/52735507709/job/163215595233), [NPC](https://github.com/fedornabilkin/ablaki/actions/runs/52735507709/job/163215595302) и [экономика](https://github.com/fedornabilkin/ablaki/actions/runs/52735507709/job/163215595348) на PostgreSQL 16. Локально прошли 22 набора PHP, 20 HTTP-сценариев, 20 тестов выпуска API, минимальная проверка сервера. Проверены 373 правила маршрутов, 2 261 сочетание метода и пути, 676 отказов и 302 политики.
- В тестах развёртывания прошли 44 проверки конвейера, 22 сценария обычного выпуска, 13 проверок плана и 5 проверок продвижения версии. В дополнительной репетиции по 26 фактическим путям API выбран обычный запуск PHP и `make up` без установки мира, остановки записей и пересчёта профиля. Это временный Git-репозиторий с подменёнными служебными командами. Непрерывность работы настоящего сервера не измерялась.
- Ранее проверенный клиент `df74135`. Прошли 1 085 тестов в 104 файлах, сборка приложения и подготовка обоих архивов в GitHub. Для неизменённого механизма публикации прошли 58 проверок. Оба кандидата продолжают соответствующие версии master. Проверен `git diff --check`.
- Текущий клиент `31427ff` и версия test `85cab5c` прошли по 1 089 тестов в 104 файлах. На версии test прошли 58 проверок процедуры выпуска и [контроль после выкладки](https://github.com/fedornabilkin/ablaki-front/actions/runs/52749073238/job/163262138171).

## Порядок выпуска

**Интеграция на test.** Поверх `7dc2af0` перенесли [изменения панели и проверки](https://github.com/fedornabilkin/ablaki-front/compare/7dc2af07ec8f14b15c49b744ab385959be83a410..85cab5cd697f83aa8aeb7faa82d4e2af09d17efe). Изменились восемь файлов. Дерево `project/` у test и `31427ff` совпадает (`f3a9f3c5e2876ab7d2d4c37b0ec4c551f45ce5b1`). API и схема БД для этого изменения не затронуты.

1. Проверить на телефоне вход из меню, выбор склада и уведомления в обоих направлениях, различимость двух луп над клеткой, видимость свободных мест, удобство поиска и возврат из склада. На test не имитировать обрыв платежа реального пользователя. [Испытания отказов](../plan/done/2026-12-30-backpack.md) прошли на синтетических данных. При сдвиге веток повторить сверку и затронутые проверки.
2. Перед production получить отдельное подтверждение. Сверить оба master с фактическими развёрнутыми SHA, проверенные артефакты, параметры API/WS, контрольные суммы и доступное место. Сохранить предыдущие сборки и статические файлы. Подтвердить свежую восстановимую резервную копию PostgreSQL 16, доступность журнала для восстановления на момент переключения и проверку восстановления в изоляции. Зафиксировать исходные обезличенные счётчики операций и состояние служб. При расхождении базы сравнения, новой миграции, незавершённом релизе, блокировке записи или отсутствии резерва остановиться.
3. **Сначала сервер.** По согласованной процедуре опубликовать только проверенную игровую ветку. Ещё раз сверить дерево, если изменился итоговый SHA. В составе нет миграций БД, изменения профиля экономики и зависимостей. Не переустанавливать мир, не переносить дворы, не создавать страны, не переписывать справочник и пользовательские описания. Изменение файлов справочника на test ранее затронуло установщик. На production для такого набора путей обычный сценарий не вызывает `world-update` при отсутствии `world-release.pending`. При иной классификации остановиться до запуска. Проверить совпадение отпечатка PHP и Composer с активной установкой, PHP 8.3.36 и наличие автозагрузчика. При несовпадении штатная замена окружения может остановить nginx и PHP. Такой выпуск требует отдельной репетиции.
4. Дождаться готовности API, PostgreSQL, PHP, worker, cron и WebSocket. Проверить отсутствие ожидающих миграций, доступность чтения мира, бюджета и хранилищ, обратную совместимость старого запроса переноса. В изоляции проверить `scope=reachable`, расчёт `stack/all`, неизменность цен, отказ без прав и повтор с прежним ключом. Остановить выпуск при ошибке. Старый сервер требует позицию и количество, поэтому новый клиент раньше API включать нельзя.
5. **Затем клиент.** Сверить SHA и состав уже принятого пакета, адреса окружения, наличие старых и новых ресурсов по хешу. После переключения проверить HTTP, версию, загрузку JS/CSS из открытой вкладки и с чистого старта. Пройти атлас → бюджет → склад → рюкзак → архив, старую ссылку и возврат. Проверить расширенные задания, ошибки API, задержку событий, отсутствие повторных списаний. Записать фактические SHA и ссылки на публикации.

### Если проверка не прошла

При ошибке API не переключать клиент. Если опубликованы обе части, сначала вернуть предыдущую рабочую статику с сохранением обеих версий ресурсов. По возможности оставить совместимый API, пока открыты новые вкладки. При необходимости отката сервера использовать проверенный обратный коммит штатным выпуском, предварительно сверив новые записи и доступность старого формата. Новые вкладки после возврата к старому API потребуют обновления. Не отправлять команды заново с новыми ключами. Сверить операции по исходным ключам, журналу и остаткам.

Откат кода не отменяет прошедшие переводы и перемещения. Не восстанавливать поверх рабочей БД снимок до релиза. При признаках порчи данных остановить затронутые операции по согласованной процедуре, восстановить копию отдельно и сверить все действия после точки восстановления. Любая корректировка требует отдельного плана и разрешения.

## Состав пакета

Сравнение с предыдущей версией API в production показало 60 отличий. В выпуск вошли 26. Исключены 34 отличия, включая механизмы выпуска, защиту записи, перенос дворов, тестовую установку, документацию и проверки. В интерфейсе из 83 отличий входят 80. Все файлы приложения и тестов клиента совпадают с test. Три различия процедур выкладки и документации исключены. Для каждого файла сравнение выполнено по содержимому Git.

Не сливать test целиком. В кандидате нет новых страниц прототипов, эксперимента с десятью персонажами и изменений отдельного стенда. В списках ниже A означает добавление, M — изменение, D — отсутствие файла в test относительно production. При выпуске исключённых путей сохраняется содержимое production.

### ablaki

[Production → test](https://github.com/fedornabilkin/ablaki/compare/4ba5b74d929b6a0a9a4ef19643495c4f5ac4440b..34d44ce8ad63e6dead89b3567ac7a913dfd91b8d) · [Production → кандидат](https://github.com/fedornabilkin/ablaki/compare/4ba5b74d929b6a0a9a4ef19643495c4f5ac4440b..1df11327ba03bb9350bbb328ad7abcf474d4bedd) · [Кандидат → test](https://github.com/fedornabilkin/ablaki/compare/1df11327ba03bb9350bbb328ad7abcf474d4bedd..34d44ce8ad63e6dead89b3567ac7a913dfd91b8d)

<details>
<summary>В кандидате (26)</summary>

```text
M  yii2/common/modules/world/apiControllers/ObjectApiController.php
M  yii2/common/modules/world/apiControllers/StorageController.php
M  yii2/common/modules/world/apiControllers/TemplateApiController.php
A  yii2/common/modules/world/data/template-descriptions.php
M  yii2/common/modules/world/models/NodeTemplate.php
M  yii2/common/modules/world/models/Supplies.php
M  yii2/common/modules/world/models/domain/FiniteSupplies.php
M  yii2/common/modules/world/models/domain/GardenHarvest.php
M  yii2/common/modules/world/models/domain/PlacementProvisioner.php
M  yii2/common/modules/world/models/domain/ResourceView.php
M  yii2/common/modules/world/models/domain/WorldCultivation.php
M  yii2/common/modules/world/models/domain/WorldFood.php
M  yii2/common/modules/world/models/domain/WorldPresence.php
M  yii2/common/modules/world/modules/craft/data/default-catalog.php
A  yii2/common/modules/world/modules/craft/data/item-descriptions.php
A  yii2/common/modules/world/modules/craft/models/domain/AutomaticTransfer.php
M  yii2/common/modules/world/modules/craft/models/domain/CanonicalInventory.php
M  yii2/common/modules/world/modules/craft/models/domain/CraftWorkspace.php
M  yii2/common/modules/world/modules/craft/models/domain/Crafting.php
A  yii2/common/modules/world/modules/craft/models/domain/ItemDescription.php
M  yii2/common/modules/world/modules/craft/models/domain/WorkspaceAvailability.php
M  yii2/common/modules/world/modules/craft/models/domain/WorkspaceScope.php
M  yii2/common/modules/world/modules/craft/models/domain/WorldStorage.php
M  yii2/tests/release/presence-api-cases.php
M  yii2/tests/release/world-warehouse-storage.php
A  yii2/tests/unit/item-description-test.php
```

</details>

<details>
<summary>Исключено из выпуска (34)</summary>

```text
M  .github/workflows/backend.yml
M  agreements/deployment.md
D  deploy/atlas-live.sh
M  deploy/atlas-stage.sh
M  deploy/backend-deploy.sh
M  deploy/production-release.sh
M  deploy/public-check.sh
A  deploy/tests/pilot-restore.sh
M  deploy/tests/pipeline.sh
D  deploy/tests/yard-window.sh
M  deploy/world-open-test.sh
D  deploy/yard/WriterGate.php
D  deploy/yard/YardBatch.php
D  deploy/yard/YardJournal.php
D  deploy/yard/YardState.php
D  deploy/yard/bundle.sh
D  deploy/yard/equipment.php
D  deploy/yard/execute.php
D  deploy/yard/window.sh
A  docs/operations/2026-12-22-mvp-rehearsal.md
M  docs/operations/2026-12-29-atlas-release.md
M  docs/plan/2026-10-15-world-closed-test-acceptance.md
M  docs/plan/2026-10-15-world-economy-balance.md
M  docs/plan/2026-10-21-mvp-launch-readiness.md
M  docs/plan/2026-11-19-autonomous-world.md
M  docs/plan/2026-11-19-player-realtime.md
M  docs/plan/README.md
M  yii2/common/modules/world/models/domain/AtlasRollout.php
A  yii2/common/modules/world/models/domain/TestCampSurveyUpdate.php
M  yii2/common/services/user/FinancialMaintenanceBootstrap.php
M  yii2/console/controllers/ReleaseController.php
A  yii2/tests/release/camp-survey-update.php
M  yii2/tests/release/world-api-cases.php
M  yii2/tests/release/world-domain-regression.php
```

</details>

### ablaki-front

[Production → test](https://github.com/fedornabilkin/ablaki-front/compare/566f8c62815b537ee5a4a1b84be429cf9b8a00ec..85cab5cd697f83aa8aeb7faa82d4e2af09d17efe) · [Production → кандидат](https://github.com/fedornabilkin/ablaki-front/compare/566f8c62815b537ee5a4a1b84be429cf9b8a00ec..31427ffb99146f69150ab5c386778885dcd59cee) · [Кандидат → test](https://github.com/fedornabilkin/ablaki-front/compare/31427ffb99146f69150ab5c386778885dcd59cee..85cab5cd697f83aa8aeb7faa82d4e2af09d17efe)

<details>
<summary>В кандидате (80)</summary>

```text
M  project/src/components/AppDialog.vue
M  project/src/components/ItemCellContent.vue
M  project/src/components/PagePager.vue
M  project/src/components/navbar/NavBar.vue
M  project/src/components/pages/craft/CraftInventory.vue
M  project/src/components/pages/craft/CraftRoadmap.vue
M  project/src/components/pages/craft/CraftSlotGrid.vue
M  project/src/components/pages/craft/Workshop.vue
M  project/src/components/pages/player/CharacterProfile.vue
M  project/src/components/pages/player/PlayerPage.vue
A  project/src/components/pages/world/AtlasBudgetDialog.vue
A  project/src/components/pages/world/AtlasBudgetSummary.vue
A  project/src/components/pages/world/AtlasObjectDialog.vue
A  project/src/components/pages/world/AtlasStorageDialog.vue
M  project/src/components/pages/world/PanMap.vue
M  project/src/components/pages/world/WorldAtlas.vue
M  project/src/components/pages/world/WorldCharacterPage.vue
M  project/src/components/pages/world/WorldCultivationPanel.vue
M  project/src/components/pages/world/WorldEconomyPanel.vue
M  project/src/components/pages/world/WorldFinanceReport.vue
M  project/src/components/pages/world/WorldHarvestPanel.vue
M  project/src/components/pages/world/WorldHeroFinances.vue
M  project/src/components/pages/world/WorldHeroGather.vue
M  project/src/components/pages/world/WorldMapBoard.vue
M  project/src/components/pages/world/WorldMapScene.vue
M  project/src/components/pages/world/WorldMarketPanel.vue
M  project/src/components/pages/world/WorldMvpProgress.vue
M  project/src/components/pages/world/WorldRecovery.vue
M  project/src/components/pages/world/WorldRim.vue
M  project/src/components/pages/world/WorldStorageExpansion.vue
M  project/src/components/pages/world/WorldStorageGrid.vue
M  project/src/components/pages/world/WorldStoragePage.vue
M  project/src/components/pages/world/WorldTreasuryPanel.vue
M  project/src/components/pages/world/WorldTreasuryReceipts.vue
M  project/src/components/pages/world/WorldWorkspace.vue
A  project/src/entities/craft/itemDescription.ts
M  project/src/entities/world/artSheets.ts
M  project/src/entities/world/atlasCellControls.ts
A  project/src/entities/world/atlasPosition.ts
A  project/src/entities/world/atlasStorage.ts
A  project/src/entities/world/budgetSource.ts
M  project/src/entities/world/civicArt.ts
M  project/src/entities/world/mapArt.ts
M  project/src/entities/world/types.ts
M  project/src/entities/world/worldRim.ts
M  project/src/fontawesome.js
A  project/src/hooks/useAtlasStorage.ts
M  project/src/hooks/useGatherCountdown.ts
M  project/src/hooks/useListQuery.ts
M  project/src/hooks/useWorldCommand.ts
M  project/src/hooks/useWorldPresence.ts
M  project/src/services/api/classicCraft.ts
M  project/src/services/api/simpleWorld.ts
M  project/src/services/api/worldCommandReceipt.ts
M  project/src/services/api/worldCultivation.ts
M  project/src/services/api/worldHarvest.ts
M  project/src/services/api/worldMarket.ts
M  project/src/services/api/worldMvp.ts
M  project/src/services/api/worldPresence.ts
M  project/src/services/api/worldStorage.ts
M  project/src/services/api/worldWorkspace.ts
M  project/tests/atlas-pan.view.test.ts
A  project/tests/atlas-position.test.ts
A  project/tests/atlas-storage.view.test.ts
M  project/tests/camp-atlas.view.test.ts
M  project/tests/classicCraft.test.ts
M  project/tests/craftInventoryInteraction.view.test.ts
M  project/tests/craftView.slow.test.ts
M  project/tests/world-civic.test.ts
M  project/tests/world-command-replies.test.ts
M  project/tests/world-controls-api.test.ts
M  project/tests/world-controls-interaction.slow.test.ts
M  project/tests/world-economy-commands.test.ts
M  project/tests/world-economy-loading.view.test.ts
M  project/tests/world-finance-branch.view.test.ts
M  project/tests/world-grants.test.ts
M  project/tests/world-map-scene.view.test.ts
M  project/tests/world-presence.test.ts
M  project/tests/world-rim.test.ts
M  project/tests/world-rim.view.test.ts
```

</details>

<details>
<summary>Исключено из выпуска (3)</summary>

```text
M  .github/workflows/node.js.yml
M  deploy/frontend-deploy.sh
M  docs/operations/deployment-github-vps.md
```

</details>
