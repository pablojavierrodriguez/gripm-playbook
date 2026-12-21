---
id: PLAY-099
title: "Detector headless de Spec-to-Code Drift entre documentacion viva (ADRs, reglas, tareas) y arbol de codigo"
status: done
releasedAt: "v3.1.0"
created_date: '2026-11-26'
updated_date: '2026-12-20'
labels:
  - "audit-repo"
  - "drift"
  - "architecture"
  - "gates"
dependencies: []
priority: medium
type: feature
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
El dolor principal reportado por usuarios de agentes que migran a compiladores de especificaciones (como SpecForge Core) es el Spec-to-Code Drift: los archivos Markdown de arquitectura, ADRs, reglas de dominio y tareas citan rutas, scripts o modulos que luego se renombran o eliminan en el codigo sin que ningun chequeo avise. Incluso en Gripm exigimos en docs/adr/README.md que toda ruta o comportamiento citado siga siendo cierto en el codigo, pero hoy esa invariante depende de disciplina humana.

### Exploratory Scope & Architecture Sketch
- **Detector Zero-DSL de Drift en `audit-engine.mjs` (`playbook audit-repo`):**
  - Escanear documentos vivos del repositorio (`docs/adr/*.md` en estado vigente, `docs/ARCHITECTURE.md`, `.agents/rules/*.md`, `DOMAIN.md` y tareas activas en `doing` / `review`) y contrastarlos contra hechos reales extraidos del arbol de codigo:
    1. Rutas relativas de archivos y directorios existentes en disco.
    2. Scripts invocados (`npm run <script>`) contra `package.json`.
    3. Exportaciones o simbolos principales opcionales cuando se referencian explicitamente.
- **Contraste Opcional de Alcance en `gate-qa`:** Si una tarea declara `files` / `touches` en su frontmatter YAML, contrastar al certificar (`review -> ready`) si el `git diff` omitio los modulos declarados o toco zonas fuera de alcance sin actualizar la especificacion.
- **Integracion Downstream con `@gripm/board`:** Al integrarse en `audit-engine.mjs`, `gripm_get_repo_health` hereda automaticamente la telemetria de drift para agentes y Cockpit Web.
- **Nota:** Registrado en `ideas` pendiente de Gate R1 y articulado con la estrategia liviana de grafos de conocimiento en Gripm.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 audit-engine.mjs (playbook audit-repo) detecta referencias rotas en documentacion viva (ADRs, ARCHITECTURE.md, .agents/rules/*.md, DOMAIN.md y tareas activas en doing/review) hacia rutas de archivos o scripts de package.json inexistentes, emitiendo diagnosticos tipificados sin requerir ningun DSL externo.
- [x] #2 Se soporta opcionalmente en el frontmatter de tareas declarar rutas esperadas (scope / files) para que gate-qa contraste de forma consultiva o estricta la deriva entre el alcance especificado y el git diff real.
- [x] #3 El diagnostico de drift se expone en formato legible y --format json para consumo directo desde gripm_get_repo_health en @gripm/board.
- [x] #4 Tests headless cubren enlaces rotos, scripts renombrados, falsos positivos en bloques de ejemplo y npm run check:all pasa con codigo 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Disenar en Gate R1 las heuristicas de extraccion de rutas y comandos en Markdown evitando falsos positivos sobre snippets ilustrativos o ADRs marcados como Reemplazado / Obsoleto.
2. Implementar el modulo scripts/lib/drift-detector.mjs (< 350 LOC) e integrarlo en scripts/audit-engine.mjs (salida terminal y --format json).
3. Incorporar chequeo opcional de scope/files vs git diff en gate-qa.mjs.
4. Agregar suite de tests con fixtures de deriva real y verificar npm run check:all.
<!-- SECTION:PLAN:END -->
