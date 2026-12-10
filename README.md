# VLFS - Cards

Telegram collectible football-card bot: [@vlfscardsbot](https://t.me/vlfscardsbot)

## Stack
- Cloudflare Workers (Telegram webhook)
- Cloudflare D1 (users, cards, collections, market, requests)
- GitHub

## Features
- Pack opening with a per-user 1-hour cooldown (shared between private chats and groups)
- Weighted card drops
- Personal collection and statistics
- Virtual-points leaderboard
- Player-to-player market using in-bot points only
- Admin commands for card management and manual grants
- Group text trigger: "Распаковать"

## Setup
1. Set Worker secrets:
   - `BOT_TOKEN`: token from BotFather
   - `WEBHOOK_SECRET`: random secret string (optional but recommended)
   - `ADMIN_IDS`: comma-separated Telegram numeric user IDs
2. Deploy the Worker named `vlfs-cards`.
3. Set Telegram webhook to `https://vlfs-cards.<your-subdomain>.workers.dev/webhook` and pass the same webhook secret.
4. In BotFather, disable Group Privacy if ordinary group messages like "Распаковать" should trigger the bot. Slash commands such as `/pack` work with privacy enabled.
5. Add player cards with:
   `/addcard Имя|Клуб|Позиция|Рейтинг|Внешность|Шанс|Коллекция|Очки`

## Commands
- `/start` — menu
- `/pack` — open a pack
- `/collection` — collection
- `/market` — market
- `/stats` — statistics
- `/top` — leaderboard
- `/sell CARD_ID PRICE` — list a duplicate card on the market
- `/buy LISTING_ID` — buy a listing with points
- `/request TEXT` — send a request
- `/admin` — admin help
- `/addcard`, `/cards`, `/setchance`, `/give`, `/requests` — admin tools

No real-money purchases, cash-out, or external-value trading are implemented.
