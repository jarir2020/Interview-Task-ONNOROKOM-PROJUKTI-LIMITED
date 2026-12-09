FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY StudentLedger.sln ./
COPY src/StudentLedger.Domain/StudentLedger.Domain.csproj src/StudentLedger.Domain/
COPY src/StudentLedger.Application/StudentLedger.Application.csproj src/StudentLedger.Application/
COPY src/StudentLedger.Infrastructure/StudentLedger.Infrastructure.csproj src/StudentLedger.Infrastructure/
COPY src/StudentLedger.Api/StudentLedger.Api.csproj src/StudentLedger.Api/
COPY tests/StudentLedger.Tests/StudentLedger.Tests.csproj tests/StudentLedger.Tests/

RUN dotnet restore src/StudentLedger.Api/StudentLedger.Api.csproj

COPY . .
RUN dotnet publish src/StudentLedger.Api/StudentLedger.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080

COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "StudentLedger.Api.dll"]
