export {
  getCurrentUserAccessContext,
  requireAdminSessionContext,
  requireCrpSubmissionActionContext,
  requireProfessionalActionContext,
  requireProfessionalWorkspaceAccess,
  type CurrentUserAccessContext,
} from "@/modules/authentication/application/professional-access.application";
export { getAdminEmails, isAdminEmail, parseAdminEmails } from "@/modules/admin/domain/admin-auth";
