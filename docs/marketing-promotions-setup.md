# Marketing y promociones de AgendaMax

## Configuración del entorno

Agregar en Vercel (Production y Preview, según corresponda):

- `CLOUDFLARE_ACCOUNT_ID`: ID de la cuenta de Cloudflare.
- `CLOUDFLARE_API_TOKEN`: token de API con permiso **Workers AI - Read/Write** (mantenerlo solo como variable privada del servidor).

La generación usa `@cf/black-forest-labs/flux-2-klein-4b` a 1024 × 1024. La API se ejecuta en el servidor; el token nunca se expone al navegador.

## Supabase

1. Ejecutar `supabase/marketing_promotions_setup.sql` en el SQL Editor del proyecto.
2. La carga de imágenes reutiliza el bucket público existente `agendamax-business-assets`.
3. Las tablas tienen aislamiento por `business_id` y políticas RLS para miembros del negocio.

## Límites iniciales

- Máximo de 5 imágenes generadas por negocio y día.
- El contador se registra en `marketing_ai_usage`.
- El límite es una protección inicial por negocio; no representa una garantía de que la cuota global gratuita de Cloudflare nunca se agote.

## Alcance de esta primera versión

- Crear y administrar publicaciones y promociones.
- Definir descuentos porcentuales o de importe fijo, código, vigencia y usos máximos.
- Generar una imagen publicitaria sin texto incrustado mediante Workers AI.
- Crear y descargar un QR que abre la página pública del negocio e incluye el código de promoción en el enlace.

La validación y aplicación automática del descuento dentro del flujo de reserva (incluido el registro del canje) requiere una integración adicional antes de anunciar los cupones como descuentos automáticos en caja o en el precio final.
