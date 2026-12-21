---
id: PLAY-098
title: "Codigos de error canonicos (GATE-XXX y SLOP-XXX), salida JSON y comando playbook explain"
status: done
releasedAt: "v3.1.0"
created_date: '2026-11-26'
updated_date: '2026-12-20'
labels:
  - "gates"
  - "cli"
  - "diagnostics"
  - "dx"
dependencies: []
priority: medium
type: feature
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Al auditar herramientas de compilacion de especificaciones para agentes (feedback de comunidad sobre SpecForge explain), destaca una ventaja ergonomica clara para LLMs: cuando una transicion o invariante falla, devolver un codigo determinista estable (ej. GATE-002) mas un comando de explicacion puntual consume muchos menos tokens y evita ambiguedades frente a mensajes libres en prosa. Hoy audit-ux ya cuenta con UX-001..UX-020, pero gate-qa.mjs, task-inspection.mjs y anti-slop.mjs aun devuelven strings descriptivos sin codigos canonicos ni salida JSON estructurada.

### Exploratory Scope & Architecture Sketch
- **Catalogo Canonico de Codigos:** Tipificar las violaciones de maquina de estados e higiene de diff:
  - `GATE-001`: estado actual invalido para la transicion solicitada.
  - `GATE-002`: violacion de anti-self-certification (`claimed_by` coincide con actor certificador).
  - `GATE-003`: criterios de aceptacion sin tildar o bloque AC malformado.
  - `GATE-004`: dependencias declaradas inexistentes o fuera de `ready`/`done`.
  - `GATE-005`: inconsistencia `done` sin `releasedAt` o `blocked`/`dismissed` sin razon.
  - `SLOP-001..N`: evasiones de tipos (`as unknown as`), supresiones de linter o violaciones de presupuesto LOC en modo estricto.
- **Explicabilidad bajo Demanda (`playbook explain <CODE>`):** Comando liviano sin red que devuelve causa raiz, ejemplo de fallo y remediacion exacta para agentes y humanos, mas soporte `--format json` en `playbook gate` y `playbook verify`.
- **Nota:** Registrado en `ideas` pendiente de refinamiento Gate R1 y alineacion con el gatekeeper de `gripm-mcp` en `@gripm/board`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 Todas las fallas de gate-qa.mjs, task-inspection.mjs y anti-slop.mjs emiten un codigo canonico estable e inmutable (ej. GATE-001..GATE-010, SLOP-001..SLOP-005) tanto en salida humana como en modo --format json.
- [x] #2 El CLI expone npx @gripm/playbook explain <CODE> (y --list-codes) devolviendo la regla violada, el invariante de STATE_MACHINE asociado y los pasos exactos de remediacion en menos de 20 lineas.
- [x] #3 validate-repo.mjs verifica mecanicamente que no existan codigos duplicados ni reglas huerfanas entre el catalogo de codigos y la documentacion de qa-auditor.
- [x] #4 La suite npm run check:all pasa con codigo 0 incluyendo tests unitarios para salida JSON y playbook explain.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Definir el catalogo declarativo de codigos GATE-XXX y SLOP-XXX en un modulo dedicado bajo scripts/lib/ (< 250 LOC).
2. Refactorizar inspectTask, checkDoneReleaseConsistency e inspectDiffText para emitir objetos estructurados { code, message, file, hint } preservando compatibilidad legible en terminal.
3. Agregar soporte --format json en gate-qa.mjs y el subcomando playbook explain <CODE> en scripts/lib/cli-router.mjs.
4. Sumar validacion de paridad en scripts/validate-repo.mjs y tests unitarios en tests/.
<!-- SECTION:PLAN:END -->
