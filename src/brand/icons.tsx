/*
 * Brand icons from brand/icons/svg (24px grid, 2px stroke). Generated from those files: the Ink stroke
 * becomes currentColor so they follow the theme; the periwinkle "thought" dot is kept.
 * Use for templates, docs and onboarding. Toolbar icons stay plain Lucide.
 */
import type { SVGProps } from 'react'

type P = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number }

function make(label: string, body: string) {
  const Icon = ({ size = 20, ...rest }: P) => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...rest}
      dangerouslySetInnerHTML={{ __html: body }}
    />
  )
  Icon.displayName = label
  return Icon
}

export const BoardIcon = make(
  'Board',
  `<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M3 13c3 0 3-4 6-4s3 6 6 6 3-3 6-3"/><circle cx="9" cy="9" r="2.2" fill="#8EA2E4" stroke="none"/>`,
)
export const ConnectorIcon = make(
  'Connector',
  `<rect x="2.5" y="3" width="7" height="6" rx="1.5"/><rect x="14.5" y="15" width="7" height="6" rx="1.5"/><path d="M9.5 6H13a2 2 0 0 1 2 2v7"/><circle cx="15" cy="15" r="0" fill="#8EA2E4" stroke="none"/>`,
)
export const ExportIcon = make('Export', `<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>`)
export const FlowchartIcon = make(
  'Flowchart',
  `<rect x="8" y="2" width="8" height="5" rx="1.5"/><path d="M12 7v3"/><path d="M12 10l5 4-5 4-5-4z"/><path d="M12 18v1"/><rect x="8" y="19" width="8" height="3" rx="1"/>`,
)
export const FrameIcon = make('Frame', `<path d="M7 2v20M17 2v20M2 7h20M2 17h20"/>`)
export const HabitTrackerIcon = make(
  'Habit tracker',
  `<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 9h18M9 3v18M15 3v18M3 15h18"/><circle cx="6" cy="12" r="1.8" fill="#8EA2E4" stroke="none"/><circle cx="12" cy="12" r="1.8" fill="#8EA2E4" stroke="none"/><circle cx="12" cy="18" r="1.8" fill="#8EA2E4" stroke="none"/>`,
)
export const ImportIcon = make('Import', `<path d="M12 15V3M7 10l5 5 5-5"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>`)
export const InfiniteIcon = make(
  'Infinite canvas',
  `<path d="M12 12c-2-3-4-5-6.5-5a5 5 0 0 0 0 10C8 17 10 15 12 12s4-5 6.5-5a5 5 0 0 1 0 10C16 17 14 15 12 12z"/><circle cx="5.5" cy="7" r="0" fill="#8EA2E4" stroke="none"/>`,
)
export const LocalFirstIcon = make('Local-first', `<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><path d="M9 10l2 2 4-4"/>`)
export const LogicGateIcon = make(
  'Logic gate',
  `<path d="M5 5h6a7 7 0 0 1 0 14H5z"/><path d="M2 9h3M2 15h3M18 12h4"/><circle cx="20" cy="12" r="1.8" fill="#8EA2E4" stroke="none"/>`,
)
export const MindMapIcon = make(
  'Mind map',
  `<circle cx="12" cy="12" r="3"/><circle cx="4" cy="5" r="2"/><circle cx="20" cy="5" r="2"/><circle cx="4" cy="19" r="2"/><circle cx="20" cy="19" r="2"/><path d="M6 6.5l3.6 3.4M18 6.5l-3.6 3.4M6 17.5l3.6-3.4M18 17.5l-3.6-3.4"/><circle cx="12" cy="12" r="1.6" fill="#8EA2E4" stroke="none"/>`,
)
export const OfflineIcon = make('Works offline', `<path d="M2 12c3 0 3-4 6-4s3 8 6 8 3-4 6-4"/><path d="M3 3l18 18"/>`)
export const SchemaIcon = make('Schema table', `<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 9h18M3 15h18M9 9v12"/>`)
export const StickyNoteIcon = make(
  'Sticky note',
  `<path d="M15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9z"/><path d="M15 3v6h6"/><path d="M7 13h6M7 17h4"/>`,
)
export const TemplateIcon = make('Template', `<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 9h18M9 9v12"/>`)
export const TodoIcon = make(
  'To-do list',
  `<rect x="3" y="4" width="5" height="5" rx="1.2"/><path d="M4.5 6.5l1 1 1.6-2"/><rect x="3" y="15" width="5" height="5" rx="1.2"/><path d="M11 6.5h10M11 17.5h10"/>`,
)
