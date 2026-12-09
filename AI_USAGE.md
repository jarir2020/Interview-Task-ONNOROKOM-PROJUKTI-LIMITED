# AI Usage Summary (`AI_USAGE.md`)

## How AI Was Used

Used an AI coding assistant throughout the project for:
- Reviewing the requirements brief and planning the architecture, database schema, and concurrency design.
- Scaffolding the `.NET 10` backend (`StudentLedger.Api`), EF Core migrations, Redis caching/locking service, and xUnit integration/multi-instance tests (`StudentLedger.Tests`).
- Implementing the React + TypeScript + Vite + Tailwind frontend screens, `Asia/Dhaka` date utilities, and Playwright E2E verification script.
- Writing the async `aiohttp` load test script and drafting project documentation.

## Mistakes Caught & How They Were Verified

1. **`.NET 10` Default Solution Format (`.slnx` vs `.sln`)**:
   - *Mistake*: `dotnet new sln` on .NET 10 created `StudentLedger.slnx`, causing subsequent `dotnet sln StudentLedger.sln add ...` commands to fail.
   - *Caught & Fixed*: Inspected command output and directory contents, regenerated a standard `.sln` with `--format sln`, and added all 5 projects cleanly.
2. **EF Core Package Version Drift (`MSB3277` Warnings)**:
   - *Mistake*: Wildcard `10.0.*` NuGet references resolved `Microsoft.EntityFrameworkCore.Design` and `Microsoft.AspNetCore.Mvc.Testing` `10.0.16`, conflicting with `Npgsql.EntityFrameworkCore.PostgreSQL 10.0.4`'s `10.0.15` transitive packages.
   - *Caught & Fixed*: Caught the compiler warnings in `dotnet build` output and pinned both packages to `10.0.15`, bringing solution builds to 0 warnings.
3. **Eager `builder.Configuration` Capture Breaking Integration Test Overrides**:
   - *Mistake*: Reading PostgreSQL and Redis connection strings from `builder.Configuration` eagerly during startup setup ran before `WebApplicationFactory.ConfigureAppConfiguration`, causing integration tests to connect to the dev DB instead of `student_ledger_test` (`42P01: relation "idempotency_records" does not exist`).
   - *Caught & Fixed*: Caught on the first integration test run; moved configuration resolution inside DI factory delegates (`service_provider.GetRequiredService<IConfiguration>()`).
4. **`dotnet run` `launchSettings.json` Overriding `ASPNETCORE_URLS`**:
   - *Mistake*: Launching a second local backend instance via `dotnet run` with `ASPNETCORE_URLS=http://127.0.0.1:8081` still bound port `8080` from `launchSettings.json`, failing with `AddressInUseException`.
   - *Caught & Fixed*: Caught when launching the 2-instance load test; fixed by passing `--no-launch-profile` and documented this explicitly in `README.md`.
5. **Frontend Lint & Playwright Selector Issues**:
   - *Mistake*: Initial `Daily_Collection_Page` and `Due_Report_Page` synced fallback branch state inside `useEffect` (flagged by `oxlint` `set-state-in-effect`), `Modal_Dialog` missed destructured hook dependencies, and Playwright tests initially assumed table course ordering (`Backend` sorted alphabetically ahead of `Frontend`).
   - *Caught & Fixed*: Caught via `npm run lint` and live headless Chrome Playwright runs; replaced the effects with derived `effective_branch_id` state (0 lint warnings) and verified every UI flow end-to-end.
6. **Frontend Export Libraries, `204` Empty Body Handling & Bundle Splitting**:
   - *Mistake*: `write-excel-file` v4 changed its browser export path (`write-excel-file/browser`), cell style key (`textColor` instead of `color`), and return API (`.toFile(...)`); additionally, `request_json` in `api_client.ts` initially assumed non-empty JSON bodies, which would throw on `204 No Content` from `DELETE` endpoints.
   - *Caught & Fixed*: Inspected `node_modules` `.d.ts` definitions and ran `npm run build` (`tsc -b`), handled `response.status === 204 || !raw_text` explicitly before `JSON.parse`, and moved PDF/Excel imports to dynamic `import()` so the main Vite chunk dropped from 854 KB to 358 KB with zero bundle warnings.
