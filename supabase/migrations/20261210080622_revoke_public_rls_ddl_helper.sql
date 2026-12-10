-- ADEROVA PULSE 0022: Event-trigger helper must not be callable through the Data API.
revoke all on function public.rls_auto_enable() from public, anon, authenticated;
