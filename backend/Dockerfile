FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY StudentLedger.sln ./
COPY StudentLedger.Api/StudentLedger.Api.csproj StudentLedger.Api/
COPY StudentLedger.Tests/StudentLedger.Tests.csproj StudentLedger.Tests/

RUN dotnet restore StudentLedger.Api/StudentLedger.Api.csproj

COPY . .
RUN dotnet publish StudentLedger.Api/StudentLedger.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080

COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "StudentLedger.Api.dll"]
