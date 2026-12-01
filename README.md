# VaKaR

Tīmekļa lietotne saziņai.

## Chat backend and local development

The React/Vite app now connects to an Express API backed by PostgreSQL, with JWT authentication and Socket.IO live message updates. Backend routes and the automatic database schema initializer are in `Vakar/server/`; setup, environment variables, API endpoints, schema relationships, and run instructions are documented in [Vakar/README.md](Vakar/README.md).

From the repository root, run `cd .\Vakar`, copy `.env.example` to `.env`, set a private `JWT_SECRET`, then use `npm install` and `npm run dev` with Docker Desktop running. The dev command starts PostgreSQL, the API, and Vite.

## Otrā sprinta darbu sadalījums

- Reģistrācijas un pieteikšanās lapu dizains - Nikita.
- Lietotāju reģistrācija un pieteikšanās - Dmitrijs.
- Datubāze Azure un savienojums ar WebAPI - Stepan.

## Lietotnes palaišana

React lietotne un tās `package.json` atrodas apakšmapē `Vakar`.
Repozitorija saknes mapē izpildi:

```powershell
cd .\Vakar
npm ci
npm run dev
```

Atver Vite izvadē norādīto lokālo adresi. Lai sagatavotu lietotni publicēšanai,
mapē `Vakar` izpildi `npm run build`. Lai priekšskatītu sagatavoto versiju,
izpildi `npm run preview`.

## Pirmā sprinta funkcijas

- Lietotāju autentifikācija un autorizācija.
- Lietotāja profila attēls.

## Otrā sprinta funkcijas

- Personīgā sarakste.

## Publicētā vietne

[Atvērt VaKaR](https://mango-bay-05b07d210.2.azurestaticapps.net/)

## Repozitoriju sinhronizācija

[GitHub ↔ Azure Repos: iestatīšana un zaru atbilstība](docs/repository-sync.md)
