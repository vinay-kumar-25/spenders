# Spenders — Group Expense Manager

Simple web app to track shared expenses, split bills (equal or custom), and compute optimized settlements with minimum transfers.

## Stack

- Frontend: HTML, CSS, JavaScript
- Backend: Node.js + Express
- Database: MongoDB

## Setup

1. Install [Node.js](https://nodejs.org/) and [MongoDB](https://www.mongodb.com/try/download/community) (or use MongoDB Atlas).

2. Install dependencies:

```bash
npm install
```

3. Copy environment file and adjust if needed:

```bash
copy .env.example .env
```

4. Optional: set a shared team access code in `.env`:

```bash
TEAM_ACCESS_CODE=your-team-code
```

Leave it blank if you want the app to open without any access screen.

5. Start MongoDB locally (if not using Atlas), then run the server:

```bash
npm start
```

6. Open [http://localhost:3000](http://localhost:3000)

## API Endpoints

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/groups` | List groups |
| POST | `/groups` | Create group |
| GET | `/participants?groupId=` | List participants |
| POST | `/participants` | Add participant |
| PUT | `/participants/:id` | Edit participant |
| DELETE | `/participants/:id` | Remove participant |
| GET | `/expenses?groupId=` | List expenses (filters: date, month, participantId, category) |
| POST | `/expenses` | Add expense |
| PUT | `/expenses/:id` | Edit expense |
| DELETE | `/expenses/:id` | Delete expense |
| GET | `/settlements?groupId=` | Balances + minimum transfers |
| GET | `/team-access/status` | Check whether shared team access is enabled |
| POST | `/team-access/verify` | Verify the shared team access code |

## Settlement

Uses a greedy algorithm: match the largest debtor with the largest creditor until all balances are zero, producing the minimum number of transactions for typical group splits.

Each settlement transaction also includes an explanation object showing the payer's shares, the receiver's paid expenses, dates, categories, and notes so team members can verify why the amount is fair.
