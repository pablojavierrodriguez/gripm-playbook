---
name: python-api
description: FastAPI and Pydantic v2 backend engineering standards covering strict type hints (mypy/pyright), boundary models, async vs sync I/O safety, and pytest + httpx testing invariants. Use when building or reviewing Python API services.
---

# Python API

High-reliability engineering standards for FastAPI, Pydantic v2, strict typing, and async-safe Python backends.

---

## 1. Pydantic v2 Boundary Models

- **Validate at every boundary:** All request bodies, query parameters, path params, settings (`pydantic-settings`), and external API payloads enter through explicit `BaseModel` schemas.
- **Prevent silent coercion & extra fields on strict inputs:** Use `model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)` on command/write DTOs when unexpected fields should fail loudly (`422`), and use `Field(...)` constraints (`min_length`, `gt`, `max_length`).
- **Separate input, domain, and response models:** Never return ORM/SQLAlchemy models directly from route handlers without an explicit `response_model=...` DTO (with `ConfigDict(from_attributes=True)`), preventing accidental leakage of internal columns or lazy-load `DetachedInstanceError`.
- **Use Pydantic v2 APIs only:** Prefer `model_validate`, `model_dump`, `@field_validator`, and `@model_validator` over deprecated v1 `.parse_obj()`, `.dict()`, or `@validator`.

---

## 2. Strict Type Hints (`mypy` / `pyright`)

- **Run `mypy --strict` or `pyright` in standard/strict mode** across application and test modules.
- **Zero bare `Any` or blind `# type: ignore`:** Use `object` or `Protocol` / `TypedDict` / `TypeVar` for polymorphic boundaries; if an external untyped library requires suppression, attach the narrow error code (`# type: ignore[import-untyped]`) and reason.
- **Explicit return types and `Annotated` FastAPI dependencies:**

```python
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field

class CreateItemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=120)

class ItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str

router = APIRouter(prefix="/items", tags=["items"])

@router.post("", response_model=ItemResponse, status_code=status.HTTP_201_CREATED)
async def create_item(
    payload: CreateItemRequest,
    service: Annotated[ItemService, Depends(get_item_service)],
) -> ItemResponse:
    return await service.create(payload)
```

---

## 3. Async vs. Sync I/O Safety

Blocking the asyncio event loop stalls every concurrent request in the worker process:

- **Never call blocking I/O inside `async def`:** Prohibited inside `async def` routes or background tasks: `requests`, `urllib.request`, `time.sleep()`, synchronous DB drivers (`psycopg2`, sync `sqlite3`), or heavy CPU-bound loops.
- **Use native async libraries** (`httpx.AsyncClient`, `asyncio.sleep()`, `asyncpg`, `sqlalchemy.ext.asyncio`) in `async def` functions, with explicit timeouts (`httpx.Timeout(10.0)`).
- **Use plain `def` endpoints or `anyio.to_thread.run_sync`** when calling an unavoidable synchronous SDK so FastAPI/AnyIO dispatches it to the worker threadpool instead of blocking the event loop.
- **Manage shared clients via `lifespan`:** Create and close HTTP client pools and DB engines in FastAPI's `@asynccontextmanager async def lifespan(app: FastAPI)` instead of per-request client creation or deprecated `@app.on_event`.

---

## 4. `pytest` + `httpx` Testing Invariants

- **Test ASGI routes in-process without binding live sockets:** Use `httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")` with `pytest-asyncio` / `anyio`.
- **Clean up `app.dependency_overrides` in fixtures:** Always reset `app.dependency_overrides.clear()` in a `yield` fixture teardown so overrides never bleed across tests.
- **Isolate state and enforce timeouts:** Roll back DB transactions or use isolated temp directories per test; configure bounded timeouts (`pytest-timeout` or `httpx.Timeout`) and close lifespan resources cleanly.
