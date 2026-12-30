# Бюджет, склад и рюкзак. Проверка перед выпуском 30 декабря 2026

**Решение — сначала повторная приёмка клиента на test после согласования.** В текущей версии потеря ответа на пополнение и последующий отзыв доступа к бюджету блокируют независимый перенос вещей. Исправление прошло изолированные проверки. На test его ещё нет. Для production потребуется отдельное разрешение.

[Планы и варианты следующего шага](../plan/README.md#что-выбрать-дальше) · [Порядок выпуска](#порядок-выпуска) · [Все различия](#состав-пакета)

## Какие версии сравнивали

Сверены удалённые ветки, SHA и результаты заданий GitHub Actions. Ссылки в первых двух строках ведут на успешные публикации. На серверы для новой диагностики не заходили. Перед выпуском нужно ещё раз подтвердить фактическую версию, отсутствие ручных изменений и состояние служб.

| Состояние | API | Интерфейс |
| --- | --- | --- |
| Последняя подтверждённая публикация production | [4ba5b74](https://github.com/fedornabilkin/ablaki/actions/runs/52700312713/job/163097991376) | [566f8c6](https://github.com/fedornabilkin/ablaki-front/actions/runs/52700653636/job/163099286132) |
| Остаётся на test для ручной проверки | [34d44ce](https://github.com/fedornabilkin/ablaki/actions/runs/52736994647/job/163221726301) | [f552c7b](https://github.com/fedornabilkin/ablaki-front/actions/runs/52737739568/job/163223550950) |
| Игровые изменения из `feature/14-backpack-cards` | [1df1132](https://github.com/fedornabilkin/ablaki/commit/1df11327ba03bb9350bbb328ad7abcf474d4bedd) · [CI](https://github.com/fedornabilkin/ablaki/actions/runs/52735507709) | [6b549e7](https://github.com/fedornabilkin/ablaki-front/commit/6b549e700990073a3e3e48d0bf9bb200474a786b) · [CI](https://github.com/fedornabilkin/ablaki-front/actions/runs/52735975285) |
| Кандидат с исправлением для следующей приёмки | Тот же `1df1132` | [df74135](https://github.com/fedornabilkin/ablaki-front/commit/df7413510d0482b2573dff2f1df6981e81b0d468) · [сборка test](https://github.com/fedornabilkin/ablaki-front/actions/runs/52741309038/job/163234948627) · [сборка production](https://github.com/fedornabilkin/ablaki-front/actions/runs/52741309038/job/163234949035) |

`feature/15-atlas-recovery` содержит одну поправку поверх `6b549e7`. Задания prepare собрали пакеты для разных окружений. Они ничего не переключали.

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

### Автоматические проверки

- API `1df1132`. В CI прошли [регрессия](https://github.com/fedornabilkin/ablaki/actions/runs/52735507709/job/163215595233), [NPC](https://github.com/fedornabilkin/ablaki/actions/runs/52735507709/job/163215595302) и [экономика](https://github.com/fedornabilkin/ablaki/actions/runs/52735507709/job/163215595348) на PostgreSQL 16. Локально прошли 22 набора PHP, 20 HTTP-сценариев, 20 тестов выпуска API, минимальная проверка сервера. Проверены 373 правила маршрутов, 2 261 сочетание метода и пути, 676 отказов и 302 политики.
- В тестах развёртывания прошли 44 проверки конвейера, 22 сценария обычного выпуска, 13 проверок плана и 5 проверок продвижения версии. В дополнительной репетиции по 26 фактическим путям API выбран обычный запуск PHP и `make up` без установки мира, остановки записей и пересчёта профиля. Это временный Git-репозиторий с подменёнными служебными командами. Непрерывность работы настоящего сервера не измерялась.
- Клиент `df74135`. Прошли 1 085 тестов в 104 файлах, сборка приложения и подготовка обоих архивов в GitHub. Для неизменённого механизма публикации прошли 58 проверок. Оба кандидата продолжают соответствующие версии master. Проверен `git diff --check`.

## Порядок выпуска

**Пробный перенос без записи в ветки.** Полное слияние клиентской рабочей ветки с test даёт шесть конфликтов, включая сценарий выкладки. В отдельном временном индексе на `f552c7b` применили только разницу `6b549e7 → df74135`. Все девять файлов применились без конфликтов. Поддерево `project/` в обоих случаях имеет идентификатор `bc5560544339c242dcf72d3537b4d986ed4b1657`. Остались ровно три штатных отличия test вне приложения. При сдвиге исходных версий проверку повторить.

1. Дождаться окончания текущей проверки и разрешения обновить test. Перенести только поправку клиента поверх актуальной тестовой интеграции с сохранением её сценариев публикации. Сверить дерево `project/` с `df74135` и API с проверенным набором изменений. Проверить SHA и результаты обязательных заданий. Повторить обрыв ответа, отзыв доступа, перенос, старую вкладку, вход из футера и возврат. Для операций с записью использовать только разрешённые тестовые фикстуры.
2. Перед production получить отдельное подтверждение. Сверить оба master с фактическими развёрнутыми SHA, проверенные артефакты, параметры API/WS, контрольные суммы и доступное место. Сохранить предыдущие сборки и статические файлы. Подтвердить свежую восстановимую резервную копию PostgreSQL 16, доступность журнала для восстановления на момент переключения и проверку восстановления в изоляции. Зафиксировать исходные обезличенные счётчики операций и состояние служб. При расхождении базы сравнения, новой миграции, незавершённом релизе, блокировке записи или отсутствии резерва остановиться.
3. **Сначала сервер.** По согласованной процедуре опубликовать только проверенную игровую ветку. Ещё раз сверить дерево, если изменился итоговый SHA. В составе нет миграций БД, изменения профиля экономики и зависимостей. Не переустанавливать мир, не переносить дворы, не создавать страны, не переписывать справочник и пользовательские описания. Изменение файлов справочника на test ранее затронуло установщик. На production для такого набора путей обычный сценарий не вызывает `world-update` при отсутствии `world-release.pending`. При иной классификации остановиться до запуска. Проверить совпадение отпечатка PHP и Composer с активной установкой, PHP 8.3.36 и наличие автозагрузчика. При несовпадении штатная замена окружения может остановить nginx и PHP. Такой выпуск требует отдельной репетиции.
4. Дождаться готовности API, PostgreSQL, PHP, worker, cron и WebSocket. Проверить отсутствие ожидающих миграций, доступность чтения мира, бюджета и хранилищ, обратную совместимость старого запроса переноса. В изоляции проверить `scope=reachable`, расчёт `stack/all`, неизменность цен, отказ без прав и повтор с прежним ключом. Остановить выпуск при ошибке. Старый сервер требует позицию и количество, поэтому новый клиент раньше API включать нельзя.
5. **Затем клиент.** Сверить SHA и состав уже принятого пакета, адреса окружения, наличие старых и новых ресурсов по хешу. После переключения проверить HTTP, версию, загрузку JS/CSS из открытой вкладки и с чистого старта. Пройти атлас → бюджет → склад → рюкзак → архив, старую ссылку и возврат. Проверить расширенные задания, ошибки API, задержку событий, отсутствие повторных списаний. Записать фактические SHA и ссылки на публикации.

### Если проверка не прошла

При ошибке API не переключать клиент. Если опубликованы обе части, сначала вернуть предыдущую рабочую статику с сохранением обеих версий ресурсов. По возможности оставить совместимый API, пока открыты новые вкладки. При необходимости отката сервера использовать проверенный обратный коммит штатным выпуском, предварительно сверив новые записи и доступность старого формата. Новые вкладки после возврата к старому API потребуют обновления. Не отправлять команды заново с новыми ключами. Сверить операции по исходным ключам, журналу и остаткам.

Откат кода не отменяет прошедшие переводы и перемещения. Не восстанавливать поверх рабочей БД снимок до релиза. При признаках порчи данных остановить затронутые операции по согласованной процедуре, восстановить копию отдельно и сверить все действия после точки восстановления. Любая корректировка требует отдельного плана и разрешения.

## Состав пакета

Для каждого репозитория сравнили деревья последнего production, игровой ветки и test. В API из 60 отличий 26 входят в основу кандидата и побайтово совпадают с test. Остальные 34 включают различия в выпуске, прежней защите записи, переносе дворов, тестовой установке, документации и проверках. Сохраняем соответствующие файлы production. В интерфейсе из 76 отличий 73 входят в основу. Весь каталог `project/` совпадает с test. Исключены три изменения процедуры выкладки и документации. Поправка затрагивает девять файлов, из них два добавляются к перечню изменённых путей относительно production. Итоговый клиент отличается от production в 75 файлах.

Не сливать test целиком. В кандидате нет новых страниц прототипов, эксперимента с десятью персонажами и изменений отдельного стенда. В списках ниже A означает добавление, M — изменение, D — отсутствие файла в test относительно production. Строки в исключённых списках не являются поручением удалить эти файлы.

### ablaki

[Production → test](https://github.com/fedornabilkin/ablaki/compare/4ba5b74d929b6a0a9a4ef19643495c4f5ac4440b..34d44ce8ad63e6dead89b3567ac7a913dfd91b8d) · [Production → основа](https://github.com/fedornabilkin/ablaki/compare/4ba5b74d929b6a0a9a4ef19643495c4f5ac4440b..1df11327ba03bb9350bbb328ad7abcf474d4bedd) · [Основа → test](https://github.com/fedornabilkin/ablaki/compare/1df11327ba03bb9350bbb328ad7abcf474d4bedd..34d44ce8ad63e6dead89b3567ac7a913dfd91b8d)

<details>
<summary>В основе выпуска (26)</summary>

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

[Production → test](https://github.com/fedornabilkin/ablaki-front/compare/566f8c62815b537ee5a4a1b84be429cf9b8a00ec..f552c7b20d949d368ef2f64158fcbeab4b5900ba) · [Production → основа](https://github.com/fedornabilkin/ablaki-front/compare/566f8c62815b537ee5a4a1b84be429cf9b8a00ec..6b549e700990073a3e3e48d0bf9bb200474a786b) · [Основа → test](https://github.com/fedornabilkin/ablaki-front/compare/6b549e700990073a3e3e48d0bf9bb200474a786b..f552c7b20d949d368ef2f64158fcbeab4b5900ba)

<details>
<summary>В основе выпуска (73)</summary>

```text
M  project/src/components/ItemCellContent.vue
M  project/src/components/PagePager.vue
M  project/src/components/navbar/NavBar.vue
M  project/src/components/pages/craft/CraftInventory.vue
M  project/src/components/pages/craft/CraftRoadmap.vue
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
M  project/src/components/pages/world/WorldRim.vue
M  project/src/components/pages/world/WorldStorageExpansion.vue
M  project/src/components/pages/world/WorldStorageGrid.vue
M  project/src/components/pages/world/WorldTreasuryPanel.vue
M  project/src/components/pages/world/WorldTreasuryReceipts.vue
M  project/src/components/pages/world/WorldWorkspace.vue
A  project/src/entities/craft/itemDescription.ts
M  project/src/entities/world/artSheets.ts
A  project/src/entities/world/atlasPosition.ts
A  project/src/entities/world/atlasStorage.ts
A  project/src/entities/world/budgetSource.ts
M  project/src/entities/world/civicArt.ts
M  project/src/entities/world/mapArt.ts
M  project/src/entities/world/types.ts
M  project/src/entities/world/worldRim.ts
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

<details>
<summary>Отдельная поправка клиента после сверки (9 файлов, вне test)</summary>

```text
M  project/src/components/pages/craft/Workshop.vue
M  project/src/components/pages/world/WorldAtlas.vue
M  project/src/components/pages/world/WorldEconomyPanel.vue
M  project/src/components/pages/world/WorldRecovery.vue
M  project/src/components/pages/world/WorldStoragePage.vue
M  project/src/components/pages/world/WorldWorkspace.vue
M  project/src/hooks/useWorldCommand.ts
M  project/tests/world-economy-commands.test.ts
M  project/tests/world-finance-branch.view.test.ts
```

</details>
