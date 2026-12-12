# Kosek Бункер

Дискуссионная игра «Бункер» для игры по локальной сети: хост запускает приложение на ПК,
игроки подключаются с телефонов и компьютеров из той же сети.

**Статус:** этап 1 из 10 — паки: модель, проверка, XML, .bunkerpack, стандартный пак, экран «Паки».
Исследование — [docs/research.md](docs/research.md), спецификация — [docs/spec.md](docs/spec.md),
план — [docs/plan.md](docs/plan.md).

## Разработка

Нужен Node.js 24+.

```sh
npm install
npm run dev        # приложение с горячей перезагрузкой
npm test           # тесты
npm run coverage   # тесты с покрытием
npm run check      # линтер + типы + тесты
npm run build      # сборка в out/
npm start          # запуск собранного приложения
npm run dist:portable  # портативный exe → release/KosekBunker-<версия>-portable.exe
```

Портативный exe не требует установки. Он не подписан, поэтому Windows SmartScreen при первом
запуске может предупредить: «Подробнее → Выполнить в любом случае».

Структура: `src/core` и `src/shared` — чистая логика без Node и DOM (это проверяют отдельный
tsconfig и ESLint), `src/main` — главный процесс Electron, `src/preload` — мост в окно,
`src/client` — интерфейс (работает и в окне Electron, и в браузере телефона).

## Паки

Свой пак можно написать в XML — формат описан в [docs/pack-xml.md](docs/pack-xml.md),
схема для подсказок в редакторе — [docs/pack.xsd](docs/pack.xsd). Стандартный пак —
[packs/standard/standard.xml](packs/standard/standard.xml).

## Логи

Windows: `%APPDATA%\kosek-bunker\logs\app.log` (JSON Lines, ротация 5 × 5 МБ).
В приложении: «Настройки → Открыть папку логов».

## Лицензия

MIT
