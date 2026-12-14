# Changelog

## 0.6.0

- New read tool `project_budget_status` (`timelog_project_budget_status`): the projects close to or over their hour
  budget, from TimeLog's project list (REST v2, `GET /api/v2/projects`, one unpaged list of what the token's user may
  see) with each project's `BudgetWorkHours` and `ProjectActualHours`. Fixed form (`outputSchema`): `complete`,
  `minShare`, `projectCount`, `withBudgetCount`, `withoutBudgetCount`, `overBudgetCount`, `nearBudgetCount`,
  `rowsTotal` and `rows` (`projectId`, `name`, `number`, `customerName`, `projectManagerName`, `statusName`,
  `budgetHours`, `actualHours`, `remainingHours`, `share`), highest share first. Input: `projectManagerId` (employee
  ID), `includeInactive` (default false: active projects only), `minShare` (default 0.8) and `limit` (default 10, at
  most 50). Hours only; no amounts, rates or prices.

## 0.5.0

- `time_summary` and `timesheet_status` answer in a fixed form (MCP `outputSchema`, `src/timelog/outputs.ts`), declared
  on the MCP server's tools and as `outputSchema` in `timelogToolCatalog` and `timelogGatewayTools`, so a host can check
  each answer and build a card from it. A successful call returns the data as `structuredContent` too; an answer that
  does not fit is given as text only, behind a note that the call succeeded.
- `time_summary`: `period: { from, to }`, `timeZone` (null: TimeLog's REST API does not give one), `complete` (false
  when TimeLog reports more than 40 pages of 500; replaces `incomplete: true`), `totalHours`, `billableHours`,
  `nonBillableHours`, `absenceHours`, `registrationCount`, `projectCount`, and rows `projects` (with number, customer,
  billable hours and registrations), `tasks` and `days` (with billable hours and absence). Ids are strings and a
  missing name is `null`. Each registration's hours are taken in whole hundredths and every sum is made in
  hundredths, so billable, not billable and absence add up to the total. Billable hours are never counted above the
  hours of a registration, and absence is never billable. Replaces `fromDate`, `toDate`, `registrations`, `byProject`, `byTask` and `byDay`.
- `timesheet_status`: `period`, `complete` (false when TimeLog reports more employees than it sent),
  `employeeCount`, `weekCount`, `statusCounts` (weeks per TimeLog status code) and `employees` by name, each with
  `employeeId`, `name`, `initials`, `departmentName`, `managerName`, `managerInitials` and `weeks` (`weekNumber`,
  `status`, `startDate`, `endDate` as `YYYY-MM-DD`) in date order. Replaces TimeLog's field names in the answer.

## 0.4.0

- Gateway: changes are made as the person the host names. A host passes
  `actAs: { email }` (the template's shared shape, `src/act-as.ts`) in the
  call context; every write tool then first finds exactly one active TimeLog
  user with that email (every page of `GET /api/v1/user`, as the token's user,
  compared case-insensitively) and is made for that user: `register_time`
  sends their `UserID` (an `employeeId` for someone else is refused,
  `OTHER_EMPLOYEE`), `update_time` changes only their own registration
  (`NOT_OWN_REGISTRATION`), and `create_task` and `create_project`, which have
  no user field in TimeLog and are recorded as created by the token's user,
  run only when the person is the token's user (`CREATED_BY_KEY_USER_ONLY`
  otherwise). No such user, more than one, a user list longer than 20 pages
  of 500, or one TimeLog does not give whole (no paging, an empty page before
  the last, a record count that does not match): nothing is sent,
  `actAsRefused: 'no_user'`. TimeLog refusing the user list (403):
  `actAsRefused: 'not_permitted'`. A malformed `actAs`: `invalid`. Never a
  fallback to the token's user for a change; the email is never audited or
  returned. The catalog's write tools declare the lookup first in `upstream`.
- Reads with `actAs`: TimeLog's period reads of time
  (`time-tracking-item/get-by-date`) have no user parameter and return only
  the token user's own time, so `list_time_registrations` and `time_summary`
  run only when the person is the token's user (`GET /api/v1/user/me`), and
  are refused with `OWN_TIME_ONLY` otherwise. `get_time_registration` returns
  only the person's own registration. Other reads run as the token's user.

## 0.3.1

- Licensor and copyright holder corrected to Borgels Services ApS in `LICENSE`,
  `NOTICE` and `CONTRIBUTING.md`. The license is unchanged (FSL-1.1-ALv2).

## 0.3.0

- License changed from Apache-2.0 to the Functional Source License, Version 1.1,
  ALv2 Future License (FSL-1.1-ALv2). You may read, run, modify and use the code
  internally and contribute changes; offering it as a competing commercial
  product or service is not allowed. Each version becomes Apache-2.0 two years
  after its release. Versions released before 0.3.0 remain under Apache-2.0
  (see `NOTICE`).

## 0.2.0

- Gateway error results carry failure metadata: when the upstream API
  answered with an HTTP error, the result has `failure: { httpStatus,
  requestId? }`, so a host can count failures by status without reading
  their text. `requestId` is the vendor's own id from a response header
  (`REQUEST_ID_HEADERS`: the common request-id headers), kept only
  when it is a hex id of 8 to 64 characters (one run of hex digits,
  or groups of four or more joined by single hyphens, as in a UUID) and does not hold the
  shape of a personal number. It is checked again after redaction, so an id
  that shared a piece with the key is dropped. Never the body, the vendor's
  error code or message. The shared helpers are in `src/errors.ts`
  (`vendorRequestId`, `requestIdFrom`, `failureMetadata`).

## 0.1.0

- First release: tools for the TimeLog REST API (v1) with a personal access
  token, built from the MCP server template. Reads of projects, project
  templates, tasks, customers, employees, the token user's time
  registrations, a time summary and weekly timesheet status; writes that
  register and correct time and create tasks and projects. Period reads
  read every page before they sum.
- Results are reduced to a list of fields per object: no amounts, hourly
  rates, cost prices or salaries, and absence without its code, name or
  comment. Nothing deletes.
- Gateway (`./gateway`) in the template's shape: explicit credentials (token
  and account address), key admission, instance policy from the host, call
  scopes, the sink check and a frozen tool catalog with the upstream requests
  of each tool.
