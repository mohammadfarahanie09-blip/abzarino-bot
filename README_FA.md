# ابزارینو فرا | Abzarino Fara

ربات تلگرام با Cloudflare Workers و Webhook؛ بدون VPS یا هاست سنتی.

## امکانات
- تبدیل عکس JPG/PNG به PDF
- تبدیل متن به PDF
- ساخت QR Code به صورت PNG
- عضویت اجباری در کانال `@Studio_Fara`

## پیش‌نیازها
- حساب Cloudflare
- ربات ساخته‌شده با BotFather و توکن آن
- ادمین کردن ربات در کانال `@Studio_Fara` (برای بررسی عضویت)
- نصب Node.js روی کامپیوتر فقط برای انتشار اولیه پروژه

## راه‌اندازی
1. فایل ZIP را استخراج کن.
2. در پوشه پروژه دستور `npm install` را اجرا کن.
3. یک KV Namespace بساز:
   `npx wrangler kv namespace create BOT_DATA`
4. شناسه‌ای که دستور می‌دهد را در `wrangler.toml` جایگزین `PASTE_YOUR_KV_NAMESPACE_ID_HERE` کن.
5. متغیرهای محرمانه را تنظیم کن:
   ```
   npx wrangler secret put BOT_TOKEN
   npx wrangler secret put WEBHOOK_SECRET
   npx wrangler secret put SETUP_SECRET
   ```
   برای `WEBHOOK_SECRET` و `SETUP_SECRET` از رشته‌های تصادفی طولانی استفاده کن.
6. در `wrangler.toml` مقدار `BOT_USERNAME` را بدون @ وارد کن.
7. انتشار:
   `npm run deploy`
8. بعد از انتشار، یک بار این آدرس را در مرورگر باز کن:
   `https://YOUR-WORKER.workers.dev/set-webhook?secret=YOUR_SETUP_SECRET`
9. ربات را در کانال `@Studio_Fara` ادمین کن و دسترسی دیدن اعضا/اطلاعات لازم را به آن بده.

## نکات مهم
- بررسی عضویت کانال فقط وقتی کار می‌کند که ربات در کانال ادمین باشد.
- Worker با webhook اجرا می‌شود و لازم نیست کامپیوتر روشن بماند.
- تبدیل عکس‌های بسیار بزرگ ممکن است به محدودیت حافظه/زمان Worker بخورد.
- در نسخه پایه، PDF متنی از فونت استاندارد استفاده می‌کند؛ بنابراین پشتیبانی کامل از حروف فارسی و راست‌چین هنوز تضمین‌شده نیست. برای خروجی فارسی حرفه‌ای باید فونت فارسی و موتور شکل‌دهی حروف به پروژه اضافه شود.
- توکن ربات را در کد یا فایل عمومی قرار نده؛ فقط با `wrangler secret` ثبت کن.
