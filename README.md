# nettovvx Admin UI Starter

Переиспользуемый UI-слой для админ-панелей и внутренних dashboard-сервисов.

## Что внутри

- `templates/base.html`: общий layout (`sidebar + topbar + content`)
- `templates/components/cards.html`: Jinja-макросы карточек
- `templates/pages/*.html`: готовые страницы (`dashboard`, `entities`, `settings`, `telemetry`)
- `assets/styles.css`: дизайн-система и UI-компоненты
- `assets/ui-framework.js`: общий фронтенд-слой (рендер, API, редакторы, валидация)
- `assets/fonts/*.ttf`: локальные шрифты
- `examples/fastapi_integration.py`: пример подключения
- `scripts/bootstrap_ui_framework.sh`: копирование в новый проект

## Быстрый старт в новом проекте

1. Скопируй шаблон в целевой проект:

```bash
bash scripts/bootstrap_ui_framework.sh /path/to/your-project/webui
```

2. Подключи статику и шаблоны в backend (FastAPI/Flask/Django).
3. Отрисуй страницы `templates/pages/*.html` через `base.html`.
4. Реализуй API-контракты, которые читает `assets/ui-framework.js`.

## API-контракты по умолчанию

- `GET /api/ui/overview`
- `GET /api/ui/services`
- `GET /api/ui/health`
- `GET /api/ui/entities`
- `GET /api/ui/telemetry`
- `GET /api/ui/config/json`
- `PUT /api/ui/config/json`
- `GET /api/ui/config/env`
- `PUT /api/ui/config/env`
- `POST /api/ui/actions/restart-all`
- `POST /api/ui/actions/reboot-host`

## Кастомизация

Можно переопределить endpoints/селекторы в рантайме:

```html
<script>
  const ui = AdminUIFramework.create({
    endpoints: {
      services: "/api/admin/services"
    }
  });
  ui.init();
</script>
```

## Демо-запуск

```bash
cd examples
uvicorn fastapi_integration:app --reload --port 8090
```

Открой `http://127.0.0.1:8090`.

## Lucide icon base (local)

The project now includes a curated local icon set:
- `assets/icons/lucide/pc`
- `assets/icons/lucide/server`
- `assets/icons/lucide/user`
- `assets/icons/lucide/common`
- index: `assets/icons/lucide/icon-set.json`

In templates, use the Jinja helper:

```jinja2
{{ icon('common/search') }}
{{ icon('server/server', cls='menu-icon', size=16) }}
{{ icon('user/user-round', size=20, title='User profile') }}
```

Rules:
- pass either `category/name` or just `name` (fallback search in categories)
- missing icon renders a small fallback marker instead of breaking template rendering

## Full Lucide sync + semantic categories

Generate full Lucide catalog (all icons + semantic folders):

```bash
python scripts/build_lucide_full_catalog.py
```

Output:
- `assets/icons/lucide/all` - full Lucide set
- `assets/icons/lucide/categories/*` - semantic groups
- `assets/icons/lucide/full-icon-set.json` - index + metadata

## Theme switch and custom colors

UI has built-in light/dark toggle (`theme: light|dark` button in topbar).

You can override colors from code before `ui.init()`:

```html
<script>
  window.AdminUIFrameworkConfig = {
    themeColors: {
      accent: "#2e9fff",
      accentSoft: "#d9f0ff",
      bg: "#eef6ff",
      text: "#1d2b42",
      line: "#c1d8ef"
    }
  };
</script>
```

Accepted keys map to CSS variables (camelCase -> kebab):
- `accent` -> `--accent`
- `accentSoft` -> `--accent-soft`
- `bg` -> `--bg`
- `text` -> `--text`
- `line` -> `--line`
