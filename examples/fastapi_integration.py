from pathlib import Path

from fastapi import APIRouter, FastAPI
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.requests import Request

ROOT = Path(__file__).resolve().parent.parent

app = FastAPI(title="nettovvx Admin UI Demo")
router = APIRouter()
templates = Jinja2Templates(directory=str(ROOT / "templates"))

app.mount("/assets", StaticFiles(directory=str(ROOT / "assets")), name="assets")

NAV_ITEMS = [
    {
        "id": "dashboard",
        "href": "/",
        "label": "Система",
        "icon": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 13h8V3H3v10zm10 8h8v-6h-8v6zm0-18v8h8V3h-8zM3 21h8v-6H3v6z"/></svg>',
    },
    {
        "id": "entities",
        "href": "/entities",
        "label": "Сущности",
        "icon": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/></svg>',
    },
    {
        "id": "settings",
        "href": "/settings",
        "label": "Настройки",
        "icon": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 15a3 3 0 100-6 3 3 0 000 6z"/></svg>',
    },
    {
        "id": "telemetry",
        "href": "/telemetry",
        "label": "Телеметрия",
        "icon": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 12h4l3 7 4-14 3 7h4"/></svg>',
    },
]


def base_context(request: Request, page_id: str, page_title: str):
    return {
        "request": request,
        "ui_title": "nettovvx Admin UI",
        "brand_name": "nettovvx",
        "brand_subtitle": "Admin UI Starter",
        "nav_items": NAV_ITEMS,
        "nav_section": page_id,
        "page_id": page_id,
        "page_title": page_title,
        "page_description": "Переиспользуемый интерфейс для админ-панелей",
    }


@router.get("/", response_class=HTMLResponse)
def dashboard(request: Request):
    return templates.TemplateResponse("pages/dashboard.html", base_context(request, "dashboard", "Система"))


@router.get("/entities", response_class=HTMLResponse)
def entities(request: Request):
    return templates.TemplateResponse("pages/entities.html", base_context(request, "entities", "Сущности"))


@router.get("/settings", response_class=HTMLResponse)
def settings(request: Request):
    return templates.TemplateResponse("pages/settings.html", base_context(request, "settings", "Настройки"))


@router.get("/telemetry", response_class=HTMLResponse)
def telemetry(request: Request):
    return templates.TemplateResponse("pages/telemetry.html", base_context(request, "telemetry", "Телеметрия"))


@router.get("/api/ui/overview")
def api_overview():
    return {"metrics": {"cpu": "12%", "ram": "480MB", "zones": 6}}


@router.get("/api/ui/services")
def api_services():
    return {
        "services": [
            {"name": "nettovvx-web", "status": "running"},
            {"name": "nettovvx-worker", "status": "running"},
            {"name": "rabbitmq-server", "status": "running"},
        ]
    }


@router.get("/api/ui/health")
def api_health():
    return {
        "checks": [
            {"name": "rabbitmq", "status": "ok", "message": "queue reachable"},
            {"name": "drivers", "status": "ok", "message": "all loaded"},
        ]
    }


@router.get("/api/ui/entities")
def api_entities():
    return {
        "entities": [
            {"name": "zone-1", "type": "zone", "meta": {"devices": 8, "rules": 2}},
            {"name": "zone-2", "type": "zone", "meta": {"devices": 8, "rules": 2}},
        ]
    }


@router.get("/api/ui/telemetry")
def api_telemetry():
    return {
        "records": [
            {
                "name": "zone-1",
                "timestamp": "2026-03-13T10:00:00Z",
                "values": {"temp": "25.7", "hum": "52%", "ec": "1.28"},
            }
        ]
    }


@router.get("/api/ui/config/json")
def api_config_json():
    return {"content": '{"sample": true}'}


@router.put("/api/ui/config/json")
def api_save_json(payload: dict):
    return {"ok": True, "size": len(payload.get("content", ""))}


@router.get("/api/ui/config/env")
def api_config_env():
    return {"content": "APP_ENV=dev\nLOG_LEVEL=info\n"}


@router.put("/api/ui/config/env")
def api_save_env(payload: dict):
    return {"ok": True, "size": len(payload.get("content", ""))}


@router.post("/api/ui/actions/restart-all")
def api_restart_all():
    return {"ok": True}


@router.post("/api/ui/actions/reboot-host")
def api_reboot_host():
    return {"ok": True}


app.include_router(router)
