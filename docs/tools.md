# Tools

It authenticates with a **personal access token (PAT)**, which has the rights of the TimeLog user who made it ([TimeLog: personal access tokens](https://api.timelog.com/rest/personalaccesstokens)). Everything the server can see or change is limited by that user's rights in TimeLog. Results are reduced to a list of fields per object: no amounts, hourly rates, cost prices or salaries are returned, and an absence registration is returned without its absence code, name or comment. Nothing deletes, and users and settings are not touched. TimeLog's Reporting API needs a separate service user and is not used.

Writes are turned on with `TIMELOG_ENABLE_WRITES=true` or `policy.enableWrites` in the gateway ([configuration.md](configuration.md#access-control)).

## Tools

| Tool | Purpose |
|---|---|
| `timelog_check_connection` | Check the token and show which TimeLog user it belongs to. |
| `timelog_list_projects` | List active (or inactive) projects, or search them by name or number. No amounts. |
| `timelog_get_project` | One project, optionally with its tasks. |
| `timelog_list_project_templates` | Project templates a new project can be created from. |
| `timelog_list_tasks` | A project's tasks, or tasks time can be registered on, by name or number. |
| `timelog_get_task` | One task with its project. |
| `timelog_list_customers` | List or search customers. |
| `timelog_get_customer` | One customer. |
| `timelog_list_employees` | Employees (users) with name, initials, type and work email. |
| `timelog_get_employee` | One employee. |
| `timelog_list_time_registrations` | The token user's time registrations in a period (at most a year). |
| `timelog_get_time_registration` | One time registration. |
| `timelog_time_summary` | The token user's hours in a period: total, billable, absence, by project, task and day. |
| `timelog_timesheet_status` | Weekly timesheet status per employee (what the token user may see). |
| `timelog_project_budget_status` | Projects close to or over their hour budget: budget hours against registered hours, highest share first (what the token user may see). |
| `timelog_register_time` *(write)* | Register hours on a task, for the token user or, if TimeLog allows it, another employee (through the gateway: for the person in `actAs`). |
| `timelog_update_time` *(write)* | Correct a registration: hours, day, task, comment or billable. Other fields are kept. |
| `timelog_create_task` *(write)* | Create a task or a sub-task on a project. |
| `timelog_create_project` *(write)* | Create a project for a customer from a template. |

`update_time` reads the registration first and sends back every field it does not change, because TimeLog's update replaces them. Projects can be created but not changed: TimeLog's project update replaces every field, and its read model does not include all of them (the invoice language), so a change could reset one. Period reads (`list_time_registrations`, `time_summary`) read every page before they sum; their answer has `complete: false` if TimeLog reports more than 40 pages of 500 (`list_time_registrations` says `incomplete: true`).

`time_summary`, `timesheet_status` and `project_budget_status` answer in a fixed form (MCP `outputSchema`, `src/timelog/outputs.ts`), returned as `structuredContent` too: the period, `complete`, totals over the whole period, and rows with names as text, most hours first (projects, tasks) or by name (employees). Hours are decimal hours, dates `YYYY-MM-DD`, ids strings, a value TimeLog did not give `null`, and timesheet statuses TimeLog's own codes. An answer that does not fit the form is given as text only, behind a note that the call succeeded.
