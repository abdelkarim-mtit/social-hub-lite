import { SetMetadata } from "@nestjs/common";
import type { WorkspaceRole } from "@shl/database";

// Restricts a route to the given workspace roles. Enforced by RolesGuard.
export const ROLES_KEY = "roles";
export const Roles = (...roles: WorkspaceRole[]) => SetMetadata(ROLES_KEY, roles);
