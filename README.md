# Galaxy Game Savers

Galaxy Game Savers is a React, TypeScript, Node.js, and Express application for finding PC game deals, comparing store prices, and converting prices across currencies.

## Features

- Featured deals table with live pricing data
- Game search with typeahead suggestions
- Store-by-store price comparison after selecting a game
- Currency conversion for USD, AED, EUR, GBP, INR, JPY, and KRW
- Browse page with price filters and incremental loading
- Express API layer with request headers and in-memory caching
- Vite-powered React frontend

## Tech Stack

- Node.js
- Express
- React
- TypeScript
- Vite

## Running Locally

Install backend dependencies from the project root:

```powershell
npm install
```

Install frontend dependencies:

```powershell
cd client
npm install
```

Start the backend API from the project root:

```powershell
npm start
```

Start the React app in a second terminal:

```powershell
cd client
npm run dev
```

Open the app:

```text
http://localhost:5173
```

The frontend proxies `/api` requests to the backend on `http://localhost:3000`.

## Production Build

From the project root:

```powershell
npm run build
```

The build output is generated in `client/dist`.
