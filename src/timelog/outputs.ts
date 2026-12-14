import { z } from 'zod/v4';

/**
 * The fixed answer forms (MCP outputSchema) of the tools that have one. The handler maps TimeLog's response into exactly
 * this shape, so a host and the AI read hours, dates and totals the same way every time. Conventions:
 *
 * - Hours as decimal hours (`hours`, for example 12.5), rounded to hundredths. TimeLog's own unit; never minutes.
 * - Dates as ISO 8601 dates (YYYY-MM-DD). TimeLog's REST API gives dates without a zone and no time zone of the
 *   account, so `timeZone` is null.
 * - A value TimeLog did not give is `null`, never left out.
 * - Ids as strings, even though TimeLog uses numbers.
 * - Totals cover the whole period read, not a page; `complete` is false when not all of it could be read.
 * - Rows come most important first (most hours; for timesheets, by name), with the system's name as text.
 * - Statuses are TimeLog's own codes, as TimeLog sends them, never translated.
 */

const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const date = () => z.string().regex(ISO_DATE);
const hours = () => z.number().min(0);
const count = () => z.number().int().min(0);
const id = () => z.string().nullable();
const name = () => z.string().nullable();

const periodShape = z.strictObject({
  from: date().describe('First day of the period, YYYY-MM-DD.'),
  to: date().describe('Last day of the period, YYYY-MM-DD (included).'),
});

/** The answer of timelog_time_summary. Strict: a field the handler does not map is a bug, not data. */
export const timeSummaryOutputShape = {
  period: periodShape.describe('The period the answer covers (both days included).'),
  timeZone: z.string().nullable().describe("The account's time zone; null, as TimeLog's REST API does not give it."),
  complete: z
    .boolean()
    .describe('False when TimeLog reported more of the period than is read (more than 40 pages of 500); the totals then cover only what was read.'),
  totalHours: hours().describe('All registered hours in the period, absence included.'),
  billableHours: hours().describe('Billable hours.'),
  nonBillableHours: hours().describe('Hours worked that are not billable (total minus billable minus absence).'),
  absenceHours: hours().describe('Absence as one sum, without its reason.'),
  registrationCount: count().describe('Registrations in the period, absence included.'),
  projectCount: count().describe('Projects with hours in the period (every row in projects).'),
  projects: z
    .array(
      z.strictObject({
        projectId: id().describe('ProjectID.'),
        name: name().describe('Project name.'),
        number: name().describe('Project number.'),
        customerName: name().describe('Customer name.'),
        hours: hours().describe('Hours on the project.'),
        billableHours: hours().describe('Billable hours on the project.'),
        registrationCount: count().describe('Registrations on the project.'),
      }),
    )
    .describe('Hours per project, most hours first. Absence is not on a project.'),
  tasks: z
    .array(
      z.strictObject({
        taskId: id().describe('TaskID.'),
        name: name().describe('Task name.'),
        projectId: id().describe('ProjectID of the task.'),
        projectName: name().describe('Project name.'),
        hours: hours().describe('Hours on the task.'),
        billableHours: hours().describe('Billable hours on the task.'),
      }),
    )
    .describe('Hours per task, most hours first.'),
  days: z
    .array(
      z.strictObject({
        date: date().describe('The day, YYYY-MM-DD.'),
        hours: hours().describe('All hours that day, absence included.'),
        billableHours: hours().describe('Billable hours that day.'),
        absenceHours: hours().describe('Absence that day.'),
      }),
    )
    .describe('Hours per day with registrations, in date order.'),
};

/** The answer of timelog_timesheet_status. */
export const timesheetStatusOutputShape = {
  period: periodShape.describe('The period asked for (both days included).'),
  complete: z.boolean().describe('False when TimeLog reported more employees than it sent.'),
  employeeCount: count().describe('Employees in the answer (every row in employees).'),
  weekCount: count().describe('Weeks in the answer, over all employees.'),
  statusCounts: z
    .array(
      z.strictObject({
        status: z.string().nullable().describe("TimeLog's timesheet status code, as TimeLog sends it; null when a week has none."),
        weeks: count().describe('Weeks with this status, over all employees.'),
      }),
    )
    .describe('Weeks per status, most weeks first.'),
  employees: z
    .array(
      z.strictObject({
        employeeId: id().describe('UserID.'),
        name: name().describe('Display name.'),
        initials: name().describe('Initials.'),
        departmentName: name().describe('Department.'),
        managerName: name().describe('Manager (display name).'),
        managerInitials: name().describe("Manager's initials."),
        weeks: z
          .array(
            z.strictObject({
              weekNumber: z.number().int().nullable().describe('Week number.'),
              status: z.string().nullable().describe("TimeLog's timesheet status code, as TimeLog sends it."),
              startDate: date().nullable().describe('First day of the week, YYYY-MM-DD.'),
              endDate: date().nullable().describe('Last day of the week, YYYY-MM-DD.'),
            }),
          )
          .describe('One row per week, in date order.'),
      }),
    )
    .describe('One row per employee, by name.'),
};

/** The answer of timelog_project_budget_status: projects against their hour budget, nearest or over it first. */
export const projectBudgetStatusOutputShape = {
  complete: z.boolean().describe('False when TimeLog did not give every project (it gives one unpaged list, so normally true).'),
  minShare: z.number().min(0).describe('The share of the budget used from which a project is listed (the input, default 0.8).'),
  projectCount: count().describe('Projects read (active only, unless inactive ones were asked for).'),
  withBudgetCount: count().describe('Projects with an hour budget above 0.'),
  withoutBudgetCount: count().describe('Projects without an hour budget; they are not in rows.'),
  overBudgetCount: count().describe('Projects that have used more hours than their budget.'),
  nearBudgetCount: count().describe('Projects at or above minShare of their budget, over budget included.'),
  rowsTotal: count().describe('Projects that qualify for rows (nearBudgetCount); rowsTotal minus rows is how many more there are.'),
  rows: z
    .array(
      z.strictObject({
        projectId: id().describe('ProjectId (the number TimeLog uses in other calls).'),
        name: name().describe('Project name.'),
        number: name().describe('Project number.'),
        customerName: name().describe('Customer name.'),
        projectManagerName: name().describe('Project manager (display name).'),
        statusName: name().describe("The project's status in TimeLog's own (localized) words."),
        budgetHours: hours().describe('The hour budget of the project (BudgetWorkHours).'),
        actualHours: hours().describe('Hours registered on the project (ProjectActualHours).'),
        remainingHours: z.number().describe('Budget minus actual; negative when over budget.'),
        share: z.number().min(0).describe('Actual hours divided by budget hours, rounded to four decimals (1 = all used).'),
      }),
    )
    .describe('Projects at or above minShare of their hour budget, highest share first, at most limit.'),
};
