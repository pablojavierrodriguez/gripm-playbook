# Stack Pack: Python API

Optional skill for backend services built with **Python**, **FastAPI**, **Pydantic v2**, and **pytest**. Not installed by default: these are Python API boundary, typing, async I/O, and testing recipes, not part of the core agnostic framework.

## Included Skills

| Skill | Applies When |
| :--- | :--- |
| `python-api` | Building or reviewing FastAPI/Pydantic v2 endpoints, type hints (`mypy`/`pyright`), async I/O safety, or `pytest` + `httpx` tests. |

## Installation

```bash
node scripts/sync-playbook.mjs --stack python-api
```

## Expected Dependencies

This stack pack applies to Python API projects configured with:

- `pyproject.toml`, `requirements.txt`, or `Pipfile`
- FastAPI / Starlette / Litestar + Pydantic v2 + `pytest` + `httpx`
