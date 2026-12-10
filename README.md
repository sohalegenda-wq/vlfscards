# VLFS - Cards

Telegram collectible football-card bot: [@vlfscardsbot](https://t.me/vlfscardsbot)

## Stack
- Cloudflare Workers: Telegram webhook
- Cloudflare D1: users, cards, collections, market, requests
- GitHub: source code

## Live infrastructure
- Worker: `vlfs-cards`
- Worker URL: https://vlfs-cards.damal-mas123456789.workers.dev
- Webhook route: `/webhook`
- D1 database: `vlfs-cards`

## Features
- Free pack opening with a per-user 1-hour cooldown shared across private chats and groups
- Weighted card drops; displayed odds are normalized across active cards
- Personal collection and statistics
- Virtual-points leaderboard
- Player-to-player market using earned in-bot points only
- Admin commands for card management and manual grants
- Group text trigger: "Распаковать" (requires Group Privacy to be disabled in BotFather); `/pack` works with privacy enabled

## One-time setup
1. In Cloudflare Dashboard open Workers & Pages → `vlfs-cards` → Settings → Variables and Secrets.
2. Add `BOT_TOKEN` as a Secret using the token from BotFather. Do not put it in GitHub or public chat.
3. Open the private setup URL supplied by the project owner once. It registers Telegram's webhook and configures the webhook secret.
4. Open the bot and send `/start`, then `/id` to get your numeric Telegram ID.
5. In the same Cloudflare Worker settings, add `ADMIN_IDS` as a Secret with your numeric ID. Multiple admins can be comma-separated.
6. Send `/admin` to the bot.

## Add player cards
Use:
`/addcard Имя|Клуб|Позиция|Рейтинг|Внешность|Шанс|Коллекция|Очки`

Example:
`/addcard Скальвини|Бирмингем|Защитник|80|Пасо|10|Welcome to VLFS|10`

The chance field is a relative weight. The actual displayed percentage is calculated against the total weight of all active cards.

## Commands
- `/start` — menu
- `/pack` — open a pack
- `/collection` — collection
- `/market` — market
- `/stats` — statistics
- `/top` — leaderboard
- `/id` — show your Telegram numeric ID
- `/sell CARD_ID PRICE` — list a card on the market
- `/buy LISTING_ID` — buy a listing with earned points
- `/request TEXT` — send a request
- `/admin` — admin help
- `/addcard`, `/cards`, `/setchance`, `/give`, `/requests` — admin tools

No real-money purchases, cash-out, betting, or external-value trading are implemented.
