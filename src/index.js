const API = "https://api.telegram.org";
const HOUR = 60 * 60;
const MENU = {
  keyboard: [
    [{ text: "🎁 Распаковать" }],
    [{ text: "⚽ Пенальти" }],
    [{ text: "🎄 Новогодний ивент" }],
    [{ text: "📚 Коллекция" }, { text: "🛒 Market" }],
    [{ text: "📊 Моя статистика" }, { text: "🏆 Топ" }],
    [{ text: "📝 Оставить заявку" }]
  ],
  resize_keyboard: true
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/") {
      return Response.json({ ok: true, service: "VLFS - Cards", bot: "@vlfscardsbot", database: Boolean(env.DB), tokenConfigured: Boolean(env.BOT_TOKEN) });
    }
    if (request.method === "GET" && url.pathname === "/setup-webhook") {
      if (!env.SETUP_KEY || url.searchParams.get("k") !== env.SETUP_KEY) return new Response("Forbidden", { status: 403 });
      if (!env.BOT_TOKEN) return Response.json({ ok: false, error: "BOT_TOKEN secret is missing" }, { status: 503 });
      const hook = await fetch(`${API}/bot${env.BOT_TOKEN}/setWebhook`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: `${url.origin}/webhook`, secret_token: env.WEBHOOK_SECRET, allowed_updates: ["message", "callback_query"] })
      });
      return Response.json(await hook.json());
    }
    if (request.method !== "POST" || url.pathname !== "/webhook") return new Response("Not found", { status: 404 });
    if (!env.BOT_TOKEN || !env.DB) return new Response("Bot is not configured", { status: 503 });
    if (env.WEBHOOK_SECRET && request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
      return new Response("Unauthorized", { status: 401 });
    }
    let update;
    try { update = await request.json(); } catch { return new Response("Bad JSON", { status: 400 }); }
    const work = (async () => {
      try {
        if (update.message) await onMessage(update.message, env);
        if (update.callback_query) await onCallback(update.callback_query, env);
      } catch (error) {
        console.error("Update error:", error?.stack || error);
      }
    })();
    if (ctx?.waitUntil) ctx.waitUntil(work);
    else await work;
    return new Response("OK");
  }
};

async function tg(env, method, body) {
  const response = await fetch(`${API}/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!data.ok) console.error("Telegram API error", method, data);
  return data;
}
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const adminIds = (env) => (env.ADMIN_IDS || "").split(",").map(x => x.trim()).filter(Boolean);
const isAdmin = (id, env) => adminIds(env).includes(String(id));
const nameOf = (u) => [u.first_name, u.last_name].filter(Boolean).join(" ") || u.username || "Игрок";
const send = (env, chat_id, text, extra = {}) => tg(env, "sendMessage", { chat_id, text, parse_mode: "HTML", ...extra });
async function sendFinalPhoto(env,chatId){
 const response=await fetch("https://raw.githubusercontent.com/sohalegenda-wq/vlfscards/b4dc105125c849af9327bac98c567d7cd92c6002/assets/final-photo.jpg.b64");
 if(!response.ok)return send(env,chatId,"⚠️ Финальное фото временно недоступно.");
 const encoded=(await response.text()).trim();
 const bytes=Uint8Array.from(atob(encoded),ch=>ch.charCodeAt(0));
 const form=new FormData();
 form.append("chat_id",String(chatId));
 form.append("photo",new Blob([bytes],{type:"image/jpeg"}),"vlfs-final.jpg");
 form.append("caption","🎬 ФИНАЛЬНАЯ СЦЕНА\n\nОперация завершена. Новогодний мяч возвращён, а команда снова вместе.");
 const result=await fetch(`${API}/bot${env.BOT_TOKEN}/sendPhoto`,{method:"POST",body:form});
 const data=await result.json();
 if(!data.ok)console.error("sendPhoto failed",data);
 return data;
}

const kb = (inline_keyboard) => ({ inline_keyboard });

async function ensureUser(user, env) {
  await env.DB.prepare("INSERT INTO users (telegram_id, username, first_name) VALUES (?, ?, ?) ON CONFLICT(telegram_id) DO UPDATE SET username=excluded.username, first_name=excluded.first_name")
    .bind(String(user.id), user.username || null, user.first_name || null).run();
}
function mainKeyboard() { return { reply_markup: MENU }; }
function inlineMenu() {
  return kb([
    [{ text: "🎁 Распаковать", callback_data: "open" }],
    [{ text: "📚 Коллекция", callback_data: "collection" }, { text: "🛒 Market", callback_data: "market" }],
    [{ text: "📊 Статистика", callback_data: "stats" }, { text: "🏆 Топ", callback_data: "top" }]
  ]);
}
async function onMessage(m, env) {
  if (!m.from || m.from.is_bot || !m.chat) return;
  await ensureUser(m.from, env);
  await env.DB.prepare("INSERT INTO bot_chats (chat_id,chat_type,title,active,updated_at) VALUES (?,?,?,1,?) ON CONFLICT(chat_id) DO UPDATE SET chat_type=excluded.chat_type,title=excluded.title,active=1,updated_at=excluded.updated_at")
    .bind(String(m.chat.id),m.chat.type||"unknown",m.chat.title||[m.chat.first_name,m.chat.last_name].filter(Boolean).join(" ")||m.chat.username||null,Math.floor(Date.now()/1000)).run();
  const rawText = (m.text || "").trim();
  const text = rawText.replace(/^\/([a-z0-9_]+)@[a-z0-9_]+/i, "/$1");
  m = { ...m, text };
  const lower = text.toLowerCase();
  const chatId = m.chat.id;
  const userId = String(m.from.id);
  if (lower === "/id") return send(env, chatId, `Твой Telegram ID: <code>${userId}</code>`);
  if (lower === "/help") return send(env, chatId, "<b>VLFS Cards</b>\\n/pack — открыть пак\\n/penalty — серия пенальти\\n/event — новогодняя история\\n/collection — мои карточки\\n/market — рынок\\n/stats — статистика\\n/top — таблица игроков\\n/id — мой ID");
  if (lower.startsWith("/start") || lower === "меню" || lower === "menu") {
    return send(env, chatId, `<b>VLFS - Cards</b>\n\nДобро пожаловать! Открывай паки, собирай футболистов VLFS и поднимайся в рейтинге коллекционеров.\n\nРаспаковка доступна раз в час. В группах напиши «Распаковать».`, mainKeyboard());
  }
  if (lower === "распаковать" || lower === "🎁 распаковать" || lower === "/pack" || lower.startsWith("/pack@")) return openPack(m, env);
  if (lower === "пенальти" || lower === "⚽ пенальти" || lower === "/penalty") return startPenalty(m, env);
  if (lower === "🎄 новогодний ивент" || lower === "новогодний ивент" || lower === "/event" || lower === "/newyear") return holidayEvent(env, chatId, userId);
  if (lower === "📚 коллекция" || lower === "коллекция" || lower === "/collection") return collection(env, chatId, userId);
  if (lower === "🛒 market" || lower === "market" || lower === "/market") return market(env, chatId, userId);
  if (lower === "📊 моя статистика" || lower === "моя статистика" || lower === "/stats") return stats(env, chatId, userId);
  if (lower === "🏆 топ" || lower === "топ" || lower === "/top") return top(env, chatId);
  if (lower === "📝 оставить заявку" || lower === "оставить заявку" || lower === "/request") {
    await env.DB.prepare("INSERT INTO requests (telegram_id, chat_id, message) VALUES (?, ?, ?)")
      .bind(userId, String(chatId), "Пользователь открыл форму заявки").run();
    return send(env, chatId, "Напиши заявку следующим сообщением в формате:\n<code>/request Текст заявки</code>");
  }
  if (lower.startsWith("/request ")) {
    const body = text.slice(9).trim();
    if (!body) return send(env, chatId, "Добавь текст после команды /request.");
    await env.DB.prepare("INSERT INTO requests (telegram_id, chat_id, message) VALUES (?, ?, ?)")
      .bind(userId, String(chatId), body).run();
    return send(env, chatId, "Заявка отправлена администрации VLFS.");
  }
  if (lower.startsWith("/sell")) return sellCard(m, env);
  if (lower.startsWith("/buy")) return buyListing(m, env);
  if (lower === "/admin") {
    if (!isAdmin(userId, env)) return send(env, chatId, "Команда доступна только администраторам.");
    return send(env, chatId, "<b>АДМИНИСТРАТОР</b>\\n\\n<b>Рассылка</b>\\n/announce all Текст — всем пользователям и чатам\\n/announce users Текст — пользователям в личке\\n/announce chats Текст — группам\\n/broadcaststats — охват рассылки\\n\\n<b>Статистика и заявки</b>\\n/adminstats\\n/eventstats\\n/requests\\n/requestdone ID\\n\\n<b>Карточки</b>\\n/addcard Имя|Клуб|Позиция|Внешность|Шанс|Коллекция|Очки\\n/cards\\n/setchance ID ШАНС\\n/togglecard ID\\n/give ID USER_ID\\n\\n<b>Игроки</b>\\n/points USER_ID ЧИСЛО\\n/bonus USER_ID ЧИСЛО\\n\\n<b>Ивент</b>\\n/eventreset all\\n/eventreset USER_ID", {reply_markup:kb([[{text:"Статистика",callback_data:"adm:stats"},{text:"Ивент",callback_data:"adm:event"}],[{text:"Заявки",callback_data:"adm:requests"}]])});
  }
  if (lower.startsWith("/announce")) return announce(m,env);
  if (lower === "/broadcaststats") return broadcastStats(m,env);
  if (lower === "/adminstats") return adminStats(m,env);
  if (lower === "/eventstats") return eventStats(m,env);
  if (lower.startsWith("/eventreset ")) return resetEvent(m,env);
  if (lower.startsWith("/togglecard ")) return toggleCard(m,env);
  if (lower.startsWith("/points ")) return setUserPoints(m,env);
  if (lower.startsWith("/bonus ")) return setUserBonus(m,env);
  if (lower.startsWith("/requestdone ")) return closeRequest(m,env);
  if (lower.startsWith("/addcard ")) return addCard(m, env);
  if (lower === "/cards") return listCards(m, env);
  if (lower.startsWith("/setchance ")) return setChance(m, env);
  if (lower.startsWith("/give ")) return giveCard(m, env);
  if (lower === "/requests") return listRequests(m, env);
  if (m.chat.type !== "private" && lower.startsWith("/")) return;
  if (m.chat.type !== "private" && lower.length > 0) {
    // Text triggers in groups; disable BotFather privacy mode so Telegram forwards ordinary group messages.
    if (lower.includes("распаковать")) return openPack(m, env);
    if (lower === "коллекция") return collection(env, chatId, userId);
    if (lower === "топ") return top(env, chatId);
  }
}

async function announce(m,env){
 const uid=String(m.from.id),chatId=m.chat.id;
 if(!isAdmin(uid,env)) return send(env,chatId,"Команда доступна только администраторам.");
 const raw=(m.text||"").trim();
 const match=raw.match(/^\\/announce(?:@[a-z0-9_]+)?\\s+(all|users|chats)\\s+([\\s\\S]+)$/i);
 if(!match) return send(env,chatId,"Формат:\\n<code>/announce all Текст</code>\\n<code>/announce users Текст</code>\\n<code>/announce chats Текст</code>\\n\\nРассылка уйдёт всем сохранённым получателям. Личные сообщения дойдут только тем, кто уже запускал бота.");
 const target=match[1].toLowerCase(),body=match[2].trim();
 if(!body) return send(env,chatId,"Добавь текст объявления.");
 if(body.length>3500) return send(env,chatId,"Слишком длинное объявление. Максимум 3500 символов.");
 const users=target==="chats"?[]:(await env.DB.prepare("SELECT telegram_id AS id FROM users").all()).results||[];
 const chats=target==="users"?[]:(await env.DB.prepare("SELECT chat_id AS id FROM bot_chats WHERE active=1").all()).results||[];
 const recipients=[...new Set([...users.map(x=>String(x.id)),...chats.map(x=>String(x.id))])];
 if(!recipients.length)return send(env,chatId,"Получателей пока нет.");
 await send(env,chatId,"Рассылка запущена. Получателей: "+recipients.length+". Итог пришлю отдельным сообщением.");
 let sent=0,failed=0,blocked=0;
 const announcement="📢 <b>ОБЪЯВЛЕНИЕ VLFS</b>\\n\\n"+esc(body);
 for(const id of recipients){
  try{
   const result=await tg(env,"sendMessage",{chat_id:id,text:announcement,parse_mode:"HTML",disable_web_page_preview:true});
   if(result?.ok)sent++;
   else{
    failed++;
    const desc=String(result?.description||"").toLowerCase();
    if(desc.includes("blocked")||desc.includes("chat not found")||desc.includes("deactivated")){
     blocked++;
     await env.DB.prepare("UPDATE bot_chats SET active=0 WHERE chat_id=?").bind(id).run().catch(()=>{});
    }
   }
  }catch(e){failed++;console.error("Broadcast recipient failed",id,e?.message||e);}
  await new Promise(resolve=>setTimeout(resolve,45));
 }
 return send(env,chatId,"Рассылка завершена.\\nДоставлено: <b>"+sent+"</b>\\nОшибок: <b>"+failed+"</b>\\nНедоступные получатели: <b>"+blocked+"</b>");
}
async function broadcastStats(m,env){
 if(!isAdmin(m.from.id,env))return send(env,m.chat.id,"Команда доступна только администраторам.");
 const u=await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first();
 const c=await env.DB.prepare("SELECT COUNT(*) AS n FROM bot_chats WHERE active=1").first();
 return send(env,m.chat.id,"Получатели рассылки\\nПользователи: <b>"+(u?.n||0)+"</b>\\nЧаты: <b>"+(c?.n||0)+"</b>");
}

async function onCallback(q, env) {
  const data = q.data || "";
  const msg = q.message;
  if (!msg || !q.from) return;
  await ensureUser(q.from, env);
  await tg(env, "answerCallbackQuery", { callback_query_id: q.id });
  const fake = { chat: msg.chat, from: q.from, message_id: msg.message_id };
  if (data.startsWith("adm:")) {
    if (!isAdmin(q.from.id,env)) return send(env,msg.chat.id,"Нет доступа.");
    const a=data.slice(4);
    if(a==="stats") return adminStats(fake,env);
    if(a==="event") return eventStats(fake,env);
    if(a==="requests") return listRequests(fake,env);
  }
  if (data === "open") return openPack(fake, env);
  if (data === "penalty") return startPenalty(fake, env);
  if (data.startsWith("ny:")) return holidayAction(env, msg.chat.id, String(q.from.id), data.slice(3));
  if (data.startsWith("penpage:")) return showPenaltyPlayers(env, msg.chat.id, String(q.from.id), Number(data.split(":")[1]) || 0);
  if (data.startsWith("penplayer:")) return choosePenaltyPlayer(env, msg.chat.id, String(q.from.id), Number(data.split(":")[1]));
  if (data.startsWith("penshot:")) return finishPenalty(env, msg.chat.id, String(q.from.id), data.split(":")[1]);
  if (data === "collection") return collection(env, msg.chat.id, String(q.from.id));
  if (data === "market") return market(env, msg.chat.id, String(q.from.id));
  if (data === "stats") return stats(env, msg.chat.id, String(q.from.id));
  if (data === "top") return top(env, msg.chat.id);
}

async function openPack(m, env) {
  const uid = String(m.from.id), chatId = m.chat.id, now = Math.floor(Date.now() / 1000);
  const admin = isAdmin(uid, env);
  const user = await env.DB.prepare("SELECT last_open_at,bonus_spins FROM users WHERE telegram_id=?").bind(uid).first();
  let usedBonus = false;
  const onCooldown = !admin && user?.last_open_at && now - user.last_open_at < HOUR;
  if (onCooldown && (user?.bonus_spins || 0) > 0) {
    const bonus = await env.DB.prepare("UPDATE users SET bonus_spins=bonus_spins-1 WHERE telegram_id=? AND bonus_spins>0").bind(uid).run();
    usedBonus = Boolean(bonus.meta?.changes);
  }
  if (onCooldown && !usedBonus) {
    const left = HOUR - (now - user.last_open_at);
    const mins = Math.ceil(left / 60);
    return send(env, chatId, `⏳ Следующая попытка будет доступна через <b>${mins} мин.</b>`);
  }
  const cards = await env.DB.prepare("SELECT * FROM cards WHERE active=1 AND chance>0").all();
  if (!cards.results?.length) return send(env, chatId, "Пока нет доступных карточек. Администратор ещё не добавил игроков.");
  if (!admin && !usedBonus) {
    const claim = await env.DB.prepare("UPDATE users SET last_open_at=? WHERE telegram_id=? AND (last_open_at IS NULL OR last_open_at<=?)")
      .bind(now, uid, now - HOUR).run();
    if (!claim.meta?.changes) {
      const latest = await env.DB.prepare("SELECT last_open_at FROM users WHERE telegram_id=?").bind(uid).first();
      const left = HOUR - (now - (latest?.last_open_at || now));
      return send(env, chatId, `⏳ Следующая попытка через ${Math.max(1, Math.ceil(left / 60))} мин.`);
    }
  }
  const pool = cards.results;
  const total = pool.reduce((s, c) => s + Number(c.chance), 0);
  let roll = Math.random() * total, picked = pool[pool.length - 1];
  for (const card of pool) { roll -= Number(card.chance); if (roll <= 0) { picked = card; break; } }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO user_cards (telegram_id, card_id, quantity) VALUES (?, ?, 1) ON CONFLICT(telegram_id, card_id) DO UPDATE SET quantity=quantity+1").bind(uid, picked.id),
    env.DB.prepare("UPDATE users SET points=points+?, packs_opened=packs_opened+1 WHERE telegram_id=?").bind(picked.points, uid),
    env.DB.prepare("INSERT INTO open_log (telegram_id, chat_id, card_id, points_awarded, opened_at) VALUES (?, ?, ?, ?, ?)").bind(uid, String(chatId), picked.id, picked.points, now)
  ]);
  const current = await env.DB.prepare("SELECT points,bonus_spins FROM users WHERE telegram_id=?").bind(uid).first();
  const caption = `💥 <b>Вам выпал: ${esc(picked.name)}!</b>\n\n📦 Коллекция: «${esc(picked.collection)}»\n🏟 Клуб: ${esc(picked.club)}\n🎯 Позиция: ${esc(picked.position)}\n🎭 Внешность: ${esc(picked.appearance)}\n⭐ +${picked.points} очков (всего ${current.points})\n🎟 Бесплатных круток: ${current.bonus_spins || 0}\n\n${admin ? "♾️ Для администратора паки доступны без ограничений!" : usedBonus ? "🎟 Использована бонусная крутка!" : "⏳ Следующая попытка через час!"}`;
  return send(env, chatId, caption, { reply_markup: inlineMenu() });
}

async function collection(env, chatId, uid) {
  const rows = await env.DB.prepare("SELECT c.id,c.name,c.collection,c.club,c.position,c.rating,c.appearance,uc.quantity FROM user_cards uc JOIN cards c ON c.id=uc.card_id WHERE uc.telegram_id=? ORDER BY c.name").bind(uid).all();
  if (!rows.results?.length) return send(env, chatId, "📚 Твоя коллекция пока пуста. Напиши «Распаковать», чтобы получить первую карточку.");
  const lines = rows.results.map(c => `<b>#${c.id} ${esc(c.name)}</b> ×${c.quantity}\n🏟 ${esc(c.club)} · ${esc(c.position)}\n📦 ${esc(c.collection)}`);
  return send(env, chatId, `📚 <b>Твоя коллекция</b>\n\n${lines.join("\n\n")}`);
}
async function stats(env, chatId, uid) {
  const u = await env.DB.prepare("SELECT points,packs_opened,last_open_at FROM users WHERE telegram_id=?").bind(uid).first();
  const count = await env.DB.prepare("SELECT COALESCE(SUM(quantity),0) AS n FROM user_cards WHERE telegram_id=?").bind(uid).first();
  const unique = await env.DB.prepare("SELECT COUNT(*) AS n FROM user_cards WHERE telegram_id=?").bind(uid).first();
  return send(env, chatId, `📊 <b>Моя статистика</b>\n\n🎁 Открыто паков: ${u?.packs_opened || 0}\n🃏 Всего карточек: ${count?.n || 0}\n✨ Уникальных: ${unique?.n || 0}\n⭐ Очки: ${u?.points || 0}`);
}
async function top(env, chatId) {
  const rows = await env.DB.prepare("SELECT u.telegram_id,u.username,u.first_name,u.points,COUNT(uc.id) AS unique_cards FROM users u LEFT JOIN user_cards uc ON uc.telegram_id=u.telegram_id GROUP BY u.telegram_id ORDER BY u.points DESC,u.packs_opened DESC LIMIT 10").all();
  const lines = rows.results.map((u,i) => `${i+1}. ${esc(u.username ? "@"+u.username : u.first_name || "Игрок")} — ⭐ ${u.points} · 🃏 ${u.unique_cards}`);
  return send(env, chatId, `🏆 <b>Топ коллекционеров VLFS</b>\n\n${lines.length ? lines.join("\n") : "Пока нет участников."}`);
}
async function market(env, chatId, uid) {
  const rows = await env.DB.prepare("SELECT l.id,l.price,c.name,c.club,c.position,u.username,u.first_name FROM market_listings l JOIN cards c ON c.id=l.card_id JOIN users u ON u.telegram_id=l.seller_id WHERE l.status='active' ORDER BY l.id DESC LIMIT 15").all();
  const lines = rows.results.map(x => `#${x.id} · <b>${esc(x.name)}</b> — ⭐ ${x.price}\n🏟 ${esc(x.club)} · продавец: ${esc(x.username ? "@"+x.username : x.first_name || "Игрок")}\nКупить: <code>/buy ${x.id}</code>`);
  return send(env, chatId, `🛒 <b>VLFS Market</b>\n\n${lines.length ? lines.join("\n\n") : "Сейчас предложений нет."}\n\nПродать карточку: <code>/sell ID_КАРТОЧКИ ЦЕНА</code>`);
}
async function sellCard(m, env) {
  const chatId=m.chat.id, uid=String(m.from.id), parts=(m.text||"").trim().split(/\s+/), cardId=Number(parts[1]), price=Number(parts[2]);
  if (!Number.isInteger(cardId)||!Number.isInteger(price)||price<1) return send(env,chatId,"Формат: <code>/sell ID_КАРТОЧКИ ЦЕНА</code>. ID виден в коллекции.");
  const owned=await env.DB.prepare("SELECT quantity FROM user_cards WHERE telegram_id=? AND card_id=?").bind(uid,cardId).first();
  if (!owned?.quantity) return send(env,chatId,"У тебя нет этой карточки.");
  const listed=await env.DB.prepare("SELECT id FROM market_listings WHERE seller_id=? AND card_id=? AND status='active'").bind(uid,cardId).first();
  if (listed) return send(env,chatId,"Эта карточка уже выставлена на рынок.");
  await env.DB.batch([
    env.DB.prepare("UPDATE user_cards SET quantity=quantity-1 WHERE telegram_id=? AND card_id=?").bind(uid,cardId),
    env.DB.prepare("DELETE FROM user_cards WHERE telegram_id=? AND card_id=? AND quantity<=0").bind(uid,cardId),
    env.DB.prepare("INSERT INTO market_listings (seller_id,card_id,price) VALUES (?,?,?)").bind(uid,cardId,price)
  ]);
  return send(env,chatId,"Карточка выставлена на Market.");
}
async function buyListing(m, env) {
  const chatId=m.chat.id, buyer=String(m.from.id), id=Number((m.text||"").trim().split(/\s+/)[1]);
  if (!Number.isInteger(id)) return send(env,chatId,"Формат: <code>/buy ID_ЛОТА</code>.");
  const l=await env.DB.prepare("SELECT * FROM market_listings WHERE id=? AND status='active'").bind(id).first();
  if (!l) return send(env,chatId,"Лот уже недоступен.");
  if (l.seller_id===buyer) return send(env,chatId,"Нельзя купить собственный лот.");
  const b=await env.DB.prepare("SELECT points FROM users WHERE telegram_id=?").bind(buyer).first();
  if ((b?.points||0)<l.price) return send(env,chatId,"Недостаточно очков для покупки.");
  const sellerCard=await env.DB.prepare("SELECT id FROM user_cards WHERE telegram_id=? AND card_id=?").bind(l.seller_id,l.card_id).first();
  if (!sellerCard) return send(env,chatId,"Лот больше недоступен.");
  const result=await env.DB.batch([
    env.DB.prepare("UPDATE market_listings SET status='sold' WHERE id=? AND status='active'").bind(id),
    env.DB.prepare("UPDATE users SET points=points-? WHERE telegram_id=? AND points>=?").bind(l.price,buyer,l.price),
    env.DB.prepare("UPDATE users SET points=points+? WHERE telegram_id=?").bind(l.price,l.seller_id),
    env.DB.prepare("INSERT INTO user_cards (telegram_id,card_id,quantity) VALUES (?,?,1) ON CONFLICT(telegram_id,card_id) DO UPDATE SET quantity=quantity+1").bind(buyer,l.card_id)
  ]);
  await env.DB.prepare("DELETE FROM user_cards WHERE telegram_id=? AND card_id=? AND quantity<=0").bind(l.seller_id,l.card_id).run();
  return send(env,chatId,"Покупка завершена. Карточка добавлена в твою коллекцию.");
}
async function adminOnly(m, env) {
  if (!isAdmin(m.from.id,env)) { await send(env,m.chat.id,"Нет доступа."); return false; }
  return true;
}
async function addCard(m, env) {
  if (!await adminOnly(m,env)) return;
  const raw=(m.text||"").slice(9).trim(), p=raw.split("|").map(x=>x.trim());
  if (p.length<7) return send(env,m.chat.id,"Формат:\n<code>/addcard Имя|Клуб|Позиция|Внешность|Шанс|Коллекция|Очки</code>");
  const [name,club,position,appearance,chance,collection,points]=p;
  const r=await env.DB.prepare("INSERT INTO cards (name,club,position,rating,appearance,chance,collection,points) VALUES (?,?,?,?,?,?,?,?)")
    .bind(name,club,position,0,appearance,Math.max(0.01,Number(chance)||1),collection,Math.max(0,Number(points)||0)).run();
  return send(env,m.chat.id,`Карточка «${esc(name)}» добавлена. ID: ${r.meta.last_row_id}`);
}
async function listCards(m,env) {
  if (!await adminOnly(m,env)) return;
  const r=await env.DB.prepare("SELECT id,name,club,chance,active FROM cards ORDER BY id DESC LIMIT 40").all();
  return send(env,m.chat.id,r.results.map(c=>`#${c.id} ${esc(c.name)} · ${esc(c.club)} · шанс ${c.chance}% · ${c.active?"активна":"выключена"}`).join("\n")||"Карточек пока нет.");
}
async function setChance(m,env) {
  if (!await adminOnly(m,env)) return;
  const p=(m.text||"").trim().split(/\s+/), id=Number(p[1]), chance=Number(p[2]);
  if (!Number.isInteger(id)||!Number.isFinite(chance)||chance<=0) return send(env,m.chat.id,"Формат: <code>/setchance ID ШАНС</code>");
  await env.DB.prepare("UPDATE cards SET chance=? WHERE id=?").bind(chance,id).run();
  return send(env,m.chat.id,"Шанс обновлён.");
}
async function giveCard(m,env) {
  if (!await adminOnly(m,env)) return;
  const p=(m.text||"").trim().split(/\s+/), cardId=Number(p[1]), uid=p[2];
  if (!Number.isInteger(cardId)||!uid) return send(env,m.chat.id,"Формат: <code>/give ID USER_ID</code>");
  const card=await env.DB.prepare("SELECT id FROM cards WHERE id=?").bind(cardId).first();
  if (!card) return send(env,m.chat.id,"Карточка не найдена.");
  await env.DB.prepare("INSERT INTO user_cards (telegram_id,card_id,quantity) VALUES (?,?,1) ON CONFLICT(telegram_id,card_id) DO UPDATE SET quantity=quantity+1").bind(uid,cardId).run();
  return send(env,m.chat.id,"Карточка выдана.");
}
async function listRequests(m,env) {
  if (!await adminOnly(m,env)) return;
  const r=await env.DB.prepare("SELECT id,telegram_id,message,created_at FROM requests WHERE status='new' ORDER BY id DESC LIMIT 10").all();
  return send(env,m.chat.id,r.results.map(x=>`#${x.id} · user ${x.telegram_id}\n${esc(x.message)}`).join("\n\n")||"Новых заявок нет.");
}


async function adminStats(m,env){
 if(!await adminOnly(m,env))return;
 const [u,c,l,r,t]=await Promise.all([env.DB.prepare("SELECT COUNT(*) n FROM users").first(),env.DB.prepare("SELECT COUNT(*) n FROM cards WHERE active=1").first(),env.DB.prepare("SELECT COUNT(*) n FROM market_listings WHERE status='active'").first(),env.DB.prepare("SELECT COUNT(*) n FROM requests WHERE status='new'").first(),env.DB.prepare("SELECT COALESCE(SUM(packs_opened),0) packs,COALESCE(SUM(points),0) points FROM users").first()]);
 return send(env,m.chat.id,`📊 <b>СТАТИСТИКА VLFS</b>\\n\\n👥 Игроков: <b>${u.n}</b>\\n🃏 Активных карточек: <b>${c.n}</b>\\n🎁 Открыто паков: <b>${t.packs}</b>\\n⭐ Очков суммарно: <b>${t.points}</b>\\n🛒 Активных лотов: <b>${l.n}</b>\\n📝 Новых заявок: <b>${r.n}</b>`);
}
async function eventStats(m,env){
 if(!await adminOnly(m,env))return;
 const s=await env.DB.prepare("SELECT COUNT(*) total,SUM(CASE WHEN completed=1 THEN 1 ELSE 0 END) completed,SUM(CASE WHEN stage>0 AND completed=0 THEN 1 ELSE 0 END) active FROM holiday_event").first();
 const i=await env.DB.prepare("SELECT COUNT(*) n FROM holiday_inventory").first();
 return send(env,m.chat.id,`🎄 <b>НОВОГОДНИЙ ИВЕНТ</b>\\n\\n👥 Начали: <b>${s.total||0}</b>\\n🏁 Завершили: <b>${s.completed||0}</b>\\n▶️ В процессе: <b>${s.active||0}</b>\\n🧩 Предметов: <b>${i.n||0}</b>`);
}
async function resetEvent(m,env){
 if(!await adminOnly(m,env))return;
 const id=(m.text||"").trim().split(/\s+/)[1];
 if(!id)return send(env,m.chat.id,"Формат: <code>/eventreset all</code> или <code>/eventreset USER_ID</code>");
 if(id.toLowerCase()==="all"){await env.DB.batch([env.DB.prepare("DELETE FROM holiday_inventory"),env.DB.prepare("DELETE FROM holiday_event")]);return send(env,m.chat.id,"♻️ Прогресс ивента сброшен у всех. Все начнут с пролога при следующем запуске.");}
 await env.DB.batch([env.DB.prepare("DELETE FROM holiday_inventory WHERE telegram_id=?").bind(id),env.DB.prepare("DELETE FROM holiday_event WHERE telegram_id=?").bind(id)]);
 return send(env,m.chat.id,`♻️ Прогресс игрока <code>${esc(id)}</code> сброшен.`);
}
async function toggleCard(m,env){
 if(!await adminOnly(m,env))return;
 const id=Number((m.text||"").trim().split(/\s+/)[1]);if(!Number.isInteger(id))return send(env,m.chat.id,"Формат: <code>/togglecard ID</code>");
 const x=await env.DB.prepare("SELECT id,name,active FROM cards WHERE id=?").bind(id).first();if(!x)return send(env,m.chat.id,"Карточка не найдена.");
 await env.DB.prepare("UPDATE cards SET active=? WHERE id=?").bind(x.active?0:1,id).run();
 return send(env,m.chat.id,`Карточка «${esc(x.name)}» теперь ${x.active?"выключена":"включена"}.`);
}
async function setUserPoints(m,env){
 if(!await adminOnly(m,env))return;const p=(m.text||"").trim().split(/\s+/),id=p[1],n=Number(p[2]);
 if(!id||!Number.isInteger(n)||n<0)return send(env,m.chat.id,"Формат: <code>/points USER_ID ЧИСЛО</code>");
 const r=await env.DB.prepare("UPDATE users SET points=? WHERE telegram_id=?").bind(n,id).run();return send(env,m.chat.id,r.meta?.changes?`Очки игрока ${esc(id)}: <b>${n}</b>.`:"Игрок не найден.");
}
async function setUserBonus(m,env){
 if(!await adminOnly(m,env))return;const p=(m.text||"").trim().split(/\s+/),id=p[1],n=Number(p[2]);
 if(!id||!Number.isInteger(n)||n<0)return send(env,m.chat.id,"Формат: <code>/bonus USER_ID ЧИСЛО</code>");
 const r=await env.DB.prepare("UPDATE users SET bonus_spins=? WHERE telegram_id=?").bind(n,id).run();return send(env,m.chat.id,r.meta?.changes?`Бонусные крутки игрока ${esc(id)}: <b>${n}</b>.`:"Игрок не найден.");
}
async function closeRequest(m,env){
 if(!await adminOnly(m,env))return;const id=Number((m.text||"").trim().split(/\s+/)[1]);if(!Number.isInteger(id))return send(env,m.chat.id,"Формат: <code>/requestdone ID</code>");
 const r=await env.DB.prepare("UPDATE requests SET status='done' WHERE id=? AND status='new'").bind(id).run();return send(env,m.chat.id,r.meta?.changes?"Заявка закрыта.":"Новая заявка не найдена.");
}

async function startPenalty(m, env) {
  const uid = String(m.from.id), chatId = m.chat.id, now = Math.floor(Date.now()/1000);
  const user = await env.DB.prepare("SELECT penalty_last_at FROM users WHERE telegram_id=?").bind(uid).first();
  if (user?.penalty_last_at && now-user.penalty_last_at < HOUR) {
    const mins = Math.ceil((HOUR-(now-user.penalty_last_at))/60);
    return send(env,chatId,`⏳ Следующий пенальти будет доступен через <b>${mins} мин.</b>`);
  }
  const claim = await env.DB.prepare("UPDATE users SET penalty_last_at=? WHERE telegram_id=? AND (penalty_last_at IS NULL OR penalty_last_at<=?)").bind(now,uid,now-HOUR).run();
  if (!claim.meta?.changes) return send(env,chatId,"⏳ Пенальти уже сыгран. Попробуй позже.");
  const rows = await env.DB.prepare("SELECT c.id,c.name,c.club,uc.quantity FROM user_cards uc JOIN cards c ON c.id=uc.card_id WHERE uc.telegram_id=? AND uc.quantity>0 ORDER BY c.name").bind(uid).all();
  if (!rows.results?.length) return send(env,chatId,"Сначала получи хотя бы одну карточку игрока в коллекцию.");
  await env.DB.prepare("DELETE FROM pending_penalties WHERE telegram_id=?").bind(uid).run();
  return showPenaltyPlayers(env,chatId,uid,0);
}
async function showPenaltyPlayers(env,chatId,uid,offset=0) {
  const rows = await env.DB.prepare("SELECT c.id,c.name,c.club,uc.quantity FROM user_cards uc JOIN cards c ON c.id=uc.card_id WHERE uc.telegram_id=? AND uc.quantity>0 ORDER BY c.name LIMIT 20 OFFSET ?").bind(uid,offset).all();
  if (!rows.results?.length) return send(env,chatId,"В коллекции нет игроков на этой странице.");
  const buttons = rows.results.map(x=>[{text:`${x.name} · ${x.club}`,callback_data:`penplayer:${x.id}`}]);
  if (offset>0) buttons.push([{text:"⬅️ Назад",callback_data:`penpage:${Math.max(0,offset-20)}`}]);
  if (rows.results.length===20) buttons.push([{text:"Далее ➡️",callback_data:`penpage:${offset+20}`}]);
  return send(env,chatId,"⚽ <b>ПЕНАЛЬТИ</b>\n\nНа воротах — <b>Ким Санчес</b>. Выбери любого игрока из своей коллекции:",{reply_markup:kb(buttons)});
}
async function choosePenaltyPlayer(env,chatId,uid,cardId) {
  const owned = await env.DB.prepare("SELECT c.id,c.name,c.club FROM user_cards uc JOIN cards c ON c.id=uc.card_id WHERE uc.telegram_id=? AND c.id=? AND uc.quantity>0").bind(uid,cardId).first();
  if (!owned) return send(env,chatId,"Этой карточки нет в твоей коллекции.");
  await env.DB.prepare("INSERT INTO pending_penalties (telegram_id,card_id,created_at) VALUES (?,?,?) ON CONFLICT(telegram_id) DO UPDATE SET card_id=excluded.card_id,created_at=excluded.created_at").bind(uid,cardId,Math.floor(Date.now()/1000)).run();
  return send(env,chatId,`⚽ Бьёт <b>${esc(owned.name)}</b> (${esc(owned.club)}).\n\nВыбери направление удара:`,{reply_markup:kb([[{text:"⬅️ В левый угол",callback_data:"penshot:left"},{text:"🎯 По центру",callback_data:"penshot:center"},{text:"В правый угол ➡️",callback_data:"penshot:right"}]])});
}
async function finishPenalty(env,chatId,uid,direction) {
  if (!["left","center","right"].includes(direction)) return;
  const game = await env.DB.prepare("SELECT p.card_id,c.name,c.club FROM pending_penalties p JOIN cards c ON c.id=p.card_id WHERE p.telegram_id=?").bind(uid).first();
  if (!game) return send(env,chatId,"Сначала начни новый пенальти командой /penalty.");
  await env.DB.prepare("DELETE FROM pending_penalties WHERE telegram_id=?").bind(uid).run();
  const goalie = ["left","center","right"][Math.floor(Math.random()*3)];
  const goal = goalie !== direction;
  const bonus = goal ? await env.DB.prepare("UPDATE users SET bonus_spins=bonus_spins+3 WHERE telegram_id=?").bind(uid).run() : null;
  const goalieText = {left:"левый угол",center:"центр",right:"правый угол"};
  const result = goal
    ? `🥅 <b>ГОООЛ!</b> Ким Санчес прыгнул в ${goalieText[goalie]}, а мяч полетел в ${goalieText[direction]}.\n\n🎁 Награда: <b>3 бесплатные крутки!</b>`
    : `🧤 <b>КИМ САНЧЕС ОТБИЛ!</b> Он угадал направление и закрыл ${goalieText[goalie]}.\n\nВ этот раз без бонуса. Попробуешь снова через час.`;
  const left = await env.DB.prepare("SELECT bonus_spins FROM users WHERE telegram_id=?").bind(uid).first();
  return send(env,chatId,`⚽ <b>ПЕНАЛЬТИ</b>\nИгрок: <b>${esc(game.name)}</b>\nТвой удар: ${goalieText[direction]}\nКим Санчес: ${goalieText[goalie]}\n\n${result}\n\n🎟 Бонусных круток на счету: <b>${left?.bonus_spins||0}</b>`);
}

const nyTime=()=>Math.floor(Date.now()/1000);
async function holidayEvent(env,chatId,uid){
 let p=await env.DB.prepare("SELECT * FROM holiday_event WHERE telegram_id=?").bind(uid).first();
 if(!p){await env.DB.prepare("INSERT INTO holiday_event (telegram_id,stage,clue_mask,completed,updated_at) VALUES (?,0,0,0,?)").bind(uid,nyTime()).run();p={stage:0,clue_mask:0,completed:0};}
 if(p.completed)return send(env,chatId,"🎄 <b>ОПЕРАЦИЯ «СПАСТИ НОВЫЙ ГОД»</b>\n\nПервая часть пройдена! Болувок вернул новогодний мяч, но возле ворот нашли неизвестный след. Шарк явно действовал не один. Продолжение истории готовится.\n\n🏅 Награда главы уже получена: 3 бесплатные крутки.");
 if(p.stage===0)return send(env,chatId,"🎄 <b>VLFS: ОПЕРАЦИЯ «СПАСТИ НОВЫЙ ГОД»</b>\n<b>ПРОЛОГ. ПОСЛЕДНИЙ МАТЧ ПЕРЕД ПРАЗДНИКОМ</b>\n\nСтадион Stoke украшен гирляндами. На поле выходят Stoke и Ararat. В центре лежит особенный новогодний футбольный мяч — символ праздничного турнира.\n\nВнезапно из тоннеля появляется Шарк в зелёной шапке Гринча. Он хватает мяч и начинает смеяться.\n\n<b>Шарк:</b> «ХА-ХА-ХА! Никакого новогоднего турнира! Мяч теперь мой!»\n<b>Голд Кросс:</b> «ТЫ ЧТО ТВОРИШЬ?! ВЕРНИ МЯЧ!»\n<b>Палмер:</b> «ЭЙ! СТОЙ!»\n<b>Болувок:</b> «Шарк, положи мяч. Сейчас же!»\n<b>Шарк:</b> «Попробуй догони, герой!»\n\nШарк убегает со стадиона. Игроки Stoke и Ararat кричат ему вслед. Матч остановлен.\n\n<b>Джерард:</b> «Он украл главный новогодний мяч! Без него турнир отменят!»\n<b>Болувок:</b> «Тогда мы его вернём. Я обещаю».\n\nНачинается расследование: свидетели, три части головоломки, секретный код и решающий матч.",{reply_markup:kb([[{text:"▶️ Начать расследование",callback_data:"ny:start"}]])});
 const n=[1,2,4].filter(x=>(p.clue_mask||0)&x).length;
 return send(env,chatId,"🎄 <b>НОВОГОДНИЙ ИВЕНТ</b>\nГлава: "+p.stage+"/4\n🧩 Частей головоломки: "+n+"/3\n\nПродолжай историю Болувока.",{reply_markup:kb([[{text:"📖 Продолжить",callback_data:"ny:continue"}]])});
}
async function holidayAction(env,chatId,uid,a){
 let p=await env.DB.prepare("SELECT * FROM holiday_event WHERE telegram_id=?").bind(uid).first();
 if(!p){return holidayEvent(env,chatId,uid);}
 if(a==="start"){
  await env.DB.prepare("UPDATE holiday_event SET stage=1,updated_at=? WHERE telegram_id=?").bind(nyTime(),uid).run();
  return send(env,chatId,"🕵️ <b>ГЛАВА 1. СВИДЕТЕЛИ</b>\n\nИгроки Stoke и Ararat окружили Болувока у центрального круга.\n\n<b>Голд Кросс:</b> «Шарк побежал к служебному выходу!»\n<b>Кракен:</b> «Он что-то уронил возле скамейки».\n<b>Джерард:</b> «Я слышал, как он сказал: “У старой базы меня не найдут”. И видел у него пропуск».\n\n<b>Болувок:</b> «Нужно собрать показания. С кем поговорим подробнее?»",{reply_markup:kb([[{text:"Голд Кросс · Stoke",callback_data:"ny:w:gold"},{text:"Кракен · Ararat",callback_data:"ny:w:kraken"}],[{text:"Джерард · Stoke",callback_data:"ny:w:gerard"}]])});
 }
 if(a==="continue"){
  if(p.stage===1)return send(env,chatId,"Выбери свидетеля:",{reply_markup:kb([[{text:"Голд Кросс",callback_data:"ny:w:gold"}],[{text:"Кракен",callback_data:"ny:w:kraken"}],[{text:"Джерард",callback_data:"ny:w:gerard"}]])});
  if(p.stage===2)return holidayClues(env,chatId,p);
  if(p.stage===3)return holidayCode(env,chatId);
  if(p.stage===4)return holidayMatch(env,chatId);
 }
 if(a.startsWith("w:")){
  if(p.stage!==1)return holidayEvent(env,chatId,uid);
  const who=a.split(":")[1];
  const speech={gold:"<b>Голд Кросс:</b> «Зелёный шарф Шарка зацепился за ограждение. Я видел нитку!»",kraken:"<b>Кракен:</b> «Он свернул к старому тренировочному корпусу. На снегу остались следы бутс с рисунком молнии».",gerard:"<b>Джерард:</b> «На пропуске был номер 241. Запомнил точно. У старой базы кодовый замок»."};
  await env.DB.prepare("UPDATE holiday_event SET stage=2,updated_at=? WHERE telegram_id=?").bind(nyTime(),uid).run();
  return send(env,chatId,(speech[who]||speech.gold)+"\n\n<b>Болувок:</b> «Отлично. Проверим три места: ограждение, снег и скамейку запасных. Там могут быть части головоломки».",{reply_markup:kb([[{text:"🔍 Искать улики",callback_data:"ny:continue"}]])});
 }
 if(a.startsWith("clue:")){
  if(p.stage!==2)return holidayEvent(env,chatId,uid);
  const n=Number(a.split(":")[1]);if(![1,2,4].includes(n))return;
  const names={1:"Зелёная нить с шарфа Шарка",2:"След бутсы с узором молнии",4:"Обрывок пропуска с номером 241"};
  await env.DB.prepare("INSERT INTO holiday_inventory (telegram_id,item_key,item_name,obtained_at) VALUES (?,?,?,?) ON CONFLICT(telegram_id,item_key) DO NOTHING").bind(uid,"clue"+n,names[n],nyTime()).run();
  const mask=(p.clue_mask||0)|n;
  await env.DB.prepare("UPDATE holiday_event SET clue_mask=?,updated_at=? WHERE telegram_id=?").bind(mask,nyTime(),uid).run();
  if(mask===7){await env.DB.prepare("UPDATE holiday_event SET stage=3 WHERE telegram_id=?").bind(uid).run();return send(env,chatId,"🧩 <b>ВСЕ ТРИ ЧАСТИ НАЙДЕНЫ!</b>\n\nБолувок раскладывает улики на скамейке. Зелёная нить, след бутсы и пропуск складываются в одну историю.\n\n<b>Кракен:</b> «Это точно старая база. Но вход закрыт кодовым замком».\n<b>Болувок:</b> «Номер у нас есть. Осталось открыть дверь».",{reply_markup:kb([[{text:"🔐 Разгадать код",callback_data:"ny:continue"}]])});}
  return holidayClues(env,chatId,{...p,clue_mask:mask});
 }
 if(a.startsWith("code:")){
  if(p.stage!==3)return holidayEvent(env,chatId,uid);
  if(a!=="code:241")return send(env,chatId,"🔒 Неверный код. Вспомни показания Джерарда: номер пропуска — 241.",{reply_markup:kb([[{text:"241",callback_data:"ny:code:241"},{text:"214",callback_data:"ny:code:214"},{text:"421",callback_data:"ny:code:421"}]])});
  await env.DB.prepare("UPDATE holiday_event SET stage=4,updated_at=? WHERE telegram_id=?").bind(nyTime(),uid).run();
  return send(env,chatId,"🔓 <b>ДОСТУП ОТКРЫТ!</b>\n\nДверь старой базы открывается. Внутри никого. На столе лежит карта заснеженного поля и записка:\n\n<i>«Хотите вернуть мяч? Зимний стадион. Один матч. Один шанс. — Шарк»</i>\n\n<b>Болувок:</b> «Он вызывает нас на матч? Команда, собираемся!»",{reply_markup:kb([[{text:"🏟 Перейти к матчу",callback_data:"ny:continue"}]])});
 }
 if(a.startsWith("match:")){
  if(p.stage!==4)return holidayEvent(env,chatId,uid);
  if(a!=="match:pass")return send(env,chatId,"❌ Шарк перекрыл путь. Одиночная игра не сработала. Нужна командная комбинация: используй фланг и отдай пас Болувоку.",{reply_markup:kb([[{text:"Пас на Болувока через фланг",callback_data:"ny:match:pass"}],[{text:"Дальний удар",callback_data:"ny:match:shot"}],[{text:"Обвести всю защиту",callback_data:"ny:match:dribble"}]])});
  const done=await env.DB.prepare("UPDATE holiday_event SET completed=1,updated_at=? WHERE telegram_id=? AND completed=0 AND stage=4").bind(nyTime(),uid).run();
  if(!done.meta?.changes) return holidayEvent(env,chatId,uid);
  await env.DB.batch([env.DB.prepare("UPDATE users SET bonus_spins=bonus_spins+3 WHERE telegram_id=?").bind(uid),env.DB.prepare("INSERT INTO holiday_inventory (telegram_id,item_key,item_name,obtained_at) VALUES (?,?,?,?) ON CONFLICT(telegram_id,item_key) DO NOTHING").bind(uid,"winterball","Снежный след новогоднего мяча",nyTime())]);
  await send(env,chatId,"🥅 <b>ГОЛ! БОЛУВОК СПАСАЕТ НОВЫЙ ГОД!</b>\n\n<b>Болувок:</b> «Голд Кросс, на фланг! Теперь обратно! Я открываюсь!»\n<b>Голд Кросс:</b> «Лови передачу!»\n\nБолувок получает мяч, уходит от защитника и отправляет его в ворота. Шарк оборачивается.\n\n<b>Шарк:</b> «НЕТ! МОЙ ПЛАН!»\n<b>Болувок:</b> «Праздник не украсть. Особенно у целой команды».\n\nНовогодний мяч снова у Stoke и Ararat. Игроки поднимают Болувока на руки.\n\n🎁 <b>НАГРАДА:</b>\n• 3 бесплатные крутки\n• Уникальный предмет «Снежный след»\n• Завершение первой главы\n\nНо возле ворот нашли ещё один след. Шарк действовал не один… <b>Продолжение следует.</b>",{reply_markup:inlineMenu()});
  return sendFinalPhoto(env,chatId);
 }
}
async function holidayClues(env,chatId,p){
 const mask=p.clue_mask||0;
 return send(env,chatId,"🔎 <b>ГЛАВА 2. ТРИ УЛИКИ</b>\n\n<b>Болувок:</b> «Не разбегаемся. Осмотрим всё по порядку».\n\nНайдено частей головоломки: <b>"+[1,2,4].filter(x=>mask&x).length+"/3</b>.",{reply_markup:kb([[{text:(mask&1?"✅":"🔍")+" Ограждение",callback_data:"ny:clue:1"}],[{text:(mask&2?"✅":"🔍")+" Следы на снегу",callback_data:"ny:clue:2"}],[{text:(mask&4?"✅":"🔍")+" Скамейка запасных",callback_data:"ny:clue:4"}]])});
}
async function holidayCode(env,chatId){
 return send(env,chatId,"🔐 <b>ГЛАВА 3. КОД СТАРОЙ БАЗЫ</b>\n\nНа замке три цифры. Джерард видел номер на пропуске Шарка. Он сказал: «Номер был 241».\n\nКакой код вводим?",{reply_markup:kb([[{text:"241",callback_data:"ny:code:241"},{text:"214",callback_data:"ny:code:214"},{text:"421",callback_data:"ny:code:421"}]])});
}
async function holidayMatch(env,chatId){
 return send(env,chatId,"🏟 <b>ГЛАВА 4. МАТЧ ЗА НОВЫЙ ГОД</b>\n\nЗаснеженный стадион. Шарк держит новогодний мяч возле скамейки.\n\n<b>Шарк:</b> «Ну что, Болувок? Думаешь, победишь меня?»\n<b>Болувок:</b> «Мы играем не ради себя. Мы возвращаем праздник».\n\nКоманда перехватывает мяч. У Болувока появляется шанс на атаку.\n\nКак сыграть? Подсказка: командная комбинация надёжнее одиночного рывка.",{reply_markup:kb([[{text:"Пас на Болувока через фланг",callback_data:"ny:match:pass"}],[{text:"Дальний удар",callback_data:"ny:match:shot"}],[{text:"Обвести всю защиту",callback_data:"ny:match:dribble"}]])});
}
