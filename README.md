# GNC Class

A multi-college academic resource platform for students, teachers, college administrators and platform administrators.

## Stack
- React + Vite frontend
- Supabase Auth, PostgreSQL Row Level Security and private Storage
- Cloudflare Pages hosting

## Security principles
- College data is isolated by tenant-aware database policies.
- New signups receive a pending student profile; users cannot assign themselves privileged roles.
- Student uploads remain private by default.
- Shared resources and membership access follow approval workflows.
- Supabase service-role keys must never be exposed in browser code.

## Status
The Supabase backend foundation exists in the separate `gnc-class` project. Frontend development and production deployment are in progress. The first platform administrator must register and be verified before their role is elevated. Scheduled retention cleanup and end-to-end production tests remain deployment tasks.

<!-- Cloudflare Pages deployment trigger: 2026-12-12 -->
