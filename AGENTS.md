<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## UI Design System: Standard Selection Controls (`CustomSelect`)

All standard dropdown selection controls in this repository **must** use [`CustomSelect`](src/components/ui/CustomSelect.tsx) (`@/components/ui/CustomSelect`). Do **not** introduce raw `<select>` elements or new standalone dropdown components.

### When to Use `CustomSelect`
- Any filter dropdown (public directories, search, admin tables, chapter workspace).
- Any form selection field (interest area, chapter affiliation, category, status, parent position).

### Props & Example Usage
- **Required props:** `value: string`, `onValueChange: (value: string) => void`, `options: Array<{ value: string; label: string; disabled?: boolean }>`
- **Common optional props:** `placeholder`, `disabled`, `required`, `name`, `id`, `aria-label`, `className`, `size` (`"sm" | "md"`), `error`, `searchable`, `searchPlaceholder`

```tsx
import { CustomSelect } from "@/components/ui/CustomSelect";

<CustomSelect
  aria-label="Filter roster status"
  value={rosterStatus}
  onValueChange={(val) => setRosterStatus(val as "active" | "all" | "inactive")}
  options={[
    { value: "active", label: "Active Approved" },
    { value: "all", label: "All Assigned" },
    { value: "inactive", label: "Revoked / Archived" },
  ]}
  className="w-48"
/>
```

### Accessibility & Styling Conventions
- `CustomSelect` implements an accessible `listbox` trigger/panel pattern with keyboard navigation (`ArrowUp`/`ArrowDown`/`Home`/`End`/`Enter`/`Space`/`Escape`/`Tab`), viewport collision flipping, and `createPortal` rendering to avoid clipping inside modals and `overflow-hidden` containers.
- Always provide `aria-label` (or a visible `<label>` paired with `id` / `aria-label`).
- Styling follows the 4-H palette: pill-shaped trigger (`rounded-full`, height 40–44px), floating `rounded-2xl` panel, and `#172E23` / `#DCEB97` active/selected states.

### Exceptions
- Do **not** replace native date pickers (`<input type="date">`), file inputs, checkboxes, radio buttons, or navigation dropdown menus (such as the floating header's Explore/Membership navigation menus, which must keep navigation/menu semantics).
- Any legitimate raw `<select>` exception requires a documented `// eslint-disable-next-line no-restricted-syntax -- <reason>` comment.
