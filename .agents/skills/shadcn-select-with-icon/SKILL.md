---
name: shadcn-select-with-icon
description: Renders an icon next to the selected value inside a shadcn/ui Select (SelectTrigger) without the icon stacking above the text. Use when adding or fixing a Select with a leading icon, or when an icon and the selected value appear on separate lines inside a SelectTrigger.
---

# Shadcn Select with icon

## Why it breaks

The project's `SelectTrigger` (`src/components/ui/select.tsx`) has `[&>span]:line-clamp-1`, which sets
`display: -webkit-box; -webkit-box-orient: vertical` on every **direct child `<span>`**. Placing an icon and
`<SelectValue />` inside such a span stacks them vertically. (Learned rule 1.)

## Steps

1. Wrap the icon and `<SelectValue />` in a `<div>`, never a `<span>`:
   ```tsx
   <SelectTrigger
     id="appt-hour"
     className="tabular-nums"
   >
     <div className="flex min-w-0 items-center gap-2">
       <Clock className="h-4 w-4 shrink-0 text-[#282828]/50" />
       <SelectValue placeholder="Selecione" />
     </div>
   </SelectTrigger>
   ```
2. Keep `shrink-0` on the icon and `min-w-0` on the wrapper so long values truncate instead of overflowing.
3. Do not edit `src/components/ui/select.tsx` to work around this. Fix the call site.
4. Reference implementation: `src/components/dashboard/appointment-dialog.tsx` (hour select).

## Verify

Run [find-bad-select-triggers.ps1](./scripts/find-bad-select-triggers.ps1) from the project root.
It lists every `<SelectTrigger>` whose first child is a `<span>`. Expected output: no matches.

## Don't

- Don't wrap the icon and value in `<span>`.
- Don't put the icon outside `SelectTrigger` with absolute positioning (it breaks focus ring and click area).
