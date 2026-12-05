# Build the web app
FROM node:22-alpine AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npx tsc -b && npx vite build --outDir /out/wwwroot

# Build and test the API
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api
WORKDIR /src
COPY WorkshopDesk.slnx ./
COPY src/ src/
COPY tests/ tests/
RUN dotnet restore src/Velkora.Workshop.Api/Velkora.Workshop.Api.csproj
RUN dotnet publish src/Velkora.Workshop.Api/Velkora.Workshop.Api.csproj -c Release -o /out/app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=api /out/app ./
COPY --from=web /out/wwwroot ./wwwroot
ENV ASPNETCORE_URLS=http://+:8080 \
    DOTNET_RUNNING_IN_CONTAINER=true
USER $APP_UID
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://localhost:8080/api/health || exit 1
ENTRYPOINT ["dotnet", "Velkora.Workshop.Api.dll"]
