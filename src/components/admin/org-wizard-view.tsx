'use client'

import { OrgWizardForm } from '@/components/admin/org-wizard-form'

/**
 * Payload admin view wrapper for the create-organization wizard.
 * Registration (coordinator-owned, payload.config.ts) — add inside
 * `admin.components.views`:
 *
 *   createOrganization: {
 *     Component: '@/components/admin/org-wizard-view',
 *     path: '/create-organization',
 *   },
 *
 * Default export, following the existing admin views
 * (OverviewView, ImportQuestions). SuperAdmin-only: the Payload
 * admin panel itself only loads for superAdmins (access.admin on
 * the users collection), and the wizard's endpoint re-checks the
 * role server-side.
 */
export default function OrgWizardView() {
  return <OrgWizardForm />
}
