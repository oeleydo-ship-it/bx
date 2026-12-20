# Workflow Automation

Ordered, in-app approval workflows for documents and Client Portal requests, scoped to one workspace.

## Setup

1. Run the migration: `php artisan migrate`.
   It creates the `workflows`, `workflow_steps`, `workflow_runs`, `workflow_run_steps` and `workflow_run_events` tables. It also switches the `workflow-automation` application from Coming Soon to Active.
   On a plan that has no `app.workflow-automation` entitlement row yet, it adds one: enabled on Professional and Business, disabled on Free and Starter. Rows that already exist are left alone.
2. Change which plans include it under **Super Admin → Plans → Edit → Workflow Automation**.
3. Nothing else is required. The app uses no queue, mail or external service. Approvers are notified only through the in-app notifications (`database` channel).

To roll back, run `php artisan migrate:rollback --step=1`. This drops the tables and sets the app back to Coming Soon.

## Concepts

| Term | Meaning |
| --- | --- |
| Workflow | A definition with a name, description, trigger, optional conditions and 1–10 ordered steps. Its status is `draft`, `active` or `paused`. |
| Step | A name, one approver from the workspace, and an optional due period in days. |
| Run | One pass of a workflow over one document or one document request. Its status is `in_progress`, `approved`, `rejected`, `cancelled` or `failed`. |
| Audit trail | Every run records its own events: started, step assigned, approved or rejected (with the comment), cancelled, failed, retried. Closing outcomes are also written to the platform audit log as `workflow.run_*`, and definition changes as `workflow.created`, `workflow.updated`, `workflow.active` and `workflow.paused`. |

## Triggers

| Trigger | Fires when |
| --- | --- |
| Manual | Someone clicks **Start on a document** on an active workflow. |
| Document uploaded | A document is created with source `documents` (Documents upload) or `client_portal` (client upload) and matches the conditions. Documents from PDF tools, generators and other sources do not fire it. A workflow with this trigger can also be started manually. |
| Request completed | A document request's status changes to `completed`. |

- **Conditions** (document triggers only): a folder, and/or a list of file extensions such as `pdf, docx`. Leave both empty to match every document.
- **Timing:** triggers run after the upload or status change has been committed. An upload that fails never starts a run, and an error inside a workflow is logged without affecting the upload or the request.

## Usage

1. **Workflows → New workflow.** Choose a trigger and conditions, then add steps. The workflow is saved as a **draft** and starts nothing.
2. **Activate.** Activation is refused unless every step's approver is still a workspace member who can view documents.
3. **My reviews** lists the steps waiting on you, most urgent first. Open one, then approve, or reject with a required comment.
   - Approving moves the run to the next step, or marks it approved after the last step.
   - Rejecting closes the run and skips the remaining steps.
4. **Runs** lists every run in the workspace, filterable by status. The run page shows the steps, the comments and the audit trail.
5. **Pause** stops a workflow from starting new runs, manually or from triggers. Runs already in progress continue, and their approvers can still decide.
6. **Edit** applies only to runs started afterwards. Each run keeps a copy of the steps it started with.

## Rules enforced on the server

- **Workspace isolation.** Every query is scoped to the current workspace. Another workspace's workflows, runs and documents return 404, and a document from another workspace cannot be chosen.
- **Who can manage workflows.** Creating, editing, activating, pausing and retrying require `organization.manage` (owners and administrators).
- **Who can use the app.** Opening it and starting runs require access to the app: the plan entitlement plus `documents.view`.
- **Who can cancel.** The person who started the run, or a workspace manager.
- **Approvers.** An approver must be a workspace member with `documents.view`. Only the assigned approver of the step that is currently waiting can decide it. Each step accepts one decision; double submissions are refused.
- **No duplicate runs.** One workflow can have only one open run per document or request. A unique `active_key` column and a row lock both enforce this. Starting again returns the existing run, and a new run is possible once the previous one closes.
- **Failure and retry.** A step whose approver has left the workspace, or lost access, puts the run into `failed` with a clear message instead of leaving it stuck. Fix the workflow, then click **Retry**, which rebuilds the run from the workflow's current steps.
- **Plan and app gating.** Automatic triggers do nothing when the workspace's plan does not include the app or the app is switched off. The pages return the standard Upgrade Required screen.

## Limitations (first release)

- One approver per step. There are no groups, "any of" or parallel steps.
- Due dates are shown and sorted, but nothing escalates or reminds when one passes.
- Nothing is emailed, and no external service is called.
- Conditions are limited to folder and file type. There is no client, tag or metadata routing.
- The outcome of a run does not change the document or request itself. Approval is recorded only in the run.
