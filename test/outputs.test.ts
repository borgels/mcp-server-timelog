import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Ajv } from 'ajv';
import { createTimelogGateway, timelogGatewayTools, timelogToolCatalog } from '../src/gateway.js';
import { findTool, mcpToolResult, OUTPUT_NOT_IN_FORM_NOTE } from '../src/tools/timelog.js';
import { BASE, connect, gateway, texts } from './helpers.js';

/**
 * The fixed answer forms (src/timelog/outputs.ts): declared in the catalog and on the MCP server, every answer checked
 * against the declared JSON Schema, totals over the whole period, and an answer that does not fit goes on as text only.
 * Every name and number here is made up.
 */

const originalEnv = { ...process.env };
beforeEach(() => {
  for (const name of Object.keys(process.env)) {
    if (name.startsWith('TIMELOG_')) delete process.env[name];
  }
});
afterEach(() => {
  process.env = { ...originalEnv };
});

const WITH_FORM = ['time_summary', 'timesheet_status', 'project_budget_status'];

const list = (entities: Array<Record<string, unknown>>, properties: Record<string, string> = {}) => ({
  Properties: { TotalRecord: String(entities.length), TotalPage: '1', PageNumber: '1', ...properties },
  Entities: entities.map(p => ({ Properties: p, Links: [] })),
  Links: [],
});

const work = (over: Record<string, unknown>) => ({
  TimeRegistrationID: 1,
  Date: '2026-12-07T00:00:00',
  Hours: 1,
  BillableHours: 1,
  IsBillable: true,
  AbsenceCodeID: 0,
  ProjectID: 1,
  ProjectName: 'Lagerhal Syd',
  ProjectNo: 'P-100',
  CustomerName: 'Fjordby Byg A/S',
  TaskID: 10,
  TaskName: 'Projektering',
  UserID: 9,
  ...over,
});

function validatorFor(name: string) {
  const entry = timelogToolCatalog.find(tool => tool.name === name);
  return new Ajv({ strict: true, allErrors: true }).compile(entry!.outputSchema as object);
}

describe('catalog and MCP server declare the forms', () => {
  it('only time_summary, timesheet_status and project_budget_status have an outputSchema, an object schema without format or $schema', () => {
    for (const entry of timelogToolCatalog) {
      if (!WITH_FORM.includes(entry.name)) {
        expect(entry, entry.name).not.toHaveProperty('outputSchema');
        continue;
      }
      expect(entry.outputSchema?.type, entry.name).toBe('object');
      expect(entry.outputSchema?.additionalProperties, entry.name).toBe(false);
      expect(JSON.stringify(entry.outputSchema)).not.toMatch(/"format"|\$schema/);
      expect(timelogGatewayTools.find(tool => tool.name === entry.name)?.outputSchema).toEqual(entry.outputSchema);
      expect(Object.isFrozen(entry.outputSchema)).toBe(true);
    }
  });

  it('the MCP server lists the forms and returns structuredContent that fits', async () => {
    const { mcpClient } = await connect({
      [`GET ${BASE}/api/v1/time-tracking-item/get-by-date`]: { body: list([work({})]) },
    });
    const { tools } = await mcpClient.listTools();
    for (const name of WITH_FORM) {
      expect(tools.find(tool => tool.name === `timelog_${name}`)?.outputSchema?.type, name).toBe('object');
    }
    expect(tools.find(tool => tool.name === 'timelog_list_projects')?.outputSchema).toBeUndefined();
    const result = await mcpClient.callTool({ name: 'timelog_time_summary', arguments: { fromDate: '2026-12-07', toDate: '2026-12-13' } });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ totalHours: 1, complete: true });
  });
});

describe('time_summary', () => {
  it('sums every page, sorts projects by most hours and fits the declared form', async () => {
    const pageOne = list(
      [
        work({ TimeRegistrationID: 1, Hours: 3.25, BillableHours: 3.25 }),
        work({ TimeRegistrationID: 2, ProjectID: 2, ProjectName: 'Skole Nord', ProjectNo: null, CustomerName: null, TaskID: 20, TaskName: 'Tilsyn', Hours: 7.5, BillableHours: 6 }),
        // Billable hours above the hours of the registration count as the hours.
        work({ TimeRegistrationID: 3, Date: '2026-12-08T00:00:00', Hours: 0.1, BillableHours: 9 }),
      ],
      { TotalRecord: '4', TotalPage: '2' },
    );
    const pageTwo = list(
      [{ TimeRegistrationID: 4, Date: '2026-12-09T00:00:00', Hours: 7.4, AbsenceCodeID: 3, UserID: 9, BillableHours: 7.4 }],
      { TotalRecord: '4', TotalPage: '2', PageNumber: '2' },
    );
    let calls = 0;
    const answering = createPaged([pageOne, pageTwo], () => (calls += 1));
    const result = await answering.callTool('time_summary', { fromDate: '2026-12-07', toDate: '2026-12-13' });
    expect(calls).toBe(2);
    const data = result.structuredContent as Record<string, unknown>;
    expect(validatorFor('time_summary')(data)).toBe(true);
    expect(findTool('timelog_time_summary')!.outputSchema!.safeParse(data).success).toBe(true);
    expect(data).toMatchObject({
      complete: true,
      totalHours: 18.25,
      billableHours: 9.35,
      nonBillableHours: 1.5,
      absenceHours: 7.4,
      registrationCount: 4,
      projectCount: 2,
    });
    expect((data.projects as Array<Record<string, unknown>>).map(p => [p.name, p.hours, p.billableHours, p.number, p.customerName])).toEqual([
      ['Skole Nord', 7.5, 6, null, null],
      ['Lagerhal Syd', 3.35, 3.35, 'P-100', 'Fjordby Byg A/S'],
    ]);
    expect(data.days).toEqual([
      { date: '2026-12-07', hours: 10.75, billableHours: 9.25, absenceHours: 0 },
      { date: '2026-12-08', hours: 0.1, billableHours: 0.1, absenceHours: 0 },
      { date: '2026-12-09', hours: 7.4, billableHours: 0, absenceHours: 7.4 },
    ]);
  });

  it('the parts add up to the total in whole hundredths', async () => {
    const { gw } = gateway({
      [`GET ${BASE}/api/v1/time-tracking-item/get-by-date`]: { body: list([work({ Hours: 1.01, BillableHours: 0.505 })]) },
    });
    const result = await gw.callTool('time_summary', { fromDate: '2026-12-07', toDate: '2026-12-13' });
    const data = result.structuredContent as { totalHours: number; billableHours: number; nonBillableHours: number; absenceHours: number };
    expect(data.totalHours).toBe(1.01);
    expect(Math.round((data.billableHours + data.nonBillableHours + data.absenceHours) * 100)).toBe(101);
  });

  it('billable work and absence of half a hundredth each still add up to the total', async () => {
    const { gw } = gateway({
      [`GET ${BASE}/api/v1/time-tracking-item/get-by-date`]: {
        body: list([
          work({ Hours: 0.505, BillableHours: 0.505 }),
          { TimeRegistrationID: 2, Date: '2026-12-08T00:00:00', Hours: 0.505, AbsenceCodeID: 3, UserID: 9 },
        ]),
      },
    });
    const result = await gw.callTool('time_summary', { fromDate: '2026-12-07', toDate: '2026-12-13' });
    const data = result.structuredContent as { totalHours: number; billableHours: number; nonBillableHours: number; absenceHours: number };
    expect(validatorFor('time_summary')(data)).toBe(true);
    expect(Math.round(data.totalHours * 100)).toBe(
      Math.round(data.billableHours * 100) + Math.round(data.nonBillableHours * 100) + Math.round(data.absenceHours * 100),
    );
    expect(data.nonBillableHours).toBe(0);
  });

  it('an empty period is complete with zero totals and empty rows', async () => {
    const { gw } = gateway({ [`GET ${BASE}/api/v1/time-tracking-item/get-by-date`]: { body: list([]) } });
    const result = await gw.callTool('time_summary', { fromDate: '2026-12-07', toDate: '2026-12-13' });
    expect(validatorFor('time_summary')(result.structuredContent)).toBe(true);
    expect(result.structuredContent).toMatchObject({ complete: true, totalHours: 0, registrationCount: 0, projectCount: 0, projects: [], tasks: [], days: [] });
  });
});

describe('timesheet_status', () => {
  it('maps every employee and week, counts statuses and fits the declared form', async () => {
    const { gw } = gateway({
      [`GET ${BASE}/api/v1/timesheet-status/weekly`]: {
        body: list(
          [
            {
              EmployeeUserID: 12,
              DisplayName: 'Søren Vang',
              Initials: 'SV',
              Details: [
                { WeekNumber: 50, TimesheetStatus: 'Submitted', StartDate: '2026-12-07T00:00:00', EndDate: '2026-12-13T00:00:00' },
                { WeekNumber: 49, TimesheetStatus: 'Approved', StartDate: '2026-11-30T00:00:00', EndDate: '2026-12-06T00:00:00' },
              ],
            },
            {
              EmployeeUserID: 11,
              DisplayName: 'Anna Kirk',
              Initials: 'AK',
              EmployeeDepartmentName: 'Rådgivning',
              Details: [
                { WeekNumber: 49, TimesheetStatus: 'Approved', StartDate: '2026-11-30T00:00:00', EndDate: '2026-12-06T00:00:00' },
                { WeekNumber: 50, StartDate: '2026-12-07T00:00:00', EndDate: '2026-12-13T00:00:00' },
              ],
            },
          ],
          // TimeLog says there are more employees than it sent.
          { TotalRecord: '3' },
        ),
      },
    });
    const result = await gw.callTool('timesheet_status', { fromDate: '2026-11-30', toDate: '2026-12-13' });
    expect(validatorFor('timesheet_status')(result.structuredContent)).toBe(true);
    expect(result.structuredContent).toEqual({
      period: { from: '2026-11-30', to: '2026-12-13' },
      complete: false,
      employeeCount: 2,
      weekCount: 4,
      statusCounts: [
        { status: 'Approved', weeks: 2 },
        { status: 'Submitted', weeks: 1 },
        { status: null, weeks: 1 },
      ],
      employees: [
        {
          employeeId: '11',
          name: 'Anna Kirk',
          initials: 'AK',
          departmentName: 'Rådgivning',
          managerName: null,
          managerInitials: null,
          weeks: [
            { weekNumber: 49, status: 'Approved', startDate: '2026-11-30', endDate: '2026-12-06' },
            { weekNumber: 50, status: null, startDate: '2026-12-07', endDate: '2026-12-13' },
          ],
        },
        {
          employeeId: '12',
          name: 'Søren Vang',
          initials: 'SV',
          departmentName: null,
          managerName: null,
          managerInitials: null,
          weeks: [
            { weekNumber: 49, status: 'Approved', startDate: '2026-11-30', endDate: '2026-12-06' },
            { weekNumber: 50, status: 'Submitted', startDate: '2026-12-07', endDate: '2026-12-13' },
          ],
        },
      ],
    });
  });
});

describe('an answer that does not fit the form', () => {
  it('goes on as text only, behind a note, without structuredContent', () => {
    const tool = findTool('timelog_time_summary')!;
    const bad = { period: { from: '2026-12-07', to: '2026-12-13' }, totalHours: 'many' };
    const result = mcpToolResult(tool, bad) as { isError?: boolean; content: Array<{ text: string }>; structuredContent?: unknown };
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    expect(result.content[0]?.text).toBe(OUTPUT_NOT_IN_FORM_NOTE);
    expect(result.content[1]?.text).toBe(JSON.stringify(bad));
  });

  it('in the gateway, an answer that no longer fits after redaction goes on as text only, behind the note', async () => {
    const { gw } = gateway({ [`GET ${BASE}/api/v1/time-tracking-item/get-by-date`]: { body: list([work({})]) } });
    const schema = findTool('timelog_time_summary')!.outputSchema!;
    const spy = vi.spyOn(schema, 'safeParse').mockReturnValue({ success: false } as never);
    try {
      const result = await gw.callTool('time_summary', { fromDate: '2026-12-07', toDate: '2026-12-13' });
      expect(result.isError).toBeUndefined();
      expect(result.structuredContent).toBeUndefined();
      expect(result.content[0]?.text).toContain(OUTPUT_NOT_IN_FORM_NOTE);
      expect(result.content[0]?.text).toContain('"totalHours":1');
    } finally {
      spy.mockRestore();
    }
    const fits = await gw.callTool('time_summary', { fromDate: '2026-12-07', toDate: '2026-12-13' });
    expect(fits.structuredContent).toMatchObject({ totalHours: 1 });
  });

  it('a tool without a form returns text only, as before', () => {
    const result = mcpToolResult(findTool('timelog_list_projects')!, { projects: [] }) as { isError?: boolean; structuredContent?: unknown };
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toBeUndefined();
  });
});

/** A gateway whose reads answer the given pages in turn. */
function createPaged(pages: unknown[], onCall: () => void) {
  let index = 0;
  const fetchImpl = async () => {
    onCall();
    const page = pages[Math.min(index, pages.length - 1)];
    index += 1;
    return Response.json(page);
  };
  return createTimelogGateway({ apiKey: 'tttt-gggg-wwww-vvvv-1', baseUrl: BASE, fetchImpl: fetchImpl as unknown as typeof fetch, maxAttempts: 1, policy: {} });
}

describe('project_budget_status', () => {
  const v2 = (projects: Array<Record<string, unknown>>) => ({
    Properties: { ProjectsCount: String(projects.length), TotalBudgetWorkHours: '0', TotalProjectActualHours: '0' },
    Entities: projects.map(p => ({ Properties: p, Links: [], Actions: [] })),
    Links: [],
  });
  const project = (id: number, name: string, budget: number, actual: number, over: Record<string, unknown> = {}) => ({
    Id: `00000000-0000-4000-8000-00000000000${id}`,
    ProjectId: id,
    Name: name,
    No: `P-${id}`,
    CustomerName: 'Fjordby Byg A/S',
    ProjectManagerId: 4,
    ProjectManagerName: 'Anna Kirk',
    BudgetWorkHours: budget,
    ProjectActualHours: actual,
    TasksBudgetHours: 0,
    AllocationsBudgetHours: 0,
    StatusId: 2,
    StatusName: 'Igangværende',
    Completion: 0,
    ContractModels: [''],
    HourlyRate: 950,
    ...over,
  });

  it('lists the projects near or over their hour budget, highest share first, and fits the declared form', async () => {
    const { gw, fetchImpl } = gateway({
      [`GET ${BASE}/api/v2/projects`]: {
        body: v2([
          project(1, 'Lagerhal Syd', 100, 85.5),
          project(2, 'Skolevej', 40, 46.25),
          project(3, 'Intern', 0, 12),
          project(4, 'Havnegade', 200, 20),
          project(5, 'Engvej', 10, 8, { ProjectManagerName: '' }),
        ]),
      },
    });
    const result = await gw.callTool('project_budget_status', {});
    expect(result.isError, texts(result).join(' ')).toBeUndefined();
    expect(validatorFor('project_budget_status')(result.structuredContent)).toBe(true);
    expect(result.structuredContent).toEqual({
      complete: true,
      minShare: 0.8,
      projectCount: 5,
      withBudgetCount: 4,
      withoutBudgetCount: 1,
      overBudgetCount: 1,
      nearBudgetCount: 3,
      rowsTotal: 3,
      rows: [
        { projectId: '2', name: 'Skolevej', number: 'P-2', customerName: 'Fjordby Byg A/S', projectManagerName: 'Anna Kirk', statusName: 'Igangværende', budgetHours: 40, actualHours: 46.25, remainingHours: -6.25, share: 1.1563 },
        { projectId: '1', name: 'Lagerhal Syd', number: 'P-1', customerName: 'Fjordby Byg A/S', projectManagerName: 'Anna Kirk', statusName: 'Igangværende', budgetHours: 100, actualHours: 85.5, remainingHours: 14.5, share: 0.855 },
        { projectId: '5', name: 'Engvej', number: 'P-5', customerName: 'Fjordby Byg A/S', projectManagerName: null, statusName: 'Igangværende', budgetHours: 10, actualHours: 8, remainingHours: 2, share: 0.8 },
      ],
    });
    // Hours only: no rate or amount reaches the answer.
    expect(JSON.stringify(result)).not.toMatch(/950|HourlyRate/);
    const url = new URL(String(fetchImpl.mock.calls[0]![0]));
    expect(url.pathname).toBe('/demo/api/v2/projects');
    expect(url.searchParams.get('projectStatusIds')).toBe('-1');
    expect(url.searchParams.get('projectManagerIds')).toBeNull();
  });

  it('filters by project manager, can include inactive projects, and keeps to limit', async () => {
    const { gw, fetchImpl } = gateway({
      [`GET ${BASE}/api/v2/projects`]: { body: v2([project(1, 'A', 10, 9), project(2, 'B', 10, 10), project(3, 'C', 10, 11)]) },
    });
    const result = await gw.callTool('project_budget_status', { projectManagerId: 4, includeInactive: true, minShare: 0.5, limit: 2 });
    const data = result.structuredContent as { rows: Array<{ name: string }>; rowsTotal: number; minShare: number };
    expect(data.rows.map(r => r.name)).toEqual(['C', 'B']);
    expect(data.rowsTotal).toBe(3);
    expect(data.minShare).toBe(0.5);
    const url = new URL(String(fetchImpl.mock.calls[0]![0]));
    expect(url.searchParams.get('projectStatusIds')).toBe('-3');
    expect(url.searchParams.get('projectManagerIds')).toBe('4');
    expect(url.searchParams.get('isProjectManagerInclusive')).toBe('true');
  });

  it('has no projects when TimeLog has none, and does not take the list totals for a project', async () => {
    const { gw } = gateway({ [`GET ${BASE}/api/v2/projects`]: { body: { Properties: { ProjectsCount: '0' }, Links: [] } } });
    const result = await gw.callTool('project_budget_status', {});
    expect(validatorFor('project_budget_status')(result.structuredContent)).toBe(true);
    expect(result.structuredContent).toMatchObject({ complete: true, projectCount: 0, withBudgetCount: 0, rows: [] });
  });

  it('compares the exact share with the threshold, and takes a budget that rounds to nothing as none', async () => {
    const { gw } = gateway({
      [`GET ${BASE}/api/v2/projects`]: { body: v2([project(1, 'Just under', 10000, 7999.99), project(2, 'Tiny', 0.001, 5), project(3, 'At', 10, 8)]) },
    });
    const result = await gw.callTool('project_budget_status', {});
    expect(validatorFor('project_budget_status')(result.structuredContent)).toBe(true);
    const data = result.structuredContent as { rows: Array<{ name: string }>; withBudgetCount: number; withoutBudgetCount: number };
    expect(data.rows.map(r => r.name)).toEqual(['At']);
    expect(data.withBudgetCount).toBe(2);
    expect(data.withoutBudgetCount).toBe(1);
  });

  it('refuses a share or limit out of range before anything is sent', async () => {
    const { gw, fetchImpl } = gateway({});
    expect((await gw.callTool('project_budget_status', { minShare: -1 })).isError).toBe(true);
    expect((await gw.callTool('project_budget_status', { limit: 0 })).isError).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
