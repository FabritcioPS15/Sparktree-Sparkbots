# Propuesta de versionado de funciones RPC (Seguridad multi-tenant)

Fase I6 — Documento de propuesta. **No ejecuta cambios en producción.**

## Estado actual

Las funciones RPC críticas del onboarding multi-tenant **ya están versionadas**
en `database/migrations/009_onboarding_invitations_notifications.sql`:

| Función | Archivo | SECURITY DEFINER | EXECUTE |
|---|---|---|---|
| `provision_organization` | `009_onboarding_invitations_notifications.sql` | sí (`SET search_path = public`) | solo `service_role` |
| `accept_organization_invitation` | `009_onboarding_invitations_notifications.sql` | sí | solo `service_role` |
| `update_organization_member_role` | `009_onboarding_invitations_notifications.sql` | sí | solo `service_role` |

Otras RPCs versionadas: `reserve_organization_usage` (010), `create_organization_subscription` / `enforce_organization_resource_limit` / `get_organization_resource_limit` (011), `match_documents`, `pending_reply_conversation_count`, `increment_template_usage`.

## Controles verificados en las definiciones

- `update_organization_member_role`: whitelist de rol (`admin|staff|agent` — `super_admin` no asignable por esta vía), `FOR UPDATE` sobre membresías de la org, verifica que el objetivo pertenezca a `p_organization_id` y esté `active`, e impide dejar la org sin administradores.
- `accept_organization_invitation`: valida hash del token, estado `pending`, expiración, organización `active`; el rol proviene de la invitación (whitelist aplicada en creación); `FOR UPDATE` evita doble aceptación.
- Ambas revocan `EXECUTE` de `PUBLIC` y solo la otorgan a `service_role` → el backend (service key) es el único llamador; la autorización del caller la aplica la capa de aplicación (`team.manage` + guard de jerarquía de I5 en `organization.service.ts`).

## Convención propuesta

1. **Todo cambio a una RPC existente** debe publicarse como nueva migración `NNN_descripcion.sql` con `CREATE OR REPLACE FUNCTION` + `REVOKE/GRANT` reafirmados (nunca editar una migración ya aplicada).
2. Las migraciones se numeran secuencialmente; la siguiente disponible es **`014`**.
3. Toda RPC `SECURITY DEFINER` debe declarar `SET search_path = public` y terminar con `REVOKE ALL ... FROM PUBLIC; GRANT EXECUTE ... TO service_role;` salvo que exista una razón documentada para `authenticated`.
4. Antes de aplicar en producción, ejecutar las funciones con datos de prueba en un proyecto Supabase de staging.

## Pendiente (requiere acceso a Supabase)

- Confirmar que las funciones desplegadas en producción coinciden byte a byte con `009` (deriva de esquema).
- Verificar que no existan sobrecargas adicionales (`update_organization_member_role` con otra firma) creadas manualmente.
- Considerar defensa en profundidad: que `update_organization_member_role` acepte `p_actor_id` y verifique en BD que el actor tenga `team.manage` efectivo, en lugar de depender solo de la capa de aplicación.
