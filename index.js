import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import QRCode from "qrcode";

const API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;
const json = (data, status=200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8" }
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/set-webhook") {
      if (!env.SETUP_SECRET || url.searchParams.get("secret") !== env.SETUP_SECRET)
        return new Response("Forbidden", {status:403});
      const r = await tg(env, "setWebhook", {
        url: `${url.origin}/telegram`,
        secret_token: env.WEBHOOK_SECRET
      });
      return json(r);
    }
    if (url.pathname !== "/telegram" || request.method !== "POST")
      return new Response("Abzarino Fara is running.");
    if (env.WEBHOOK_SECRET && request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET)
      return new Response("Forbidden", {status:403});
    try {
      const update = await request.json();
      if (update.message) await onMessage(update.message, env);
      if (update.callback_query) await onCallback(update.callback_query, env);
      return new Response("OK");
    } catch (e) {
      console.error(e);
      return new Response("OK");
    }
  }
};

async function tg(env, method, body) {
  const r = await fetch(API(env.BOT_TOKEN, method), {
    method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(body)
  });
  return r.json();
}
async function send(env, chat_id, text, reply_markup) {
  return tg(env, "sendMessage", {chat_id, text, parse_mode:"HTML", reply_markup});
}
const mainKeyboard = {
  inline_keyboard: [
    [{text:"🖼 تبدیل عکس به PDF", callback_data:"photo_pdf"}],
    [{text:"📝 تبدیل متن به PDF", callback_data:"text_pdf"}],
    [{text:"🔳 ساخت QR Code", callback_data:"qr"}],
    [{text:"📢 عضویت در کانال فرا", url:"https://t.me/Studio_Fara"}]
  ]
};
async function isMember(env, userId) {
  const r = await tg(env, "getChatMember", {chat_id:env.CHANNEL_USERNAME || "@Studio_Fara", user_id:userId});
  if (!r.ok) return false;
  return ["creator","administrator","member"].includes(r.result.status) ||
    (r.result.status === "restricted" && r.result.is_member);
}
async function gate(env, chatId, userId) {
  if (await isMember(env,userId)) return true;
  await send(env, chatId,
    "برای استفاده از ابزارینو فرا، ابتدا عضو کانال ما شو و بعد روی «بررسی عضویت» بزن. 👇",
    {inline_keyboard:[
      [{text:"📢 عضویت در Fara Studio",url:"https://t.me/Studio_Fara"}],
      [{text:"✅ بررسی عضویت",callback_data:"check_join"}]
    ]});
  return false;
}
async function onMessage(m, env) {
  const chatId=m.chat.id, userId=m.from.id, text=(m.text||"").trim();
  if (text.startsWith("/start")) {
    if (!(await gate(env,chatId,userId))) return;
    await send(env,chatId,
      "✨ <b>به ابزارینو فرا خوش آمدی!</b>\n\nیکی از ابزارهای زیر را انتخاب کن:",
      mainKeyboard);
    return;
  }
  if (!(await gate(env,chatId,userId))) return;
  const state=await env.BOT_DATA.get(`state:${userId}`);
  if (state==="await_text") {
    if (!text) { await send(env,chatId,"لطفاً متن را به صورت پیام متنی بفرست."); return; }
    await sendTextPdf(env,chatId,text);
    await env.BOT_DATA.delete(`state:${userId}`);
    return;
  }
  if (state==="await_qr") {
    if (!text) { await send(env,chatId,"لطفاً یک متن یا لینک معتبر بفرست."); return; }
    await sendQr(env,chatId,text);
    await env.BOT_DATA.delete(`state:${userId}`);
    return;
  }
  if (m.photo && state==="await_photo") {
    const photo=m.photo[m.photo.length-1];
    await send(env,chatId,"⏳ تصویر دریافت شد؛ در حال ساخت PDF...");
    try {
      const file=await tg(env,"getFile",{file_id:photo.file_id});
      if (!file.ok) throw new Error("Telegram getFile failed");
      const data=await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${file.result.file_path}`);
      if (!data.ok) throw new Error("Download failed");
      const bytes=await data.arrayBuffer();
      const pdf=await PDFDocument.create();
      const type=(file.result.file_path||"").toLowerCase().endsWith(".png") ? "png" : "jpg";
      const img=type==="png" ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
      const page=pdf.addPage([595.28,841.89]);
      const margin=28, scale=Math.min((page.getWidth()-2*margin)/img.width,(page.getHeight()-2*margin)/img.height);
      const w=img.width*scale,h=img.height*scale;
      page.drawImage(img,{x:(page.getWidth()-w)/2,y:(page.getHeight()-h)/2,width:w,height:h});
      const out=await pdf.save();
      await sendDocument(env,chatId,out,"photo.pdf","📄 فایل PDF تصویر شما آماده است.");
    } catch(e) {
      console.error(e);
      await send(env,chatId,"❌ تبدیل تصویر انجام نشد. لطفاً یک عکس معمولی JPG یا PNG بفرست و دوباره تلاش کن.");
    }
    await env.BOT_DATA.delete(`state:${userId}`);
    return;
  }
  if (m.photo) {
    await send(env,chatId,"برای تبدیل عکس، ابتدا دکمه «تبدیل عکس به PDF» را از منو انتخاب کن.",mainKeyboard);
    return;
  }
  await send(env,chatId,"از منوی اصلی یکی از ابزارها را انتخاب کن.",mainKeyboard);
}
async function onCallback(q, env) {
  const chatId=q.message.chat.id, userId=q.from.id, data=q.data;
  await tg(env,"answerCallbackQuery",{callback_query_id:q.id});
  if (data==="check_join") {
    if (await isMember(env,userId)) {
      await send(env,chatId,"✅ عضویتت تأیید شد! حالا می‌تونی از ربات استفاده کنی.",mainKeyboard);
    } else {
      await gate(env,chatId,userId);
    }
    return;
  }
  if (!(await gate(env,chatId,userId))) return;
  if (data==="photo_pdf") {
    await env.BOT_DATA.put(`state:${userId}`,"await_photo",{expirationTtl:600});
    await send(env,chatId,"🖼 حالا یک عکس JPG یا PNG بفرست تا آن را به PDF تبدیل کنم.\n\nبرای لغو، /start را بزن.");
  } else if (data==="text_pdf") {
    await env.BOT_DATA.put(`state:${userId}`,"await_text",{expirationTtl:600});
    await send(env,chatId,"📝 متن موردنظرت را در یک پیام بفرست تا فایل PDF ساخته شود.\n\nنکته: برای متن فارسی، در نسخه فعلی ممکن است اتصال حروف در بعضی نمایشگرهای PDF کامل نباشد.");
  } else if (data==="qr") {
    await env.BOT_DATA.put(`state:${userId}`,"await_qr",{expirationTtl:600});
    await send(env,chatId,"🔳 متن یا لینکی را که می‌خواهی به QR Code تبدیل شود بفرست.");
  }
}
async function sendTextPdf(env,chatId,text) {
  try {
    const pdf=await PDFDocument.create();
    const page=pdf.addPage([595.28,841.89]);
    const font=await pdf.embedFont("Helvetica");
    const lines=wrapText(text,78);
    let y=800;
    page.drawText("Abzarino Fara",{x:40,y,width:500,size:17,font,color:rgb(0.12,0.28,0.5)});
    y-=42;
    for (const line of lines) {
      if (y<45) {
        const p=pdf.addPage([595.28,841.89]);
        y=800;
        p.drawText(line,{x:40,y,size:11,font});
      } else {
        page.drawText(line,{x:40,y,size:11,font});
      }
      y-=18;
    }
    const out=await pdf.save();
    await sendDocument(env,chatId,out,"text.pdf","📄 فایل PDF متن شما آماده است.");
  } catch(e) {
    console.error(e);
    await send(env,chatId,"❌ ساخت PDF انجام نشد. متن کوتاه‌تری بفرست.");
  }
}
function wrapText(s,max) {
  const words=s.split(/\s+/), lines=[]; let line="";
  for (const word of words) {
    const next=line ? line+" "+word : word;
    if (next.length>max && line) { lines.push(line); line=word; } else line=next;
  }
  if (line) lines.push(line);
  return lines;
}
async function sendQr(env,chatId,text) {
  try {
    const dataUrl=await QRCode.toDataURL(text,{errorCorrectionLevel:"M",margin:2,width:600});
    const bytes=Uint8Array.from(atob(dataUrl.split(",")[1]),c=>c.charCodeAt(0));
    await sendPhoto(env,chatId,bytes,"🔳 QR Code شما آماده است.");
  } catch(e) {
    console.error(e);
    await send(env,chatId,"❌ ساخت QR Code انجام نشد. متن یا لینک کوتاه‌تری بفرست.");
  }
}
async function sendDocument(env,chatId,bytes,filename,caption) {
  const form=new FormData();
  form.append("chat_id",String(chatId));
  form.append("caption",caption);
  form.append("document",new Blob([bytes],{type:"application/pdf"}),filename);
  const r=await fetch(API(env.BOT_TOKEN,"sendDocument"),{method:"POST",body:form});
  if (!r.ok) throw new Error("sendDocument failed");
}
async function sendPhoto(env,chatId,bytes,caption) {
  const form=new FormData();
  form.append("chat_id",String(chatId));
  form.append("caption",caption);
  form.append("photo",new Blob([bytes],{type:"image/png"}),"qrcode.png");
  const r=await fetch(API(env.BOT_TOKEN,"sendPhoto"),{method:"POST",body:form});
  if (!r.ok) throw new Error("sendPhoto failed");
}