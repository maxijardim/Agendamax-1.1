import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const DAILY_LIMIT_PER_BUSINESS = 5;

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!accessToken) return NextResponse.json({ error: "Sesión no válida." }, { status: 401 });

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    const apiToken = process.env.CLOUDFLARE_API_TOKEN;
    if (!supabaseUrl || !serviceKey || !accountId || !apiToken) {
      return NextResponse.json({ error: "Falta configurar Cloudflare o Supabase en el servidor." }, { status: 503 });
    }

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(accessToken);
    if (authError || !authData.user) return NextResponse.json({ error: "La sesión expiró. Volvé a ingresar." }, { status: 401 });

    const body = await request.json() as { businessId?: string; prompt?: string; category?: string };
    const businessId = String(body.businessId || "");
    const userPrompt = String(body.prompt || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(businessId) || userPrompt.length < 8 || userPrompt.length > 700) {
      return NextResponse.json({ error: "Completá una descripción breve para generar la imagen." }, { status: 400 });
    }

    const [{ data: business }, { data: membership }] = await Promise.all([
      admin.from("businesses").select("id,name,category,owner_user_id").eq("id", businessId).maybeSingle(),
      admin.from("business_members").select("business_id").eq("business_id", businessId).eq("user_id", authData.user.id).maybeSingle()
    ]);
    if (!business || (business.owner_user_id !== authData.user.id && !membership)) {
      return NextResponse.json({ error: "No tenés permiso para generar imágenes para este negocio." }, { status: 403 });
    }

    const now = new Date();
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
    const { count, error: countError } = await admin.from("marketing_ai_usage")
      .select("id", { count: "exact", head: true })
      .eq("business_id", businessId).gte("generated_at", dayStart);
    if (countError) return NextResponse.json({ error: "No pudimos verificar el límite diario." }, { status: 500 });
    const usedToday = count || 0;
    if (usedToday >= DAILY_LIMIT_PER_BUSINESS) {
      return NextResponse.json({ error: "Este negocio alcanzó el límite de 5 imágenes por día. Podés volver a generar mañana.", usedToday, dailyLimit: DAILY_LIMIT_PER_BUSINESS }, { status: 429 });
    }

    const category = String(body.category || business.category || "negocio").slice(0, 100);
    const prompt = [
      "Create a polished, attractive commercial advertising photograph for a small business.",
      "Business name/context: " + String(business.name).slice(0, 100) + ".",
      "Business category: " + category + ".",
      "Creative direction from the business owner: " + userPrompt + ".",
      "Use professional lighting, a clear focal subject, tasteful composition and a clean visual hierarchy.",
      "Do not include any text, letters, numbers, logos, watermarks, QR codes, signage or typography. Leave some uncluttered space for a real text overlay to be added by the application.",
      "Photorealistic advertising style, square composition, suitable for Instagram and WhatsApp."
    ].join(" ");

    const form = new FormData();
    form.append("prompt", prompt);
    form.append("width", "1024");
    form.append("height", "1024");
    const aiResponse = await fetch("https://api.cloudflare.com/client/v4/accounts/" + accountId + "/ai/run/" + MODEL, {
      method: "POST",
      headers: { Authorization: "Bearer " + apiToken },
      body: form,
      cache: "no-store"
    });
    if (!aiResponse.ok) {
      const detail = await aiResponse.text();
      return NextResponse.json({ error: "Cloudflare no pudo generar la imagen. " + detail.slice(0, 250) }, { status: 502 });
    }

    const contentType = aiResponse.headers.get("content-type") || "";
    let imageBytes: Buffer;
    if (contentType.includes("application/json")) {
      const result = await aiResponse.json() as { result?: { image?: string } };
      const encoded = result.result?.image;
      if (!encoded) return NextResponse.json({ error: "El modelo no devolvió una imagen válida." }, { status: 502 });
      imageBytes = Buffer.from(encoded.replace(/^data:image\/\w+;base64,/, ""), "base64");
    } else {
      imageBytes = Buffer.from(await aiResponse.arrayBuffer());
    }
    if (!imageBytes.length || imageBytes.length > 12 * 1024 * 1024) {
      return NextResponse.json({ error: "La imagen generada no tiene un tamaño válido." }, { status: 502 });
    }

    const storagePath = businessId + "/marketing/" + crypto.randomUUID() + ".png";
    const { error: uploadError } = await admin.storage.from("agendamax-business-assets")
      .upload(storagePath, imageBytes, { contentType: "image/png", upsert: false });
    if (uploadError) {
      return NextResponse.json({ error: "La imagen se generó, pero no se pudo guardar. Verificá el bucket de imágenes del negocio." }, { status: 500 });
    }
    const { data: publicUrl } = admin.storage.from("agendamax-business-assets").getPublicUrl(storagePath);
    const { error: usageError } = await admin.from("marketing_ai_usage").insert({ business_id: businessId, model: MODEL });
    if (usageError) return NextResponse.json({ error: "La imagen se guardó, pero no pudimos registrar el consumo." }, { status: 500 });

    return NextResponse.json({ imageUrl: publicUrl.publicUrl, usedToday: usedToday + 1, dailyLimit: DAILY_LIMIT_PER_BUSINESS });
  } catch {
    return NextResponse.json({ error: "Ocurrió un error al generar la imagen. Intentá nuevamente." }, { status: 500 });
  }
}
