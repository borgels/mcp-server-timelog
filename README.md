# mcp-server-timelog

A [Model Context Protocol](https://modelcontextprotocol.io) server for the [TimeLog](https://www.timelog.com) REST API. It lets Claude, or any other MCP-capable assistant, answer questions about projects, tasks, customers, employees and time in TimeLog, and, when changes are turned on, register and correct time and create tasks and projects.

> This is an independent, unofficial project. It is not developed, endorsed or supported by TimeLog A/S.

- **Your own rights.** It signs in with a personal access token, so it sees and changes only what that TimeLog user may.
- **No money in results.** No amounts, hourly rates, cost prices or salaries are returned, and absence is returned without its reason.
- **Reads by default.** Writes are opt-in, nothing is deleted, and users and settings are not touched.
- **Built to be run for others.** The token is kept out of errors, logs and results, and a host can embed the tools and register time for the person asking.

## What you can ask

The answers below are shortened. The company, projects and numbers are made up.

**"How many hours did I register last week, and on what?"**
> 37.5 hours, 31 of them billable: 18 on Harbour Housing website, 9 on Northwind support, 4 on internal meetings and 6.5 absence.

Uses `timelog_time_summary`.

**"Put 3 hours on the design task in the Bluebell webshop project for today: wireframes for checkout."**
> 3 hours registered today on *Design* in Bluebell webshop, with the comment "Wireframes for checkout".

Uses `timelog_list_tasks` and `timelog_register_time`.

**"I put yesterday's 2 hours on the wrong task. Move them to Testing."**
> The registration from yesterday is moved to *Testing*; hours and comment are unchanged.

Uses `timelog_list_time_registrations` and `timelog_update_time`.

**"Who has not submitted their timesheet for last week?"**
> 3 of 14: Jonas, Maria and Ahmed.

Uses `timelog_timesheet_status`.

**"Which of my projects are close to their budget?"**
> 2 of 9: *Harbour Lofts* has used 46 of 40 hours, and *Mill Street* 86 of 100.

Uses `timelog_project_budget_status`.

**"Create a project for Fjord Logistics from the fixed-price template, and add the tasks Analysis, Build and Test."**
> Project *Fjord Logistics, new portal* created from the template, with the three tasks.

Uses `timelog_create_project` and `timelog_create_task`.

## What it covers

| Area | What the assistant can do |
|---|---|
| Projects and tasks | Find and read projects, templates and tasks; create projects from a template and create tasks |
| Customers and employees | Find and read customers and employees |
| Time | Read registrations, summaries by project, task and day, and weekly timesheet status; register and correct time |

Every tool is in [docs/tools.md](docs/tools.md).

## Quick start

Requires Node.js 22 or later, your TimeLog address (`https://app<n>.timelog.com/<account>`, as in the browser after signing in) and a personal access token from <https://login.timelog.com/personaltoken>. Build from source:

```bash
git clone https://github.com/borgels/mcp-server-timelog.git
cd mcp-server-timelog
npm ci
npm run build
# the stdio server is then: node dist/transports/stdio.js
```

Claude Code:

```bash
claude mcp add timelog \
  --env TIMELOG_API_KEY=<token> --env TIMELOG_BASE_URL=https://app1.timelog.com/youraccount \
  -- node /path/to/mcp-server-timelog/dist/transports/stdio.js
```

Claude Desktop (`claude_desktop_config.json`), or any client that launches stdio servers:

```json
{
  "mcpServers": {
    "timelog": {
      "command": "node",
      "args": ["/path/to/mcp-server-timelog/dist/transports/stdio.js"],
      "env": {
        "TIMELOG_API_KEY": "<token>",
        "TIMELOG_BASE_URL": "https://app1.timelog.com/youraccount"
      }
    }
  }
}
```

Add `TIMELOG_ENABLE_WRITES=true` to allow changes. All settings and the Docker image are in [docs/configuration.md](docs/configuration.md).

## Security in short

- Every caller acts with the rights of the TimeLog user whose token is configured. Put per-user access control in a gateway in front of the server.
- The token is never sent to another host and is kept out of errors, logs, the audit log and every result.
- Text from TimeLog is treated as data, not as instructions.
- Employees, customers and time registrations contain personal data, which reaches the language model your client uses.

The security model and threat model are in [docs/security.md](docs/security.md). Report vulnerabilities as described in [SECURITY.md](SECURITY.md).

## Documentation

- [docs/tools.md](docs/tools.md): every tool, and how corrections and period reads work.
- [docs/configuration.md](docs/configuration.md): all settings, Docker and HTTP.
- [docs/security.md](docs/security.md): threat model and security model.
- [docs/embedding.md](docs/embedding.md): running the tools inside your own application (`./gateway`), including acting for a person.
- [docs/development.md](docs/development.md): development, project layout and releasing.
- [CHANGELOG.md](CHANGELOG.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## License

The code is source-available under the [Functional Source License, Version 1.1, ALv2 Future License](LICENSE) (FSL-1.1-ALv2).

In plain words:

- **Allowed:** reading the code, running it, changing it, using it inside your own organisation (also commercially), using it for non-commercial education and research, and contributing changes back.
- **Not allowed:** making it, or something built from it, available to others as a commercial product or service that competes with it, for example a hosted service with the same functionality.
- **Becomes Apache-2.0:** each version is also licensed under the Apache License 2.0 from two years after it is released.
- **Earlier versions:** versions released before 0.3.0 were licensed under Apache-2.0 and remain so.

The terms in [LICENSE](LICENSE) are what apply; this summary does not replace them. See also [NOTICE](NOTICE).
