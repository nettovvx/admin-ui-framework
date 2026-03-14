from pathlib import Path
from html import escape

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from markupsafe import Markup

ROOT = Path(__file__).resolve().parent.parent
ICON_ROOT = ROOT / "assets" / "icons" / "lucide"
ICON_ALL_DIR = ICON_ROOT / "all"
ICON_CATEGORY_DIR = ICON_ROOT / "categories"

app = FastAPI(title="Admin UI Kit Demo")
router = APIRouter()
templates = Jinja2Templates(directory=str(ROOT / "templates"))

app.mount("/assets", StaticFiles(directory=str(ROOT / "assets")), name="assets")

LEGACY_CATEGORY_MAP = {
    "common": "actions_ui",
    "pc": "devices",
    "server": "infrastructure",
    "user": "users_access",
}
ICON_CACHE: dict[str, str] = {}


def load_icon_svg(name: str) -> str | None:
    normalized = name.strip().replace("\\", "/").strip("/")
    if not normalized:
        return None

    candidates = []
    if "/" in normalized:
        category, icon_name = normalized.split("/", 1)
        mapped = LEGACY_CATEGORY_MAP.get(category, category)
        candidates.append(ICON_CATEGORY_DIR / mapped / f"{icon_name}.svg")
        candidates.append(ICON_ALL_DIR / f"{icon_name}.svg")
    else:
        candidates.append(ICON_ALL_DIR / f"{normalized}.svg")

    for path in candidates:
        cache_key = str(path)
        cached = ICON_CACHE.get(cache_key)
        if cached is not None:
            return cached
        if path.exists():
            svg = path.read_text(encoding="utf-8")
            ICON_CACHE[cache_key] = svg
            return svg
    return None


def icon(name: str, cls: str = "", size: int = 18, title: str = "") -> Markup:
    svg = load_icon_svg(name)
    if not svg:
        fallback = "?"
        return Markup(f'<span class="ui-icon ui-icon-missing {cls}" aria-hidden="true">{fallback}</span>')

    classes = "ui-icon"
    if cls:
        classes = f"{classes} {cls}"

    label = title.strip()
    if label:
        attrs = f'role="img" aria-label="{escape(label, quote=True)}"'
    else:
        attrs = 'aria-hidden="true"'

    return Markup(
        f'<span class="{classes}" {attrs} style="--icon-size:{size}px">{svg}</span>'
    )


templates.env.globals["icon"] = icon

ROLE_PERMISSIONS = {
    "admin": {
        "page.dashboard",
        "page.entities",
        "page.settings",
        "page.telemetry",
        "action.restart",
        "action.reboot",
        "field.cost",
        "field.secret_notes",
        "field.billing",
        "editor.env",
    },
    "operator": {
        "page.dashboard",
        "page.entities",
        "page.telemetry",
        "action.restart",
        "field.cost",
    },
    "viewer": {
        "page.dashboard",
        "page.entities",
        "page.telemetry",
    },
}

NAV_ITEMS = [
    {
        "id": "dashboard",
        "href": "/",
        "label": "Templates",
        "icon": "common/layout-dashboard",
        "perm": "page.dashboard",
        "code_name": "pages/dashboard.html",
    },
    {
        "id": "entities",
        "href": "/entities",
        "label": "Entities",
        "icon": "common/table",
        "perm": "page.entities",
        "code_name": "pages/entities.html",
    },
    {
        "id": "settings",
        "href": "/settings",
        "label": "Editors",
        "icon": "common/file-code",
        "perm": "page.settings",
        "code_name": "pages/settings.html",
    },
    {
        "id": "telemetry",
        "href": "/telemetry",
        "label": "Charts",
        "icon": "common/chart-line",
        "perm": "page.telemetry",
        "code_name": "pages/telemetry.html",
    },
]

ACCESS_KEYS = [
    "action.restart",
    "action.reboot",
    "field.cost",
    "field.secret_notes",
    "field.billing",
    "editor.env",
]


def resolve_role(request: Request) -> str:
    role = request.query_params.get("as", "viewer").lower()
    return role if role in ROLE_PERMISSIONS else "viewer"


def can(role: str, permission: str) -> bool:
    return permission in ROLE_PERMISSIONS.get(role, set())


def require_access(request: Request, permission: str) -> str:
    role = resolve_role(request)
    if not can(role, permission):
        raise HTTPException(status_code=403, detail=f"Role '{role}' has no permission: {permission}")
    return role


def nav_for_role(role: str):
    return [
        {
            **item,
            "href": f"{item['href']}?as={role}",
        }
        for item in NAV_ITEMS
        if can(role, item["perm"])
    ]


def role_links(role: str, page_href: str):
    return [
        {
            "label": item_role,
            "href": f"{page_href}?as={item_role}",
            "active": role == item_role,
        }
        for item_role in ROLE_PERMISSIONS
    ]


def base_context(request: Request, page_id: str, title: str, description: str):
    role = resolve_role(request)
    page_item = next((item for item in NAV_ITEMS if item["id"] == page_id), None)
    page_href = page_item["href"] if page_item else "/"

    return {
        "request": request,
        "ui_title": "Admin UI Kit",
        "brand_name": "Admin UI Kit",
        "brand_subtitle": "minimal animated demo",
        "nav_items": nav_for_role(role),
        "nav_section": page_id,
        "page_id": page_id,
        "page_title": title,
        "page_description": description,
        "current_role": role,
        "role_links": role_links(role, page_href),
        "access": {key: can(role, key) for key in ACCESS_KEYS},
    }


@router.get("/", response_class=HTMLResponse)
def dashboard(request: Request):
    require_access(request, "page.dashboard")
    context = base_context(
        request,
        "dashboard",
        "Templates, controls and notices",
        "Demo building blocks with reusable code names",
    )
    return templates.TemplateResponse("pages/dashboard.html", context)


@router.get("/entities", response_class=HTMLResponse)
def entities(request: Request):
    require_access(request, "page.entities")
    context = base_context(
        request,
        "entities",
        "Cards, indicators and tables",
        "Catalog patterns with role-based fields",
    )
    return templates.TemplateResponse("pages/entities.html", context)


@router.get("/settings", response_class=HTMLResponse)
def settings(request: Request):
    require_access(request, "page.settings")
    context = base_context(
        request,
        "settings",
        "Editors and permission matrix",
        "Code editors and form controls with role gating",
    )
    return templates.TemplateResponse("pages/settings.html", context)


@router.get("/telemetry", response_class=HTMLResponse)
def telemetry(request: Request):
    require_access(request, "page.telemetry")
    context = base_context(
        request,
        "telemetry",
        "Charts and feed",
        "Animated graphs and telemetry timeline",
    )
    return templates.TemplateResponse("pages/telemetry.html", context)


@router.get("/api/ui/overview")
def api_overview(request: Request):
    require_access(request, "page.dashboard")
    return {
        "metrics": {
            "requests": {"value": "12.4k", "trend": "+3.4%"},
            "active_users": {"value": "982", "trend": "+1.1%"},
            "errors": {"value": "0.12%", "trend": "-0.03%"},
            "latency_p95": {"value": "164ms", "trend": "-12ms"},
        }
    }


@router.get("/api/ui/services")
def api_services(request: Request):
    require_access(request, "page.dashboard")
    return {
        "services": [
            {"name": "api-gateway", "status": "ok", "version": "2.6.1"},
            {"name": "events-worker", "status": "warn", "version": "2.5.9"},
            {"name": "billing-sync", "status": "ok", "version": "1.9.4"},
        ]
    }


@router.get("/api/ui/health")
def api_health(request: Request):
    require_access(request, "page.dashboard")
    return {
        "checks": [
            {"name": "postgres", "status": "ok"},
            {"name": "redis", "status": "ok"},
            {"name": "message queue", "status": "warn"},
        ]
    }


@router.get("/api/ui/entities")
def api_entities(request: Request):
    require_access(request, "page.entities")
    return {
        "entities": [
            {"name": "Zone Alpha", "type": "zone", "devices": 18},
            {"name": "Zone Beta", "type": "zone", "devices": 12},
            {"name": "Greenhouse South", "type": "cluster", "devices": 21},
        ]
    }


@router.get("/api/ui/telemetry")
def api_telemetry(request: Request):
    require_access(request, "page.telemetry")
    return {
        "series": [42, 48, 45, 62, 58, 73, 69, 81, 78, 87],
        "x_labels": ["10:00", "10:05", "10:10", "10:15", "10:20", "10:25", "10:30", "10:35", "10:40", "10:45"],
        "x_title": "X (time)",
        "y_unit": "%",
        "bars": [
            {"label": "cpu", "value": 74},
            {"label": "ram", "value": 61},
            {"label": "disk", "value": 88},
            {"label": "net", "value": 52},
        ],
        "events": [
            {"time": "10:41:08", "message": "Zone Alpha temp raised to 24.8C"},
            {"time": "10:39:21", "message": "Worker queue retry count exceeded threshold"},
            {"time": "10:35:47", "message": "Telemetry snapshot committed"},
        ],
    }


@router.get("/api/ui/config/json")
def api_config_json(request: Request):
    require_access(request, "page.settings")
    return {
        "content": '{\n  "theme": "ios-light",\n  "widgets": ["chart", "editor", "notices"],\n  "animations": true\n}'
    }


@router.put("/api/ui/config/json")
def api_save_json(request: Request, payload: dict):
    require_access(request, "page.settings")
    return {"ok": True, "saved": len(payload.get("content", ""))}


@router.get("/api/ui/config/env")
def api_config_env(request: Request):
    require_access(request, "editor.env")
    return {
        "content": "APP_ENV=dev\nLOG_LEVEL=debug\nFEATURE_EXPERIMENTAL_WIDGETS=true\n"
    }


@router.put("/api/ui/config/env")
def api_save_env(request: Request, payload: dict):
    require_access(request, "editor.env")
    return {"ok": True, "saved": len(payload.get("content", ""))}


@router.post("/api/ui/actions/restart-all")
def api_restart_all(request: Request):
    require_access(request, "action.restart")
    return {"ok": True, "message": "restart queued"}


@router.post("/api/ui/actions/reboot-host")
def api_reboot_host(request: Request):
    require_access(request, "action.reboot")
    return {"ok": True, "message": "reboot queued"}


app.include_router(router)
