-- AgendaMax: permitir que cada negocio consulte únicamente sus propios datos de suscripción.
-- Los cambios y la administración de pagos siguen reservados al superadministrador.

 drop policy if exists "business members read own subscription details"
 on public.business_subscription_details;
 create policy "business members read own subscription details"
 on public.business_subscription_details
 for select to authenticated
 using (public.is_business_member(business_id));

 drop policy if exists "business members read own access settings"
 on public.business_access_control;
 create policy "business members read own access settings"
 on public.business_access_control
 for select to authenticated
 using (public.is_business_member(business_id));

 grant select on public.business_subscription_details to authenticated;
 grant select on public.business_access_control to authenticated;
